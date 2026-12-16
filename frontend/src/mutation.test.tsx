import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiError } from "./api";

const state = vi.hoisted(() => ({
  options: null as null | {
    onSettled: (data: unknown, error: Error | null) => void;
    retry: boolean;
  },
  invalidate: vi.fn(),
  refetch: vi.fn(),
}));
vi.mock("./auth", () => ({
  useAuth: () => ({ session: { access_token: "test" } }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    invalidateQueries: state.invalidate,
    refetchQueries: state.refetch,
  }),
  useMutation: (options: typeof state.options) => {
    state.options = options;
    return { isPending: false };
  },
}));
import { useAction } from "./feature-core";

function Probe() {
  useAction(["/leads/123", "/leads"]);
  return <span>ready</span>;
}

describe("mutation recovery", () => {
  it("never retries a mutation automatically and refetches stale records after a version conflict", () => {
    renderToStaticMarkup(<Probe />);
    expect(state.options?.retry).toBe(false);
    state.options?.onSettled(
      undefined,
      new ApiError(409, "Stale version", "STATE_CONFLICT"),
    );
    expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ["/leads/123"] });
    expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ["/leads"] });
    expect(state.refetch).toHaveBeenCalledWith({
      queryKey: ["/leads/123"],
      type: "active",
    });
  });
});
