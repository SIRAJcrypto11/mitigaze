"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setToken, getToken, type Role } from "./api";

export type ThemePref = "dark" | "light" | "system";
type Toast = { id: number; text: string; kind: "success" | "error" | "info" };

interface Ctx {
  theme: ThemePref; resolvedTheme: "dark" | "light"; setTheme: (t: ThemePref) => void;
  role: Role; userName: string | null; signedIn: boolean;
  demoLogin: (role: Exclude<Role, "public">, code?: string) => Promise<void>; applyToken: (t: string, role: Role) => Promise<void>; logout: () => void;
  online: boolean; toast: (text: string, kind?: Toast["kind"]) => void; toasts: Toast[];
}

const AppCtx = createContext<Ctx | null>(null);

function systemDark() { return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches; }

export function AppProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePref>("light");
  const [resolvedTheme, setResolved] = useState<"dark" | "light">("light");
  const [role, setRole] = useState<Role>("public");
  const [userName, setUserName] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((text: string, kind: Toast["kind"] = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  const apply = useCallback((pref: ThemePref) => {
    const r = pref === "system" ? (systemDark() ? "dark" : "light") : pref;
    document.documentElement.dataset.theme = r;
    setResolved(r);
  }, []);

  const setTheme = useCallback((t: ThemePref) => { localStorage.setItem("mg:theme", t); setThemeState(t); apply(t); }, [apply]);

  const loadMe = useCallback(async () => {
    if (!getToken()) { setRole("public"); setUserName(null); return; }
    try {
      const { data } = await api<{ role: Role; display_name: string | null }>("/api/v1/auth/me");
      setRole(data.role); setUserName(data.display_name);
    } catch { setToken(null); setRole("public"); setUserName(null); }
  }, []);

  useEffect(() => {
    const pref = (localStorage.getItem("mg:theme") as ThemePref) || "light";
    setThemeState(pref); apply(pref);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMq = () => { if ((localStorage.getItem("mg:theme") || "light") === "system") apply("system"); };
    mq.addEventListener("change", onMq);
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    loadMe();
    return () => { mq.removeEventListener("change", onMq); window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [apply, loadMe]);

  const applyToken = useCallback(async (t: string, r: Role) => { setToken(t); setRole(r); await loadMe(); }, [loadMe]);

  const demoLogin = useCallback(async (r: Exclude<Role, "public">, code?: string) => {
    const { data } = await api<{ access_token: string; role: Role }>("/api/v1/auth/demo-login", { method: "POST", json: { role: r, code } });
    await applyToken(data.access_token, data.role);
  }, [applyToken]);

  const logout = useCallback(() => { setToken(null); setRole("public"); setUserName(null); }, []);

  const value = useMemo<Ctx>(() => ({ theme, resolvedTheme, setTheme, role, userName, signedIn: role !== "public", demoLogin, applyToken, logout, online, toast, toasts }),
    [theme, resolvedTheme, setTheme, role, userName, demoLogin, applyToken, logout, online, toast, toasts]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}

export const RANK: Record<Role, number> = { public: 0, citizen: 1, volunteer: 2, official: 3, admin: 4, owner: 5 };
