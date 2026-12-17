export function campaignEntityNames(
  rows: Array<{ id?: unknown; name?: unknown }> | undefined,
): Map<string, string> {
  return new Map(
    (rows ?? []).flatMap((row) =>
      typeof row.id === "string" &&
      typeof row.name === "string" &&
      row.name.trim()
        ? [[row.id, row.name.trim()] as const]
        : [],
    ),
  );
}

export function campaignEntityLabel(
  names: Map<string, string>,
  id: string,
  kind: "segment" | "template",
): string {
  return names.get(id) ?? `Unavailable ${kind}`;
}
