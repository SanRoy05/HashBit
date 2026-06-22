import { useEffect, useState, useCallback } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { apiRequest, LeaderboardEntry } from "@/src/services/api";
import { useAuth } from "@/src/contexts/AuthContext";
import { useT } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme/tokens";

type Tab = "earnings" | "hashrate";

const flag = (cc: string) =>
  cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 127397 + c.charCodeAt(0))) : "🌐";

export default function Leaderboard() {
  const { user } = useAuth();
  const { t } = useT();
  const [tab, setTab] = useState<Tab>("earnings");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (type: Tab) => {
    setLoading(true);
    try {
      const data = await apiRequest<LeaderboardEntry[]>(`/leaderboard?type=${type}&limit=50`);
      setEntries(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(tab); }, [tab, load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load(tab);
    setRefreshing(false);
  };

  const myEntry = entries.find((e) => e.name === (user?.name || user?.email?.split("@")[0]));

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Ionicons name="trophy" size={24} color={colors.brandPrimary} />
          <Text style={styles.title}>{t("leaderboard")}</Text>
        </View>

        <View style={styles.tabRow}>
          <Pressable
            testID="leaderboard-tab-earnings"
            onPress={() => setTab("earnings")}
            style={[styles.tab, tab === "earnings" && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === "earnings" && styles.tabTextActive]}>
              {t("top_earners")}
            </Text>
          </Pressable>
          <Pressable
            testID="leaderboard-tab-hashrate"
            onPress={() => setTab("hashrate")}
            style={[styles.tab, tab === "hashrate" && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === "hashrate" && styles.tabTextActive]}>
              {t("top_hashers")}
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
      >
        <View style={styles.tableHead}>
          <Text style={[styles.col, styles.colRank]}>#</Text>
          <Text style={[styles.col, styles.colName]}>{t("miner")}</Text>
          <Text style={[styles.col, styles.colValue]}>
            {tab === "earnings" ? t("earned") : t("hashrate_col")}
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.xxl }} />
        ) : entries.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="trophy-outline" size={48} color={colors.onSurfaceTertiary} />
            <Text style={styles.emptyText}>{t("no_leaders")}</Text>
          </View>
        ) : (
          entries.map((e) => {
            const isMe = myEntry?.rank === e.rank;
            return (
              <View
                key={`${e.rank}-${e.name}`}
                style={[styles.row, isMe && styles.rowMe]}
                testID={`leaderboard-row-${e.rank}`}
              >
                <View style={styles.colRank}>
                  {e.rank <= 3 ? (
                    <View style={[styles.medal, { backgroundColor: e.rank === 1 ? "#FFD700" : e.rank === 2 ? "#C0C0C0" : "#CD7F32" }]}>
                      <Text style={styles.medalText}>{e.rank}</Text>
                    </View>
                  ) : (
                    <Text style={styles.rankText}>{e.rank}</Text>
                  )}
                </View>
                <View style={[styles.colName, { flexDirection: "row", alignItems: "center", gap: spacing.sm }]}>
                  <Text style={styles.flag}>{flag(e.country)}</Text>
                  <Text style={styles.name} numberOfLines={1}>{e.name}</Text>
                </View>
                <Text style={[styles.col, styles.colValue, styles.valueText]} numberOfLines={1}>
                  {tab === "earnings"
                    ? `${e.total_earned.toFixed(8)}`
                    : `${e.hash_rate_ghs.toLocaleString()} GH/s`}
                </Text>
              </View>
            );
          })
        )}

        <Text style={styles.disclaimer}>{t("disclaimer")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider, gap: spacing.md },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { color: colors.onSurface, fontSize: 22, fontWeight: "900", letterSpacing: 2 },

  tabRow: { flexDirection: "row", gap: spacing.sm },
  tab: { flex: 1, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, alignItems: "center" },
  tabActive: { backgroundColor: colors.brandTertiary, borderColor: colors.brandPrimary },
  tabText: { color: colors.onSurfaceSecondary, fontWeight: "700", letterSpacing: 1, fontSize: 11 },
  tabTextActive: { color: colors.brandPrimary },

  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  tableHead: { flexDirection: "row", paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  col: { color: colors.onSurfaceTertiary, fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  colRank: { width: 40, alignItems: "flex-start" },
  colName: { flex: 1 },
  colValue: { width: 110, textAlign: "right" },

  row: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.md, paddingHorizontal: spacing.md, backgroundColor: colors.surfaceSecondary, borderRadius: radius.sm, marginBottom: spacing.xs, borderWidth: 1, borderColor: colors.divider },
  rowMe: { borderColor: colors.brandPrimary, backgroundColor: colors.brandTertiary },

  medal: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  medalText: { color: "#000", fontWeight: "900", fontSize: 12 },
  rankText: { color: colors.onSurfaceSecondary, fontSize: 14, fontWeight: "800", paddingLeft: spacing.xs },

  flag: { fontSize: 20 },
  name: { color: colors.onSurface, fontWeight: "700", flex: 1 },
  valueText: { color: colors.brandPrimary, fontWeight: "900", fontSize: 13 },

  empty: { alignItems: "center", paddingVertical: spacing.xxxl, gap: spacing.md },
  emptyText: { color: colors.onSurfaceTertiary },
  disclaimer: { color: colors.onSurfaceTertiary, fontSize: 11, textAlign: "center", marginTop: spacing.xl, lineHeight: 16 },
});
