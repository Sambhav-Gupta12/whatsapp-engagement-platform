import { AsyncLocalStorage } from 'node:async_hooks';
import { AiProviderError } from './client.ts';

type Budget = { deadlineAt: number; signal: AbortSignal };
const budget = new AsyncLocalStorage<Budget>();

export function currentAiBudget(): Budget | undefined {
  return budget.getStore();
}

export function remainingAiMs(): number {
  const active = budget.getStore();
  return active ? Math.max(0, active.deadlineAt - Date.now()) : Infinity;
}

export async function runWithAiDeadline<T>(
  deadlineAt: number,
  operation: () => Promise<T>,
  externalSignal?: AbortSignal,
): Promise<T> {
  const parent = budget.getStore();
  const effectiveDeadline = Math.min(
    deadlineAt,
    parent?.deadlineAt ?? Infinity,
  );
  if (
    effectiveDeadline <= Date.now() ||
    parent?.signal.aborted ||
    externalSignal?.aborted
  )
    throw new AiProviderError('AI_TIMEOUT');
  const controller = new AbortController();
  const abort = () => controller.abort();
  parent?.signal.addEventListener('abort', abort, { once: true });
  externalSignal?.addEventListener('abort', abort, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await budget.run(
      { deadlineAt: effectiveDeadline, signal: controller.signal },
      () =>
        Promise.race([
          operation(),
          new Promise<never>((_, reject) => {
            const fail = () => reject(new AiProviderError('AI_TIMEOUT'));
            controller.signal.addEventListener('abort', fail, { once: true });
            timer = setTimeout(abort, effectiveDeadline - Date.now());
            timer.unref?.();
          }),
        ]),
    );
  } finally {
    if (timer) clearTimeout(timer);
    parent?.signal.removeEventListener('abort', abort);
    externalSignal?.removeEventListener('abort', abort);
    controller.abort();
  }
}
