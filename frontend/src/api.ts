import { z } from "zod";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
const errorSchema = z
  .object({
    error: z
      .object({ code: z.string().optional(), message: z.string().optional() })
      .optional(),
  })
  .passthrough();
const base = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:3000"
).replace(/\/$/, "");
export async function apiGet<T>(
  path: string,
  token: string,
  params?: Record<string, string | number>,
  signal?: AbortSignal,
): Promise<T> {
  const url = new URL(`/api/v1${path}`, base);
  Object.entries(params || {}).forEach(([key, value]) =>
    url.searchParams.set(key, String(value)),
  );
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (!response.ok) {
    const body = errorSchema.safeParse(await response.json().catch(() => ({})));
    throw new ApiError(
      response.status,
      body.success
        ? body.data.error?.message || `Request failed (${response.status})`
        : `Request failed (${response.status})`,
      body.success ? body.data.error?.code : undefined,
    );
  }
  return response.json() as Promise<T>;
}
export type Staff = {
  userId: string;
  displayName: string;
  role: "admin" | "agent";
};
export type Overview = {
  filters: { start: string; end: string; timezone: string; scope: string };
  outreach: {
    uniqueTargetedCustomers: number;
    reservedMessages: number;
    acceptedMessages: number;
    deliveredMessages: number;
    uncertainMessages: number;
  };
  engagement: {
    uniqueRespondingCustomers: number;
    campaignResponseRate: number | null;
  };
  crm: {
    newLeads: number;
    convertedTransitions: number;
    currentActiveLeads: number;
    currentStatusDistribution: Record<string, number>;
    cohortConversionRate: number | null;
  };
  automation: {
    acceptedAutonomousReplies: number;
    autonomousReservations: number;
    humanReplies: number;
    handoffs: number;
    handlingRate: number | null;
  };
  followUps: { overdueCurrent: number; scheduledCurrent: number };
};
export type Trends = {
  buckets: Array<{
    date: string;
    acceptedCampaignMessages: number | null;
    uniqueRespondingCustomers: number | null;
  }>;
};
export type Campaigns = {
  items: Array<{
    id: string;
    name: string;
    status: string;
    accepted: number;
    response_rate: number | null;
  }>;
  total: number;
};
