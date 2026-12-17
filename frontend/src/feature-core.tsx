import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type KeyboardEvent,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { apiGet, apiRequest, ApiError } from "./api";
import { useAuth } from "./auth";

export type Row = Record<string, unknown>;
export type Page<T = Row> = {
  items: T[];
  total: number;
  page?: number;
  pageSize?: number;
};
export const value = (row: Row | null | undefined, key: string) => row?.[key];
export const string = (v: unknown) => (v == null ? "—" : String(v));
export const date = (v: unknown) =>
  v
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }).format(new Date(String(v)))
    : "—";
export const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function useApi() {
  return useAuth().session!.access_token;
}
export function useList<T = Row>(
  path: string,
  params: Record<string, string | number>,
  enabled = true,
  pollingMs?: number,
) {
  const token = useApi();
  return useQuery({
    queryKey: [path, params],
    queryFn: ({ signal }) => apiGet<Page<T>>(path, token, params, signal),
    enabled,
    refetchInterval: pollingMs && enabled ? pollingMs : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
}
export function useRecord<T = Row>(
  path: string,
  enabled = true,
  params?: Record<string, string | number>,
  pollingMs?: number,
) {
  const token = useApi();
  return useQuery({
    queryKey: [path, params],
    queryFn: ({ signal }) => apiGet<T>(path, token, params, signal),
    enabled,
    refetchInterval: pollingMs && enabled ? pollingMs : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
}
export function useAction(invalidate: string[] = []) {
  const token = useApi();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (request: {
      method: "POST" | "PUT" | "PATCH" | "DELETE";
      path: string;
      body?: unknown;
      idempotencyKey?: string;
      contentType?: string;
      params?: Record<string, string | number>;
    }) =>
      apiRequest<Row>(
        request.method,
        request.path,
        token,
        request.body,
        request,
      ),
    retry: false,
    onSettled: (_data, error) => {
      for (const path of invalidate)
        void cache.invalidateQueries({ queryKey: [path] });
      if (error instanceof ApiError && error.status === 409)
        for (const path of invalidate)
          void cache.refetchQueries({ queryKey: [path], type: "active" });
    },
  });
}
export function Notice({ action }: { action: ReturnType<typeof useAction> }) {
  return (
    <div aria-live="polite">
      {action.isError && (
        <p className="alert" role="alert">
          {action.error instanceof ApiError && action.error.code
            ? `${action.error.code}: `
            : ""}
          {action.error.message}
        </p>
      )}
      {action.isSuccess && <p className="success-note">Saved successfully.</p>}
    </div>
  );
}
export function State({
  query,
  children,
  empty = "No records found.",
}: {
  query: {
    isPending: boolean;
    isError: boolean;
    error: Error | null;
    refetch: () => unknown;
  };
  children: ReactNode;
  empty?: string;
}) {
  if (query.isPending)
    return <div className="panel skeleton" aria-label="Loading" />;
  if (query.isError)
    return (
      <div className="panel" role="alert">
        <p>{query.error?.message || "Unable to load records."}</p>
        <button className="button" onClick={() => query.refetch()}>
          Try again
        </button>
      </div>
    );
  return <>{children || <p>{empty}</p>}</>;
}
export function Heading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-head feature-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="head-actions">{action}</div>
    </div>
  );
}
export function Badge({ children }: { children: ReactNode }) {
  return (
    <span
      className={`status-pill ${String(children)
        .toLowerCase()
        .replace(/[^a-z]/g, "")}`}
    >
      {children}
    </span>
  );
}
export function Pager({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="pager">
      <span>
        {total} records · Page {page} of{" "}
        {Math.max(1, Math.ceil(total / pageSize))}
      </span>
      <button
        className="button"
        disabled={page === 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </button>
      <button
        className="button"
        disabled={page * pageSize >= total}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </div>
  );
}
export function Search({
  value,
  onChange,
  label = "Search",
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  const [input, setInput] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => onChange(input), 350);
    return () => clearTimeout(timer);
  }, [input, onChange]);
  return (
    <label className="field">
      {label}
      <input
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={label}
      />
    </label>
  );
}
export function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  min,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  min?: string;
}) {
  return (
    <label className="field">
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        min={min}
      />
    </label>
  );
}
export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<[string, string]>;
}) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Confirm({
  label,
  onConfirm,
  disabled = false,
}: {
  label: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) {
      cancel.current?.focus();
      return () => trigger.current?.focus();
    }
  }, [open]);
  const onDialogKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
    }
    if (event.key === "Tab") {
      if (event.shiftKey && document.activeElement === cancel.current) {
        event.preventDefault();
        confirm.current?.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === confirm.current
      ) {
        event.preventDefault();
        cancel.current?.focus();
      }
    }
  };
  return (
    <>
      <button
        ref={trigger}
        className="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open && (
        <div className="dialog-backdrop">
          <div
            className="panel dialog"
            role="alertdialog"
            aria-modal="true"
            aria-label={`Confirm ${label}`}
            onKeyDown={onDialogKey}
          >
            <h2>Confirm {label.toLowerCase()}</h2>
            <p>This action changes the current record.</p>
            <div className="head-actions">
              <button
                ref={cancel}
                className="button"
                onClick={() => setOpen(false)}
              >
                Keep record
              </button>
              <button
                ref={confirm}
                className="button primary"
                onClick={() => {
                  onConfirm();
                  setOpen(false);
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
export function Linked({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to}>{children}</Link>;
}
