import { useState } from "react";
import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { colors, radii, spacing, typography } from "@/theme";

type FormInputProps = TextInputProps & {
  label?: string;
  hint?: string;
  error?: string;
};

export function FormInput({ label, hint, error, style, onFocus, onBlur, ...rest }: FormInputProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.textMuted}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          focused && styles.focused,
          Boolean(error) && styles.errorBorder,
          rest.multiline && styles.multiline,
          style,
        ]}
      />
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: { ...typography.caption, color: colors.text, fontWeight: "700", marginTop: spacing.xs },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: 15,
    minHeight: 48,
  },
  focused: { borderColor: colors.accent },
  errorBorder: { borderColor: colors.expense },
  multiline: { minHeight: 84, textAlignVertical: "top" },
  hint: { ...typography.caption, color: colors.textMuted, fontSize: 11 },
  error: { ...typography.caption, color: colors.expense, fontSize: 11 },
});

