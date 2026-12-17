import { Image, Platform, StyleSheet, Text, View } from "react-native";
import { colors, spacing } from "@/theme";

type KoshBrandVariant = "logo" | "wordmark" | "combined" | "compact";

type KoshBrandProps = {
  variant?: KoshBrandVariant;
  size?: "sm" | "md" | "lg";
};

const LOGO_SIZES = {
  sm: 20,
  md: 26,
  lg: 34,
} as const;

const FONT_SIZES = {
  sm: 14,
  md: 17,
  lg: 22,
} as const;

export function KoshBrand({ variant = "combined", size = "md" }: KoshBrandProps) {
  const logoSize = LOGO_SIZES[size];
  const fontSize = FONT_SIZES[size];

  const logo = (
    <Image
      source={require("../assets/kosh-symbol.png")}
      style={{ width: Math.round(logoSize * 1.45), height: logoSize }}
      resizeMode="contain"
      accessibilityIgnoresInvertColors
    />
  );

  const wordmark = (
    <Text
      style={[
        styles.wordmark,
        {
          fontSize,
          lineHeight: Math.round(fontSize * 1.25),
        },
      ]}
      accessibilityLabel="Kosh"
    >
      <Text style={styles.devanagari}>क</Text>
      <Text style={styles.latin}>OSH</Text>
      <Text style={styles.colon}>:</Text>
    </Text>
  );

  if (variant === "logo") {
    return (
      <View accessibilityLabel="Kosh logo" accessibilityRole="image">
        {logo}
      </View>
    );
  }

  if (variant === "wordmark") {
    return wordmark;
  }

  if (variant === "compact") {
    return (
      <View style={styles.compactRow} accessibilityLabel="Kosh">
        {logo}
        {wordmark}
      </View>
    );
  }

  return (
    <View style={styles.combinedRow} accessibilityLabel="Kosh">
      {logo}
      {wordmark}
    </View>
  );
}

const styles = StyleSheet.create({
  compactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  combinedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  wordmark: {
    fontWeight: "800",
    letterSpacing: 0.8,
    color: colors.text,
    ...(Platform.OS === "android"
      ? { fontFamily: "sans-serif", includeFontPadding: false }
      : {}),
  },
  devanagari: {
    color: colors.white,
  },
  latin: {
    color: colors.white,
  },
  colon: {
    color: colors.accent,
  },
});

