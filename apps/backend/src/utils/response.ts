import { Response } from 'express';

export function sendSuccess<T>(res: Response, data: T, statusCode = 200): void {
  res.status(statusCode).json({
    success: true,
    data
  });
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  details?: unknown
): void {
  const payload: {
    success: false;
    error: { code: string; message: string; requestId: string; details?: unknown };
  } = {
    success: false,
    error: {
      code,
      message,
      requestId
    }
  };
  if (details !== undefined) {
    payload.error.details = details;
  }
  res.status(statusCode).json(payload);
}
