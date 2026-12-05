import {
  AuditOutcome,
  InvoiceStatus,
  PaymentStatus,
  Prisma,
  PrismaClient,
  UserRole
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { getPrisma } from '../../config/prisma';
import { AuthenticatedUser } from '../../middleware/authenticate';
import { idempotencyService } from '../../services/idempotency.service';
import { createInAppNotification } from '../../services/notification.service';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError
} from '../../utils/errors';
import { auditService } from '../audit/audit.service';

export interface InvoiceItemInput {
  description: string;
  quantity: number;
  unitPriceCents: number;
}

export class BillingService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  private computeBalance(totalCents: number, payments: Array<{ amountCents: number; status: PaymentStatus }>) {
    const paidCents = payments
      .filter((p) => p.status === PaymentStatus.SUCCEEDED)
      .reduce((acc, p) => acc + p.amountCents, 0);
    return { paidCents, balanceCents: Math.max(0, totalCents - paidCents) };
  }

  async listBillableVisits(actor: AuthenticatedUser) {
    if (actor.role !== UserRole.BILLING_OFFICER) {
      throw new ForbiddenError('Only billing officers can view billable visits');
    }
    return this.prisma.encounter.findMany({
      where: { status: 'COMPLETED' },
      orderBy: { endedAt: 'desc' },
      take: 30,
      select: {
        id: true,
        patientId: true,
        chiefComplaint: true,
        endedAt: true,
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        provider: { select: { id: true, specialty: true, staff: { select: { firstName: true, lastName: true } } } },
        labOrders: {
          where: { status: { not: 'CANCELLED' } },
          select: { id: true, status: true, labTest: { select: { name: true, priceCents: true } } }
        }
      }
    });
  }

  async listInvoices(actor: AuthenticatedUser, page: number, limit: number, status?: InvoiceStatus) {
    const skip = (page - 1) * limit;
    const where: Prisma.InvoiceWhereInput = {};
    if (status) where.status = status;

    if (actor.role === UserRole.PATIENT) {
      where.patientId = actor.patientId ?? '__none__';
      where.status = status ?? { not: InvoiceStatus.DRAFT };
    } else if (actor.role !== UserRole.BILLING_OFFICER) {
      throw new ForbiddenError('Role is not authorized to view invoices');
    }

    const [rows, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
          items: true,
          payments: true
        }
      }),
      this.prisma.invoice.count({ where })
    ]);

    const items = rows.map((inv) => ({
      ...inv,
      ...this.computeBalance(inv.totalCents, inv.payments)
    }));

    return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }

  async getInvoiceById(actor: AuthenticatedUser, id: string) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
        items: true,
        payments: { orderBy: { createdAt: 'desc' } }
      }
    });
    if (!inv) throw new NotFoundError('Invoice not found');

    if (actor.role === UserRole.PATIENT) {
      if (inv.patientId !== actor.patientId) {
        throw new ForbiddenError('Cannot access another patient invoice');
      }
      if (inv.status === InvoiceStatus.DRAFT) {
        throw new ForbiddenError('Draft invoices are not visible to patients');
      }
    } else if (actor.role !== UserRole.BILLING_OFFICER) {
      throw new ForbiddenError('Role is not authorized to view invoices');
    }

    return { ...inv, ...this.computeBalance(inv.totalCents, inv.payments) };
  }

  async createInvoice(
    actor: AuthenticatedUser,
    input: { patientId: string; currency?: string; items: InvoiceItemInput[] },
    requestId: string
  ) {
    if (actor.role !== UserRole.BILLING_OFFICER) {
      throw new ForbiddenError('Only billing officers can create invoices');
    }
    const patient = await this.prisma.patient.findUnique({ where: { id: input.patientId } });
    if (!patient) throw new NotFoundError('Patient not found');

    const computedItems = input.items.map((item) => {
      const lineTotalCents = item.quantity * item.unitPriceCents;
      return {
        description: item.description.trim(),
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        lineTotalCents
      };
    });
    const totalCents = computedItems.reduce((sum, i) => sum + i.lineTotalCents, 0);
    const invoiceNumber = `INV-${randomUUID().slice(0, 8).toUpperCase()}`;

    return this.prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.create({
        data: {
          patientId: input.patientId,
          invoiceNumber,
          status: InvoiceStatus.DRAFT,
          currency: input.currency ?? 'INR',
          totalCents,
          items: { create: computedItems }
        },
        include: { items: true, payments: true }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'INVOICE_CREATE',
          resourceType: 'INVOICE',
          resourceId: invoice.id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return { ...invoice, paidCents: 0, balanceCents: totalCents };
    });
  }

  async updateDraftInvoice(
    actor: AuthenticatedUser,
    id: string,
    items: InvoiceItemInput[],
    requestId: string
  ) {
    if (actor.role !== UserRole.BILLING_OFFICER) {
      throw new ForbiddenError('Only billing officers can update invoices');
    }
    const existing = await this.prisma.invoice.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Invoice not found');
    if (existing.status !== InvoiceStatus.DRAFT) {
      throw new ConflictError('Only DRAFT invoices can be edited', 'INVALID_WORKFLOW_TRANSITION');
    }

    const computedItems = items.map((item) => ({
      description: item.description.trim(),
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      lineTotalCents: item.quantity * item.unitPriceCents
    }));
    const totalCents = computedItems.reduce((sum, i) => sum + i.lineTotalCents, 0);

    return this.prisma.$transaction(async (tx) => {
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      const updated = await tx.invoice.update({
        where: { id },
        data: { totalCents, items: { create: computedItems } },
        include: { items: true, payments: true }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'INVOICE_UPDATE',
          resourceType: 'INVOICE',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return { ...updated, paidCents: 0, balanceCents: totalCents };
    });
  }

  async issueInvoice(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.BILLING_OFFICER) {
      throw new ForbiddenError('Only billing officers can issue invoices');
    }
    const existing = await this.prisma.invoice.findUnique({
      where: { id },
      include: { items: true, patient: true }
    });
    if (!existing) throw new NotFoundError('Invoice not found');
    if (existing.status !== InvoiceStatus.DRAFT) {
      throw new ConflictError(`Cannot issue invoice in status ${existing.status}`, 'INVALID_WORKFLOW_TRANSITION');
    }
    if (existing.items.length === 0 || existing.totalCents <= 0) {
      throw new BadRequestError('Invoice must have positive items before issuing');
    }

    return this.prisma.$transaction(async (tx) => {
      const issued = await tx.invoice.update({
        where: { id },
        data: { status: InvoiceStatus.ISSUED, issuedAt: new Date() },
        include: { items: true, payments: true }
      });
      await createInAppNotification(tx, {
        userId: existing.patient.userId,
        subject: 'Invoice Issued (Simulated)',
        bodyPreview: `Synthetic invoice ${existing.invoiceNumber} has been issued.`
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'INVOICE_ISSUE',
          resourceType: 'INVOICE',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return { ...issued, paidCents: 0, balanceCents: issued.totalCents };
    });
  }

  async recordSimulatedPayment(
    actor: AuthenticatedUser,
    invoiceId: string,
    input: { amountCents: number; method: 'SIMULATED_CARD' | 'SIMULATED_CASH' | 'SIMULATED_UPI' },
    requestId: string,
    idempotencyKey?: string
  ) {
    if (actor.role !== UserRole.BILLING_OFFICER) {
      throw new ForbiddenError('Only billing officers can record simulated payments');
    }
    if (input.amountCents <= 0) {
      throw new BadRequestError('Payment amountCents must be positive');
    }

    const result = await idempotencyService.execute({
      actorUserId: actor.userId,
      operation: `INVOICE_PAYMENT:${invoiceId}`,
      idempotencyKey,
      payload: { invoiceId, ...input },
      run: async (tx) => {
        // Lock invoice row FOR UPDATE to prevent concurrent overpayment race
        await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoiceId}::uuid FOR UPDATE`;

        const invoice = await tx.invoice.findUnique({
          where: { id: invoiceId },
          include: { payments: true, patient: true }
        });
        if (!invoice) throw new NotFoundError('Invoice not found');

        if (invoice.status !== InvoiceStatus.ISSUED && invoice.status !== InvoiceStatus.PARTIALLY_PAID) {
          throw new ConflictError(
            `Cannot record payment for invoice in status ${invoice.status}`,
            'INVALID_WORKFLOW_TRANSITION'
          );
        }

        const { paidCents, balanceCents } = this.computeBalance(invoice.totalCents, invoice.payments);
        if (input.amountCents > balanceCents) {
          throw new ConflictError(
            `Payment amount (${input.amountCents}) exceeds remaining balance (${balanceCents})`,
            'OVERPAYMENT_REJECTED'
          );
        }

        const payment = await tx.payment.create({
          data: {
            invoiceId,
            amountCents: input.amountCents,
            method: input.method,
            status: PaymentStatus.SUCCEEDED,
            reference: `SIM-PAY-${randomUUID().slice(0, 8).toUpperCase()}`,
            paidAt: new Date()
          }
        });

        const newPaidCents = paidCents + input.amountCents;
        const newStatus =
          newPaidCents >= invoice.totalCents ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;

        const updatedInvoice = await tx.invoice.update({
          where: { id: invoiceId },
          data: { status: newStatus }
        });

        await createInAppNotification(tx, {
          userId: invoice.patient.userId,
          subject: 'Simulated Payment Recorded',
          bodyPreview: `Simulated payment recorded for invoice ${invoice.invoiceNumber}.`
        });

        await auditService.record(
          {
            actorUserId: actor.userId,
            actorRole: actor.role,
            action: 'PAYMENT_RECORD_SIMULATED',
            resourceType: 'PAYMENT',
            resourceId: payment.id,
            outcome: AuditOutcome.ALLOW,
            requestId
          },
          { tx }
        );

        return {
          statusCode: 201,
          body: {
            payment,
            invoice: {
              ...updatedInvoice,
              paidCents: newPaidCents,
              balanceCents: invoice.totalCents - newPaidCents
            }
          }
        };
      }
    });

    return result;
  }

  async cancelInvoice(actor: AuthenticatedUser, id: string, requestId: string) {
    if (actor.role !== UserRole.BILLING_OFFICER) {
      throw new ForbiddenError('Only billing officers can cancel invoices');
    }
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: { payments: true }
    });
    if (!invoice) throw new NotFoundError('Invoice not found');
    const hasSucceeded = invoice.payments.some((p) => p.status === PaymentStatus.SUCCEEDED);
    if (hasSucceeded) {
      throw new ConflictError('Cannot void an invoice with succeeded payments');
    }
    if (invoice.status === InvoiceStatus.VOID) return invoice;

    return this.prisma.$transaction(async (tx) => {
      const voided = await tx.invoice.update({
        where: { id },
        data: { status: InvoiceStatus.VOID }
      });
      await auditService.record(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'INVOICE_VOID',
          resourceType: 'INVOICE',
          resourceId: id,
          outcome: AuditOutcome.ALLOW,
          requestId
        },
        { tx }
      );
      return voided;
    });
  }
}

export const billingService = new BillingService();
