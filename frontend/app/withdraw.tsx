import { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, Stack } from "expo-router";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { withdrawSats, subscribeWithdrawals, fetchBtcPrice, Transaction } from "@/src/services/firestore";
import { useAuth } from "@/src/contexts/AuthContext";
import { colors, spacing, radius } from "@/src/theme/tokens";

const MIN_SATS = 20;
const MAX_SATS = 2500;

type Invoice = { invoice: string; amount_sats: number; fee_sats: number; net_sats: number; expires_in_minutes: number; tx_id: string } | null;

export default function WithdrawScreen() {
  const { user, uid } = useAuth();
  const router = useRouter();
  const [price, setPrice] = useState<{ usd: number } | null>(null);
  const [amount, setAmount] = useState("100");
  const [lnAddr, setLnAddr] = useState("");
  const [creating, setCreating] = useState(false);
  const [invoice, setInvoice] = useState<Invoice>(null);
  const [history, setHistory] = useState<Transaction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const btc = user?.btc_balance ?? 0;
  const balanceSats = Math.floor(btc * 1e8);
  const inrPerBtc = (price?.usd ?? 0) * 83;

  const amountNum = parseInt(amount || "0", 10) || 0;
  const feeSats = useMemo(() => amountNum < MIN_SATS ? 0 : Math.max(2, Math.min(5, 2 + (amountNum % 4))), [amountNum]);
  const netSats = Math.max(0, amountNum - feeSats);

  let validation: { ok: boolean; msg?: string } = { ok: true };
  if (amountNum < MIN_SATS) validation = { ok: false, msg: `Minimum is ${MIN_SATS} sats` };
  else if (amountNum > MAX_SATS) validation = { ok: false, msg: `Maximum is ${MAX_SATS} sats` };
  else if (amountNum > balanceSats) validation = { ok: false, msg: `Exceeds balance (${balanceSats.toLocaleString()} sats)` };
  else if (!lnAddr.trim()) validation = { ok: false, msg: "Lightning address required" };

  useEffect(() => {
    fetchBtcPrice().then(setPrice).catch(() => {});
    if (!uid) return;
    return subscribeWithdrawals(uid, (h) => setHistory(h.slice(0, 5)));
  }, [uid]);

  const start = async () => {
    if (!uid || !validation.ok) { setError(validation.msg || "Invalid"); return; }
    setError(null); setSuccess(null); setCreating(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await new Promise((r) => setTimeout(r, 1500));
      const inv = await withdrawSats(uid, amountNum, lnAddr.trim());
      setInvoice(inv);
    } catch (e: any) { setError(e.message || "Failed"); }
    finally { setCreating(false); }
  };

  const copyInvoice = async () => {
    if (!invoice) return;
    await Clipboard.setStringAsync(invoice.invoice);
    setCopied(true); setTimeout(() => setCopied(false), 1800);
  };

  const markPaid = () => {
    if (!invoice) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setSuccess(`${invoice.net_sats} sats sent!`);
    setInvoice(null); setAmount("100"); setLnAddr("");
  };

  const qrUrl = invoice ? `https://api.qrserver.com/v1/create-qr-code/?size=240x240&bgcolor=151A22&color=FFB020&qzone=2&data=${encodeURIComponent(invoice.invoice)}` : null;
  const totalWithdrawn = history.reduce((s, w) => s + (w.amount_sats || 0), 0);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} testID="withdraw-back" style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle}>LIGHTNING WITHDRAW</Text>
        <View style={{ width: 32 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.balCard}>
          <Text style={styles.balLabel}>AVAILABLE BALANCE</Text>
          <Text style={styles.balBtc}>{btc.toFixed(16)} BTC</Text>
          <View style={styles.balRow}>
            <View style={styles.balPill}>
              <Ionicons name="flash" size={14} color={colors.brandPrimary} />
              <Text style={styles.balPillText}>{balanceSats.toLocaleString()} sats</Text>
            </View>
            <View style={styles.balPill}>
              <Text style={[styles.balPillText, { color: colors.onSurfaceSecondary }]}>₹{(btc * inrPerBtc).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</Text>
            </View>
          </View>
        </View>

        {success && (
          <View style={styles.successBox}>
            <Ionicons name="checkmark-circle" size={20} color={colors.success} />
            <Text style={styles.successText}>{success}</Text>
          </View>
        )}

        {invoice ? (
          <View style={styles.invoiceCard}>
            <Text style={styles.invoiceTitle}>SCAN WITH YOUR LIGHTNING WALLET</Text>
            {qrUrl && (
              <View style={styles.qrWrap}>
                <Image source={{ uri: qrUrl }} style={styles.qr} contentFit="contain" />
              </View>
            )}
            <View style={styles.invoiceRow}>
              <Text style={styles.invoiceLabel}>AMOUNT</Text><Text style={styles.invoiceValue}>{invoice.amount_sats} sats</Text>
            </View>
            <View style={styles.invoiceRow}>
              <Text style={styles.invoiceLabel}>FEE</Text><Text style={[styles.invoiceValue, { color: colors.warning }]}>−{invoice.fee_sats} sats</Text>
            </View>
            <View style={[styles.invoiceRow, { borderBottomWidth: 0, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border }]}>
              <Text style={styles.invoiceLabel}>YOU RECEIVE</Text><Text style={[styles.invoiceValue, { color: colors.success, fontSize: 18 }]}>{invoice.net_sats} sats</Text>
            </View>
            <View style={styles.invoiceRow}><Text style={styles.invoiceLabel}>EXPIRES IN</Text><Text style={styles.invoiceValue}>{invoice.expires_in_minutes} min</Text></View>
            <View style={styles.invoiceStrWrap}><Text style={styles.invoiceStr} numberOfLines={2} ellipsizeMode="middle">{invoice.invoice}</Text></View>
            <View style={styles.btnRow}>
              <Pressable testID="copy-invoice-button" onPress={copyInvoice} style={({ pressed }) => [styles.ghostBtn, pressed && { opacity: 0.85 }]}>
                <Ionicons name={copied ? "checkmark" : "copy-outline"} size={18} color={colors.brandPrimary} />
                <Text style={styles.ghostBtnText}>{copied ? "COPIED" : "COPY INVOICE"}</Text>
              </Pressable>
              <Pressable testID="ive-paid-button" onPress={markPaid} style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}>
                <Ionicons name="checkmark-done" size={18} color={colors.onBrandPrimary} />
                <Text style={styles.primaryBtnText}>I'VE PAID</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.formCard}>
            <Text style={styles.section}>AMOUNT TO WITHDRAW (SATS)</Text>
            <TextInput testID="withdraw-amount-input" value={amount} onChangeText={(v) => setAmount(v.replace(/[^0-9]/g, ""))} placeholder={`${MIN_SATS}–${MAX_SATS}`} placeholderTextColor={colors.onSurfaceTertiary} keyboardType="number-pad" style={styles.input} />
            <View style={styles.quickRow}>
              {[20, 100, 500, 1000, 2500].map((q) => (
                <Pressable key={q} onPress={() => setAmount(String(q))} style={styles.quickChip}>
                  <Text style={styles.quickText}>{q}</Text>
                </Pressable>
              ))}
            </View>
            {amountNum >= MIN_SATS && (
              <View style={styles.feeBox}>
                <View style={styles.feeRow}><Text style={styles.feeLabel}>Estimated fee</Text><Text style={[styles.feeValue, { color: colors.warning }]}>−{feeSats} sats</Text></View>
                <View style={styles.feeRow}><Text style={styles.feeLabel}>You'll receive</Text><Text style={[styles.feeValue, { color: colors.success }]}>{netSats} sats after fee</Text></View>
              </View>
            )}
            <Text style={[styles.section, { marginTop: spacing.lg }]}>LIGHTNING WALLET ADDRESS</Text>
            <TextInput testID="ln-address-input" value={lnAddr} onChangeText={setLnAddr} placeholder="you@walletofsatoshi.com" placeholderTextColor={colors.onSurfaceTertiary} autoCapitalize="none" style={styles.input} />
            {error && <View style={styles.errBox}><Ionicons name="alert-circle" size={16} color={colors.error} /><Text style={styles.errText}>{error}</Text></View>}
            {!validation.ok && amountNum > 0 && <Text style={styles.warnText}>{validation.msg}</Text>}
            <Pressable testID="start-withdraw-button" disabled={!validation.ok || creating} onPress={start} style={({ pressed }) => [styles.primaryBtn, { marginTop: spacing.lg, opacity: !validation.ok || creating ? 0.5 : pressed ? 0.85 : 1 }]}>
              {creating ? (
                <>
                  <ActivityIndicator color={colors.onBrandPrimary} size="small" />
                  <Text style={styles.primaryBtnText}>CREATING LIGHTNING INVOICE...</Text>
                </>
              ) : (
                <>
                  <Ionicons name="flash" size={18} color={colors.onBrandPrimary} />
                  <Text style={styles.primaryBtnText}>WITHDRAW</Text>
                </>
              )}
            </Pressable>
          </View>
        )}

        <View style={styles.historyHead}>
          <Text style={styles.section}>RECENT WITHDRAWALS</Text>
          <Text style={styles.totalLabel}>Total: <Text style={styles.totalValue}>{totalWithdrawn.toLocaleString()} sats</Text></Text>
        </View>
        <View style={styles.historyCard}>
          {history.length === 0 ? <Text style={styles.emptyText}>No withdrawals yet.</Text> : history.map((w) => (
            <View key={w.id} style={styles.histRow}>
              <View style={[styles.histIcon, { backgroundColor: "#003318" }]}>
                <Ionicons name="flash" size={14} color={colors.success} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.histAmount}>{(w.amount_sats || 0).toLocaleString()} sats</Text>
                <Text style={styles.histTime}>{new Date(w.created_at).toLocaleString()}</Text>
              </View>
              <View style={[styles.statusPill, { backgroundColor: "#003318" }]}>
                <Text style={[styles.statusText, { color: colors.success }]}>{(w.status || "completed").toUpperCase()}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.disclaimer}>⚠️ Educational simulation. No real Lightning payments are made.</Text>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  backBtn: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "900", letterSpacing: 2 },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },
  balCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.brandPrimary, gap: spacing.sm },
  balLabel: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 1.5, fontWeight: "800" },
  balBtc: { color: colors.onSurface, fontWeight: "900", fontSize: 16, fontVariant: ["tabular-nums"] },
  balRow: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  balPill: { flexDirection: "row", alignItems: "center", gap: spacing.xs, backgroundColor: colors.brandTertiary, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill },
  balPillText: { color: colors.brandPrimary, fontWeight: "800", fontSize: 12 },
  successBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: "#003318", padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.success },
  successText: { color: colors.success, fontWeight: "800" },
  formCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, gap: spacing.sm },
  section: { color: colors.onSurfaceTertiary, fontSize: 11, letterSpacing: 1.5, fontWeight: "800" },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.onSurface, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md, fontSize: 16 },
  quickRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs, flexWrap: "wrap" },
  quickChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.surfaceTertiary, borderWidth: 1, borderColor: colors.border },
  quickText: { color: colors.onSurface, fontWeight: "700", fontSize: 12 },
  feeBox: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.md, gap: spacing.xs, borderWidth: 1, borderColor: colors.border },
  feeRow: { flexDirection: "row", justifyContent: "space-between" },
  feeLabel: { color: colors.onSurfaceSecondary, fontSize: 13 },
  feeValue: { color: colors.onSurface, fontWeight: "800", fontSize: 13 },
  errBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: "#3D0C07", padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.error, marginTop: spacing.md },
  errText: { color: "#FFB4AE", flex: 1 },
  warnText: { color: colors.warning, fontSize: 12, marginTop: spacing.sm },
  primaryBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, backgroundColor: colors.brandPrimary, padding: spacing.lg, borderRadius: radius.md, flex: 1 },
  primaryBtnText: { color: colors.onBrandPrimary, fontWeight: "900", letterSpacing: 1.5, fontSize: 13 },
  ghostBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.brandPrimary, flex: 1 },
  ghostBtnText: { color: colors.brandPrimary, fontWeight: "900", letterSpacing: 1.5, fontSize: 13 },
  invoiceCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.brandPrimary, gap: spacing.sm },
  invoiceTitle: { color: colors.brandPrimary, fontSize: 12, fontWeight: "900", letterSpacing: 2, textAlign: "center" },
  qrWrap: { alignItems: "center", justifyContent: "center", padding: spacing.lg, alignSelf: "center" },
  qr: { width: 240, height: 240, borderRadius: radius.sm },
  invoiceRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.divider },
  invoiceLabel: { color: colors.onSurfaceTertiary, fontSize: 11, fontWeight: "700", letterSpacing: 1.5 },
  invoiceValue: { color: colors.onSurface, fontWeight: "800", fontSize: 14 },
  invoiceStrWrap: { backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, marginTop: spacing.sm },
  invoiceStr: { color: colors.onSurfaceSecondary, fontSize: 11, fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace" },
  btnRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  historyHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { color: colors.onSurfaceTertiary, fontSize: 11, fontWeight: "700" },
  totalValue: { color: colors.brandPrimary, fontWeight: "900" },
  historyCard: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  emptyText: { color: colors.onSurfaceTertiary, padding: spacing.lg, textAlign: "center" },
  histRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider },
  histIcon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  histAmount: { color: colors.onSurface, fontWeight: "800" },
  histTime: { color: colors.onSurfaceTertiary, fontSize: 11, marginTop: 2 },
  statusPill: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.sm },
  statusText: { fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  disclaimer: { color: colors.onSurfaceTertiary, fontSize: 11, textAlign: "center", marginTop: spacing.md, lineHeight: 16 },
});
