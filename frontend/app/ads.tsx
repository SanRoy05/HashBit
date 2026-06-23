import { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, Stack } from "expo-router";
import * as Haptics from "expo-haptics";
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, Easing, withSequence } from "react-native-reanimated";
import { useAuth } from "@/src/contexts/AuthContext";
import { claimAdReward, MAX_AD_SLOTS, getAdRewardForSlot } from "@/src/services/firestore";
import { showRewardedAd, ADS_AVAILABLE } from "@/src/services/ads";
import { colors, spacing, radius } from "@/src/theme/tokens";

const VISIBLE_AHEAD = 5;

export default function AdsScreen() {
  const { user, uid } = useAuth();
  const router = useRouter();
  const [watching, setWatching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastReward, setLastReward] = useState<{ slot: number; reward: number } | null>(null);

  const watched = user?.ad_count_today ?? 0;
  const earned = user?.ad_reward_ghs ?? 0;
  const nextSlot = watched + 1;
  const remaining = MAX_AD_SLOTS - watched;
  const allDone = watched >= MAX_AD_SLOTS;

  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withRepeat(withSequence(
      withTiming(1.05, { duration: 800, easing: Easing.inOut(Easing.ease) }),
      withTiming(1, { duration: 800, easing: Easing.inOut(Easing.ease) }),
    ), -1, false);
  }, []);
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  const watchAd = async () => {
    if (!uid || allDone) return;
    setError(null);
    setLastReward(null);
    setWatching(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await showRewardedAd();
      const res = await claimAdReward(uid);
      setLastReward({ slot: res.slot, reward: res.reward });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      setError(e.message || "Ad failed. Try again.");
    } finally {
      setWatching(false);
    }
  };

  const tierForSlot = (n: number) =>
    n <= 10 ? { name: "Tier 1", color: "#8DCBE6" } :
    n <= 20 ? { name: "Tier 2", color: "#FFB020" } :
    { name: "Tier 3", color: "#FF6F61" };

  const slots = useMemo(() => Array.from({ length: MAX_AD_SLOTS }, (_, i) => i + 1), []);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <Pressable onPress={() => router.back()} testID="ads-back" style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle}>AD REWARDS</Text>
        <View style={{ width: 32 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Progress card */}
        <LinearGradient colors={["#1a1206", "#0B0E14"]} style={styles.progressCard}>
          <View style={styles.progressRow}>
            <Text style={styles.progressLabel}>ADS WATCHED</Text>
            <Text style={styles.progressValue} testID="ads-progress">{watched}/{MAX_AD_SLOTS}</Text>
          </View>
          <View style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${(watched / MAX_AD_SLOTS) * 100}%` }]} />
          </View>
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>EARNED</Text>
              <Text style={[styles.statValue, { color: colors.brandPrimary }]}>+{earned.toFixed(2)} GH/s</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>REMAINING</Text>
              <Text style={styles.statValue}>{remaining} ads</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>NEXT REWARD</Text>
              <Text style={[styles.statValue, { color: colors.success }]}>
                {allDone ? "—" : `+${getAdRewardForSlot(nextSlot)} GH/s`}
              </Text>
            </View>
          </View>
        </LinearGradient>

        {/* Tier legend */}
        <View style={styles.tierLegend}>
          <TierChip range="1-10" reward="0.2" color="#8DCBE6" />
          <TierChip range="11-20" reward="0.25" color="#FFB020" />
          <TierChip range="21-30" reward="0.35" color="#FF6F61" />
        </View>

        {lastReward && (
          <Animated.View style={[styles.successBox, pulseStyle]} testID="ad-success">
            <Ionicons name="checkmark-circle" size={20} color={colors.success} />
            <Text style={styles.successText}>Ad #{lastReward.slot} done · +{lastReward.reward} GH/s</Text>
          </Animated.View>
        )}
        {error && (
          <View style={styles.errBox} testID="ad-error">
            <Ionicons name="alert-circle" size={16} color={colors.error} />
            <Text style={styles.errText}>{error}</Text>
          </View>
        )}

        {/* Watch button */}
        <Pressable
          testID="watch-ad-button"
          disabled={watching || allDone}
          onPress={watchAd}
          style={({ pressed }) => [
            styles.watchBtn,
            { opacity: allDone ? 0.5 : pressed ? 0.85 : 1, backgroundColor: allDone ? colors.surfaceTertiary : colors.brandPrimary },
          ]}
        >
          {watching ? (
            <>
              <ActivityIndicator color={colors.onBrandPrimary} />
              <Text style={styles.watchBtnText}>LOADING AD...</Text>
            </>
          ) : allDone ? (
            <>
              <Ionicons name="trophy" size={20} color={colors.onBrandPrimary} />
              <Text style={[styles.watchBtnText, { color: colors.onBrandPrimary }]}>ALL ADS WATCHED — COME BACK TOMORROW</Text>
            </>
          ) : (
            <>
              <Ionicons name="play-circle" size={22} color={colors.onBrandPrimary} />
              <Text style={styles.watchBtnText}>
                WATCH AD #{nextSlot} · +{getAdRewardForSlot(nextSlot)} GH/s
              </Text>
            </>
          )}
        </Pressable>

        {!ADS_AVAILABLE && (
          <Text style={styles.simNotice}>
            ⚠️ Running in Expo Go / Web — ads are simulated (2.5s wait). Real Google Mobile Ads will load on production builds.
          </Text>
        )}

        {/* Slot grid */}
        <Text style={styles.sectionTitle}>AD SLOTS</Text>
        <View style={styles.grid}>
          {slots.map((n) => {
            const reward = getAdRewardForSlot(n);
            const isWatched = n <= watched;
            const isAvailable = !isWatched && n <= watched + VISIBLE_AHEAD;
            const isLocked = !isWatched && !isAvailable;
            const tier = tierForSlot(n);
            return (
              <View
                key={n}
                testID={`ad-slot-${n}`}
                style={[
                  styles.slot,
                  isWatched && { backgroundColor: tier.color + "22", borderColor: tier.color },
                  isAvailable && { backgroundColor: colors.brandTertiary, borderColor: colors.brandPrimary, borderWidth: 2 },
                  isLocked && { opacity: 0.35 },
                ]}
              >
                <Text style={[styles.slotNum, isWatched && { color: tier.color }]}>{n}</Text>
                {isWatched ? (
                  <Ionicons name="checkmark-circle" size={16} color={tier.color} />
                ) : isAvailable ? (
                  <Ionicons name="play" size={14} color={colors.brandPrimary} />
                ) : (
                  <Ionicons name="lock-closed" size={12} color={colors.onSurfaceTertiary} />
                )}
                <Text style={[styles.slotReward, isWatched && { color: tier.color }]}>+{reward}</Text>
              </View>
            );
          })}
        </View>

        <Text style={styles.disclaimer}>
          ⚠️ Educational simulation. Ad rewards are virtual GH/s only — no real Bitcoin is mined.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function TierChip({ range, reward, color }: { range: string; reward: string; color: string }) {
  return (
    <View style={[styles.tierChip, { borderColor: color }]}>
      <Text style={[styles.tierRange, { color }]}>#{range}</Text>
      <Text style={styles.tierReward}>+{reward} GH/s</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  backBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "900", letterSpacing: 2 },

  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },

  progressCard: { borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.brandPrimary, gap: spacing.md },
  progressRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  progressLabel: { color: colors.onSurfaceTertiary, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  progressValue: { color: colors.onSurface, fontSize: 28, fontWeight: "900", fontVariant: ["tabular-nums"] },
  progressBarBg: { height: 8, borderRadius: 4, backgroundColor: colors.surface, overflow: "hidden", borderWidth: 1, borderColor: colors.border },
  progressBarFill: { height: "100%", backgroundColor: colors.brandPrimary },
  statsRow: { flexDirection: "row", justifyContent: "space-between" },
  stat: { flex: 1, alignItems: "flex-start", gap: 2 },
  statLabel: { color: colors.onSurfaceTertiary, fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
  statValue: { color: colors.onSurface, fontWeight: "900", fontSize: 14 },

  tierLegend: { flexDirection: "row", gap: spacing.sm },
  tierChip: { flex: 1, padding: spacing.sm, borderRadius: radius.sm, borderWidth: 1, alignItems: "center", backgroundColor: colors.surfaceSecondary, gap: 2 },
  tierRange: { fontSize: 12, fontWeight: "900", letterSpacing: 1 },
  tierReward: { color: colors.onSurfaceSecondary, fontSize: 10, fontWeight: "700" },

  successBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: "#003318", padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.success },
  successText: { color: colors.success, fontWeight: "800" },
  errBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: "#3D0C07", padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.error },
  errText: { color: "#FFB4AE", flex: 1 },

  watchBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.lg, borderRadius: radius.md },
  watchBtnText: { color: colors.onBrandPrimary, fontWeight: "900", letterSpacing: 1.2, fontSize: 13, textAlign: "center" },
  simNotice: { color: colors.warning, fontSize: 11, textAlign: "center", lineHeight: 16 },

  sectionTitle: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginTop: spacing.sm },

  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  slot: {
    width: "18%", aspectRatio: 1, borderRadius: radius.sm, backgroundColor: colors.surfaceSecondary,
    borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", gap: 2,
  },
  slotNum: { color: colors.onSurfaceSecondary, fontWeight: "900", fontSize: 12 },
  slotReward: { color: colors.onSurfaceTertiary, fontSize: 9, fontWeight: "700" },

  disclaimer: { color: colors.onSurfaceTertiary, fontSize: 11, textAlign: "center", marginTop: spacing.md, lineHeight: 16 },
});
