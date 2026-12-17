import type { TextStyle } from "react-native";

export const typography: Record<string, TextStyle> = {
  hero: { fontSize: 32, fontWeight: "800", letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  title: { fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  section: { fontSize: 16, fontWeight: "700", letterSpacing: -0.2 },
  cardTitle: { fontSize: 15, fontWeight: "700" },
  body: { fontSize: 14, fontWeight: "500" },
  bodyStrong: { fontSize: 14, fontWeight: "700" },
  caption: { fontSize: 12, fontWeight: "600" },
  micro: { fontSize: 10, fontWeight: "700", letterSpacing: 1.0, textTransform: "uppercase" },
  amountHero: { fontSize: 32, fontWeight: "800", letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  amountMedium: { fontSize: 18, fontWeight: "700", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  amountSmall: { fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
};

