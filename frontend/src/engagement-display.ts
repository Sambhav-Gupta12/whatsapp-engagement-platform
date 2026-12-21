import type { Row } from "./feature-core";

export function engagementDisplay(latestInboundId: string | undefined, decisions: Row[] | undefined, advisorySourceId: string | null) {
  const current = latestInboundId ? decisions?.find((decision) => decision.source_message_id === latestInboundId) : undefined;
  return {
    current,
    advisoryCurrent: !!latestInboundId && advisorySourceId === latestInboundId,
    pending: !!latestInboundId && !current,
  };
}
