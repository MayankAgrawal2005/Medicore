import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env';
import { csrfProtection } from './middleware/csrf';
import { errorHandler } from './middleware/errorHandler';
import { apiRateLimiter } from './middleware/rateLimiters';
import { requestIdMiddleware } from './middleware/requestId';
import { analyticsRouter } from './modules/analytics/analytics.routes';
import { auditRouter } from './modules/audit/audit.routes';
import { appointmentsRouter } from './modules/appointments/appointments.routes';
import { waitlistRouter } from './modules/appointments/waitlist.routes';
import { authRouter } from './modules/auth/auth.routes';
import { billingRouter } from './modules/billing/billing.routes';
import { consentsRouter } from './modules/consents/consents.routes';
import { createSwaggerRouter } from './modules/docs/swagger.routes';
import { encountersRouter } from './modules/encounters/encounters.routes';
import { healthRouter } from './modules/health/health.routes';
import { integrationsRouter } from './modules/integrations/integrations.routes';
import { labsRouter } from './modules/labs/labs.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { careAssignmentsRouter } from './modules/organization/careAssignments.routes';
import { departmentsRouter } from './modules/organization/departments.routes';
import { providersRouter } from './modules/organization/providers.routes';
import { staffRouter } from './modules/organization/staff.routes';
import { patientsRouter } from './modules/patients/patients.routes';
import { prescriptionsRouter } from './modules/prescriptions/prescriptions.routes';
import { ForbiddenError, NotFoundError } from './utils/errors';

export function createApp() {
  const env = getEnv();
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(helmet());

  const allowedOrigins = new Set([env.FRONTEND_URL]);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new ForbiddenError('Origin not allowed by CORS', 'CORS_NOT_ALLOWED'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Request-Id']
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(apiRateLimiter);
  app.use(csrfProtection);

  const apiV1 = express.Router();
  apiV1.use('/', healthRouter);
  apiV1.use('/auth', authRouter);
  apiV1.use('/patients', patientsRouter);
  apiV1.use('/departments', departmentsRouter);
  apiV1.use('/staff', staffRouter);
  apiV1.use('/providers', providersRouter);
  apiV1.use('/care-assignments', careAssignmentsRouter);
  apiV1.use('/appointments', appointmentsRouter);
  apiV1.use('/waitlist', waitlistRouter);
  apiV1.use('/encounters', encountersRouter);
  apiV1.use('/prescriptions', prescriptionsRouter);
  apiV1.use('/', labsRouter);
  apiV1.use('/invoices', billingRouter);
  apiV1.use('/consents', consentsRouter);
  apiV1.use('/audit-logs', auditRouter);
  apiV1.use('/analytics', analyticsRouter);
  apiV1.use('/integrations', integrationsRouter);
  apiV1.use('/notifications', notificationsRouter);

  app.use('/api/v1', apiV1);
  app.use('/api/docs', createSwaggerRouter());

  app.use((_req, _res, next) => {
    next(new NotFoundError('Endpoint not found'));
  });

  app.use(errorHandler);

  return app;
}
