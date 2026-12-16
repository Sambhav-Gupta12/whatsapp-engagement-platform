import { WhatsAppApiError, WhatsAppDispatchRejected } from './client.ts';

// Only a well-formed non-retryable client rejection proves non-acceptance.
export function sendFailureCode(error: unknown): string {
  if (error instanceof WhatsAppDispatchRejected) return error.code;
  if (
    error instanceof WhatsAppApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 429 &&
    error.providerCode !== undefined
  )
    return `PROVIDER_REJECTED_${error.providerCode}`;
  return 'UNCERTAIN';
}
