import { useEffect, useState, useCallback, useRef } from "react";
import {
  View, Text, StyleSheet, ScrollView, RefreshControl, Pressable, ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Animated, {
  useSharedValue, useAnimatedStyle, withRepeat, withTiming, withSequence, Easing,
} from "react-native-reanimated";
import { apiRequest, BtcPrice, UserPublic, Transaction } from "@/src/services/api";
import { useAuth } from "@/src/contexts/AuthContext";
import { useT } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme/tokens";

const fmtBTC = (n: number) => n.toFixed(16);
const fmtUSD = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Dashboard() {
  const { user, refresh } = useAuth();
  const { t } = useT();
  const [price, setPrice] = useState<BtcPrice | null>(null);
  const [recent, setRecent] = useState<Transaction[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [liveBalance, setLiveBalance] = useState(user?.btc_balance ?? 0);
  const dailyRate = useRef(0);

  const pulse = useSharedValue(1);
  const ringRotate = useSharedValue(0);

  const isActive = !!user?.active_contract;

  const dailyROIMap: Record<string, number> = {
    starter: 0.00002, pro: 0.0002, elite: 0.001, titan: 0.004,
  };

  useEffect(() => {
    if (user?.active_contract) {
      dailyRate.current = dailyROIMap[user.active_contract] || 0;
    } else {
      dailyRate.current = 0;
    }
    setLiveBalance(user?.btc_balance ?? 0);
  }, [user?.active_contract, user?.btc_balance]);

  // Animated mining pulse
  useEffect(() => {
    if (isActive) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.08, { duration: 900, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        ),
        -1, false,
      );
      ringRotate.value = withRepeat(withTiming(360, { duration: 6000, easing: Easing.linear }), -1, false);
    } else {
      pulse.value = withTiming(1);
      ringRotate.value = withTiming(0);
    }
  }, [isActive]);

  // Live balance counter (per-second accrual)
  useEffect(() => {
    if (!isActive) return;
    const id = setInterval(() => {
      setLiveBalance((b) => b + dailyRate.current / 86400);
    }, 1000);
    return () => clearInterval(id);
  }, [isActive]);

  const fetchAll = useCallback(async () => {
    try {
      const [p, txs] = await Promise.all([
        apiRequest<BtcPrice>("/price/btc", { auth: false }),
        apiRequest<Transaction[]>("/transactions"),
      ]);
      setPrice(p);
      setRecent(txs.slice(0, 5));
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await Promise.all([refresh(), fetchAll()]);
    setRefreshing(false);
  }, [refresh, fetchAll]);

  const claim = async () => {
    setClaiming(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    try {
      await apiRequest("/mining/claim", { method: "POST" });
      await Promise.all([refresh(), fetchAll()]);
    } finally {
      setClaiming(false);
    }
  };

  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${ringRotate.value}deg` }] }));

  const usdValue = (liveBalance) * (price?.usd ?? 0);
  const dailyUsd = dailyRate.current * (price?.usd ?? 0);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>{t("hello", { name: (user?.name ?? "MINER").toUpperCase() })}</Text>
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>BTC</Text>
              <Text style={styles.priceValue} testID="btc-price">
                {price ? fmtUSD(price.usd) : "—"}
              </Text>
              {price && (
                <Text style={[styles.priceChange, { color: price.change_24h >= 0 ? colors.success : colors.error }]}>
                  {price.change_24h >= 0 ? "▲" : "▼"} {Math.abs(price.change_24h).toFixed(2)}%
                </Text>
              )}
            </View>
          </View>
          <View style={[styles.statusDot, { backgroundColor: isActive ? colors.success : colors.onSurfaceTertiary }]} />
        </View>

        {/* Main BTC balance + animated ring */}
        <LinearGradient colors={["#1a1206", "#0B0E14"]} style={styles.heroCard}>
          <View style={styles.ringContainer}>
            <Animated.View style={[styles.ringOuter, ringStyle]}>
              <View style={styles.ringNotch} />
            </Animated.View>
            <Animated.View style={[styles.ringInner, pulseStyle]}>
              <Ionicons name="logo-bitcoin" size={48} color={colors.brandPrimary} />
            </Animated.View>
          </View>
          <Text style={styles.heroLabel}>{t("btc_balance")}</Text>
          <Text style={styles.heroValue} testID="btc-balance">{fmtBTC(liveBalance)}</Text>
          <Text style={styles.heroSub}>≈ {fmtUSD(usdValue)}</Text>
        </LinearGradient>

        {/* Stat grid */}
        <View style={styles.grid}>
          <StatCard
            icon="speedometer"
            label={t("hash_rate")}
            value={isActive ? `${user?.hash_rate_ghs.toLocaleString()} GH/s` : t("offline")}
            accent={isActive ? colors.success : colors.onSurfaceTertiary}
            testID="hash-rate-card"
          />
          <StatCard
            icon="trending-up"
            label={t("earnings_24h")}
            value={isActive ? `${fmtBTC(dailyRate.current)}` : "—"}
            sub={isActive ? `≈ ${fmtUSD(dailyUsd)}` : ""}
            accent={colors.brandPrimary}
            testID="earnings-card"
          />
          <StatCard
            icon="layers"
            label={t("total_earned")}
            value={fmtBTC(user?.total_earned ?? 0)}
            accent={colors.onSurface}
            testID="total-earned-card"
          />
          <StatCard
            icon="time"
            label={t("status")}
            value={isActive ? t("active") : t("inactive")}
            accent={isActive ? colors.success : colors.warning}
            testID="status-card"
          />
        </View>

        {/* Claim button */}
        {isActive && (
          <Pressable
            testID="claim-rewards-button"
            onPress={claim}
            disabled={claiming}
            style={({ pressed }) => [styles.claimBtn, pressed && { opacity: 0.85 }]}
          >
            {claiming ? (
              <ActivityIndicator color={colors.onBrandPrimary} />
            ) : (
              <>
                <Ionicons name="download" size={20} color={colors.onBrandPrimary} />
                <Text style={styles.claimText}>{t("claim_rewards")}</Text>
              </>
            )}
          </Pressable>
        )}

        {!isActive && (
          <View style={styles.emptyCard} testID="empty-rig">
            <Ionicons name="hardware-chip-outline" size={40} color={colors.brandPrimary} />
            <Text style={styles.emptyTitle}>{t("no_active_rig")}</Text>
            <Text style={styles.emptySub}>{t("activate_from_plans")}</Text>
          </View>
        )}

        {/* Recent activity */}
        <Text style={styles.sectionTitle}>{t("recent_activity")}</Text>
        <View style={styles.activityCard}>
          {recent.length === 0 ? (
            <Text style={styles.emptyText}>{t("no_activity")}</Text>
          ) : (
            recent.map((tx) => (
              <View key={tx.id} style={styles.txRow} testID={`tx-row-${tx.id}`}>
                <View style={[styles.txIcon, { backgroundColor: tx.type === "reward" ? "#003318" : colors.surfaceTertiary }]}>
                  <Ionicons
                    name={tx.type === "reward" ? "arrow-down" : "card"}
                    size={16}
                    color={tx.type === "reward" ? colors.success : colors.onSurfaceSecondary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txDesc}>{tx.description}</Text>
                  <Text style={styles.txTime}>{new Date(tx.created_at).toLocaleString()}</Text>
                </View>
                <Text style={[styles.txAmount, { color: tx.type === "reward" ? colors.success : colors.onSurface }]}>
                  {tx.amount_btc > 0 ? `+${fmtBTC(tx.amount_btc)}` : "—"}
                </Text>
              </View>
            ))
          )}
        </View>

        <Text style={styles.disclaimer}>{t("disclaimer")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({ icon, label, value, sub, accent, testID }: any) {
  return (
    <View style={styles.statCard} testID={testID}>
      <Ionicons name={icon} size={18} color={accent} />
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, { color: accent }]} numberOfLines={1}>{value}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.lg },
  greeting: { color: colors.onSurfaceSecondary, fontSize: 12, letterSpacing: 2, fontWeight: "700" },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm, marginTop: spacing.xs },
  priceLabel: { color: colors.brandPrimary, fontWeight: "900", letterSpacing: 1 },
  priceValue: { color: colors.onSurface, fontWeight: "800", fontSize: 18 },
  priceChange: { fontSize: 12, fontWeight: "700" },
  statusDot: { width: 12, height: 12, borderRadius: 6 },

  heroCard: {
    borderRadius: radius.lg, padding: spacing.xl, alignItems: "center",
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.lg,
  },
  ringContainer: { width: 140, height: 140, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  ringOuter: {
    position: "absolute", width: 140, height: 140, borderRadius: 70,
    borderWidth: 2, borderColor: colors.brandPrimary, borderStyle: "dashed",
  },
  ringNotch: { position: "absolute", top: -6, left: 64, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.brandPrimary },
  ringInner: {
    width: 100, height: 100, borderRadius: 50, backgroundColor: "#241704",
    alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.brandPrimary,
  },
  heroLabel: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 2, fontWeight: "700", marginTop: spacing.sm },
  heroValue: { color: colors.onSurface, fontSize: 22, fontWeight: "900", letterSpacing: 0.5, marginTop: spacing.xs, fontVariant: ["tabular-nums"] },
  heroSub: { color: colors.brandPrimary, fontSize: 14, fontWeight: "700", marginTop: spacing.xs },

  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginBottom: spacing.lg },
  statCard: {
    flexBasis: "47%", flexGrow: 1, backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md, padding: spacing.lg, borderWidth: 1, borderColor: colors.border,
    gap: spacing.xs,
  },
  statLabel: { color: colors.onSurfaceTertiary, fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  statValue: { color: colors.onSurface, fontSize: 18, fontWeight: "900", letterSpacing: 0.5 },
  statSub: { color: colors.onSurfaceSecondary, fontSize: 11 },

  claimBtn: {
    backgroundColor: colors.brandPrimary, padding: spacing.lg, borderRadius: radius.md,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  claimText: { color: colors.onBrandPrimary, fontWeight: "900", letterSpacing: 2 },

  emptyCard: {
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.xl,
    alignItems: "center", borderWidth: 1, borderColor: colors.border, marginBottom: spacing.lg, gap: spacing.sm,
  },
  emptyTitle: { color: colors.onSurface, fontWeight: "800", fontSize: 16 },
  emptySub: { color: colors.onSurfaceSecondary, textAlign: "center" },

  sectionTitle: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginBottom: spacing.sm },
  activityCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  emptyText: { color: colors.onSurfaceTertiary, padding: spacing.lg, textAlign: "center" },
  txRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  txIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  txDesc: { color: colors.onSurface, fontWeight: "600" },
  txTime: { color: colors.onSurfaceTertiary, fontSize: 11, marginTop: 2 },
  txAmount: { fontWeight: "800", fontSize: 13 },

  disclaimer: { color: colors.onSurfaceTertiary, fontSize: 11, textAlign: "center", marginTop: spacing.xl, lineHeight: 16 },
});
