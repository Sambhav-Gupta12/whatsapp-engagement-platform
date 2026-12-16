export async function pollFair(
  polls: ReadonlyArray<() => Promise<boolean>>,
  offset: number,
  onError: () => void,
): Promise<{ handled: boolean; nextOffset: number }> {
  if (!polls.length) return { handled: false, nextOffset: 0 };
  for (let n = 0; n < polls.length; n++) {
    const index = (offset + n) % polls.length;
    try {
      if (await polls[index]!())
        return { handled: true, nextOffset: (index + 1) % polls.length };
    } catch {
      onError();
    }
  }
  return { handled: false, nextOffset: (offset + 1) % polls.length };
}
