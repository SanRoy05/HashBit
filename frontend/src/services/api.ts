import { storage } from "@/src/utils/storage";

const BASE_URL = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;
const TOKEN_KEY = "cloudhash_token";

export async function getToken(): Promise<string | null> {
  return (await storage.secureGet<string>(TOKEN_KEY, "")) || null;
}
export async function setToken(token: string): Promise<void> {
  await storage.secureSet(TOKEN_KEY, token);
}
export async function clearToken(): Promise<void> {
  await storage.secureRemove(TOKEN_KEY);
}

type ReqOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  auth?: boolean;
};

export async function apiRequest<T = any>(path: string, opts: ReqOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true } = opts;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) {
    const t = await getToken();
    if (t) headers["Authorization"] = `Bearer ${t}`;
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = data?.detail || data?.message || `Request failed (${res.status})`;
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data as T;
}

export type UserPublic = {
  id: string;
  email: string;
  name?: string;
  btc_balance: number;
  hash_rate_ghs: number;
  permanent_bonus_ghs: number;
  active_contract?: string | null;
  contract_expires_at?: string | null;
  total_earned: number;
  referral_code: string;
  referred_by?: string | null;
  referrals_count: number;
  referral_earnings_btc: number;
  country: string;
  currency: string;
  language: string;
  created_at: string;
};

export type Contract = {
  id: string;
  name: string;
  tier: string;
  hash_rate_ghs: number;
  duration_days: number;
  price_usd: number;
  price_inr: number;
  daily_btc_roi: number;
  description: string;
};

export type Transaction = {
  id: string;
  type: string;
  amount_btc: number;
  description: string;
  created_at: string;
};

export type BtcPrice = { usd: number; change_24h: number; fetched_at: number };

export type LeaderboardEntry = {
  rank: number;
  name: string;
  country: string;
  total_earned: number;
  hash_rate_ghs: number;
};

export type PaymentStatus = { enabled: boolean; provider: string; key_id?: string | null };

export function priceForUser(c: Contract, user?: UserPublic | null) {
  const currency = user?.currency || "USD";
  const amount = currency === "INR" ? c.price_inr : c.price_usd;
  return { amount, currency };
}

export function formatCurrency(amount: number, currency: string): string {
  if (amount === 0) return "FREE";
  if (currency === "INR") {
    return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
  }
  return `$${amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}
