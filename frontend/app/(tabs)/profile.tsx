import { useState, useCallback, useEffect } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, Modal, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";
import { useAuth } from "@/src/contexts/AuthContext";
import { useT, LOCALES, setLocale, Locale } from "@/src/i18n";
import { apiRequest, UserPublic } from "@/src/services/api";
import { colors, spacing, radius } from "@/src/theme/tokens";

const COUNTRIES = [
  { code: "US", name: "United States", flag: "🇺🇸" },
  { code: "IN", name: "India", flag: "🇮🇳" },
  { code: "GB", name: "United Kingdom", flag: "🇬🇧" },
  { code: "DE", name: "Germany", flag: "🇩🇪" },
  { code: "FR", name: "France", flag: "🇫🇷" },
  { code: "JP", name: "Japan", flag: "🇯🇵" },
  { code: "CN", name: "China", flag: "🇨🇳" },
  { code: "BR", name: "Brazil", flag: "🇧🇷" },
  { code: "AE", name: "UAE", flag: "🇦🇪" },
  { code: "SA", name: "Saudi Arabia", flag: "🇸🇦" },
  { code: "ES", name: "Spain", flag: "🇪🇸" },
  { code: "MX", name: "Mexico", flag: "🇲🇽" },
  { code: "CA", name: "Canada", flag: "🇨🇦" },
  { code: "AU", name: "Australia", flag: "🇦🇺" },
  { code: "SG", name: "Singapore", flag: "🇸🇬" },
  { code: "ZA", name: "South Africa", flag: "🇿🇦" },
  { code: "NG", name: "Nigeria", flag: "🇳🇬" },
  { code: "RU", name: "Russia", flag: "🇷🇺" },
];

