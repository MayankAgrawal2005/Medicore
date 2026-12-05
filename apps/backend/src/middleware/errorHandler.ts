import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';
import { logError } from '../utils/logger';
import { sendError } from '../utils/response';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const requestId = req.requestId || 'unknown';

  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.code, err.message, requestId, err.details);
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message
    }));
    sendError(res, 400, 'VALIDATION_ERROR', 'Input validation failed', requestId, details);
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(res, 400, 'INVALID_JSON', 'Malformed JSON request body', requestId);
    return;
  }

  // Never expose stack traces, SQL errors, or internal details
  logError('Unhandled server error', {
    requestId,
    method: req.method,
    path: req.path,
    errorName: err instanceof Error ? err.name : 'UnknownError'
  });

  sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred', requestId);
}
