import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, motion, radii, spacing, typography } from "@/theme";
import { haptics } from "@/services/haptics";

export type ToastTone = "success" | "error" | "info";

type ToastState = {
  id: number;
  message: string;
  tone: ToastTone;
} | null;

type ToastContextValue = {
  showToast: (message: string, tone?: ToastTone) => void;
};

const ToastContext = createContext<ToastContextValue>({
  showToast: () => undefined,
});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const showToast = useCallback((message: string, tone: ToastTone = "success") => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (tone === "success") haptics.success();
    else if (tone === "error") haptics.error();
    else haptics.light();

    setToast({ id: Date.now(), message, tone });
    timerRef.current = setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  const iconName =
    toast?.tone === "error"
      ? "alert-circle-outline"
      : toast?.tone === "info"
        ? "information-circle-outline"
        : "checkmark-circle-outline";
  const accentColor =
    toast?.tone === "error"
      ? colors.expense
      : toast?.tone === "info"
        ? colors.transfer
        : colors.income;

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast ? (
        <View pointerEvents="none" style={[styles.host, { top: Math.max(insets.top, 12) + 8 }]}>
          <Animated.View
            key={toast.id}
            entering={reducedMotion ? undefined : FadeInUp.duration(motion.fast)}
            exiting={reducedMotion ? undefined : FadeOutUp.duration(motion.fast)}
            style={[styles.toast, { borderColor: accentColor }]}
          >
            <Ionicons name={iconName} size={18} color={accentColor} />
            <Text style={styles.text} numberOfLines={2}>
              {toast.message}
            </Text>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    left: spacing.base,
    right: spacing.base,
    zIndex: 999,
    alignItems: "center",
  },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    maxWidth: 420,
    width: "100%",
  },
  text: {
    ...typography.caption,
    color: colors.text,
    flex: 1,
  },
});

