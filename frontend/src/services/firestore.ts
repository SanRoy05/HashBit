// Firestore data layer for HashBit
import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc, query, orderBy, limit, where,
  onSnapshot, runTransaction, Timestamp, addDoc, type Unsubscribe,
} from "firebase/firestore";
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged,
  type User as FBUser,
} from "firebase/auth";
import { auth, db } from "./firebase";

// -------- Types --------
export type User = {
  uid: string;
  email: string;
  name: string;
  btc_balance: number;
  total_earned: number;
  purchased_ghs: number;             // sum of active contract hash rates
  permanent_bonus_ghs: number;       // from referrals
  daily_login_ghs: number;           // 0 or 1.2..8.0, reset at 3 AM UTC
  ad_reward_ghs: number;             // 0..8, reset at 3 AM UTC
  ad_count_today: number;            // 0..8
  login_streak: number;              // 0..7
  last_login_claim_day: string;      // "YYYY-MM-DD" reset-day key
  last_daily_reset_day: string;
  last_accrual_at: number;           // ms timestamp
  active_contracts: ActiveContract[];
  referral_code: string;
  referred_by: string | null;
  referrals_count: number;
  referral_earnings_btc: number;
  country: string;
  currency: string;
  language: string;
  created_at: number;
};

export type ActiveContract = {
  id: string;
  hash_rate_ghs: number;
  started_at: number;
  expires_at: number;
};

export type Transaction = {
  id: string;
  type: "reward" | "contract_purchase" | "withdraw" | "referral_signup" | "referral_boost" | "daily_login" | "ad_reward";
  amount_btc: number;
  description: string;
  created_at: number;
  amount_sats?: number;
  fee_sats?: number;
  ln_invoice?: string;
  status?: string;
};

export type LeaderboardEntry = {
  uid: string;
  name: string;
  country: string;
  total_earned: number;
  hash_rate_ghs: number;
};

// -------- Constants --------
export const LOGIN_REWARDS = [1.2, 2.3, 3.4, 4.5, 5.6, 6.7, 8.0]; // Day 1..7
export const MAX_AD_SLOTS = 30;
// Reward tiers: 1-10 → 0.2, 11-20 → 0.25, 21-30 → 0.35  (total max = 8.0 GH/s)
export function getAdRewardForSlot(slotNumber: number): number {
  if (slotNumber >= 1 && slotNumber <= 10) return 0.2;
  if (slotNumber >= 11 && slotNumber <= 20) return 0.25;
  if (slotNumber >= 21 && slotNumber <= 30) return 0.35;
  return 0;
}
// Back-compat alias for old callers
export const MAX_AD_GHS = 8;
export const AD_PER_CLAIM_GHS = 0.2; // legacy display fallback

export const CONTRACTS_CATALOG = [
  { id: "starter", name: "Starter Rig", tier: "Basic", hash_rate_ghs: 50.0, duration_days: 30, price_usd: 0.0, price_inr: 0.0, description: "Free trial rig. 50 GH/s for 30 days." },
  { id: "pro", name: "Pro Miner S19", tier: "Pro", hash_rate_ghs: 500.0, duration_days: 90, price_usd: 49.0, price_inr: 3999.0, description: "Industrial-grade 500 GH/s for 90 days." },
  { id: "elite", name: "Elite Farm", tier: "Elite", hash_rate_ghs: 2500.0, duration_days: 180, price_usd: 199.0, price_inr: 15999.0, description: "Full data-center 2.5 TH/s for 6 months." },
  { id: "titan", name: "Titan Whale", tier: "Titan", hash_rate_ghs: 10000.0, duration_days: 365, price_usd: 799.0, price_inr: 64999.0, description: "10 TH/s for one year." },
];

// -------- Time helpers (3 AM UTC reset boundary) --------
export function getResetDayKey(d: Date = new Date()): string {
  const shifted = new Date(d.getTime() - 3 * 60 * 60 * 1000); // subtract 3h
  return shifted.toISOString().slice(0, 10);
}

