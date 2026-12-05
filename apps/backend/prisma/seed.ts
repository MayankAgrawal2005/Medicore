import 'dotenv/config';
import {
  AppointmentStatus,
  AuditOutcome,
  CareAssignmentRole,
  ConsentScope,
  ConsentStatus,
  EncounterStatus,
  InvoiceStatus,
  LabOrderStatus,
  PaymentStatus,
  PrescriptionStatus,
  PrismaClient,
  UserRole
} from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

export async function runSeed(client: PrismaClient = prisma) {
  const seedPassword = process.env.SEED_DEFAULT_PASSWORD;
  if (!seedPassword || seedPassword.length < 10) {
    throw new Error(
      'SEED_DEFAULT_PASSWORD environment variable (min 10 chars) is required to run seed.'
    );
  }

  const passwordHash = await argon2.hash(seedPassword, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1
  });

  // 1. Departments (4)
  const departmentsData = [
    { code: 'CARD', name: 'Cardiology', description: 'Synthetic cardiovascular care unit', timezone: 'UTC' },
    { code: 'NEUR', name: 'Neurology', description: 'Synthetic neurological care unit', timezone: 'UTC' },
    { code: 'PEDI', name: 'Pediatrics', description: 'Synthetic pediatric care unit', timezone: 'UTC' },
    { code: 'GENM', name: 'General Medicine', description: 'Synthetic internal medicine unit', timezone: 'UTC' }
  ];

  const departments: Record<string, { id: string; code: string }> = {};
  for (const dept of departmentsData) {
    const record = await client.department.upsert({
      where: { code: dept.code },
      update: { name: dept.name, description: dept.description, timezone: dept.timezone },
      create: dept
    });
    departments[dept.code] = record;
  }

  // 2. Staff & Doctors (4 doctors, 2 nurses, 1 receptionist, 1 lab tech, 1 billing officer, 1 admin)
  const staffSpecs = [
    {
      email: 'dr.patel@medicore.example',
      role: UserRole.DOCTOR,
      employeeCode: 'EMP-DOC-001',
      firstName: 'Aarav',
      lastName: 'Patel',
      deptCode: 'CARD',
      provider: { licenseNumber: 'LIC-SYN-1001', specialty: 'Cardiology', consultationMinutes: 30 }
    },
    {
      email: 'dr.chen@medicore.example',
      role: UserRole.DOCTOR,
      employeeCode: 'EMP-DOC-002',
      firstName: 'Mei',
      lastName: 'Chen',
      deptCode: 'NEUR',
      provider: { licenseNumber: 'LIC-SYN-1002', specialty: 'Neurology', consultationMinutes: 30 }
    },
    {
      email: 'dr.silva@medicore.example',
      role: UserRole.DOCTOR,
      employeeCode: 'EMP-DOC-003',
      firstName: 'Lucas',
      lastName: 'Silva',
      deptCode: 'PEDI',
      provider: { licenseNumber: 'LIC-SYN-1003', specialty: 'Pediatrics', consultationMinutes: 30 }
    },
    {
      email: 'dr.okafor@medicore.example',
      role: UserRole.DOCTOR,
      employeeCode: 'EMP-DOC-004',
      firstName: 'Amara',
      lastName: 'Okafor',
      deptCode: 'GENM',
      provider: { licenseNumber: 'LIC-SYN-1004', specialty: 'General Medicine', consultationMinutes: 30 }
    },
    {
      email: 'nurse.kim@medicore.example',
      role: UserRole.NURSE,
      employeeCode: 'EMP-NUR-001',
      firstName: 'Soo-Jin',
      lastName: 'Kim',
      deptCode: 'CARD'
    },
    {
      email: 'nurse.ross@medicore.example',
      role: UserRole.NURSE,
      employeeCode: 'EMP-NUR-002',
      firstName: 'Elena',
      lastName: 'Ross',
      deptCode: 'GENM'
    },
    {
      email: 'reception.diaz@medicore.example',
      role: UserRole.RECEPTIONIST,
      employeeCode: 'EMP-REC-001',
      firstName: 'Mateo',
      lastName: 'Diaz',
      deptCode: 'GENM'
    },
    {
      email: 'lab.fischer@medicore.example',
      role: UserRole.LAB_TECHNICIAN,
      employeeCode: 'EMP-LAB-001',
      firstName: 'Hannah',
      lastName: 'Fischer',
      deptCode: 'GENM'
    },
    {
      email: 'billing.morgan@medicore.example',
      role: UserRole.BILLING_OFFICER,
      employeeCode: 'EMP-BIL-001',
      firstName: 'Jordan',
      lastName: 'Morgan',
      deptCode: 'GENM'
    },
    {
      email: 'admin.reed@medicore.example',
      role: UserRole.HOSPITAL_ADMIN,
      employeeCode: 'EMP-ADM-001',
      firstName: 'Taylor',
      lastName: 'Reed',
      deptCode: 'GENM'
    }
  ];

  const staffByEmail: Record<string, { userId: string; staffId: string; providerId?: string }> = {};

  for (const spec of staffSpecs) {
    const user = await client.user.upsert({
      where: { email: spec.email },
      update: { role: spec.role, isActive: true },
      create: {
        email: spec.email,
        passwordHash,
        role: spec.role,
        isActive: true
      }
    });

    const staff = await client.staff.upsert({
      where: { userId: user.id },
      update: {
        departmentId: departments[spec.deptCode].id,
        firstName: spec.firstName,
        lastName: spec.lastName,
        isActive: true
      },
      create: {
        userId: user.id,
        departmentId: departments[spec.deptCode].id,
        employeeCode: spec.employeeCode,
        firstName: spec.firstName,
        lastName: spec.lastName,
        phone: '+1-555-0100',
        isActive: true
      }
    });

    let providerId: string | undefined;
    if (spec.provider) {
      const provider = await client.provider.upsert({
        where: { staffId: staff.id },
        update: {
          departmentId: departments[spec.deptCode].id,
          specialty: spec.provider.specialty,
          consultationMinutes: spec.provider.consultationMinutes
        },
        create: {
          staffId: staff.id,
          departmentId: departments[spec.deptCode].id,
          licenseNumber: spec.provider.licenseNumber,
          specialty: spec.provider.specialty,
          consultationMinutes: spec.provider.consultationMinutes,
          timezone: 'UTC',
          isAcceptingPatients: true
        }
      });
      providerId = provider.id;

      // Representative weekday availability (Monday = 1 .. Friday = 5)
      const existingAvail = await client.providerAvailability.count({
        where: { providerId: provider.id }
      });
      if (existingAvail === 0) {
        await client.providerAvailability.createMany({
          data: [1, 2, 3, 4, 5].map((dayOfWeek) => ({
            providerId: provider.id,
            dayOfWeek,
            startTime: '09:00',
            endTime: '17:00',
            timezone: 'UTC',
            isActive: true
          }))
        });
      }
    }

    staffByEmail[spec.email] = { userId: user.id, staffId: staff.id, providerId };
  }

  // 3. Synthetic Patients (12)
  const patients: Array<{ id: string; userId: string; mrn: string; email: string }> = [];
  for (let i = 1; i <= 12; i++) {
    const padded = String(i).padStart(3, '0');
    const email = `patient.${padded}@patient.example`;
    const mrn = `MRN-SYN-${padded}`;

    const user = await client.user.upsert({
      where: { email },
      update: { role: UserRole.PATIENT, isActive: true },
      create: {
        email,
        passwordHash,
        role: UserRole.PATIENT,
        isActive: true
      }
    });

    const patient = await client.patient.upsert({
      where: { mrn },
      update: {
        firstName: `Synthetic${padded}`,
        lastName: `Patient`,
        isActive: true
      },
      create: {
        userId: user.id,
        mrn,
        firstName: `Synthetic${padded}`,
        lastName: `Patient`,
        dateOfBirth: new Date(Date.UTC(1985 + (i % 15), (i % 12), 10)),
        gender: i % 2 === 0 ? 'FEMALE' : 'MALE',
        phone: `+1-555-02${padded}`,
        emergencyContactName: `Contact ${padded}`,
        bloodGroup: i % 3 === 0 ? 'O+' : i % 3 === 1 ? 'A+' : 'B+',
        isActive: true
      }
    });

    patients.push({ id: patient.id, userId: user.id, mrn, email });
  }

  // 4. Care Assignments
  const drPatel = staffByEmail['dr.patel@medicore.example'];
  const drChen = staffByEmail['dr.chen@medicore.example'];
  const nurseKim = staffByEmail['nurse.kim@medicore.example'];
  const labTech = staffByEmail['lab.fischer@medicore.example'];

  await client.careAssignment.upsert({
    where: {
      patientId_staffId_role: {
        patientId: patients[0].id,
        staffId: drPatel.staffId,
        role: CareAssignmentRole.PRIMARY_DOCTOR
      }
    },
    update: { isActive: true },
    create: {
      patientId: patients[0].id,
      staffId: drPatel.staffId,
      role: CareAssignmentRole.PRIMARY_DOCTOR,
      isActive: true
    }
  });

  await client.careAssignment.upsert({
    where: {
      patientId_staffId_role: {
        patientId: patients[0].id,
        staffId: nurseKim.staffId,
        role: CareAssignmentRole.ASSIGNED_NURSE
      }
    },
    update: { isActive: true },
    create: {
      patientId: patients[0].id,
      staffId: nurseKim.staffId,
      role: CareAssignmentRole.ASSIGNED_NURSE,
      isActive: true
    }
  });

  await client.careAssignment.upsert({
    where: {
      patientId_staffId_role: {
        patientId: patients[1].id,
        staffId: drChen.staffId,
        role: CareAssignmentRole.PRIMARY_DOCTOR
      }
    },
    update: { isActive: true },
    create: {
      patientId: patients[1].id,
      staffId: drChen.staffId,
      role: CareAssignmentRole.PRIMARY_DOCTOR,
      isActive: true
    }
  });

  // 5. Consents (Granted for patient 0 -> Dr. Patel, Revoked for patient 1 -> Dr. Chen)
  const existingConsentCount = await client.consent.count();
  if (existingConsentCount === 0) {
    await client.consent.createMany({
      data: [
        {
          patientId: patients[0].id,
          granteeStaffId: drPatel.staffId,
          scope: ConsentScope.FULL_CARE,
          status: ConsentStatus.GRANTED,
          purpose: 'Primary cardiology simulation care',
          effectiveAt: new Date(Date.UTC(2026, 0, 1))
        },
        {
          patientId: patients[0].id,
          granteeStaffId: nurseKim.staffId,
          scope: ConsentScope.CLINICAL_SUMMARY_READ,
          status: ConsentStatus.GRANTED,
          purpose: 'Assigned nursing vitals and summary',
          effectiveAt: new Date(Date.UTC(2026, 0, 1))
        },
        {
          patientId: patients[1].id,
          granteeStaffId: drChen.staffId,
          scope: ConsentScope.CLINICAL_SUMMARY_READ,
          status: ConsentStatus.REVOKED,
          purpose: 'Revoked neurology consultation consent',
          effectiveAt: new Date(Date.UTC(2026, 0, 1)),
          revokedAt: new Date(Date.UTC(2026, 1, 1))
        }
      ]
    });
  }

  // 6. Appointments, Encounters, Diagnoses, Vitals, Prescriptions
  const existingAppts = await client.appointment.count();
  let completedApptId: string | null = null;

  if (existingAppts === 0 && drPatel.providerId && drChen.providerId) {
    const completedAppt = await client.appointment.create({
      data: {
        patientId: patients[0].id,
        providerId: drPatel.providerId,
        startAt: new Date('2026-12-10T09:00:00.000Z'),
        endAt: new Date('2026-12-10T09:30:00.000Z'),
        status: AppointmentStatus.COMPLETED,
        reason: 'Synthetic routine cardiology follow-up'
      }
    });
    completedApptId = completedAppt.id;

    await client.appointment.create({
      data: {
        patientId: patients[0].id,
        providerId: drPatel.providerId,
        startAt: new Date('2026-12-15T10:00:00.000Z'),
        endAt: new Date('2026-12-15T10:30:00.000Z'),
        status: AppointmentStatus.SCHEDULED,
        reason: 'Synthetic follow-up check'
      }
    });

    await client.appointment.create({
      data: {
        patientId: patients[1].id,
        providerId: drChen.providerId,
        startAt: new Date('2026-12-15T10:00:00.000Z'),
        endAt: new Date('2026-12-15T10:30:00.000Z'),
        status: AppointmentStatus.CONFIRMED,
        reason: 'Synthetic neurology consult'
      }
    });

    await client.appointment.create({
      data: {
        patientId: patients[2].id,
        providerId: drPatel.providerId,
        startAt: new Date('2026-12-15T11:00:00.000Z'),
        endAt: new Date('2026-12-15T11:30:00.000Z'),
        status: AppointmentStatus.CANCELLED,
        reason: 'Synthetic cancelled slot',
        cancellationReason: 'Patient rescheduled'
      }
    });
  }

  // 7. Lab Tests, Encounter, Diagnosis, Vitals, Prescription, LabOrder, LabResult
  const cbcTest = await client.labTest.upsert({
    where: { code: 'CBC-SYN' },
    update: {},
    create: {
      code: 'CBC-SYN',
      name: 'Synthetic Complete Blood Count',
      unit: '10^9/L',
      referenceRange: '4.5-11.0',
      priceCents: 3500
    }
  });

  if (completedApptId && drPatel.providerId) {
    const encounter = await client.encounter.create({
      data: {
        appointmentId: completedApptId,
        patientId: patients[0].id,
        providerId: drPatel.providerId,
        status: EncounterStatus.COMPLETED,
        chiefComplaint: 'Synthetic mild fatigue',
        clinicalNotes: 'Synthetic simulation encounter note. Vital signs stable.',
        startedAt: new Date('2026-12-10T09:00:00.000Z'),
        endedAt: new Date('2026-12-10T09:28:00.000Z')
      }
    });

    await client.diagnosis.create({
      data: {
        encounterId: encounter.id,
        icd10Code: 'Z00.00',
        description: 'Synthetic general adult medical examination',
        isPrimary: true
      }
    });

    await client.vital.create({
      data: {
        encounterId: encounter.id,
        recordedByStaffId: nurseKim.staffId,
        temperatureCelsius: 36.7,
        systolicBp: 118,
        diastolicBp: 76,
        heartRateBpm: 72,
        spo2Percent: 99
      }
    });

    const rx = await client.prescription.create({
      data: {
        encounterId: encounter.id,
        providerId: drPatel.providerId,
        status: PrescriptionStatus.ACTIVE,
        notes: 'Synthetic educational prescription'
      }
    });

    await client.prescriptionItem.create({
      data: {
        prescriptionId: rx.id,
        medicationName: 'Synthetic Vitamin D3',
        dosage: '1000 IU',
        frequency: 'Once daily',
        durationDays: 30,
        instructions: 'Simulated supplement with meal'
      }
    });

    const labOrder = await client.labOrder.create({
      data: {
        encounterId: encounter.id,
        patientId: patients[0].id,
        orderedByProviderId: drPatel.providerId,
        labTestId: cbcTest.id,
        status: LabOrderStatus.COMPLETED,
        priority: 'ROUTINE'
      }
    });

    await client.labResult.create({
      data: {
        labOrderId: labOrder.id,
        patientId: patients[0].id,
        enteredByStaffId: labTech.staffId,
        resultValue: '6.8',
        unit: '10^9/L',
        isAbnormal: false,
        notes: 'Within synthetic reference range'
      }
    });
  }

  // 8. Simulated Invoice & Payment
  const invoice = await client.invoice.upsert({
    where: { invoiceNumber: 'INV-SYN-0001' },
    update: {},
    create: {
      patientId: patients[0].id,
      invoiceNumber: 'INV-SYN-0001',
      status: InvoiceStatus.PAID,
      currency: 'USD',
      totalCents: 18500,
      issuedAt: new Date('2026-12-10T10:00:00.000Z')
    }
  });

  const existingInvoiceItems = await client.invoiceItem.count({ where: { invoiceId: invoice.id } });
  if (existingInvoiceItems === 0) {
    await client.invoiceItem.createMany({
      data: [
        {
          invoiceId: invoice.id,
          description: 'Synthetic Cardiology Consultation',
          quantity: 1,
          unitPriceCents: 15000,
          lineTotalCents: 15000
        },
        {
          invoiceId: invoice.id,
          description: 'Synthetic Complete Blood Count',
          quantity: 1,
          unitPriceCents: 3500,
          lineTotalCents: 3500
        }
      ]
    });
  }

  await client.payment.upsert({
    where: { reference: 'PAY-SYN-0001' },
    update: {},
    create: {
      invoiceId: invoice.id,
      amountCents: 18500,
      method: 'SIMULATED_CARD',
      status: PaymentStatus.SUCCEEDED,
      reference: 'PAY-SYN-0001',
      paidAt: new Date('2026-12-10T10:05:00.000Z')
    }
  });

  // 9. Initial Seed Audit Record
  const existingAudit = await client.auditLog.count({ where: { action: 'SYSTEM_SEED' } });
  if (existingAudit === 0) {
    await client.auditLog.create({
      data: {
        actorUserId: staffByEmail['admin.reed@medicore.example'].userId,
        actorRole: UserRole.HOSPITAL_ADMIN,
        action: 'SYSTEM_SEED',
        resourceType: 'DATABASE',
        resourceId: 'synthetic-seed',
        outcome: AuditOutcome.ALLOW,
        requestId: 'seed-init-001',
        reasonCode: 'SYNTHETIC_DATASET_INITIALIZED'
      }
    });
  }

  // 10. Phase 02 Demo Items (Draft Rx, Pending Lab Order, Draft INR Invoice, Notifications — idempotent)
  const existingNotifs = await client.notification.count();
  if (existingNotifs === 0) {
    await client.notification.createMany({
      data: [
        {
          userId: patients[0].userId,
          channel: 'IN_APP',
          subject: 'Synthetic Appointment Reminder',
          bodyPreview: 'You have an upcoming synthetic cardiology follow-up scheduled.',
          status: 'SENT',
          sentAt: new Date()
        },
        {
          userId: patients[0].userId,
          channel: 'IN_APP',
          subject: 'Laboratory Result Published',
          bodyPreview: 'Synthetic Complete Blood Count result is available in your portal.',
          status: 'SENT',
          sentAt: new Date()
        }
      ]
    });
  }

  await client.invoice.upsert({
    where: { invoiceNumber: 'INV-SYN-0002' },
    update: {},
    create: {
      patientId: patients[0].id,
      invoiceNumber: 'INV-SYN-0002',
      status: InvoiceStatus.ISSUED,
      currency: 'INR',
      totalCents: 150000,
      issuedAt: new Date('2026-12-12T10:00:00.000Z'),
      items: {
        create: [
          {
            description: 'Synthetic Follow-up Consultation',
            quantity: 1,
            unitPriceCents: 150000,
            lineTotalCents: 150000
          }
        ]
      }
    }
  });

  return {
    departmentsCount: await client.department.count(),
    usersCount: await client.user.count(),
    providersCount: await client.provider.count(),
    patientsCount: await client.patient.count(),
    appointmentsCount: await client.appointment.count(),
    encountersCount: await client.encounter.count(),
    consentsCount: await client.consent.count(),
    invoicesCount: await client.invoice.count()
  };
}

if (require.main === module) {
  runSeed()
    .then((summary) => {
      console.log('Synthetic seed completed:', summary);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
