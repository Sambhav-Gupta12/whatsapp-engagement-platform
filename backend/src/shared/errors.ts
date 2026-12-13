import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from './logger.ts';

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ReadonlyArray<{ field: string; message: string }>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: ReadonlyArray<{ field: string; message: string }>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const notFound: RequestHandler = (_request, _response, next) => {
  next(new HttpError(404, 'NOT_FOUND', 'Route not found'));
};

function normalizeError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;

  if (typeof error === 'object' && error !== null && 'type' in error) {
    switch (error.type) {
      case 'entity.parse.failed':
        return new HttpError(
          400,
          'INVALID_JSON',
          'Request body must be valid JSON',
        );
      case 'entity.too.large':
        return new HttpError(
          413,
          'PAYLOAD_TOO_LARGE',
          'Request body is too large',
        );
      case 'charset.unsupported':
      case 'encoding.unsupported':
        return new HttpError(
          415,
          'UNSUPPORTED_ENCODING',
          'Request body encoding is unsupported',
        );
      case 'request.aborted':
      case 'request.size.invalid':
        return new HttpError(
          400,
          'INVALID_BODY',
          'Request body could not be read',
        );
    }
  }

  return new HttpError(500, 'INTERNAL_ERROR', 'An unexpected error occurred');
}

export function createErrorHandler(log: Logger): ErrorRequestHandler {
  return (error: unknown, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    const { status, code, message, details } = normalizeError(error);
    const requestId = response.getHeader('X-Request-Id') as string;
    if (status >= 500) log('error', 'http.error', { requestId, status, code });

    response
      .status(status)
      .json({ error: { code, message, details, requestId } });
  };
}
