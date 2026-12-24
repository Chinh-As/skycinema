import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { AppError } from './errors';

export interface RequestSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export function validateRequest(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        const parsed = schemas.params.safeParse(req.params);
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Tham số đường dẫn không hợp lệ',
              parsed.error.flatten(),
            ),
          );
          return;
        }
        req.params = parsed.data as typeof req.params;
      }
      if (schemas.query) {
        const parsed = schemas.query.safeParse(req.query);
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Tham số truy vấn không hợp lệ',
              parsed.error.flatten(),
            ),
          );
          return;
        }
        Object.defineProperty(req, 'query', {
          value: parsed.data,
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
      if (schemas.body) {
        const parsed = schemas.body.safeParse(req.body);
        if (!parsed.success) {
          next(
            new AppError(
              400,
              'VALIDATION_ERROR',
              'Dữ liệu yêu cầu không hợp lệ',
              parsed.error.flatten(),
            ),
          );
          return;
        }
        req.body = parsed.data;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