export function getNextResetTime(d: Date = new Date()): Date {
  const next = new Date(d);
  next.setUTCHours(3, 0, 0, 0);
  if (next <= d) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

function yesterdayKey(today: string): string {
  const d = new Date(today + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// -------- Earnings model --------
export const EARN_PER_GH_PER_24H = 0.000001; // 1e-6 BTC per GH per 24h, i.e. totalGH * 1e-6 BTC/day
export function totalGhs(u: Pick<User, "purchased_ghs" | "permanent_bonus_ghs" | "daily_login_ghs" | "ad_reward_ghs">): number {
  return (u.purchased_ghs || 0) + (u.permanent_bonus_ghs || 0) + (u.daily_login_ghs || 0) + (u.ad_reward_ghs || 0);
}
export function btcPerSecond(totalGhsValue: number): number {
  return (totalGhsValue * EARN_PER_GH_PER_24H) / 86400;
}

// -------- Helpers --------
function genReferralCode(uid: string): string {
  return uid.replace(/[^A-Z0-9]/gi, "").slice(0, 8).toUpperCase().padEnd(8, "X");
}

function expiredContractsRemoved(contracts: ActiveContract[]): { kept: ActiveContract[]; removed_ghs: number } {
  const now = Date.now();
  const kept: ActiveContract[] = [];
  let removed = 0;
  for (const c of contracts || []) {
    if (c.expires_at > now) kept.push(c);
    else removed += c.hash_rate_ghs;
  }
  return { kept, removed_ghs: removed };
}

// -------- Auth --------
export async function registerUser(email: string, password: string, name: string, referralCode?: string) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  const uid = cred.user.uid;
  const now = Date.now();
  const todayKey = getResetDayKey();

  // Resolve referrer
  let referredBy: string | null = null;
  if (referralCode) {
    const q = query(collection(db, "users"), where("referral_code", "==", referralCode.toUpperCase()), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const refDoc = snap.docs[0];
      if (refDoc.id !== uid) referredBy = refDoc.id;
    }
  }

  const userDoc: User = {
    uid,
    email,
    name: name || email.split("@")[0],
    btc_balance: 0,
    total_earned: 0,
    purchased_ghs: 0,
    permanent_bonus_ghs: 0,
    daily_login_ghs: 0,
    ad_reward_ghs: 0,
    ad_count_today: 0,
    login_streak: 0,
    last_login_claim_day: "",
    last_daily_reset_day: todayKey,
    last_accrual_at: now,
    active_contracts: [],
    referral_code: genReferralCode(uid),
    referred_by: referredBy,
    referrals_count: 0,
    referral_earnings_btc: 0,
    country: "US",
    currency: "USD",
    language: "en",
    created_at: now,
  };
  await setDoc(doc(db, "users", uid), userDoc);

  // Referrer reward
  if (referredBy) {
    const SIGNUP_BTC = 0.0000001;
    await runTransaction(db, async (tx) => {
      const refRef = doc(db, "users", referredBy!);
      const refSnap = await tx.get(refRef);
      if (!refSnap.exists()) return;
      const r = refSnap.data() as User;
      tx.update(refRef, {
        btc_balance: (r.btc_balance || 0) + SIGNUP_BTC,
        total_earned: (r.total_earned || 0) + SIGNUP_BTC,
        referral_earnings_btc: (r.referral_earnings_btc || 0) + SIGNUP_BTC,
        referrals_count: (r.referrals_count || 0) + 1,
      });
    });
    await addDoc(collection(db, "transactions"), {
      user_id: referredBy,
      type: "referral_signup",
      amount_btc: SIGNUP_BTC,
      description: `Referral signup bonus (${name || email.split("@")[0]})`,
      created_at: now,
    });
  }

  return uid;
}

export async function loginUser(email: string, password: string) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user.uid;
}

export async function logoutUser() {
  await signOut(auth);
}

export function watchAuth(cb: (user: FBUser | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

// -------- User subscription --------
export function subscribeUser(uid: string, cb: (u: User | null) => void): Unsubscribe {
  return onSnapshot(doc(db, "users", uid), (snap) => {
    cb(snap.exists() ? (snap.data() as User) : null);
  });
}

export async function getUserOnce(uid: string): Promise<User | null> {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? (snap.data() as User) : null;
}

// -------- Daily reset --------
// Runs inside a Firestore transaction; safe to call repeatedly.
async function _accrueAndResetTx(uid: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "users", uid);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const u = snap.data() as User;
    const now = Date.now();
    const todayKey = getResetDayKey();

    // Remove expired contracts from active list
    const { kept, removed_ghs } = expiredContractsRemoved(u.active_contracts || []);
    let purchased = (u.purchased_ghs || 0) - removed_ghs;
    if (purchased < 0) purchased = 0;

    // Daily reset (3 AM UTC): zero out daily_login_ghs, ad_reward_ghs, ad_count_today
    // and reset streak if the user missed a day
    let daily_login_ghs = u.daily_login_ghs || 0;
    let ad_reward_ghs = u.ad_reward_ghs || 0;
    let ad_count_today = u.ad_count_today || 0;
    let login_streak = u.login_streak || 0;

    if (u.last_daily_reset_day !== todayKey) {
      daily_login_ghs = 0;
      ad_reward_ghs = 0;
      ad_count_today = 0;
      // Streak broken if last claim was more than 1 reset-day ago
      const yKey = yesterdayKey(todayKey);
      if (u.last_login_claim_day && u.last_login_claim_day !== yKey && u.last_login_claim_day !== todayKey) {
        login_streak = 0;
      }
    }

    // Accrue earnings since last_accrual_at using OLD totalGH (the rate that was actually active)
    const oldGH = (u.purchased_ghs || 0) + (u.permanent_bonus_ghs || 0) + (u.daily_login_ghs || 0) + (u.ad_reward_ghs || 0);
    const secs = Math.max(0, (now - (u.last_accrual_at || now)) / 1000);
    const earned = btcPerSecond(oldGH) * secs;

    tx.update(ref, {
      purchased_ghs: purchased,
      active_contracts: kept,
      daily_login_ghs,
      ad_reward_ghs,
      ad_count_today,
      login_streak,
      last_daily_reset_day: todayKey,
      last_accrual_at: now,
      btc_balance: (u.btc_balance || 0) + earned,
      total_earned: (u.total_earned || 0) + earned,
    });
  });
}

