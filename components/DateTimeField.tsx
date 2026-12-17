import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing, typography } from "@/theme";

function parseValue(value: string): Date {
  const [datePart, timePart = "12:00:00.000"] = value.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute, secondPart] = timePart.split(":");
  return new Date(
    year || 2000,
    (month || 1) - 1,
    day || 1,
    Number(hour) || 0,
    Number(minute) || 0,
    Number(secondPart?.split(".")[0]) || 0,
  );
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function timeKey(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}:${String(date.getSeconds()).padStart(2, "0")}.${String(date.getMilliseconds()).padStart(3, "0")}`;
}

export function DateTimeField({
  label,
  value,
  onChange,
  includeTime = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  includeTime?: boolean;
}) {
  const [mode, setMode] = useState<"date" | "time">();
  const selected = parseValue(value);

  function handleChange(event: DateTimePickerEvent, picked?: Date) {
    setMode(undefined);
    if (!picked || event.type === "dismissed") return;
    onChange(
      mode === "date"
        ? `${dateKey(picked)}T${timeKey(selected)}`
        : `${dateKey(selected)}T${timeKey(picked)}`,
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <Pressable
          onPress={() => setMode("date")}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Select ${label} date`}
        >
          <View style={styles.buttonTop}>
            <Text style={styles.buttonLabel}>DATE</Text>
            <Ionicons name="calendar-outline" size={14} color={colors.accent} />
          </View>
          <Text style={styles.value}>{value.slice(0, 10)}</Text>
        </Pressable>

        {includeTime ? (
          <Pressable
            onPress={() => setMode("time")}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={`Select ${label} time`}
          >
            <View style={styles.buttonTop}>
              <Text style={styles.buttonLabel}>TIME</Text>
              <Ionicons name="time-outline" size={14} color={colors.accent} />
            </View>
            <Text style={styles.value}>{value.slice(11, 16) || "12:00"}</Text>
          </Pressable>
        ) : null}
      </View>

      {Platform.OS === "web" ? (
        <View style={styles.webFallback}>
          <TextInput
            value={value.slice(0, 10)}
            onChangeText={(next) => onChange(`${next}T${value.slice(11) || "12:00:00.000"}`)}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.textMuted}
            style={styles.webInput}
          />
          {includeTime ? (
            <TextInput
              value={value.slice(11, 16)}
              onChangeText={(next) => onChange(`${value.slice(0, 10)}T${next}:00.000`)}
              placeholder="HH:MM"
              placeholderTextColor={colors.textMuted}
              style={styles.webInput}
            />
          ) : null}
        </View>
      ) : mode ? (
        <DateTimePicker
          value={selected}
          mode={mode}
          is24Hour
          display="default"
          onChange={handleChange}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: { ...typography.caption, color: colors.text, fontWeight: "700", marginTop: spacing.xs },
  row: { flexDirection: "row", gap: spacing.sm },
  button: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    minHeight: 56,
  },
  pressed: { backgroundColor: colors.surfaceElevated },
  buttonTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  buttonLabel: { ...typography.micro, color: colors.textMuted },
  value: { ...typography.bodyStrong, color: colors.text, marginTop: spacing.xs, fontVariant: ["tabular-nums"] },
  webFallback: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
  webInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.md,
    color: colors.text,
  },
});