export default function Profile() {
  const { user, logout, refresh, setUser } = useAuth();
  const { t } = useT();
  const router = useRouter();

  const [langModal, setLangModal] = useState(false);
  const [countryModal, setCountryModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleLogout = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await logout();
    router.replace("/(auth)/login");
  };

  const copyCode = async () => {
    if (!user?.referral_code) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await Clipboard.setStringAsync(user.referral_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const changeLang = async (code: Locale) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await setLocale(code);
    try {
      const u = await apiRequest<UserPublic>("/auth/language", { method: "PUT", body: { language: code } });
      setUser(u);
    } catch {}
    setLangModal(false);
  };

  const changeCountry = async (code: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const u = await apiRequest<UserPublic>("/auth/country", { method: "PUT", body: { country: code } });
      setUser(u);
    } catch {}
    setCountryModal(false);
  };

  const currentLang = LOCALES.find((l) => l.code === user?.language) || LOCALES[0];
  const currentCountry = COUNTRIES.find((c) => c.code === user?.country) || COUNTRIES[0];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{(user?.name?.[0] ?? user?.email[0] ?? "?").toUpperCase()}</Text>
          </View>
          <Text style={styles.name} testID="profile-name">{user?.name ?? "Miner"}</Text>
          <Text style={styles.email} testID="profile-email">{user?.email}</Text>
        </View>

        {/* Referral Program */}
        <Text style={styles.section}>{t("referral_program")}</Text>
        <View style={styles.referralCard}>
          <Text style={styles.referralPerk}>{t("referral_perk_text")}</Text>

          <Text style={styles.refLabel}>{t("your_referral_code")}</Text>
          <View style={styles.codeRow}>
            <View style={styles.codeBox}>
              <Text style={styles.codeText} testID="referral-code">{user?.referral_code}</Text>
            </View>
            <Pressable
              testID="copy-referral-button"
              onPress={copyCode}
              style={({ pressed }) => [styles.copyBtn, pressed && { opacity: 0.85 }]}
            >
              <Ionicons name={copied ? "checkmark" : "copy-outline"} size={16} color={colors.onBrandPrimary} />
              <Text style={styles.copyText}>{copied ? t("copied") : t("copy")}</Text>
            </Pressable>
          </View>

          <View style={styles.refStats}>
            <Stat label={t("referrals_count", { count: user?.referrals_count ?? 0 })} icon="people" />
            <Stat label={`${(user?.referral_earnings_btc ?? 0).toFixed(8)} BTC`} icon="cash" subLabel={t("referral_earnings")} />
            <Stat label={`+${user?.permanent_bonus_ghs ?? 0} GH/s`} icon="flash" subLabel={t("permanent_bonus")} />
          </View>
        </View>

        {/* Preferences */}
        <Text style={styles.section}>{t("account_section")}</Text>
        <View style={styles.menu}>
          <Pressable
            testID="lang-row"
            onPress={() => setLangModal(true)}
            style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: colors.surfaceTertiary }]}
          >
            <Ionicons name="language-outline" size={20} color={colors.brandPrimary} />
            <Text style={styles.menuLabel}>{t("language")}</Text>
            <Text style={styles.menuValue}>{currentLang.native}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Pressable>
          <Pressable
            testID="country-row"
            onPress={() => setCountryModal(true)}
            style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: colors.surfaceTertiary }]}
          >
            <Ionicons name="globe-outline" size={20} color={colors.brandPrimary} />
            <Text style={styles.menuLabel}>{t("country")}</Text>
            <Text style={styles.menuValue}>{currentCountry.flag} {user?.currency}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Pressable>
          <View style={styles.menuItem}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.brandPrimary} />
            <Text style={styles.menuLabel}>{t("security")}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </View>
          <View style={styles.menuItem}>
            <Ionicons name="help-circle-outline" size={20} color={colors.brandPrimary} />
            <Text style={styles.menuLabel}>{t("help_support")}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </View>
        </View>

        <Text style={styles.section}>{t("about")}</Text>
        <View style={styles.menu}>
          <View style={[styles.menuItem, { alignItems: "flex-start" }]}>
            <Ionicons name="information-circle-outline" size={20} color={colors.brandPrimary} />
            <Text style={[styles.menuLabel, { flex: 1 }]}>{t("disclaimer")}</Text>
          </View>
        </View>

        <Pressable
          testID="logout-button"
          onPress={handleLogout}
          style={({ pressed }) => [styles.logoutBtn, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="log-out-outline" size={20} color={colors.error} />
          <Text style={styles.logoutText}>{t("logout")}</Text>
        </Pressable>

        <Text style={styles.version}>CloudHash · v1.1.0</Text>
      </ScrollView>

      {/* Language Modal */}
      <Modal visible={langModal} transparent animationType="slide" onRequestClose={() => setLangModal(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setLangModal(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>{t("language")}</Text>
            {LOCALES.map((l) => (
              <Pressable
                key={l.code}
                testID={`lang-${l.code}`}
                onPress={() => changeLang(l.code)}
                style={[styles.sheetItem, l.code === user?.language && styles.sheetItemActive]}
              >
                <Text style={styles.sheetItemText}>{l.native}</Text>
                <Text style={styles.sheetItemMeta}>{l.name}</Text>
                {l.code === user?.language && <Ionicons name="checkmark" size={20} color={colors.brandPrimary} />}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Country Modal */}
      <Modal visible={countryModal} transparent animationType="slide" onRequestClose={() => setCountryModal(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setCountryModal(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetTitle}>{t("country")}</Text>
            <ScrollView style={{ maxHeight: 400 }}>
              {COUNTRIES.map((c) => (
                <Pressable
                  key={c.code}
                  testID={`country-${c.code}`}
                  onPress={() => changeCountry(c.code)}
                  style={[styles.sheetItem, c.code === user?.country && styles.sheetItemActive]}
                >
                  <Text style={{ fontSize: 22 }}>{c.flag}</Text>
                  <Text style={styles.sheetItemText}>{c.name}</Text>
                  <Text style={styles.sheetItemMeta}>{c.code === "IN" ? "INR" : "USD"}</Text>
                  {c.code === user?.country && <Ionicons name="checkmark" size={20} color={colors.brandPrimary} />}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function Stat({ label, icon, subLabel }: { label: string; icon: any; subLabel?: string }) {
  return (
    <View style={styles.statBox}>
      <Ionicons name={icon} size={16} color={colors.brandPrimary} />
      <Text style={styles.statValue} numberOfLines={1}>{label}</Text>
      {subLabel ? <Text style={styles.statSub} numberOfLines={1}>{subLabel}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl },

  headerCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.xl, alignItems: "center", borderWidth: 1, borderColor: colors.border, gap: spacing.xs },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.brandPrimary },
  avatarText: { color: colors.brandPrimary, fontWeight: "900", fontSize: 28 },
  name: { color: colors.onSurface, fontSize: 20, fontWeight: "800", marginTop: spacing.sm },
  email: { color: colors.onSurfaceSecondary },

  section: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 2, fontWeight: "800", marginTop: spacing.xl, marginBottom: spacing.sm, paddingHorizontal: spacing.xs },

  referralCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.lg, borderWidth: 1, borderColor: colors.brandPrimary, gap: spacing.md },
  referralPerk: { color: colors.onSurfaceSecondary, fontSize: 12, lineHeight: 18 },
  refLabel: { color: colors.onSurfaceTertiary, fontSize: 10, letterSpacing: 1.5, fontWeight: "800" },
  codeRow: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  codeBox: { flex: 1, padding: spacing.md, backgroundColor: colors.brandTertiary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.brandPrimary },
  codeText: { color: colors.brandPrimary, fontSize: 20, fontWeight: "900", letterSpacing: 3, textAlign: "center" },
  copyBtn: { flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: colors.brandPrimary, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: radius.md },
  copyText: { color: colors.onBrandPrimary, fontWeight: "900", letterSpacing: 1, fontSize: 11 },

  refStats: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  statBox: { flex: 1, backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, gap: spacing.xs, alignItems: "flex-start" },
  statValue: { color: colors.onSurface, fontWeight: "900", fontSize: 13 },
  statSub: { color: colors.onSurfaceTertiary, fontSize: 9, letterSpacing: 1, fontWeight: "700" },

  menu: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  menuItem: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  menuLabel: { color: colors.onSurface, flex: 1, fontWeight: "600" },
  menuValue: { color: colors.onSurfaceSecondary, fontWeight: "700" },

  logoutBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: "transparent", borderWidth: 1, borderColor: colors.error, padding: spacing.lg, borderRadius: radius.md, marginTop: spacing.xl },
  logoutText: { color: colors.error, fontWeight: "900", letterSpacing: 2 },

  version: { color: colors.onSurfaceTertiary, textAlign: "center", marginTop: spacing.xl, fontSize: 11 },

  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.surfaceSecondary, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.lg, paddingBottom: spacing.xxl, borderTopWidth: 1, borderColor: colors.border },
  sheetTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "900", letterSpacing: 1, marginBottom: spacing.lg },
  sheetItem: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  sheetItemActive: { backgroundColor: colors.brandTertiary, borderRadius: radius.sm },
  sheetItemText: { color: colors.onSurface, flex: 1, fontWeight: "700" },
  sheetItemMeta: { color: colors.onSurfaceTertiary, fontSize: 12, fontWeight: "700" },
});
