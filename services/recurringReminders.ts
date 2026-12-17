import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import type { RecurringPayment } from "@/database/schema";
import { todayLocalDateKey } from "@/domain/dates";
import {
  buildRecurringNotificationBody,
  buildRecurringNotificationId,
  computeReminderDateKey,
} from "@/domain/recurrence";
import { getBalanceHidden } from "@/services/preferences";

export { buildRecurringNotificationBody, buildRecurringNotificationId };

const RECURRING_KIND = "recurring-payment-reminder";
const CHANNEL_ID = "recurring-reminders";

export async function cancelAllRecurringReminders(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((item) => item.content.data?.kind === RECURRING_KIND)
        .map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)),
    );
  } catch {
    // Ignore in environments without native notifications.
  }
}

export async function reconcileRecurringReminders(
  payments: RecurringPayment[],
): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const activeWithReminders = payments.filter(
      (p) => p.status === "active" && p.reminderDaysBefore >= 0,
    );

    await cancelAllRecurringReminders();
    if (activeWithReminders.length === 0) return;

    const permissions = await Notifications.getPermissionsAsync();
    if (permissions.status !== "granted") {
      const requested = await Notifications.requestPermissionsAsync();
      if (requested.status !== "granted") return;
    }

    if (process.env.EXPO_OS === "android") {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: "Recurring payment reminders",
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: "default",
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const hideAmounts = await getBalanceHidden();
    const today = todayLocalDateKey();
    const now = new Date();

    for (const payment of activeWithReminders) {
      const reminderDate = computeReminderDateKey(
        payment.nextDueDate,
        payment.reminderDaysBefore,
      );
      if (!reminderDate || reminderDate < today) continue;

      const [year, month, day] = reminderDate.split("-").map(Number);
      const triggerDate = new Date(year, month - 1, day, 9, 0, 0);
      if (triggerDate.getTime() <= now.getTime()) continue;

      await Notifications.scheduleNotificationAsync({
        identifier: buildRecurringNotificationId(payment.id, payment.nextDueDate),
        content: {
          title: "Upcoming payment",
          body: buildRecurringNotificationBody(
            payment.name,
            payment.nextDueDate,
            payment.amountPaise,
            hideAmounts,
          ),
          data: {
            kind: RECURRING_KIND,
            recurringId: payment.id,
            dueDate: payment.nextDueDate,
          },
          ...(process.env.EXPO_OS === "android" ? { channelId: CHANNEL_ID } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
        },
      });
    }
  } catch {
    // Gracefully handle unsupported environments or denied permissions.
  }
}

