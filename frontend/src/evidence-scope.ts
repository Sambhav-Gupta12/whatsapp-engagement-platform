import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./api";
import { useAuth } from "./auth";

export type EvidenceScope = "mock" | "live";
export function defaultEvidenceScope(mode: string | undefined): EvidenceScope {
  return mode === "mock_demo" ? "mock" : "live";
}
export function useEvidenceScope() {
  const token = useAuth().session!.access_token;
  const mode = useQuery({
    queryKey: ["/config/messaging"],
    queryFn: ({ signal }) =>
      apiGet<{
        mode: "mock_demo" | "restricted_live_test" | "production_live";
      }>("/config/messaging", token, undefined, signal),
    staleTime: 60000,
  });
  const [choice, setChoice] = useState<EvidenceScope | null>(() => {
    const saved =
      typeof sessionStorage === "undefined"
        ? null
        : sessionStorage.getItem("evidenceScope");
    return saved === "mock" || saved === "live" ? saved : null;
  });
  const scope = choice ?? defaultEvidenceScope(mode.data?.mode);
  return {
    scope,
    ready: !!choice || !!mode.data,
    error: mode.error,
    setScope: (next: string) => {
      if (next === "mock" || next === "live") {
        if (typeof sessionStorage !== "undefined")
          sessionStorage.setItem("evidenceScope", next);
        setChoice(next);
      }
    },
  };
}
