import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { WhatsAppClient } from '../whatsapp/client.ts';
import { sendFailureCode } from '../whatsapp/outcome.ts';
import { WhatsAppDispatchRejected } from '../whatsapp/client.ts';
import {
  requireDispatchIdentity,
  type ReservedIdentity,
} from '../whatsapp/dispatch-identity.ts';

interface Job {
  job_id: string;
  lease_token: string;
}
type Prepared = {
  action: string;
  message_id?: string;
  phone_number_id?: string;
  phone_e164?: string;
  body?: string;
  reason?: string;
};

export class AutonomousReplyQueue {
  private readonly db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }

  private async rpc<T>(
    name: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    const result = await this.db.rpc(name, args);
    if (result.error)
      throw new Error(`Autonomous reply database operation failed: ${name}`);
    return result.data as T;
  }

  claim() {
    return this.rpc<Job | null>('claim_autonomous_reply_job', {
      p_lease_seconds: 60,
    });
  }
  prepare(job: Job, enabled: boolean, minuteCap = 5, hourCap = 30) {
    return this.rpc<Prepared>('prepare_autonomous_reply_job', {
      p_job_id: job.job_id,
      p_lease_token: job.lease_token,
      p_enabled: enabled,
      p_minute_cap: minuteCap,
      p_hour_cap: hourCap,
    });
  }
  finish(
    job: Job,
    messageId: string,
    providerId: string | null,
    outcome: string | null,
  ) {
    return this.rpc<void>('finish_autonomous_reply_job', {
      p_job_id: job.job_id,
      p_lease_token: job.lease_token,
      p_message_id: messageId,
      p_provider_id: providerId,
      p_outcome: outcome,
    });
  }
}

export function createAutonomousReplyQueue(url: string, key: string) {
  return new AutonomousReplyQueue(
    createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      db: { retry: false },
    }),
  );
}

export async function dispatchAutonomousReplyJob(
  queue: AutonomousReplyQueue,
  client: WhatsAppClient,
  enabled: boolean,
  mode?: 'mock' | 'live',
  reservedMode?: (messageId: string) => Promise<'mock' | 'live' | null>,
  minuteCap = 5,
  hourCap = 30,
  currentPhoneNumberId?: string,
  reservedIdentity?: (messageId: string) => Promise<ReservedIdentity>,
) {
  const job = await queue.claim();
  if (!job) return false;
  const prepared = await queue.prepare(job, enabled, minuteCap, hourCap);
  if (
    prepared.action !== 'send' ||
    !prepared.message_id ||
    !prepared.phone_number_id ||
    !prepared.phone_e164 ||
    !prepared.body
  )
    return true;
  let providerId: string | null = null;
  let outcome: string | null = null;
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
        undefined,
        reservedIdentity,
        false,
      );
    providerId = await client.sendText(
      prepared.phone_number_id,
      prepared.phone_e164.slice(1),
      prepared.body,
    );
  } catch (error) {
    outcome = sendFailureCode(error);
  }
  await queue.finish(job, prepared.message_id, providerId, outcome);
  return true;
}
