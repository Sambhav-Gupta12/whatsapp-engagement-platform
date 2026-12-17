import { WhatsAppDispatchRejected } from './client.ts';

export type ReservedIdentity = {
  phoneNumberId: string | null;
  businessAccountId: string | null;
} | null;

export async function requireDispatchIdentity(
  messageId: string,
  preparedPhoneNumberId: string,
  currentPhoneNumberId: string,
  currentBusinessAccountId: string | undefined,
  lookup: (messageId: string) => Promise<ReservedIdentity>,
  requiresTemplate: boolean,
) {
  const stored = await lookup(messageId);
  if (
    !currentPhoneNumberId ||
    !stored ||
    preparedPhoneNumberId !== currentPhoneNumberId ||
    stored.phoneNumberId !== currentPhoneNumberId ||
    (requiresTemplate &&
      currentBusinessAccountId !== undefined &&
      stored.businessAccountId !== currentBusinessAccountId)
  ) {
    throw new WhatsAppDispatchRejected('DISPATCH_ACCOUNT_MISMATCH');
  }
}
