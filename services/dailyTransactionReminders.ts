import * as Notifications from "expo-notifications";

const reminderKind = "daily-transaction-reminder";
const reminderTimes = [
  { hour: 12, minute: 0 },
  { hour: 16, minute: 0 },
  { hour: 20, minute: 0 },
  { hour: 0, minute: 0 }
];

export async function scheduleDailyTransactionReminders(name: string): Promise<void> {
  const permissions = await Notifications.getPermissionsAsync();
  if (permissions.status !== "granted") {
    const requested = await Notifications.requestPermissionsAsync();
    if (requested.status !== "granted") return;
  }

  if (process.env.EXPO_OS === "android") {
    await Notifications.setNotificationChannelAsync("daily-reminders", {
      name: "Daily transaction reminders",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: "default",
      vibrationPattern: [0, 250, 250, 250]
    });
  }

  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter((item) => item.content.data?.kind === reminderKind).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));

  const displayName = name.trim() || "Saish";
  await Promise.all(reminderTimes.map(({ hour, minute }) => Notifications.scheduleNotificationAsync({
    content: {
      title: "कOSH:",
      body: `${displayName}, did you record your daily transactions?`,
      data: { kind: reminderKind },
      ...(process.env.EXPO_OS === "android" ? { channelId: "daily-reminders" } : {})
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute }
  })));
}

export async function cancelDailyTransactionReminders(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter((item) => item.content.data?.kind === reminderKind).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
}
