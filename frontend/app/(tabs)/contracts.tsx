import { useState, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { CONTRACTS_CATALOG, activateContract, priceForUser, formatCurrency } from "@/src/services/firestore";
import { useAuth } from "@/src/contexts/AuthContext";
import { useT } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme/tokens";

const HERO_IMG = "https://images.pexels.com/photos/37730212/pexels-photo-37730212.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940";

const tierAccent: Record<string, string> = {
  Basic: "#8DCBE6",
  Pro: colors.brandPrimary,
  Elite: "#FF6F61",
  Titan: "#A78BFA",
};

export default function Contracts() {
  const { user, uid } = useAuth();
  const { t } = useT();
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeIds = new Set((user?.active_contracts || []).map((c) => c.id));

  const onRefresh = async () => { setRefreshing(true); setTimeout(() => setRefreshing(false), 600); };

  const activate = async (c: typeof CONTRACTS_CATALOG[number]) => {
    if (!uid) return;
    setActivatingId(c.id);
    setError(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    try {
      if (c.price_usd > 0) {
        setError("Payments are not yet activated. Razorpay keys required in backend .env.");
      } else {
        await activateContract(uid, c.id);
      }
    } catch (e: any) { setError(e.message || "Activation failed"); }
    finally { setActivatingId(null); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t("mining_plans")}</Text>
        <Text style={styles.headerSub}>{t("choose_rig")}</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
      >
        {error && (
          <View style={styles.payNotice}>
            <Ionicons name="information-circle" size={18} color={colors.warning} />
            <Text style={styles.payNoticeText}>{error}</Text>
          </View>
        )}

        {CONTRACTS_CATALOG.map((c) => {
          const isActive = activeIds.has(c.id);
          const accent = tierAccent[c.tier] || colors.brandPrimary;
          const { amount, currency } = priceForUser(c, user);
          const priceLabel = formatCurrency(amount, currency);
          return (
            <View key={c.id} style={styles.card} testID={`contract-card-${c.id}`}>
              <Image source={{ uri: HERO_IMG }} style={styles.cardBg} contentFit="cover" />
              <LinearGradient colors={["transparent", "rgba(11,14,20,0.85)", colors.surface]} style={styles.cardScrim} />
              <View style={styles.cardContent}>
                <View style={styles.cardHeader}>
                  <View style={[styles.tierBadge, { backgroundColor: accent }]}>
                    <Text style={[styles.tierBadgeText, { color: colors.onBrandPrimary }]}>{c.tier.toUpperCase()}</Text>
                  </View>
                  {isActive && (
                    <View style={styles.activeBadge}>
                      <View style={styles.activeDot} />
                      <Text style={styles.activeText}>ACTIVE</Text>
                    </View>
                  )}
                </View>

                <Text style={styles.cardTitle}>{c.name}</Text>
                <Text style={styles.cardDesc}>{c.description}</Text>

                <View style={styles.specRow}>
                  <Spec label={t("hash_power")} value={`${c.hash_rate_ghs.toLocaleString()} GH/s`} />
                  <Spec label={t("duration")} value={`${c.duration_days} ${t("days")}`} />
                </View>

                <View style={styles.cardFooter}>
                  <View>
                    <Text style={styles.priceLabel}>{t("price")}</Text>
                    <Text style={styles.priceValue}>{amount === 0 ? t("free") : priceLabel}</Text>
                  </View>
                  <Pressable
                    testID={`contract-start-${c.id}`}
                    disabled={isActive || activatingId === c.id}
                    onPress={() => activate(c)}
                    style={({ pressed }) => [
                      styles.startBtn,
                      { backgroundColor: isActive ? colors.surfaceTertiary : colors.brandPrimary },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    {activatingId === c.id ? (
                      <ActivityIndicator color={colors.onBrandPrimary} />
                    ) : (
                      <Text style={[styles.startText, { color: isActive ? colors.onSurfaceSecondary : colors.onBrandPrimary }]}>
                        {isActive ? t("active") : amount === 0 ? t("start_plan") : t("buy_plan")}
                      </Text>
                    )}
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}

        <Text style={styles.disclaimer}>{t("disclaimer")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.spec}>
      <Text style={styles.specLabel}>{label}</Text>
      <Text style={styles.specValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.divider },
  headerTitle: { color: colors.onSurface, fontSize: 22, fontWeight: "900", letterSpacing: 2 },
  headerSub: { color: colors.onSurfaceSecondary, marginTop: spacing.xs },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },

  payNotice: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.warning, padding: spacing.md, borderRadius: radius.md },
  payNoticeText: { color: colors.onSurface, flex: 1, fontSize: 12 },

  card: { borderRadius: radius.lg, overflow: "hidden", minHeight: 300, borderWidth: 1, borderColor: colors.border },
  cardBg: { position: "absolute", width: "100%", height: "100%" },
  cardScrim: { position: "absolute", width: "100%", height: "100%" },
  cardContent: { padding: spacing.lg, flex: 1, justifyContent: "flex-end", gap: spacing.md },
  cardHeader: { position: "absolute", top: spacing.lg, left: spacing.lg, right: spacing.lg, flexDirection: "row", justifyContent: "space-between" },
  tierBadge: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.sm },
  tierBadgeText: { fontWeight: "900", letterSpacing: 1.5, fontSize: 11 },
  activeBadge: { flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: "#00331A", paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.sm },
  activeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  activeText: { color: colors.success, fontWeight: "800", letterSpacing: 1, fontSize: 10 },
  cardTitle: { color: colors.onSurface, fontSize: 26, fontWeight: "900", letterSpacing: 1 },
  cardDesc: { color: colors.onSurfaceSecondary, fontSize: 13, lineHeight: 18 },
  specRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.sm },
  spec: { flex: 1 },
  specLabel: { color: colors.onSurfaceTertiary, fontSize: 9, letterSpacing: 1.2, fontWeight: "700" },
  specValue: { color: colors.onSurface, fontSize: 14, fontWeight: "800", marginTop: 2 },
  cardFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.md },
  priceLabel: { color: colors.onSurfaceTertiary, fontSize: 10, letterSpacing: 1.2, fontWeight: "700" },
  priceValue: { color: colors.brandPrimary, fontSize: 24, fontWeight: "900" },
  startBtn: { paddingVertical: spacing.md, paddingHorizontal: spacing.xl, borderRadius: radius.md },
  startText: { fontWeight: "900", letterSpacing: 1.5 },

  disclaimer: { color: colors.onSurfaceTertiary, fontSize: 11, textAlign: "center", marginTop: spacing.lg, lineHeight: 16 },
});
