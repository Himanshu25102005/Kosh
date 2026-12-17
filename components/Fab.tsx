import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { colors, motion, radii, spacing } from "@/theme";
import { haptics } from "@/services/haptics";

type FabProps = {
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Fab({
  onPress,
  icon = "add",
  accessibilityLabel,
  style,
}: FabProps) {
  const insets = useSafeAreaInsets();
  const scale = useSharedValue(1);
  const reducedMotion = useReducedMotion();

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      onPress={() => {
        haptics.light();
        onPress();
      }}
      onPressIn={() => {
        if (!reducedMotion) scale.value = withTiming(0.92, { duration: motion.fast });
      }}
      onPressOut={() => {
        if (!reducedMotion) scale.value = withTiming(1, { duration: motion.fast });
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.fab,
        { bottom: Math.max(insets.bottom, 8) + 84 },
        animatedStyle,
        style,
      ]}
    >
      <Ionicons name={icon} size={26} color={colors.white} />
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: "absolute",
    right: spacing.base,
    width: 54,
    height: 54,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
});

