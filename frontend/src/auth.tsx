import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { apiGet, type Staff } from "./api";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key) : null;
type Auth = {
  session: Session | null;
  staff: Staff | null;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};
const AuthContext = createContext<Auth | null>(null);
export function AuthProvider({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState<Staff | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    supabase?.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session);
    });
    const listener = supabase?.auth.onAuthStateChange((_event, next) => {
      setSession((previous) => {
        if (previous?.user.id !== next?.user.id) cache.clear();
        return next;
      });
      setStaff(null);
    });
    if (!supabase) setLoading(false);
    return () => {
      active = false;
      listener?.data.subscription.unsubscribe();
    };
  }, [cache]);
  useEffect(() => {
    if (!supabase) {
      setError("Public Supabase configuration is missing.");
      return;
    }
    if (!session) {
      setStaff(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    apiGet<{ staff: Staff }>("/auth/me", session.access_token)
      .then((data) => {
        if (active) setStaff(data.staff);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session]);
  const signIn = async (email: string, password: string) => {
    if (!supabase) throw new Error("Authentication is not configured.");
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
  };
  const signOut = async () => {
    cache.clear();
    setStaff(null);
    await supabase?.auth.signOut();
  };
  return (
    <AuthContext.Provider
      value={{ session, staff, loading, error, signIn, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider missing");
  return value;
}
