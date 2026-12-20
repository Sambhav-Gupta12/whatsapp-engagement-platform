import type { ContextMessage } from './context.ts';

export const HISTORY_FETCH_LIMIT = 32;
export const HISTORY_MESSAGE_LIMIT = 10;
export const HISTORY_CHAR_BUDGET = 3600;
export const MEMORY_CHAR_BUDGET = 1000;

export function selectHistory(rows: ContextMessage[], latestId?: string) {
  const ordered = [...rows]
    .filter(
      (row) =>
        row.body.trim() &&
        (row.direction === 'inbound' ||
          (row.status !== 'failed' &&
            (row.submissionOutcome === 'accepted' ||
              (row.submissionOutcome == null &&
                ['sent', 'delivered', 'read'].includes(row.status ?? ''))))),
    )
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
  const unique = ordered.filter(
    (row, index) => ordered.findIndex((other) => other.id === row.id) === index,
  );
  const latest =
    unique.find((row) => row.id === latestId) ??
    [...unique].reverse().find((row) => row.direction === 'inbound');
  const selected: ContextMessage[] = [];
  let remaining = HISTORY_CHAR_BUDGET;
  if (latest) {
    const body = latest.body.slice(0, Math.min(1200, remaining));
    selected.push({ ...latest, body });
    remaining -= body.length;
  }
  for (const row of [...unique].reverse()) {
    if (selected.length >= HISTORY_MESSAGE_LIMIT || remaining <= 0) break;
    if (row.id === latest?.id) continue;
    const body = row.body.slice(0, Math.min(600, remaining));
    if (!body) continue;
    selected.push({ ...row, body });
    remaining -= body.length;
  }
  return selected.sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

export interface ReplyMemory {
  kind: string;
  value: string;
  subject?: string;
  polarity?: string;
  sourceMessageId?: string;
}

export function buildReplyContext(
  messages: ContextMessage[],
  latestId: string,
  memories: ReplyMemory[],
) {
  const latest = messages.find((row) => row.id === latestId);
  if (!latest) throw new Error('Latest inbound message missing from context');
  const history = selectHistory(messages, latestId).filter(
    (row) => row.id !== latestId,
  );
  let remaining = MEMORY_CHAR_BUDGET;
  const selectedMemory = memories.slice(0, 8).flatMap((item) => {
    const value = item.value.trim().slice(0, Math.min(200, remaining));
    if (!value) return [];
    remaining -= value.length;
    return [{ ...item, value }];
  });
  return {
    latestCustomerRequest: { ...latest, body: latest.body.slice(0, 1200) },
    recentConversation: history,
    customerMemory: selectedMemory,
    diagnostics: {
      historyCount: history.length,
      memoryCount: selectedMemory.length,
      historyCharacters: history.reduce((sum, row) => sum + row.body.length, 0),
      memoryCharacters: selectedMemory.reduce(
        (sum, item) => sum + item.value.length,
        0,
      ),
      truncated:
        latest.body.length > 1200 ||
        messages.some((row) => row.body.length > 600),
    },
  };
}
