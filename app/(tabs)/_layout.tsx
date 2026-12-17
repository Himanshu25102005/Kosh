import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/theme";
import { haptics } from "@/services/haptics";

type TabKey = "index" | "transactions" | "goals" | "analytics" | "manage";

const TAB_ICONS: Record<
  TabKey,
  { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap }
> = {
  index: { active: "home", inactive: "home-outline" },
  transactions: { active: "receipt", inactive: "receipt-outline" },
  goals: { active: "flag", inactive: "flag-outline" },
  analytics: { active: "bar-chart", inactive: "bar-chart-outline" },
  manage: { active: "grid", inactive: "grid-outline" },
};

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenListeners={{
        tabPress: () => {
          haptics.selection();
        },
      }}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 60 + bottomInset,
          paddingTop: 8,
          paddingBottom: bottomInset,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
          letterSpacing: 0.1,
        },
        tabBarItemStyle: {
          paddingHorizontal: 2,
        },
        tabBarIcon: ({ color, focused }) => {
          const pair = TAB_ICONS[route.name as TabKey];
          const iconName = pair ? (focused ? pair.active : pair.inactive) : "ellipse-outline";
          return <Ionicons name={iconName} size={21} color={color} />;
        },
      })}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="transactions" options={{ title: "Activity" }} />
      <Tabs.Screen name="goals" options={{ title: "Goals" }} />
      <Tabs.Screen name="analytics" options={{ title: "Insights" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", href: null }} />
      <Tabs.Screen name="manage" options={{ title: "Manage" }} />
    </Tabs>
  );
}
