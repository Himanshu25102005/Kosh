import { useEffect } from "react";
import { Platform, StyleSheet } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import * as NavigationBar from "expo-navigation-bar";
import { BalanceVisibilityProvider } from "@/components/BalanceVisibilityContext";
import { ToastProvider } from "@/components/ToastContext";
import { getPlanningSummary } from "@/repositories/planningRepository";
import { listRecurringPayments } from "@/repositories/recurringRepository";
import { scheduleDailyTransactionReminders } from "@/services/dailyTransactionReminders";
import { reconcileRecurringReminders } from "@/services/recurringReminders";
import { colors } from "@/theme";

export default function RootLayout() {
  useEffect(() => {
    void getPlanningSummary()
      .then((summary) => scheduleDailyTransactionReminders(summary.profile.name))
      .catch(() => undefined);

    void listRecurringPayments(true)
      .then((payments) => reconcileRecurringReminders(payments))
      .catch(() => undefined);

    if (Platform.OS === "android") {
      void NavigationBar.setButtonStyleAsync("light").catch(() => undefined);
    }
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <BottomSheetModalProvider>
          <BalanceVisibilityProvider>
            <ToastProvider>
              <StatusBar style="light" backgroundColor={colors.background} />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.background },
                  animation: "fade",
                }}
              />
            </ToastProvider>
          </BalanceVisibilityProvider>
        </BottomSheetModalProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
});
