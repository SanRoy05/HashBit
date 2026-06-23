import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  watchAuth, subscribeUser, ensureDailyReset, loginUser, registerUser, logoutUser, User,
} from "@/src/services/firestore";
import { initLocale, setLocale, Locale } from "@/src/i18n";

type AuthState = {
  user: User | null;
  uid: string | null;
  loading: boolean;
  bootstrapping: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name?: string, referralCode?: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(true);

  useEffect(() => {
    (async () => {
      await initLocale();
    })();

    let userUnsub: (() => void) | null = null;
    const authUnsub = watchAuth(async (fb) => {
      if (userUnsub) { userUnsub(); userUnsub = null; }
      if (!fb) {
        setUid(null);
        setUser(null);
        setBootstrapping(false);
        return;
      }
      setUid(fb.uid);
      try { await ensureDailyReset(fb.uid); } catch {}
      userUnsub = subscribeUser(fb.uid, (u) => {
        setUser(u);
        if (u?.language) setLocale(u.language as Locale).catch(() => {});
        setBootstrapping(false);
      });
    });

    return () => { authUnsub(); if (userUnsub) userUnsub(); };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setLoading(true);
    try { await loginUser(email, password); }
    finally { setLoading(false); }
  }, []);

  const register = useCallback(async (email: string, password: string, name?: string, referralCode?: string) => {
    setLoading(true);
    try { await registerUser(email, password, name || "", referralCode); }
    finally { setLoading(false); }
  }, []);

  const logout = useCallback(async () => {
    await logoutUser();
    setUser(null);
    setUid(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, uid, loading, bootstrapping, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
