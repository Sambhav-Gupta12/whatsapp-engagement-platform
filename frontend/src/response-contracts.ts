import { z } from "zod";

const record = z.record(z.unknown());
const page = z
  .object({ items: z.array(record), total: z.number().int().nonnegative() })
  .passthrough();
const schemas: Array<[RegExp, z.ZodTypeAny]> = [
  [/^\/conversations\/[^/]+\/messages$/, page],
  [/^\/conversations\/[^/]+$/, record],
  [
    /^\/analytics\/overview$/,
    z
      .object({
        filters: record,
        outreach: record,
        engagement: record,
        crm: record,
        automation: record,
        followUps: record,
      })
      .passthrough(),
  ],
  [
    /^\/analytics\/trends$/,
    z.object({ buckets: z.array(record) }).passthrough(),
  ],
  [
    /^\/analytics\/campaigns$/,
    z.object({ items: z.array(record), total: z.number() }).passthrough(),
  ],
  [
    /^\/analytics\/campaigns\/[^/]+$/,
    z.object({ campaign: record }).passthrough(),
  ],
  [/^\/engagement\/customers\/[^/]+\/memories$/, z.array(record)],
  [/^\/engagement\/conversations\/[^/]+\/decisions$/, z.array(record)],
  [
    /^\/leads\/[^/]+\/evidence$/,
    z
      .object({
        activities: z.array(record),
        sources: z.array(record),
        decisions: z.array(record),
      })
      .passthrough(),
  ],
  [
    /^\/follow-ups\/[^/]+\/execution$/,
    z
      .object({ jobs: z.array(record), messages: z.array(record) })
      .passthrough(),
  ],
  [
    /^\/whatsapp\/templates\/stored$/,
    z.object({ templates: z.array(record) }).passthrough(),
  ],
];

export function parseResponse(path: string, value: unknown): unknown {
  const schema = schemas.find(([pattern]) => pattern.test(path))?.[1];
  if (!schema) return value;
  const result = schema.safeParse(value);
  if (!result.success)
    throw new Error(
      "Server returned invalid data. Please retry or contact an administrator.",
    );
  return result.data;
}
