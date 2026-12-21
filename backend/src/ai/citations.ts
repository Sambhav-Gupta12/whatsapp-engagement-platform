// Only this exact bracketed article ID form is removable. All other text remains
// available to the normal grounding checks or is rejected as an internal marker.
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const inlineCitation = new RegExp(`\\[(${uuid})\\]`, 'gi');
const exposedUuid = new RegExp(uuid, 'i');
const malformedMarker = /\[(?:[0-9a-f-]{20,}|\s*(?:ref(?:erence)?|citation|article|source)\b[^\]]*)\]/i;

export function normalizeReplyCitations(
  text: string,
  citedIds: readonly string[],
  eligibleIds: ReadonlySet<string>,
):
  | { text: string }
  | { code: 'INVALID_CITATION' | 'EMPTY_REPLY'; path: 'text' } {
  let invalid = false;
  const cited = new Set(citedIds);
  const withoutMarkers = text.replace(inlineCitation, (marker, id: string) => {
    if (!eligibleIds.has(id) || !cited.has(id)) {
      invalid = true;
      return marker;
    }
    return '';
  });
  if (
    invalid ||
    exposedUuid.test(withoutMarkers) ||
    malformedMarker.test(withoutMarkers)
  )
    return { code: 'INVALID_CITATION', path: 'text' };
  const normalized = withoutMarkers
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,;!?])/g, '$1')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(normalized))
    return { code: 'EMPTY_REPLY', path: 'text' };
  return { text: normalized };
}
