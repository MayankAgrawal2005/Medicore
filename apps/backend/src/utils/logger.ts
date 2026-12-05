export interface LogContext {
  requestId?: string;
  actorUserId?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  [key: string]: unknown;
}

export function logInfo(message: string, context: LogContext = {}): void {
  if (process.env.NODE_ENV === 'test') return;
  console.log(
    JSON.stringify({
      level: 'info',
      timestamp: new Date().toISOString(),
      message,
      ...context
    })
  );
}

export function logError(message: string, context: LogContext = {}): void {
  if (process.env.NODE_ENV === 'test') return;
  console.error(
    JSON.stringify({
      level: 'error',
      timestamp: new Date().toISOString(),
      message,
      ...context
    })
  );
}