export async function ensureDailyReset(uid: string): Promise<void> {
  try { await _accrueAndResetTx(uid); } catch (e) { /* ignore race conditions on first sign-up */ }
}

// -------- Daily login claim --------
export async function claimDailyLogin(uid: string): Promise<number> {
  await ensureDailyReset(uid);
  let reward = 0;
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "users", uid);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("User not found");
    const u = snap.data() as User;
    const todayKey = getResetDayKey();

    if (u.last_login_claim_day === todayKey) {
      throw new Error("Already claimed today");
    }
    const yKey = yesterdayKey(todayKey);
    const continued = u.last_login_claim_day === yKey;
    const newStreak = continued ? (u.login_streak % 7) + 1 : 1;
    reward = LOGIN_REWARDS[newStreak - 1];

    tx.update(ref, {
      daily_login_ghs: reward,
      login_streak: newStreak,
      last_login_claim_day: todayKey,
    });
  });
  await addDoc(collection(db, "transactions"), {
    user_id: uid,
    type: "daily_login",
    amount_btc: 0,
    description: `Daily login bonus: +${reward} GH/s`,
    created_at: Date.now(),
  });
  return reward;
}

// -------- Ad reward claim --------
export async function claimAdReward(uid: string): Promise<{ slot: number; reward: number; total_ghs: number }> {
  await ensureDailyReset(uid);
  let result = { slot: 0, reward: 0, total_ghs: 0 };
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "users", uid);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("User not found");
    const u = snap.data() as User;
    const current = u.ad_count_today || 0;
    if (current >= MAX_AD_SLOTS) throw new Error(`Daily ad limit reached (${MAX_AD_SLOTS}/${MAX_AD_SLOTS})`);
    const nextSlot = current + 1;
    const reward = getAdRewardForSlot(nextSlot);
    const newTotal = (u.ad_reward_ghs || 0) + reward;
    tx.update(ref, {
      ad_reward_ghs: newTotal,
      ad_count_today: nextSlot,
    });
    result = { slot: nextSlot, reward, total_ghs: newTotal };
  });
  await addDoc(collection(db, "transactions"), {
    user_id: uid,
    type: "ad_reward",
    amount_btc: 0,
    description: `Ad #${result.slot} reward: +${result.reward} GH/s`,
    created_at: Date.now(),
  });
  return result;
}

