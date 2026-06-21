import { View, Text, StyleSheet, Pressable, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { useAuth } from "@/src/contexts/AuthContext";
import { colors, spacing, radius } from "@/src/theme/tokens";

export default function Profile() {
  const { user, logout } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await logout();
    router.replace("/(auth)/login");
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{(user?.name?.[0] ?? user?.email[0] ?? "?").toUpperCase()}</Text>
          </View>
          <Text style={styles.name} testID="profile-name">{user?.name ?? "Miner"}</Text>
          <Text style={styles.email} testID="profile-email">{user?.email}</Text>
          <View style={styles.refBadge}>
            <Ionicons name="people" size={14} color={colors.brandPrimary} />
            <Text style={styles.refText}>REFERRAL · {user?.referral_code}</Text>
          </View>
        </View>

        <Text style={styles.section}>ACCOUNT</Text>
        <View style={styles.menu}>
          <MenuItem icon="shield-checkmark-outline" label="Security" />
          <MenuItem icon="notifications-outline" label="Notifications" />
          <MenuItem icon="language-outline" label="Language" />
          <MenuItem icon="help-circle-outline" label="Help & Support" />
        </View>

        <Text style={styles.section}>ABOUT</Text>
        <View style={styles.menu}>
          <View style={styles.menuItem}>
            <Ionicons name="information-circle-outline" size={20} color={colors.brandPrimary} />
            <Text style={styles.menuLabel}>Disclaimer</Text>
          </View>
          <View style={styles.disclaimerBox}>
            <Text style={styles.disclaimerText}>
              CloudHash is an educational simulation that demonstrates how cloud-mining
              dashboards work. No real Bitcoin is mined, stored, or transferred. All
              balances, hash rates and contracts are virtual.
            </Text>
          </View>
        </View>

        <Pressable
          testID="logout-button"
          onPress={handleLogout}
          style={({ pressed }) => [styles.logoutBtn, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.error} />
          <Text style={styles.logoutText}>LOG OUT</Text>
        </Pressable>

        <Text style={styles.version}>CloudHash · v1.0.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function MenuItem({ icon, label }: { icon: any; label: string }) {
  return (
    <View style={styles.menuItem}>
      <Ionicons name={icon} size={20} color={colors.brandPrimary} />
      <Text style={styles.menuLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl },

  headerCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.xl, alignItems: "center", borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.brandPrimary },
  avatarText: { color: colors.brandPrimary, fontWeight: "900", fontSize: 28 },
  name: { color: colors.onSurface, fontSize: 20, fontWeight: "800", marginTop: spacing.sm },
  email: { color: colors.onSurfaceSecondary },
  refBadge: { flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: colors.brandTertiary, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill, marginTop: spacing.sm },
  refText: { color: colors.brandPrimary, fontWeight: "800", fontSize: 11, letterSpacing: 1 },

  section: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginTop: spacing.xl, marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  menu: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  menuItem: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  menuLabel: { color: colors.onSurface, flex: 1, fontWeight: "600" },

  disclaimerBox: { padding: spacing.lg },
  disclaimerText: { color: colors.onSurfaceSecondary, fontSize: 12, lineHeight: 18 },

  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: "transparent", borderWidth: 1, borderColor: colors.error, padding: spacing.lg, borderRadius: radius.md, marginTop: spacing.xl },
  logoutText: { color: colors.error, fontWeight: "900", letterSpacing: 2 },

  version: { color: colors.onSurfaceTertiary, textAlign: "center", marginTop: spacing.xl, fontSize: 11 },
});
