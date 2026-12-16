const reasons = new Set([
  'CUSTOMER_NOT_FOUND',
  'CUSTOMER_INELIGIBLE',
  'CONSENT_REQUIRED',
  'CONVERSATION_MISMATCH',
  'PURPOSE_UNVERIFIED',
  'HUMAN_TAKEOVER',
  'HUMAN_OWNER_REQUIRED',
  'MARKETING_RESTRICTED',
  'UNRESOLVED_COMPLAINT',
  'TEMPLATE_INELIGIBLE',
  'TEMPLATE_NOT_APPROVED',
  'SERVICE_WINDOW_CLOSED',
  'CONTACT_HOURS',
  'COOLDOWN',
  'CUSTOMER_FREQUENCY_CAP',
  'PROACTIVE_DAILY_CAP',
  'OPERATIONAL_DAILY_CAP',
  'MODE_CUSTOMER_MISMATCH',
  'CUSTOMER_INACTIVE',
  'ASSIGNMENT_REQUIRED',
  'CONVERSATION_CLOSED',
  'PHONE_NUMBER_MISMATCH',
]);

export function policyReasonDetails(message: string | undefined) {
  const reason = message?.trim().toUpperCase();
  return reason && reasons.has(reason)
    ? [{ field: 'policy', message: reason }]
    : undefined;
}
