import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, withSequence, Easing } from "react-native-reanimated";
import { useAuth } from "@/src/contexts/AuthContext";
import { useT } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme/tokens";
import {
  LOGIN_REWARDS, MAX_AD_GHS, AD_PER_CLAIM_GHS,
  claimDailyLogin, claimAdReward, ensureDailyReset,
  totalGhs, btcPerSecond, getResetDayKey, getNextResetTime, fetchBtcPrice,
} from "@/src/services/firestore";

const fmtBTC = (n: number) => n.toFixed(16);
const fmtSats = (n: number) => Math.floor(n * 1e8).toLocaleString();
const fmtUSD = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Dashboard() {
  const { user, uid } = useAuth();
  const { t } = useT();
  const [price, setPrice] = useState<{ usd: number; change_24h: number } | null>(null);
  const [liveBalance, setLiveBalance] = useState(0);
  const [claimingDaily, setClaimingDaily] = useState(false);
  const [watchingAd, setWatchingAd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState({ h: 0, m: 0, s: 0 });
  const [refreshing, setRefreshing] = useState(false);

  const pulse = useSharedValue(1);
  const ring = useSharedValue(0);
  const lastTick = useRef<number>(Date.now());

  const totalGH = useMemo(() => (user ? totalGhs(user) : 0), [user]);
  const isActive = totalGH > 0;
  const todayKey = getResetDayKey();
  const alreadyClaimedToday = user?.last_login_claim_day === todayKey;

  // Compute the NEXT day number (what user will get if they click claim now)
  const nextStreakDay = useMemo(() => {
    if (!user) return 1;
    if (alreadyClaimedToday) return user.login_streak; // already claimed
    // Was yesterday's claim a continuation?
    const yKey = new Date(Date.now() - 86400000);
    yKey.setUTCHours(yKey.getUTCHours() - 3);
    const ystr = yKey.toISOString().slice(0, 10);
    const continued = user.last_login_claim_day === ystr;
    return continued ? (user.login_streak % 7) + 1 : 1;
  }, [user, alreadyClaimedToday]);
  const nextStreakReward = LOGIN_REWARDS[Math.max(0, Math.min(6, nextStreakDay - 1))];

  // Real-time BTC counter — recompute deltas
  useEffect(() => {
    if (!user) return;
    setLiveBalance(user.btc_balance || 0);
    lastTick.current = Date.now();
    if (!isActive) return;
    const persec = btcPerSecond(totalGH);
    const id = setInterval(() => {
      const now = Date.now();
      const dt = (now - lastTick.current) / 1000;
      lastTick.current = now;
      setLiveBalance((b) => b + persec * dt);
    }, 1000);
    return () => clearInterval(id);
  }, [user?.btc_balance, totalGH, isActive]);

  // Countdown to 3 AM UTC
  useEffect(() => {
    const tick = () => {
      const next = getNextResetTime();
      const ms = next.getTime() - Date.now();
      const h = Math.max(0, Math.floor(ms / 3600000));
      const m = Math.max(0, Math.floor((ms % 3600000) / 60000));
      const s = Math.max(0, Math.floor((ms % 60000) / 1000));
      setCountdown({ h, m, s });
      // Trigger reset on the client if we crossed boundary
      if (ms <= 0 && uid) ensureDailyReset(uid).catch(() => {});
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [uid]);

  // Ring animations
  useEffect(() => {
    if (isActive) {
      pulse.value = withRepeat(withSequence(
        withTiming(1.08, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      ), -1, false);
      ring.value = withRepeat(withTiming(360, { duration: 6000, easing: Easing.linear }), -1, false);
    }
  }, [isActive]);

  // Price
  useEffect(() => {
    fetchBtcPrice().then(setPrice).catch(() => {});
    const id = setInterval(() => fetchBtcPrice().then(setPrice).catch(() => {}), 60000);
    return () => clearInterval(id);
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    if (uid) await ensureDailyReset(uid).catch(() => {});
    await fetchBtcPrice().then(setPrice).catch(() => {});
    setRefreshing(false);
  };

  const doClaimDaily = async () => {
    if (!uid || alreadyClaimedToday) return;
    setClaimingDaily(true);
    setError(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    try { await claimDailyLogin(uid); }
    catch (e: any) { setError(e.message || "Claim failed"); }
    finally { setClaimingDaily(false); }
  };

  const doWatchAd = async () => {
    if (!uid || (user?.ad_count_today || 0) >= MAX_AD_GHS) return;
    setWatchingAd(true);
    setError(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      // Simulate ad load + view
      await new Promise((r) => setTimeout(r, 2500));
      await claimAdReward(uid);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) { setError(e.message || "Ad failed"); }
    finally { setWatchingAd(false); }
  };

  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${ring.value}deg` }] }));

  const usd = liveBalance * (price?.usd ?? 0);
  const dailyBtc = totalGH * 1e-6;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
      >
        {/* Greeting + BTC ticker */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>HELLO, {(user?.name || "MINER").toUpperCase()}</Text>
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>BTC</Text>
              <Text style={styles.priceValue} testID="btc-price">{price ? fmtUSD(price.usd) : "—"}</Text>
              {price && (
                <Text style={[styles.priceChange, { color: price.change_24h >= 0 ? colors.success : colors.error }]}>
                  {price.change_24h >= 0 ? "▲" : "▼"} {Math.abs(price.change_24h).toFixed(2)}%
                </Text>
              )}
            </View>
          </View>
          <View style={[styles.statusDot, { backgroundColor: isActive ? colors.success : colors.onSurfaceTertiary }]} />
        </View>

        {/* Balance + ring */}
        <LinearGradient colors={["#1a1206", "#0B0E14"]} style={styles.heroCard}>
          <View style={styles.ringContainer}>
            <Animated.View style={[styles.ringOuter, ringStyle]}>
              <View style={styles.ringNotch} />
            </Animated.View>
            <Animated.View style={[styles.ringInner, pulseStyle]}>
              <Ionicons name="logo-bitcoin" size={48} color={colors.brandPrimary} />
            </Animated.View>
          </View>
          <Text style={styles.heroLabel}>YOUR BTC BALANCE</Text>
          <Text style={styles.heroValue} testID="btc-balance">{fmtBTC(liveBalance)}</Text>
          <View style={styles.heroSubRow}>
            <Text style={styles.heroSub}>{fmtSats(liveBalance)} sats</Text>
            <Text style={styles.heroSub}>≈ {fmtUSD(usd)}</Text>
          </View>
        </LinearGradient>

        {/* Countdown to 3 AM UTC */}
        <View
          style={styles.countdownCard}
          testID="countdown-card"
          accessible
          accessibilityLabel={`Next daily reset in ${countdown.h} hours ${countdown.m} minutes ${countdown.s} seconds`}
        >
          <View style={styles.countdownLeft}>
            <Ionicons name="time-outline" size={18} color={colors.brandPrimary} />
            <Text style={styles.countdownLabel} numberOfLines={1}>NEXT RESET</Text>
          </View>
          <Text style={styles.countdownValue} numberOfLines={1}>
            {String(countdown.h).padStart(2, "0")}:{String(countdown.m).padStart(2, "0")}:{String(countdown.s).padStart(2, "0")}
          </Text>
        </View>

        {/* Mining power breakdown */}
        <Text style={styles.sectionTitle}>TODAY'S MINING POWER</Text>
        <View style={styles.breakdownCard}>
          <PowerRow
            icon="calendar"
            label="Daily Login"
            value={user?.daily_login_ghs ?? 0}
            sub={`Day ${user?.login_streak || 0}/7${alreadyClaimedToday ? "" : ` (next: +${nextStreakReward})`}`}
            color={colors.brandPrimary}
            testID="power-row-login"
          />
          <PowerRow
            icon="play-circle"
            label="Ad Rewards"
            value={user?.ad_reward_ghs ?? 0}
            sub={`${user?.ad_count_today || 0}/${MAX_AD_GHS} ads watched today`}
            color="#A78BFA"
            testID="power-row-ads"
          />
          <PowerRow
            icon="hardware-chip"
            label="Purchased GH"
            value={user?.purchased_ghs ?? 0}
            sub={`${(user?.active_contracts || []).length} active contract${(user?.active_contracts || []).length === 1 ? "" : "s"}`}
            color={colors.success}
            testID="power-row-purchased"
          />
          {(user?.permanent_bonus_ghs ?? 0) > 0 && (
            <PowerRow
              icon="people"
              label="Referral Bonus"
              value={user?.permanent_bonus_ghs ?? 0}
              sub="Permanent boost"
              color="#FF6F61"
              testID="power-row-referral"
            />
          )}
          <View style={styles.totalRow} testID="power-total-row">
            <Text style={styles.totalLabel}>TOTAL</Text>
            <Text style={styles.totalValue}>{totalGH.toFixed(1)} GH/s</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>EST. 24H EARNINGS</Text>
            <Text style={[styles.totalValue, { color: colors.brandPrimary, fontSize: 16 }]}>
              {dailyBtc.toFixed(10)} BTC ≈ {fmtUSD(dailyBtc * (price?.usd ?? 0))}
            </Text>
          </View>
        </View>

        {error && (
          <View style={styles.errBox} testID="dashboard-error">
            <Ionicons name="alert-circle" size={16} color={colors.error} />
            <Text style={styles.errText}>{error}</Text>
          </View>
        )}

        {/* Daily Login Claim Button */}
        <Pressable
          testID="claim-daily-button"
          onPress={doClaimDaily}
          disabled={alreadyClaimedToday || claimingDaily}
          style={({ pressed }) => [
            styles.claimBtn,
            { opacity: alreadyClaimedToday ? 0.45 : pressed ? 0.85 : 1 },
          ]}
        >
          {claimingDaily ? (
            <ActivityIndicator color={colors.onBrandPrimary} />
          ) : alreadyClaimedToday ? (
            <>
              <Ionicons name="checkmark-circle" size={20} color={colors.onBrandPrimary} />
              <Text style={styles.claimText}>CLAIMED · DAY {user?.login_streak}/7</Text>
            </>
          ) : (
            <>
              <Ionicons name="gift" size={20} color={colors.onBrandPrimary} />
              <Text style={styles.claimText}>CLAIM DAILY · DAY {nextStreakDay}/7 (+{nextStreakReward} GH/s)</Text>
            </>
          )}
        </Pressable>

        {/* Streak dots */}
        <View style={styles.streakRow} testID="streak-row">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const claimed = (user?.login_streak ?? 0) >= d && alreadyClaimedToday;
            const active = d === nextStreakDay && !alreadyClaimedToday;
            return (
              <View key={d} style={[styles.streakDot, claimed && styles.streakDotClaimed, active && styles.streakDotActive]}>
                <Text style={[styles.streakDotText, claimed && { color: colors.onBrandPrimary }]}>{d}</Text>
                <Text style={[styles.streakDotReward, claimed && { color: colors.onBrandPrimary }]}>
                  {LOGIN_REWARDS[d - 1]}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Watch Ad button */}
        <Pressable
          testID="watch-ad-button"
          onPress={doWatchAd}
          disabled={watchingAd || (user?.ad_count_today || 0) >= MAX_AD_GHS}
          style={({ pressed }) => [
            styles.adBtn,
            { opacity: (user?.ad_count_today || 0) >= MAX_AD_GHS ? 0.45 : pressed ? 0.85 : 1 },
          ]}
        >
          {watchingAd ? (
            <>
              <ActivityIndicator color={colors.brandPrimary} />
              <Text style={styles.adText}>LOADING AD...</Text>
            </>
          ) : (user?.ad_count_today || 0) >= MAX_AD_GHS ? (
            <>
              <Ionicons name="checkmark-done" size={20} color={colors.brandPrimary} />
              <Text style={styles.adText}>DAILY AD LIMIT REACHED (8/8)</Text>
            </>
          ) : (
            <>
              <Ionicons name="play-circle" size={20} color={colors.brandPrimary} />
              <Text style={styles.adText}>WATCH AD · +{AD_PER_CLAIM_GHS} GH/s ({user?.ad_count_today || 0}/{MAX_AD_GHS})</Text>
            </>
          )}
        </Pressable>

        <Text style={styles.disclaimer}>{t("disclaimer")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function PowerRow({ icon, label, value, sub, color, testID }: any) {
  return (
    <View style={styles.powerRow} testID={testID}>
      <View style={[styles.powerIcon, { backgroundColor: color + "22", borderColor: color }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.powerLabel}>{label}</Text>
        <Text style={styles.powerSub}>{sub}</Text>
      </View>
      <Text style={[styles.powerValue, { color }]}>{Number(value || 0).toFixed(1)} GH/s</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },

  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  greeting: { color: colors.onSurfaceSecondary, fontSize: 12, letterSpacing: 2, fontWeight: "700" },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm, marginTop: spacing.xs },
  priceLabel: { color: colors.brandPrimary, fontWeight: "900", letterSpacing: 1 },
  priceValue: { color: colors.onSurface, fontWeight: "800", fontSize: 18 },
  priceChange: { fontSize: 12, fontWeight: "700" },
  statusDot: { width: 12, height: 12, borderRadius: 6 },

  heroCard: { borderRadius: radius.lg, padding: spacing.xl, alignItems: "center", borderWidth: 1, borderColor: colors.border },
  ringContainer: { width: 140, height: 140, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  ringOuter: { position: "absolute", width: 140, height: 140, borderRadius: 70, borderWidth: 2, borderColor: colors.brandPrimary, borderStyle: "dashed" },
  ringNotch: { position: "absolute", top: -6, left: 64, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.brandPrimary },
  ringInner: { width: 100, height: 100, borderRadius: 50, backgroundColor: "#241704", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.brandPrimary },
  heroLabel: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 2, fontWeight: "700", marginTop: spacing.sm },
  heroValue: { color: colors.onSurface, fontSize: 22, fontWeight: "900", letterSpacing: 0.5, marginTop: spacing.xs, fontVariant: ["tabular-nums"] },
  heroSubRow: { flexDirection: "row", gap: spacing.lg, marginTop: spacing.sm },
  heroSub: { color: colors.brandPrimary, fontSize: 13, fontWeight: "700" },

  countdownCard: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  countdownLeft: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1, flexShrink: 1, minWidth: 0 },
  countdownLabel: { color: colors.onSurfaceTertiary, fontSize: 11, fontWeight: "800", letterSpacing: 1.2, flexShrink: 1 },
  countdownValue: { color: colors.brandPrimary, fontWeight: "900", fontSize: 18, fontVariant: ["tabular-nums"], letterSpacing: 1, flexShrink: 0 },

  sectionTitle: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginTop: spacing.sm },
  breakdownCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  powerRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.xs },
  powerIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  powerLabel: { color: colors.onSurface, fontWeight: "700" },
  powerSub: { color: colors.onSurfaceTertiary, fontSize: 11, marginTop: 2 },
  powerValue: { fontWeight: "900", fontSize: 15 },

  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: spacing.sm, marginTop: spacing.xs },
  totalLabel: { color: colors.onSurfaceTertiary, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  totalValue: { color: colors.onSurface, fontWeight: "900", fontSize: 18 },

  errBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: "#3D0C07", padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.error },
  errText: { color: "#FFB4AE", flex: 1 },

  claimBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brandPrimary, padding: spacing.lg, borderRadius: radius.md },
  claimText: { color: colors.onBrandPrimary, fontWeight: "900", letterSpacing: 1.2, fontSize: 13 },

  streakRow: { flexDirection: "row", gap: spacing.xs, justifyContent: "space-between" },
  streakDot: { flex: 1, aspectRatio: 1, borderRadius: radius.sm, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", gap: 2 },
  streakDotClaimed: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  streakDotActive: { borderColor: colors.brandPrimary, borderWidth: 2 },
  streakDotText: { color: colors.onSurface, fontWeight: "900", fontSize: 12 },
  streakDotReward: { color: colors.onSurfaceTertiary, fontSize: 9, fontWeight: "700" },

  adBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: "transparent", padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.brandPrimary },
  adText: { color: colors.brandPrimary, fontWeight: "900", letterSpacing: 1.2, fontSize: 13 },

  disclaimer: { color: colors.onSurfaceTertiary, fontSize: 11, textAlign: "center", marginTop: spacing.md, lineHeight: 16 },
});
