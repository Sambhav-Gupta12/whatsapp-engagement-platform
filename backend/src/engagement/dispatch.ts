import type { WhatsAppClient } from '../whatsapp/client.ts';
import { sendFailureCode } from '../whatsapp/outcome.ts';
import { WhatsAppDispatchRejected } from '../whatsapp/client.ts';
import {
  requireDispatchIdentity,
  type ReservedIdentity,
} from '../whatsapp/dispatch-identity.ts';

export interface FollowUpJob {
  job_id: string;
  lease_token: string;
}
export type PreparedFollowUp =
  | {
      action: 'send';
      message_id: string;
      phone_e164: string;
      phone_number_id: string;
      template_name: string;
      template_language: string;
      components: unknown[];
    }
  | { action: 'skipped' | 'deferred' | 'already_reserved'; reason?: string };
export interface FollowUpQueue {
  claim(): Promise<FollowUpJob | null>;
  prepare(
    job: FollowUpJob,
    dailyLimit: number,
    cooldownHours: number,
    customerDailyCap: number,
  ): Promise<PreparedFollowUp>;
  finish(
    job: FollowUpJob,
    messageId: string,
    providerId: string | null,
    outcome: string | null,
  ): Promise<void>;
  fail(job: FollowUpJob, code: string): Promise<void>;
}

export async function dispatchFollowUpJob(
  queue: FollowUpQueue,
  client: WhatsAppClient,
  dailyLimit: number,
  cooldownHours: number,
  customerDailyCap = 3,
  mode?: 'mock' | 'live',
  reservedMode?: (messageId: string) => Promise<'mock' | 'live' | null>,
  currentPhoneNumberId?: string,
  currentBusinessAccountId?: string,
  reservedIdentity?: (messageId: string) => Promise<ReservedIdentity>,
) {
  const job = await queue.claim();
  if (!job) return false;
  let prepared: PreparedFollowUp;
  try {
    prepared = await queue.prepare(
      job,
      dailyLimit,
      cooldownHours,
      customerDailyCap,
    );
  } catch {
    await queue.fail(job, 'PREPARATION_FAILED');
    return true;
  }
  if (prepared.action !== 'send') return true;
  try {
    if (
      mode &&
      reservedMode &&
      (await reservedMode(prepared.message_id)) !== mode
    )
      throw new WhatsAppDispatchRejected('DISPATCH_MODE_MISMATCH');
    if (reservedIdentity)
      await requireDispatchIdentity(
        prepared.message_id,
        prepared.phone_number_id,
        currentPhoneNumberId ?? '',
        currentBusinessAccountId,
        reservedIdentity,
        true,
      );
    const providerId = await client.sendTemplate(
      prepared.phone_number_id,
      prepared.phone_e164.slice(1),
      prepared.template_name,
      prepared.template_language,
      prepared.components,
    );
    await queue.finish(job, prepared.message_id, providerId, null);
  } catch (error) {
    const outcome = sendFailureCode(error);
    await queue.finish(job, prepared.message_id, null, outcome);
  }
  return true;
}
