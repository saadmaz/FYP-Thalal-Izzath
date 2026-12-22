import type { FastifyError, FastifyInstance } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

/** An error with an HTTP status and a stable machine-readable code. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const notFound = (what: string) => new HttpError(404, 'NOT_FOUND', `${what} not found.`);

const REASON: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
};

export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((err: FastifyError | HttpError, request, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({
        error: REASON[err.statusCode] ?? 'Error',
        code: err.code,
        message: err.message,
      });
    }
    if (hasZodFastifySchemaValidationErrors(err)) {
      const detail = err.validation
        .map((v) => `${v.instancePath || err.validationContext || 'request'} ${v.message}`)
        .join('; ');
      return reply
        .status(400)
        .send({ error: 'Bad Request', code: 'VALIDATION', message: detail || err.message });
    }
    const status = err.statusCode ?? 500;
    if (status >= 500) request.log.error(err);
    return reply.status(status).send({
      error: REASON[status] ?? 'Internal Server Error',
      message: status >= 500 ? 'Something went wrong.' : err.message,
    });
  });
}
