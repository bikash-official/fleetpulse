import { BadRequestException } from '@nestjs/common';

export function assertNonEmptyString(
  value: unknown,
  field: string,
  maxLength = 500,
): string {
  if (typeof value !== 'string') {
    throw new BadRequestException(`${field} must be a non-empty string.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new BadRequestException(`${field} is required.`);
  }
  if (trimmed.length > maxLength) {
    throw new BadRequestException(`${field} must be at most ${maxLength} characters.`);
  }
  return trimmed;
}

export function assertOptionalString(
  value: unknown,
  field: string,
  maxLength = 1000,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') {
    throw new BadRequestException(`${field} must be a string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new BadRequestException(`${field} must be at most ${maxLength} characters.`);
  }
  return trimmed || null;
}

export function assertPositiveNumber(
  value: unknown,
  field: string,
  max?: number,
): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new BadRequestException(`${field} must be a positive number.`);
  }
  if (max !== undefined && num > max) {
    throw new BadRequestException(`${field} must be at most ${max}.`);
  }
  return num;
}

export function assertNonNegativeNumber(
  value: unknown,
  field: string,
  max?: number,
): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new BadRequestException(`${field} must be a non-negative number.`);
  }
  if (max !== undefined && num > max) {
    throw new BadRequestException(`${field} must be at most ${max}.`);
  }
  return num;
}

export function assertOptionalDate(value: unknown, field: string): Date | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' && typeof value !== 'number' && !(value instanceof Date)) {
    throw new BadRequestException(`${field} must be a valid ISO date.`);
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`${field} must be a valid ISO date.`);
  }
  return date;
}

export function assertEnumValue<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
  fallback?: T,
  caseMode: 'upper' | 'lower' = 'upper',
): T {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    throw new BadRequestException(`${field} is required.`);
  }
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new BadRequestException(`${field} must be one of: ${allowed.join(', ')}.`);
  }
  const raw = String(value).trim();
  const normalized = (caseMode === 'lower' ? raw.toLowerCase() : raw.toUpperCase()) as T;
  if (!allowed.includes(normalized)) {
    throw new BadRequestException(
      `${field} must be one of: ${allowed.join(', ')}.`,
    );
  }
  return normalized;
}

export function parsePagination(
  pageRaw?: string,
  pageSizeRaw?: string,
  defaultSize = 25,
  maxSize = 200,
): { page: number; pageSize: number; skip: number } {
  const page = Math.max(1, Number.parseInt(pageRaw ?? '1', 10) || 1);
  const pageSize = Math.min(
    maxSize,
    Math.max(1, Number.parseInt(pageSizeRaw ?? String(defaultSize), 10) || defaultSize),
  );
  return { page, pageSize, skip: (page - 1) * pageSize };
}
