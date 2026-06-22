import { useState } from "react";
import {
  View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, Link } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/src/contexts/AuthContext";
import { useT } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme/tokens";

export default function RegisterScreen() {
  const router = useRouter();
  const { register, loading } = useAuth();
  const { t } = useT();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (password.length < 6) {
      setError(t("err_password_short"));
      return;
    }
    try {
      await register(email.trim(), password, name.trim() || undefined, referralCode.trim() || undefined);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e.message || t("err_register_failed"));
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.surface }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <LinearGradient colors={["#1a1206", "#0B0E14"]} style={styles.heroGradient}>
          <View style={styles.logoRow}>
            <View style={styles.logoBadge}>
              <Ionicons name="flash" size={28} color={colors.onBrandPrimary} />
            </View>
            <Text style={styles.brand}>CLOUDHASH</Text>
          </View>
          <Text style={styles.tagline}>Start mining in 60 seconds</Text>
        </LinearGradient>

        <View style={styles.form}>
          <Text style={styles.title}>Create account</Text>
          <Text style={styles.subtitle}>Claim your free Starter Rig (50 GH/s)</Text>

          {error && (
            <View style={styles.errorBox} testID="register-error">
              <Ionicons name="alert-circle" size={16} color={colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Text style={styles.label}>{t("name_optional")}</Text>
          <TextInput
            testID="register-name-input"
            value={name} onChangeText={setName}
            placeholder="Satoshi" placeholderTextColor={colors.onSurfaceTertiary}
            style={styles.input}
          />

          <Text style={styles.label}>{t("email")}</Text>
          <TextInput
            testID="register-email-input"
            value={email} onChangeText={setEmail}
            placeholder="you@example.com" placeholderTextColor={colors.onSurfaceTertiary}
            keyboardType="email-address" autoCapitalize="none" style={styles.input}
          />

          <Text style={styles.label}>{t("password")}</Text>
          <TextInput
            testID="register-password-input"
            value={password} onChangeText={setPassword}
            placeholder="••••••••" placeholderTextColor={colors.onSurfaceTertiary}
            secureTextEntry style={styles.input}
          />

          <Text style={styles.label}>{t("referral_code_optional")}</Text>
          <TextInput
            testID="register-referral-input"
            value={referralCode} onChangeText={(v) => setReferralCode(v.toUpperCase())}
            placeholder="ABCD1234" placeholderTextColor={colors.onSurfaceTertiary}
            autoCapitalize="characters" style={styles.input} maxLength={12}
          />

          <Pressable
            testID="register-submit-button"
            onPress={submit} disabled={loading}
            style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.primaryBtnText}>{loading ? t("creating") : t("create_account_btn")}</Text>
          </Pressable>

          <View style={styles.switchRow}>
            <Text style={styles.switchText}>{t("already_have_account")}</Text>
            <Link href="/(auth)/login" asChild>
              <Pressable testID="goto-login-button">
                <Text style={styles.switchLink}>{t("sign_in")}</Text>
              </Pressable>
            </Link>
          </View>

          <Text style={styles.disclaimer}>{t("disclaimer")}</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.surface },
  heroGradient: { paddingTop: spacing.xxxl + spacing.lg, paddingBottom: spacing.xxl, paddingHorizontal: spacing.lg },
  logoRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  logoBadge: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  brand: { color: colors.onSurface, fontSize: 24, fontWeight: "900", letterSpacing: 3 },
  tagline: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: spacing.sm, letterSpacing: 1 },
  form: { padding: spacing.lg, gap: spacing.sm },
  title: { color: colors.onSurface, fontSize: 28, fontWeight: "800", marginTop: spacing.md },
  subtitle: { color: colors.onSurfaceSecondary, fontSize: 14, marginBottom: spacing.lg },
  label: { color: colors.onSurfaceTertiary, fontSize: 11, fontWeight: "700", letterSpacing: 1.5, marginTop: spacing.md, marginBottom: spacing.xs },
  input: {
    backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border,
    color: colors.onSurface, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderRadius: radius.md, fontSize: 16,
  },
  primaryBtn: { backgroundColor: colors.brandPrimary, padding: spacing.lg, borderRadius: radius.md, alignItems: "center", marginTop: spacing.xl },
  primaryBtnText: { color: colors.onBrandPrimary, fontWeight: "900", letterSpacing: 2, fontSize: 14 },
  switchRow: { flexDirection: "row", justifyContent: "center", marginTop: spacing.xl },
  switchText: { color: colors.onSurfaceSecondary },
  switchLink: { color: colors.brandPrimary, fontWeight: "700" },
  errorBox: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    backgroundColor: "#3D0C07", padding: spacing.md, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.error, marginTop: spacing.sm,
  },
  errorText: { color: "#FFB4AE", flex: 1 },
  disclaimer: { color: colors.onSurfaceTertiary, fontSize: 11, textAlign: "center", marginTop: spacing.xl, lineHeight: 16 },
});
