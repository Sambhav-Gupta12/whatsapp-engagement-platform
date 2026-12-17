import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./api";
import { useApi, type Page, type Row } from "./feature-core";

type Kind = "customer" | "staff" | "lead" | "segment";
type Option = { id: string; label: string; secondary?: string };

export function EntitySelector({
  kind,
  label,
  value,
  onChange,
  customerId,
  optional = false,
  popover = false,
}: {
  kind: Kind;
  label: string;
  value: string;
  onChange: (id: string) => void;
  customerId?: string;
  optional?: boolean;
  popover?: boolean;
}) {
  const token = useApi();
  const popupId = useId();
  const popupRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Option | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(input.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [input]);
  useEffect(() => {
    if (!value) setSelected(null);
  }, [value]);
  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (!popupRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);
  const enabled = kind !== "lead" || !!customerId;
  const query = useQuery({
    queryKey: ["entity-selector", kind, search, page, customerId],
    enabled,
    queryFn: async ({ signal }) => {
      if (kind === "segment") {
        const result = await apiGet<{ segments: Row[] }>(
          "/segments",
          token,
          undefined,
          signal,
        );
        const filtered = result.segments.filter((row) =>
          String(row.name).toLowerCase().includes(search.toLowerCase()),
        );
        return {
          items: filtered.slice((page - 1) * 25, page * 25),
          total: filtered.length,
        };
      }
      const path =
        kind === "customer"
          ? "/customers"
          : kind === "staff"
            ? "/staff"
            : "/leads";
      return apiGet<Page<Row>>(
        path,
        token,
        {
          page,
          pageSize: 25,
          ...(kind !== "lead" && search ? { search } : {}),
          ...(kind === "lead" ? { customerId: customerId! } : {}),
        },
        signal,
      );
    },
  });
  const options: Option[] = (query.data?.items ?? []).map((row) =>
    kind === "customer"
      ? {
          id: String(row.id),
          label: String(row.display_name),
          secondary: String(row.phone_e164 ?? ""),
        }
      : kind === "staff"
        ? {
            id: String(row.user_id),
            label: String(row.display_name),
            secondary: String(row.role),
          }
        : kind === "segment"
          ? {
              id: String(row.id),
              label: String(row.name),
              secondary: String(row.description ?? ""),
            }
          : {
              id: String(row.id),
              label: `${String(row.status)} lead · ${String(row.purchase_intent)} intent`,
              secondary: row.created_at
                ? new Date(String(row.created_at)).toLocaleDateString()
                : "",
            },
  );
  const current =
    options.find((option) => option.id === value) ??
    (selected?.id === value ? selected : null);
  if (popover) {
    const choose = (option: Option | null) => {
      setSelected(option);
      onChange(option?.id ?? "");
      setOpen(false);
    };
    return (
      <div
        className="field entity-selector entity-selector-popover"
        ref={popupRef}
      >
        <span id={`${popupId}-label`}>{label}</span>
        <button
          type="button"
          className="entity-selector-trigger"
          role="combobox"
          aria-labelledby={`${popupId}-label`}
          aria-expanded={open}
          aria-controls={`${popupId}-options`}
          aria-haspopup="listbox"
          disabled={!enabled}
          onClick={() => setOpen((previous) => !previous)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
          }}
        >
          <span>
            {value
              ? (current?.label ?? "Previous selection unavailable")
              : optional
                ? `All ${kind === "staff" ? "staff" : kind === "customer" ? "customers" : "options"}`
                : "Choose an option"}
          </span>
          <span aria-hidden="true">⌄</span>
        </button>
        {open && (
          <div
            className="entity-selector-menu"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setOpen(false);
                (
                  popupRef.current?.querySelector(
                    ".entity-selector-trigger",
                  ) as HTMLButtonElement
                )?.focus();
              }
            }}
          >
            {kind !== "lead" && (
              <input
                ref={searchRef}
                aria-label={`Search ${label}`}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={`Search ${label.toLowerCase()}`}
              />
            )}
            <div
              className="entity-selector-options"
              id={`${popupId}-options`}
              role="listbox"
              aria-label={label}
            >
              {optional && (
                <button
                  type="button"
                  role="option"
                  aria-selected={!value}
                  onClick={() => choose(null)}
                >
                  None / all
                </button>
              )}
              {query.isSuccess &&
                options.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="option"
                    aria-selected={value === option.id}
                    onClick={() => choose(option)}
                  >
                    {option.label}
                    {option.secondary ? ` · ${option.secondary}` : ""}
                  </button>
                ))}
            </div>
            {query.isPending && <small role="status">Loading options…</small>}
            {query.isError && (
              <small role="alert">
                Options unavailable.{" "}
                <button type="button" onClick={() => void query.refetch()}>
                  Retry
                </button>
              </small>
            )}
            {query.isSuccess && options.length === 0 && (
              <small>No matches found.</small>
            )}
            {query.isSuccess && query.data.total > 25 && (
              <div className="entity-selector-pages">
                <button
                  type="button"
                  className="button"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <span>Page {page}</span>
                <button
                  type="button"
                  className="button"
                  disabled={page * 25 >= query.data.total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="field entity-selector">
      <label htmlFor={`${label}-search`}>{label}</label>
      {kind !== "lead" && (
        <input
          id={`${label}-search`}
          aria-label={`Search ${label}`}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={`Search ${label.toLowerCase()}`}
        />
      )}
      <select
        aria-label={label}
        value={value}
        onChange={(event) => {
          const option = options.find((item) => item.id === event.target.value);
          setSelected(option ?? null);
          onChange(event.target.value);
        }}
        disabled={!enabled || query.isPending || query.isError}
      >
        <option value="">
          {!enabled
            ? "Choose a customer first"
            : optional
              ? "None / all"
              : "Choose an option"}
        </option>
        {value && !options.some((option) => option.id === value) && (
          <option value={value}>
            {current
              ? `${current.label}${current.secondary ? ` · ${current.secondary}` : ""}`
              : "Previous selection unavailable"}
          </option>
        )}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
            {option.secondary ? ` · ${option.secondary}` : ""}
          </option>
        ))}
      </select>
      {value && !current && query.isSuccess && (
        <small role="alert">
          Selected option is unavailable. Choose another option before saving.
        </small>
      )}
      {query.isPending && enabled && (
        <small role="status">Loading options…</small>
      )}
      {query.isError && (
        <small role="alert">
          Options unavailable.{" "}
          <button type="button" onClick={() => void query.refetch()}>
            Retry
          </button>
        </small>
      )}
      {query.isSuccess && options.length === 0 && (
        <small>No matches found.</small>
      )}
      {query.isSuccess && query.data.total > 25 && (
        <span className="pager">
          <button
            type="button"
            className="button"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          <span>Page {page}</span>
          <button
            type="button"
            className="button"
            disabled={page * 25 >= query.data.total}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </span>
      )}
    </div>
  );
}