// -------- Contracts --------
export async function activateContract(uid: string, contractId: string): Promise<void> {
  const c = CONTRACTS_CATALOG.find((x) => x.id === contractId);
  if (!c) throw new Error("Contract not found");
  await ensureDailyReset(uid);

  await runTransaction(db, async (tx) => {
    const ref = doc(db, "users", uid);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("User not found");
    const u = snap.data() as User;
    // Allow only one active contract at a time per tier — simple: replace any existing of same id
    const filtered = (u.active_contracts || []).filter((x) => x.id !== c.id);
    const now = Date.now();
    const ac: ActiveContract = {
      id: c.id,
      hash_rate_ghs: c.hash_rate_ghs,
      started_at: now,
      expires_at: now + c.duration_days * 86400000,
    };
    const next = [...filtered, ac];
    const purchased_ghs = next.reduce((s, x) => s + x.hash_rate_ghs, 0);
    tx.update(ref, {
      active_contracts: next,
      purchased_ghs,
    });

    // Referral paid-boost: +20 GH/s permanent to referrer if this is a PAID contract
    if (c.price_usd > 0 && u.referred_by) {
      const refRef = doc(db, "users", u.referred_by);
      const refSnap = await tx.get(refRef);
      if (refSnap.exists()) {
        const r = refSnap.data() as User;
        tx.update(refRef, { permanent_bonus_ghs: (r.permanent_bonus_ghs || 0) + 20 });
      }
    }
  });

  await addDoc(collection(db, "transactions"), {
    user_id: uid,
    type: "contract_purchase",
    amount_btc: 0,
    description: `Activated ${c.name} (${c.tier})`,
    created_at: Date.now(),
  });
}

// -------- Withdraw --------
export async function withdrawSats(uid: string, amountSats: number, lnAddress: string) {
  if (amountSats < 20 || amountSats > 2500) throw new Error("Amount must be between 20 and 2500 sats");
  await ensureDailyReset(uid);

  const SAT = 0.00000001;
  const amountBtc = amountSats * SAT;
  const feeSats = Math.max(2, Math.min(5, 2 + (amountSats % 4)));
  const netSats = amountSats - feeSats;

  await runTransaction(db, async (tx) => {
    const ref = doc(db, "users", uid);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("User not found");
    const u = snap.data() as User;
    if ((u.btc_balance || 0) < amountBtc) throw new Error("Insufficient balance");
    tx.update(ref, { btc_balance: (u.btc_balance || 0) - amountBtc });
  });

  const invoice = `lnbc${amountSats}n1p${Math.random().toString(16).slice(2, 14)}${Math.random().toString(16).slice(2, 50)}`;
  const txRef = await addDoc(collection(db, "transactions"), {
    user_id: uid,
    type: "withdraw",
    amount_btc: -amountBtc,
    description: `Lightning withdraw ${amountSats} sats → ${lnAddress.slice(0, 30)}`,
    created_at: Date.now(),
    amount_sats: amountSats,
    fee_sats: feeSats,
    ln_invoice: invoice,
    status: "completed",
  });

  return { invoice, amount_sats: amountSats, fee_sats: feeSats, net_sats: netSats, expires_in_minutes: 60, tx_id: txRef.id };
}

