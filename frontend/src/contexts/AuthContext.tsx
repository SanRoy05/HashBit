import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, clearToken, setToken, getToken, UserPublic } from "@/src/services/api";
import { initLocale, setLocale, Locale } from "@/src/i18n";

type AuthState = {
  user: UserPublic | null;
  loading: boolean;
  bootstrapping: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name?: string, referralCode?: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (u: UserPublic | null) => void;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const u = await apiRequest<UserPublic>("/auth/me");
      setUser(u);
      // Sync server-side language preference into i18n
      if (u.language) await setLocale(u.language as Locale);
    } catch {
      setUser(null);
      await clearToken();
    }
  }, []);

  useEffect(() => {
    (async () => {
      await initLocale();
      const t = await getToken();
      if (t) await refresh();
      setBootstrapping(false);
    })();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    setLoading(true);
    try {
      const { access_token } = await apiRequest<{ access_token: string }>("/auth/login", {
        method: "POST", body: { email, password }, auth: false,
      });
      await setToken(access_token);
      await refresh();
    } finally { setLoading(false); }
  }, [refresh]);

  const register = useCallback(async (email: string, password: string, name?: string, referralCode?: string) => {
    setLoading(true);
    try {
      const body: any = { email, password };
      if (name) body.name = name;
      if (referralCode) body.referral_code = referralCode;
      const { access_token } = await apiRequest<{ access_token: string }>("/auth/register", {
        method: "POST", body, auth: false,
      });
      await setToken(access_token);
      await refresh();
    } finally { setLoading(false); }
  }, [refresh]);

  const logout = useCallback(async () => {
    await clearToken();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, bootstrapping, login, register, logout, refresh, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
