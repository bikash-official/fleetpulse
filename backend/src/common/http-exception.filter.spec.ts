import { BadRequestException, HttpException } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { HttpExceptionFilter } from './http-exception.filter.js';

describe('HttpExceptionFilter', () => {
  it('returns consistent JSON error envelope with x-request-id and sanitizes 500s', () => {
    const filter = new HttpExceptionFilter();
    const jsonMock = vi.fn();
    const statusMock = vi.fn().mockReturnValue({ json: jsonMock });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status: statusMock }),
        getRequest: () => ({
          method: 'GET',
          url: '/api/test',
          headers: { 'x-request-id': 'fp_req_123' },
        }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(new BadRequestException('Invalid ABN'), host);
    expect(statusMock).toHaveBeenCalledWith(400);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        requestId: 'fp_req_123',
        message: 'Invalid ABN',
      }),
    );

    filter.catch(new Error('secret db string'), host);
    expect(statusMock).toHaveBeenLastCalledWith(500);
    expect(jsonMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        statusCode: 500,
        message: 'We ran into a temporary server issue. Please try again in a moment.',
      }),
    );

    filter.catch(new HttpException('Forbidden', 403), host);
    expect(statusMock).toHaveBeenLastCalledWith(403);
  });
});
