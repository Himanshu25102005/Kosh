import React from "react";
import { Platform } from "react-native";
import { FinanceSummaryWidget } from "@/widgets/financeSummaryWidget";

/** Refresh installed Lite widgets after an in-app ledger mutation. */
export async function refreshFinanceWidget(): Promise<void> {
  if (Platform.OS !== "android") return;

  try {
    const [{ requestWidgetUpdate }, { loadWidgetData }] = await Promise.all([
      import("react-native-android-widget"),
      import("@/widget-task-handler"),
    ]);

    await requestWidgetUpdate({
      widgetName: "FinanceSummary",
      renderWidget: async (widgetInfo) => {
        const data = await loadWidgetData();
        return <FinanceSummaryWidget data={data} width={widgetInfo.width} height={widgetInfo.height} />;
      },
    });
  } catch {
    // Expo Go, web, or an unlinked native build cannot update Android widgets.
  }
}
