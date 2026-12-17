import React from "react";
import { FlexWidget, TextWidget } from "react-native-android-widget";

export type FinanceSummaryWidgetData = {
  monthLabel: string;
  spendingRupees: string;
  spendableRupees: string;
  spendingAccounts: Array<{ name: string; balanceRupees: string }>;
};

type FinanceSummaryWidgetProps = {
  data: FinanceSummaryWidgetData;
  width: number;
  height: number;
};

const colors = {
  background: "#0A0A0A",
  ink: "#F5F5F5",
  muted: "#858585",
  accent: "#FF3030",
  expense: "#FF4545",
  spendable: "#F5F5F5",
  account: "#D0D0D0",
  border: "#2A2A2A",
} as const;

export function FinanceSummaryWidget({ data, width, height }: FinanceSummaryWidgetProps) {
  const compact = width < 235 || height < 135;
  const expanded = width >= 280 && height >= 180;

  return (
    <FlexWidget
      style={{
        width: "match_parent",
        height: "match_parent",
        padding: compact ? 12 : 16,
        backgroundColor: colors.background,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        flexDirection: "column",
      }}
    >
      <FlexWidget style={{ width: "match_parent", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <TextWidget text="● कOSH:" style={{ color: colors.accent, fontSize: compact ? 11 : 12, fontWeight: "bold", letterSpacing: 1.5 }} />
        <TextWidget text={data.monthLabel} style={{ color: colors.muted, fontSize: compact ? 10 : 11, fontWeight: "bold" }} />
      </FlexWidget>
      <TextWidget text="MONEY SNAPSHOT" style={{ color: colors.ink, fontSize: compact ? 15 : 18, fontWeight: "bold", letterSpacing: 1.1, marginTop: compact ? 5 : 8 }} />
      <FlexWidget
        style={{
          width: "match_parent",
          flex: 1,
          flexDirection: compact ? "column" : "row",
          justifyContent: "space-between",
          alignItems: compact ? "flex-start" : "center",
          marginTop: compact ? 8 : 12,
          flexGap: compact ? 4 : 16,
        }}
      >
        <FlexWidget style={{ flex: 1, flexDirection: "column" }}>
          <TextWidget text="SPENDING" style={{ color: colors.muted, fontSize: compact ? 9 : 10, fontWeight: "bold", letterSpacing: 0.8 }} />
          <TextWidget text={data.spendingRupees} maxLines={1} style={{ color: colors.expense, fontSize: compact ? 17 : 22, fontWeight: "bold", adjustsFontSizeToFit: true, marginTop: 2 }} />
          <TextWidget text="this month" style={{ color: colors.muted, fontSize: compact ? 9 : 10, marginTop: 1 }} />
        </FlexWidget>
        <FlexWidget style={{ flex: 1, flexDirection: "column", alignItems: compact ? "flex-start" : "flex-end" }}>
          <TextWidget text="SPENDABLE" style={{ color: colors.muted, fontSize: compact ? 9 : 10, fontWeight: "bold", letterSpacing: 0.8 }} />
          <TextWidget text={data.spendableRupees} maxLines={1} style={{ color: colors.spendable, fontSize: compact ? 17 : 22, fontWeight: "bold", adjustsFontSizeToFit: true, marginTop: 2 }} />
          <TextWidget text="spending accounts" style={{ color: colors.muted, fontSize: compact ? 9 : 10, marginTop: 1 }} />
        </FlexWidget>
      </FlexWidget>
      {expanded ? (
        <FlexWidget style={{ width: "match_parent", flexDirection: "column", marginTop: 12, flexGap: 4 }}>
          <TextWidget text="SPENDING ACCOUNTS" style={{ color: colors.muted, fontSize: 10, fontWeight: "bold", letterSpacing: 0.8 }} />
          {data.spendingAccounts.length === 0 ? (
            <TextWidget text="No spending accounts" style={{ color: colors.muted, fontSize: 11, marginTop: 3 }} />
          ) : (
            data.spendingAccounts.slice(0, 4).map((account) => (
              <FlexWidget key={account.name} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <FlexWidget style={{ flex: 1 }}>
                <TextWidget text={account.name} maxLines={1} truncate="END" style={{ color: colors.account, fontSize: 12 }} />
                </FlexWidget>
                <TextWidget text={account.balanceRupees} maxLines={1} style={{ color: colors.ink, fontSize: 12, fontWeight: "bold", marginLeft: 8 }} />
              </FlexWidget>
            ))
          )}
        </FlexWidget>
      ) : null}
    </FlexWidget>
  );
}
