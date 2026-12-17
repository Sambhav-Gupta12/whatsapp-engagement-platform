import { z } from "zod";
export const recipientPage = z
  .object({
    items: z.array(
      z
        .object({
          id: z.string().uuid(),
          customer_id: z.string().uuid(),
          status: z.string(),
          outcome_code: z.string().nullable(),
          created_at: z.string(),
          updated_at: z.string(),
          message: z
            .object({
              id: z.string().uuid(),
              status: z.string(),
              provider_message_id: z.string().nullable(),
            })
            .nullable(),
        })
        .passthrough(),
    ),
    total: z.number().int().nonnegative(),
  })
  .strict();
export function parseRecipientPage(value: unknown) {
  const parsed = recipientPage.safeParse(value);
  if (!parsed.success)
    throw new Error(
      "Campaign recipient data is malformed. Please retry or contact an administrator.",
    );
  return parsed.data;
}
