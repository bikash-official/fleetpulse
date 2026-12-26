import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/**
 * Normalizes all API errors into a predictable JSON envelope with request-ID tracing,
 * ensuring raw stack traces and internal engine details are never exposed to clients.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const rawBody =
      exception instanceof HttpException ? exception.getResponse() : null;
    const rawMsg =
      typeof rawBody === 'string'
        ? rawBody
        : typeof rawBody === 'object' && rawBody !== null && 'message' in rawBody
          ? (rawBody as { message: unknown }).message
          : null;

    const message =
      status >= 500
        ? 'We ran into a temporary server issue. Please try again in a moment.'
        : Array.isArray(rawMsg)
          ? rawMsg.join('; ')
          : typeof rawMsg === 'string'
            ? rawMsg
            : 'Request could not be completed.';

    const requestId =
      typeof request.headers['x-request-id'] === 'string'
        ? request.headers['x-request-id']
        : 'fp-unknown';

    if (status >= 500) {
      this.logger.error(
        `[${requestId}] ${request.method} ${request.url} -> ${status}: ${exception instanceof Error ? exception.message : String(exception)}`,
      );
    }

    response.status(status).json({
      statusCode: status,
      error: status >= 500 ? 'Internal Server Error' : 'Request Error',
      message,
      requestId,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