// -------- Transactions / Withdrawals subscriptions --------
export function subscribeTransactions(uid: string, cb: (txs: Transaction[]) => void): Unsubscribe {
  const q = query(collection(db, "transactions"), where("user_id", "==", uid), orderBy("created_at", "desc"), limit(100));
  return onSnapshot(q, (snap) => {
    const items: Transaction[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    cb(items);
  });
}

export function subscribeWithdrawals(uid: string, cb: (txs: Transaction[]) => void): Unsubscribe {
  const q = query(collection(db, "transactions"), where("user_id", "==", uid), where("type", "==", "withdraw"), orderBy("created_at", "desc"), limit(20));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
  });
}

// -------- Leaderboard --------
export async function fetchLeaderboard(type: "earnings" | "hashrate", topN = 50): Promise<LeaderboardEntry[]> {
  const field = type === "earnings" ? "total_earned" : "purchased_ghs"; // approx; we'll compute total in JS
  const q = query(collection(db, "users"), orderBy(field, "desc"), limit(topN));
  const snap = await getDocs(q);
  const entries: LeaderboardEntry[] = [];
  snap.docs.forEach((d, i) => {
    const u = d.data() as User;
    const totalGH = (u.purchased_ghs || 0) + (u.permanent_bonus_ghs || 0) + (u.daily_login_ghs || 0) + (u.ad_reward_ghs || 0);
    entries.push({
      uid: d.id,
      name: u.name || u.email?.split("@")[0] || "Miner",
      country: u.country || "US",
      total_earned: u.total_earned || 0,
      hash_rate_ghs: totalGH,
    });
  });
  if (type === "hashrate") entries.sort((a, b) => b.hash_rate_ghs - a.hash_rate_ghs);
  return entries.map((e, i) => ({ ...e, rank: i + 1 } as any));
}

// -------- Profile prefs --------
export async function updateLanguagePref(uid: string, lang: string) {
  await updateDoc(doc(db, "users", uid), { language: lang });
}
export async function updateCountryPref(uid: string, country: string) {
  const currency = country.toUpperCase() === "IN" ? "INR" : "USD";
  await updateDoc(doc(db, "users", uid), { country: country.toUpperCase(), currency });
}

// -------- Price (CoinGecko direct from client) --------
const PRICE_CACHE = { usd: 0, change_24h: 0, fetched_at: 0 };
export async function fetchBtcPrice(): Promise<{ usd: number; change_24h: number; fetched_at: number }> {
  const now = Date.now() / 1000;
  if (now - PRICE_CACHE.fetched_at < 60 && PRICE_CACHE.usd > 0) return { ...PRICE_CACHE };
  try {
    const r = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true");
    const j = await r.json();
    PRICE_CACHE.usd = j.bitcoin.usd;
    PRICE_CACHE.change_24h = j.bitcoin.usd_24h_change || 0;
    PRICE_CACHE.fetched_at = now;
  } catch {
    if (!PRICE_CACHE.usd) PRICE_CACHE.usd = 67000;
  }
  return { ...PRICE_CACHE };
}

export function formatCurrency(amount: number, currency: string): string {
  if (amount === 0) return "FREE";
  if (currency === "INR") return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
  return `$${amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}
export function priceForUser(c: { price_usd: number; price_inr: number }, user?: User | null) {
  const currency = user?.currency || "USD";
  const amount = currency === "INR" ? c.price_inr : c.price_usd;
  return { amount, currency };
}
