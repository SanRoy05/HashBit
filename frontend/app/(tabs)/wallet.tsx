import { useEffect, useState, useCallback } from "react";
import {
  View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl, Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { apiRequest, Transaction, BtcPrice } from "@/src/services/api";
import { useAuth } from "@/src/contexts/AuthContext";
import { useT } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme/tokens";

type Filter = "all" | "rewards" | "purchases";

export default function Wallet() {
  const { user, refresh } = useAuth();
  const { t } = useT();
  const router = useRouter();
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [price, setPrice] = useState<BtcPrice | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(async () => {
    try {
      const [t, p] = await Promise.all([
        apiRequest<Transaction[]>("/transactions"),
        apiRequest<BtcPrice>("/price/btc", { auth: false }),
      ]);
      setTxs(t);
      setPrice(p);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), refresh()]);
    setRefreshing(false);
  };

  const filtered = txs.filter((t) =>
    filter === "all" ? true : filter === "rewards" ? t.type === "reward" : t.type !== "reward",
  );

  const btc = user?.btc_balance ?? 0;
  const usd = btc * (price?.usd ?? 0);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
        stickyHeaderIndices={[1]}
      >
        {/* Balance hero */}
        <LinearGradient colors={["#1a1206", "#0B0E14"]} style={styles.balanceCard}>
          <Text style={styles.label}>{t("total_balance")}</Text>
          <Text style={styles.btcValue} testID="wallet-btc-balance">{btc.toFixed(8)} BTC</Text>
          <Text style={styles.usdValue}>≈ ${usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>

          <View style={styles.actionRow}>
            <Pressable
              testID="wallet-withdraw-button"
              style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.85 }]}
              onPress={() => router.push("/withdraw")}
            >
              <Ionicons name="arrow-up" size={18} color={colors.onBrandPrimary} />
              <Text style={styles.actionText}>{t("withdraw")}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.actionBtnGhost, pressed && { opacity: 0.85 }]}
              onPress={() => null}
            >
              <Ionicons name="copy-outline" size={18} color={colors.brandPrimary} />
              <Text style={styles.actionTextGhost}>{t("address")}</Text>
            </Pressable>
          </View>
        </LinearGradient>

        {/* Sticky filter row */}
        <View style={styles.filterWrap}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
            {(["all", "rewards", "purchases"] as Filter[]).map((f) => (
              <Pressable
                key={f}
                testID={`filter-${f}`}
                onPress={() => setFilter(f)}
                style={[styles.chip, filter === f && styles.chipActive]}
              >
                <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                  {f === "all" ? t("filter_all") : f === "rewards" ? t("filter_rewards") : t("filter_purchases")}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Transactions */}
        <View style={styles.txCard}>
          {loading ? (
            <ActivityIndicator color={colors.brandPrimary} style={{ padding: spacing.xl }} />
          ) : filtered.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="receipt-outline" size={48} color={colors.onSurfaceTertiary} />
              <Text style={styles.emptyTitle}>{t("no_transactions")}</Text>
              <Text style={styles.emptySub}>{t("no_transactions_sub")}</Text>
            </View>
          ) : (
            filtered.map((tx) => (
              <View key={tx.id} style={styles.txRow}>
                <View style={[styles.txIcon, { backgroundColor: tx.type === "reward" ? "#003318" : colors.surfaceTertiary }]}>
                  <Ionicons
                    name={tx.type === "reward" ? "arrow-down" : "card"}
                    size={16}
                    color={tx.type === "reward" ? colors.success : colors.onSurfaceSecondary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txDesc} numberOfLines={1}>{tx.description}</Text>
                  <Text style={styles.txTime}>{new Date(tx.created_at).toLocaleString()}</Text>
                </View>
                <Text style={[styles.txAmount, { color: tx.type === "reward" ? colors.success : colors.onSurface }]}>
                  {tx.amount_btc > 0 ? `+${tx.amount_btc.toFixed(8)}` : "—"}
                </Text>
              </View>
            ))
          )}
        </View>

        <Text style={styles.disclaimer}>{t("withdrawals_disabled")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  scroll: { paddingBottom: spacing.xxxl },

  balanceCard: { margin: spacing.lg, padding: spacing.xl, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, alignItems: "center" },
  label: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 2, fontWeight: "700" },
  btcValue: { color: colors.onSurface, fontSize: 32, fontWeight: "900", marginTop: spacing.sm, letterSpacing: 1 },
  usdValue: { color: colors.brandPrimary, fontSize: 16, fontWeight: "700", marginTop: spacing.xs },
  actionRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xl, width: "100%" },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brandPrimary, padding: spacing.md, borderRadius: radius.md },
  actionText: { color: colors.onBrandPrimary, fontWeight: "900", letterSpacing: 1.5 },
  actionBtnGhost: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: "transparent", padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.brandPrimary },
  actionTextGhost: { color: colors.brandPrimary, fontWeight: "900", letterSpacing: 1.5 },

  filterWrap: { backgroundColor: colors.surface, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  chipsRow: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  chip: { height: 36, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  chipActive: { backgroundColor: colors.brandTertiary, borderColor: colors.brandPrimary },
  chipText: { color: colors.onSurfaceSecondary, fontWeight: "700", letterSpacing: 1.2, fontSize: 11 },
  chipTextActive: { color: colors.brandPrimary },

  txCard: { backgroundColor: colors.surfaceSecondary, marginHorizontal: spacing.lg, marginTop: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  txRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  txIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  txDesc: { color: colors.onSurface, fontWeight: "600" },
  txTime: { color: colors.onSurfaceTertiary, fontSize: 11, marginTop: 2 },
  txAmount: { fontWeight: "800", fontSize: 13 },

  emptyState: { padding: spacing.xxl, alignItems: "center", gap: spacing.sm },
  emptyTitle: { color: colors.onSurface, fontWeight: "800", fontSize: 16, marginTop: spacing.sm },
  emptySub: { color: colors.onSurfaceSecondary, textAlign: "center" },

  disclaimer: { color: colors.onSurfaceTertiary, fontSize: 11, textAlign: "center", marginTop: spacing.xl, marginHorizontal: spacing.lg, lineHeight: 16 },
});
