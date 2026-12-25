import express from 'express';
import type { Knex } from 'knex';
import {
  reportsExportQuerySchema,
  reportsSummaryQuerySchema,
} from '@skycinema/contracts';
import { requireAuth, requireRole } from '../auth/middleware';
import { requireCurrentCinemaAccess } from '../cinemas/cinema-permissions';
import type { ReportsRepository } from './reports.repository';
import { ReportsHttpError, createReportsService } from './reports.service';

export function createReportsRouter(
  repo: ReportsRepository,
  db: Knex,
): express.Router {
  const router = express.Router();
  const service = createReportsService(repo);

  router.use(
    requireAuth,
    requireRole('admin', 'manager'),
    requireCurrentCinemaAccess(db),
    (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    },
  );

  router.get('/filters', async (req, res, next) => {
    try {
      res.json({ data: await service.getFilters(req.auth!) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/summary', async (req, res, next) => {
    try {
      const parsed = reportsSummaryQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Tham số báo cáo không hợp lệ.',
            details: parsed.error.flatten(),
          },
          requestId: String(req.id),
        });
        return;
      }
      const data = await service.getSummary(req.auth!, parsed.data);
      res.json({ data });
    } catch (err) {
      if (err instanceof ReportsHttpError) {
        res.status(err.status).json({
          error: { code: err.code, message: err.message },
          requestId: String(req.id),
        });
        return;
      }
      next(err);
    }
  });

  router.get('/export.csv', async (req, res, next) => {
    try {
      const parsed = reportsExportQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Tham số xuất CSV không hợp lệ.',
            details: parsed.error.flatten(),
          },
          requestId: String(req.id),
        });
        return;
      }
      const csv = await service.exportCsv(req.auth!, parsed.data);
      const filename = `skycinema-report-${parsed.data.from}-${parsed.data.to}.csv`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"`,
      );
      res.send(csv);
    } catch (err) {
      if (err instanceof ReportsHttpError) {
        res.status(err.status).json({
          error: { code: err.code, message: err.message },
          requestId: String(req.id),
        });
        return;
      }
      next(err);
    }
  });

  return router;
}
