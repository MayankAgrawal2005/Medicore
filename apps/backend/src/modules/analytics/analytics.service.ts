import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { getEnv } from '../../config/env';
import { getPrisma } from '../../config/prisma';
import { ServiceUnavailableError } from '../../utils/errors';

const utilizationResponseSchema = z.object({
  reporting_start: z.string().nullable().optional(),
  reporting_end: z.string().nullable().optional(),
  counting_statuses: z.array(z.string()),
  total_booked_minutes: z.number(),
  total_available_minutes: z.number(),
  overall_utilization_rate: z.number(),
  by_department: z.record(z.number()),
  by_provider: z.array(
    z.object({
      provider_id: z.string(),
      department: z.string(),
      booked_minutes: z.number(),
      available_minutes: z.number(),
      utilization_rate: z.number()
    })
  )
});

const waitTimesResponseSchema = z.object({
  valid_observation_count: z.number(),
  excluded_missing_or_invalid_count: z.number(),
  mean_minutes: z.number().nullable(),
  median_minutes: z.number().nullable(),
  min_minutes: z.number().nullable(),
  max_minutes: z.number().nullable(),
  by_department_mean: z.record(z.number())
});

const labTurnaroundResponseSchema = z.object({
  completed_order_count: z.number(),
  pending_order_count: z.number(),
  excluded_invalid_count: z.number(),
  mean_minutes: z.number().nullable(),
  median_minutes: z.number().nullable(),
  by_test_code_mean: z.record(z.number())
});

const populationResponseSchema = z.object({
  total_synthetic_patients: z.number(),
  age_groups: z.record(z.number()),
  gender_counts: z.record(z.number()),
  department_appointment_counts: z.record(z.number()),
  total_appointments: z.number()
});

export class AnalyticsProxyService {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  private async postToFastApi<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    requestId: string
  ): Promise<T> {
    const env = getEnv();
    if (!env.INTERNAL_SERVICE_TOKEN) {
      throw new ServiceUnavailableError('Analytics service internal authentication not configured');
    }

    const url = `${env.ANALYTICS_SERVICE_URL.replace(/\/$/, '')}${path}`;
    let lastError: unknown;

    // Bounded retry (1 retry on transient network/503 error) with 5s finite timeout
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-Service-Token': env.INTERNAL_SERVICE_TOKEN,
            'X-Request-Id': requestId
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(5000)
        });

        if (!res.ok) {
          if (res.status >= 500 && attempt === 0) continue;
          throw new ServiceUnavailableError(`Analytics service returned HTTP ${res.status}`);
        }

        const json = await res.json();
        const parsed = schema.safeParse(json);
        if (!parsed.success) {
          throw new ServiceUnavailableError('Analytics service returned invalid response shape');
        }
        return parsed.data;
      } catch (err) {
        lastError = err;
        if (err instanceof ServiceUnavailableError && attempt === 1) throw err;
      }
    }

    throw new ServiceUnavailableError(
      lastError instanceof Error ? 'Analytics service unavailable' : 'Analytics service failed'
    );
  }

  async getAppointmentUtilization(
    params: { from?: string; to?: string; departmentId?: string },
    requestId: string
  ) {
    const appts = await this.prisma.appointment.findMany({
      where: {
        ...(params.from || params.to
          ? {
              startAt: {
                ...(params.from ? { gte: new Date(params.from) } : {}),
                ...(params.to ? { lte: new Date(params.to) } : {})
              }
            }
          : {}),
        ...(params.departmentId ? { provider: { departmentId: params.departmentId } } : {})
      },
      select: {
        providerId: true,
        status: true,
        startAt: true,
        endAt: true
      }
    });

    const providers = await this.prisma.provider.findMany({
      where: params.departmentId ? { departmentId: params.departmentId } : undefined,
      select: {
        id: true,
        department: { select: { name: true } },
        availabilities: {
          where: { isActive: true },
          select: { startTime: true, endTime: true }
        }
      }
    });

    const capacities = providers.map((p) => {
      const weeklyMins = p.availabilities.reduce((acc, a) => {
        const [sh, sm] = a.startTime.split(':').map(Number);
        const [eh, em] = a.endTime.split(':').map(Number);
        return acc + Math.max(0, eh * 60 + em - (sh * 60 + sm));
      }, 0);
      return {
        provider_id: p.id,
        department: p.department.name,
        available_minutes: weeklyMins
      };
    });

    const minimizedRecords = appts.map((a) => ({
      provider_id: a.providerId,
      status: a.status,
      start_at: a.startAt.toISOString(),
      end_at: a.endAt.toISOString()
    }));

    return this.postToFastApi(
      '/api/v1/analytics/appointment-utilization',
      {
        records: minimizedRecords,
        capacities,
        reporting_start: params.from ?? null,
        reporting_end: params.to ?? null
      },
      utilizationResponseSchema,
      requestId
    );
  }

  async getWaitTimes(
    params: { from?: string; to?: string; departmentId?: string },
    requestId: string
  ) {
    const encounters = await this.prisma.encounter.findMany({
      where: {
        ...(params.from || params.to
          ? {
              startedAt: {
                ...(params.from ? { gte: new Date(params.from) } : {}),
                ...(params.to ? { lte: new Date(params.to) } : {})
              }
            }
          : {}),
        ...(params.departmentId ? { provider: { departmentId: params.departmentId } } : {})
      },
      select: {
        startedAt: true,
        provider: { select: { department: { select: { name: true } } } },
        appointment: { select: { updatedAt: true, status: true } }
      }
    });

    const records = encounters.map((e) => ({
      department: e.provider.department.name,
      checked_in_at: e.appointment?.updatedAt.toISOString() ?? null,
      encounter_started_at: e.startedAt.toISOString()
    }));

    return this.postToFastApi(
      '/api/v1/analytics/wait-times',
      { records },
      waitTimesResponseSchema,
      requestId
    );
  }

  async getLabTurnaround(params: { from?: string; to?: string }, requestId: string) {
    const orders = await this.prisma.labOrder.findMany({
      where:
        params.from || params.to
          ? {
              orderedAt: {
                ...(params.from ? { gte: new Date(params.from) } : {}),
                ...(params.to ? { lte: new Date(params.to) } : {})
              }
            }
          : undefined,
      select: {
        status: true,
        orderedAt: true,
        labTest: { select: { code: true } },
        results: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
          select: { publishedAt: true }
        }
      }
    });

    const records = orders.map((o) => ({
      test_code: o.labTest.code,
      status: o.status,
      ordered_at: o.orderedAt.toISOString(),
      published_at: o.results[0]?.publishedAt?.toISOString() ?? null
    }));

    return this.postToFastApi(
      '/api/v1/analytics/lab-turnaround',
      { records },
      labTurnaroundResponseSchema,
      requestId
    );
  }

  async getPopulationSummary(requestId: string) {
    const [patients, appointments] = await Promise.all([
      this.prisma.patient.findMany({
        select: { gender: true, dateOfBirth: true }
      }),
      this.prisma.appointment.findMany({
        select: { provider: { select: { department: { select: { name: true } } } } }
      })
    ]);

    return this.postToFastApi(
      '/api/v1/analytics/population-summary',
      {
        patients: patients.map((p) => ({
          gender: p.gender,
          date_of_birth: p.dateOfBirth.toISOString()
        })),
        appointments: appointments.map((a) => ({
          department: a.provider.department.name
        }))
      },
      populationResponseSchema,
      requestId
    );
  }
}

export const analyticsProxyService = new AnalyticsProxyService();
