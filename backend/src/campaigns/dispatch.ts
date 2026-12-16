import type { WhatsAppClient } from '../whatsapp/client.ts';
import { sendFailureCode } from '../whatsapp/outcome.ts';
import { WhatsAppDispatchRejected } from '../whatsapp/client.ts';
import type { CampaignRepository } from './repository.ts';

export async function dispatchCampaignJob(
  repository: CampaignRepository,
  client: WhatsAppClient,
  dailyLimit: number,
  cooldownHours: number,
  mode?: 'mock' | 'live',
  reservedMode?: (messageId: string) => Promise<'mock' | 'live' | null>,
) {
  const job = await repository.claim();
  if (!job) return false;
  let prepared;
  try {
    prepared = await repository.prepare(job, dailyLimit, cooldownHours);
  } catch {
    await repository.fail(job, 'PREPARATION_FAILED');
    return true;
  }
  if (prepared.action !== 'send') return true;
  let providerId: string;
  try {
    if (
      mode &&
      reservedMode &&
      (await reservedMode(prepared.message_id)) !== mode
    )
      throw new WhatsAppDispatchRejected('DISPATCH_MODE_MISMATCH');
    providerId = await client.sendTemplate(
      prepared.phone_number_id,
      prepared.phone_e164.slice(1),
      prepared.template_name,
      prepared.template_language,
      prepared.components,
    );
  } catch (error) {
    // A timeout, connection failure, or server response can occur after Meta accepted
    // the request. Keep that reservation and never automatically submit it again.
    const outcome = sendFailureCode(error);
    await repository.finish(job, prepared.message_id, null, outcome);
    return true;
  }
  await repository.finish(job, prepared.message_id, providerId, null);
  return true;
}
