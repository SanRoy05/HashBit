import { Tabs, Redirect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/src/contexts/AuthContext";
import { useT } from "@/src/i18n";
import { colors } from "@/src/theme/tokens";
import { View, ActivityIndicator } from "react-native";

export default function TabsLayout() {
  const { uid, user, bootstrapping } = useAuth();
  const { t } = useT();

  if (bootstrapping || (uid && !user)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.brandPrimary} />
      </View>
    );
  }
  if (!uid) return <Redirect href="/(auth)/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surfaceSecondary,
          borderTopColor: colors.border, borderTopWidth: 1,
          height: 72, paddingTop: 8, paddingBottom: 12,
        },
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.onSurfaceTertiary,
        tabBarLabelStyle: { fontSize: 10, fontWeight: "700", letterSpacing: 0.8 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("tab_rig"), tabBarIcon: ({ color }) => <Ionicons name="speedometer" size={22} color={color} /> }} />
      <Tabs.Screen name="contracts" options={{ title: t("tab_plans"), tabBarIcon: ({ color }) => <Ionicons name="hardware-chip" size={22} color={color} /> }} />
      <Tabs.Screen name="wallet" options={{ title: t("tab_wallet"), tabBarIcon: ({ color }) => <Ionicons name="wallet" size={22} color={color} /> }} />
      <Tabs.Screen name="leaderboard" options={{ title: t("tab_rank"), tabBarIcon: ({ color }) => <Ionicons name="trophy" size={22} color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: t("tab_account"), tabBarIcon: ({ color }) => <Ionicons name="person-circle" size={22} color={color} /> }} />
    </Tabs>
  );
}
