import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({
  options: null as null | { queryKey: unknown[]; enabled: boolean },
  data: { items: [] as Record<string, unknown>[], total: 0 as number },
}));
vi.mock("./auth", () => ({
  useAuth: () => ({ session: { access_token: "test" } }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: (options: typeof state.options) => {
    state.options = options;
    return {
      data: state.data,
      isSuccess: true,
      isPending: false,
      isError: false,
    };
  },
}));
import { EntitySelector } from "./entity-selector";
const id = "11111111-1111-4111-8111-111111111111";
const render = (kind: "customer" | "lead", value = "", customerId?: string) =>
  renderToStaticMarkup(
    <EntitySelector
      kind={kind}
      label="Record"
      value={value}
      onChange={vi.fn()}
      customerId={customerId}
    />,
  );

describe("entity selector states", () => {
  it("shows pagination and preserves a selected value outside the current page", () => {
    state.data = {
      items: Array.from({ length: 25 }, (_, index) => ({
        id: String(index),
        display_name: `Customer ${index}`,
      })),
      total: 50,
    };
    const html = render("customer", id);
    expect(html).toContain("Page 1");
    expect(html).toContain(`value="${id}"`);
    expect(html).toContain("Selected option is unavailable");
  });
  it("requires a customer before listing related leads", () => {
    state.data = { items: [], total: 0 as number };
    expect(render("lead")).toContain("Choose a customer first");
    expect(state.options?.enabled).toBe(false);
    render("lead", "", id);
    expect(state.options?.enabled).toBe(true);
    expect(state.options?.queryKey).toContain(id);
  });
});
