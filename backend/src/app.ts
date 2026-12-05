// First: sets the wording of built-in validation messages before any rule runs.
import './lib/zod-messages';
import express, { Router } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { asyncHandler } from './lib/http';
import { notFound } from './lib/errors';
import { errorHandler } from './middleware/error';
import { authenticate, requirePasswordChanged } from './middleware/auth';
import { apiLimiter, HEAVY_PATHS, heavyLimiter } from './middleware/rate-limit';
import { authRoutes } from './modules/auth/auth.routes';
import { userRoutes } from './modules/users/users.routes';
import { departmentRoutes } from './modules/departments/departments.routes';
import { roleRoutes } from './modules/roles/roles.routes';
import { auditRoutes } from './modules/audit/audit.routes';
import { requestRoutes } from './modules/requests/requests.routes';
import { customerRoutes, productRoutes } from './modules/masters/masters.routes';
import { sampleRoutes } from './modules/samples/samples.routes';
import { calibrationRoutes, equipmentRoutes, maintenanceRoutes } from './modules/equipment/equipment.routes';
import { testJobRoutes } from './modules/testjobs/jobs.routes';
import { reportRoutes } from './modules/reports/reports.routes';
import { analyticsRoutes, dashboardRoutes } from './modules/analytics/analytics.routes';
import { myWorkRoutes, searchRoutes } from './modules/workspace/workspace.routes';
import { settingsRoutes } from './modules/settings/settings.routes';
import { serveFrontend } from './lib/static-site';
import { notificationRoutes } from './modules/notifications/notifications.routes';
import { issuedReportRoutes } from './modules/reports/issued.routes';
import { testStandardRoutes, testTemplateRoutes } from './modules/testmaster/testmaster.routes';
import { openapi } from './docs/openapi';

export const app = express();
app.set('trust proxy', env.TRUST_PROXY);
app.disable('x-powered-by');

if (env.NODE_ENV !== 'production') app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));

// Over plain HTTP the browser must not be told to switch the page's files to HTTPS.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      upgradeInsecureRequests: env.COOKIE_SECURE ? [] : null,
      // The file viewer shows checked PDFs and photos from blob: addresses made by the app itself.
      frameSrc: ["'self'", 'blob:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
    },
  },
}));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.get('/api/health', asyncHandler(async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: 'ok' });
}));

const api = Router();
api.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
api.use('/auth', authRoutes);
// Everything below needs a valid session and a non-temporary password.
api.use(authenticate, requirePasswordChanged, apiLimiter);
api.use(HEAVY_PATHS, heavyLimiter);
api.use('/notifications', notificationRoutes);
api.use('/dashboard', dashboardRoutes);
api.use('/search', searchRoutes);
api.use('/my-work', myWorkRoutes);
api.use('/settings', settingsRoutes);
api.use('/analytics', analyticsRoutes);
api.use('/users', userRoutes);
api.use('/departments', departmentRoutes);
api.use('/roles', roleRoutes);
api.use('/audit-logs', auditRoutes);
api.use('/test-requests', requestRoutes);
api.use('/customers', customerRoutes);
api.use('/products', productRoutes);
api.use('/samples', sampleRoutes);
api.use('/equipment', equipmentRoutes);
api.use('/calibrations', calibrationRoutes);
api.use('/maintenance', maintenanceRoutes);
api.use('/test-jobs', testJobRoutes);
api.use('/reports', reportRoutes);
api.use('/issued-reports', issuedReportRoutes);
api.use('/test-standards', testStandardRoutes);
api.use('/test-templates', testTemplateRoutes);
app.use('/api/v1', api);

if (env.SERVE_FRONTEND_DIR) serveFrontend(app, env.SERVE_FRONTEND_DIR);

app.use((_req, _res, next) => next(notFound('Endpoint')));
app.use(errorHandler);
