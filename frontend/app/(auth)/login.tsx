import { useState } from "react";
import {
  View, Text, TextInput, Pressable, StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView, Image,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, Link } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/src/contexts/AuthContext";
import { useT } from "@/src/i18n";
import { colors, spacing, radius } from "@/src/theme/tokens";

export default function LoginScreen() {
  const router = useRouter();
  const { login, loading } = useAuth();
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    try {
      await login(email.trim(), password);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e.message || t("err_login_failed"));
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.surface }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <LinearGradient
          colors={["#1a1206", "#0B0E14"]}
          style={styles.heroGradient}
        >
          <View style={styles.logoRow}>
            <View style={styles.logoBadge}>
              <Ionicons name="flash" size={28} color={colors.onBrandPrimary} />
            </View>
            <Text style={styles.brand} testID="brand-text">{t("brand")}</Text>
          </View>
          <Text style={styles.tagline}>{t("tagline")}</Text>
        </LinearGradient>

        <View style={styles.form}>
          <Text style={styles.title}>{t("welcome_back")}</Text>
          <Text style={styles.subtitle}>{t("sign_in_subtitle")}</Text>

          {error && (
            <View style={styles.errorBox} testID="login-error">
              <Ionicons name="alert-circle" size={16} color={colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Text style={styles.label}>{t("email")}</Text>
          <TextInput
            testID="login-email-input"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={colors.onSurfaceTertiary}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.input}
          />

          <Text style={styles.label}>{t("password")}</Text>
          <TextInput
            testID="login-password-input"
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={colors.onSurfaceTertiary}
            secureTextEntry
            style={styles.input}
          />

          <Pressable
            testID="login-submit-button"
            onPress={submit}
            disabled={loading}
            style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.primaryBtnText}>{loading ? t("signing_in") : t("sign_in")}</Text>
          </Pressable>

          <View style={styles.switchRow}>
            <Text style={styles.switchText}>{t("new_to_cloudhash")}</Text>
            <Link href="/(auth)/register" asChild>
              <Pressable testID="goto-register-button">
                <Text style={styles.switchLink}>{t("create_account")}</Text>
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
  heroGradient: {
    paddingTop: spacing.xxxl + spacing.lg,
    paddingBottom: spacing.xxl,
    paddingHorizontal: spacing.lg,
  },
  logoRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  logoBadge: {
    width: 48, height: 48, borderRadius: radius.md,
    backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center",
  },
  brand: { color: colors.onSurface, fontSize: 24, fontWeight: "900", letterSpacing: 3 },
  tagline: { color: colors.onSurfaceSecondary, fontSize: 13, marginTop: spacing.sm, letterSpacing: 1 },
  form: { padding: spacing.lg, gap: spacing.sm },
  title: { color: colors.onSurface, fontSize: 28, fontWeight: "800", marginTop: spacing.md },
  subtitle: { color: colors.onSurfaceSecondary, fontSize: 14, marginBottom: spacing.lg },
  label: {
    color: colors.onSurfaceTertiary, fontSize: 11, fontWeight: "700",
    letterSpacing: 1.5, marginTop: spacing.md, marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1, borderColor: colors.border,
    color: colors.onSurface, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderRadius: radius.md, fontSize: 16,
  },
  primaryBtn: {
    backgroundColor: colors.brandPrimary, padding: spacing.lg, borderRadius: radius.md,
    alignItems: "center", marginTop: spacing.xl,
  },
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
  disclaimer: {
    color: colors.onSurfaceTertiary, fontSize: 11, textAlign: "center",
    marginTop: spacing.xl, lineHeight: 16,
  },
});
