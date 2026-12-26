import type {
  BootstrapErrorCategory,
} from '@/types/engine';
import { ApiRequestError, EMAIL_NOT_VERIFIED, ServerUnreachableError, describeApiError } from '@/lib/api-error';

export function classifyBootstrapError(error: unknown): BootstrapErrorCategory {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'offline';
  }

  if (error instanceof ServerUnreachableError) {
    return 'service-unavailable';
  }

  if (error instanceof ApiRequestError && describeApiError(error.payload, error.status) === EMAIL_NOT_VERIFIED) {
    return 'email-not-verified';
  }

  const message = String(error instanceof Error ? error.message : error).toLowerCase();

  if (message.includes('timeout') || message.includes('timed out')) {
    return 'timeout';
  }

  if (
    message.includes('unauthorized') ||
    message.includes('forbidden') ||
    message.includes('permission')
  ) {
    return 'unauthorized';
  }

  if (
    message.includes('failed to fetch') ||
    message.includes('network') ||
    message.includes('fetch') ||
    message.includes('unavailable') ||
    message.includes('503') ||
    message.includes('500')
  ) {
    return 'service-unavailable';
  }

  return 'unknown';
}
