import { apiRequest } from "./api";
import type { Row } from "./feature-core";

export const processEngagementDecision = (id: string, token: string) =>
  apiRequest<Row>("POST", `/engagement/conversations/${id}/process`, token, {});

export const refreshEngagementMemory = (id: string, token: string) =>
  apiRequest<{ stored: number }>(
    "POST",
    `/engagement/conversations/${id}/memory/refresh`,
    token,
    {},
  );

export function EngagementDecisionControls({
  processing,
  refreshing,
  processingError,
  onProcess,
  onRefresh,
}: {
  processing: boolean;
  refreshing: boolean;
  processingError?: string;
  onProcess: () => void;
  onRefresh: () => void;
}) {
  return (
    <>
      <div className="head-actions">
        <button className="button" disabled={processing} onClick={onProcess}>
          Engagement decision
        </button>
        <button className="button" disabled={refreshing} onClick={onRefresh}>
          Refresh decisions
        </button>
      </div>
      {processing && <p>Processing engagement decision…</p>}
      {processingError && <p className="alert" role="alert">{processingError}</p>}
    </>
  );
}

export function MemoryRefreshControl({
  pending,
  error,
  stored,
  onRefresh,
}: {
  pending: boolean;
  error?: string;
  stored?: number;
  onRefresh: () => void;
}) {
  return (
    <>
      <button className="button" disabled={pending} onClick={onRefresh}>
        Refresh memory
      </button>
      {pending && <p>Refreshing memory…</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      {stored !== undefined && <p>Memory items stored: {stored}</p>}
    </>
  );
}
