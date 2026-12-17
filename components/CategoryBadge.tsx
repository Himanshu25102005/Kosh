import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii } from "@/theme";

type CategoryBadgeProps = {
  type?: string;
  categoryName?: string | null;
  size?: number;
};

function resolveIcon(type?: string, categoryName?: string | null): keyof typeof Ionicons.glyphMap {
  if (type === "transfer") return "swap-horizontal-outline";
  if (type === "balance_adjustment") return "git-compare-outline";
  if (type === "goal_contribution") return "flag-outline";

  const lower = (categoryName ?? "").toLowerCase();
  if (lower.includes("food") || lower.includes("dining") || lower.includes("eat") || lower.includes("coffee")) return "restaurant-outline";
  if (lower.includes("grocer")) return "cart-outline";
  if (lower.includes("transport") || lower.includes("travel") || lower.includes("fuel") || lower.includes("cab") || lower.includes("uber")) return "car-outline";
  if (lower.includes("shop") || lower.includes("cloth") || lower.includes("amazon")) return "bag-outline";
  if (lower.includes("rent") || lower.includes("home") || lower.includes("house") || lower.includes("util")) return "home-outline";
  if (lower.includes("bill") || lower.includes("electric") || lower.includes("internet") || lower.includes("phone") || lower.includes("recharge")) return "flash-outline";
  if (lower.includes("health") || lower.includes("med") || lower.includes("doctor") || lower.includes("gym")) return "medkit-outline";
  if (lower.includes("entertain") || lower.includes("movie") || lower.includes("sub") || lower.includes("stream")) return "film-outline";
  if (lower.includes("edu") || lower.includes("book") || lower.includes("course")) return "school-outline";
  if (lower.includes("salary") || lower.includes("income") || lower.includes("pay")) return "cash-outline";
  if (lower.includes("gift") || lower.includes("bonus")) return "gift-outline";
  if (lower.includes("invest") || lower.includes("saving")) return "trending-up-outline";

  if (type === "income" || type === "refund") return "arrow-down-outline";
  return "receipt-outline";
}

function resolvePalette(type?: string): { fg: string; bg: string } {
  switch (type) {
    case "income":
    case "refund":
      return { fg: colors.income, bg: colors.incomeSoft };
    case "transfer":
      return { fg: colors.transfer, bg: colors.transferSoft };
    case "balance_adjustment":
      return { fg: colors.warning, bg: colors.warningSoft };
    case "goal_contribution":
      return { fg: colors.goal, bg: colors.goalSoft };
    default:
      return { fg: colors.expense, bg: colors.expenseSoft };
  }
}

export function CategoryBadge({ type, categoryName, size = 38 }: CategoryBadgeProps) {
  const icon = resolveIcon(type, categoryName);
  const { fg, bg } = resolvePalette(type);

  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: radii.md,
          backgroundColor: bg,
        },
      ]}
    >
      <Ionicons name={icon} size={Math.round(size * 0.48)} color={fg} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: "center",
    justifyContent: "center",
  },
});

