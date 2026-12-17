import type { RecurringOccurrence, RecurringPayment } from "@/database/schema";
import { getDaysInMonth } from "@/domain/calendar";
import { validateDateKey } from "@/domain/dates";

export type BillingFrequency =
  | "weekly"
  | "biweekly"
  | "monthly"
  | "quarterly"
  | "half_yearly"
  | "yearly";

export type RecurringKind =
  | "subscription"
  | "bill"
  | "rent"
  | "emi"
  | "membership"
  | "other";

export type OccurrenceStatus = "upcoming" | "due" | "overdue" | "paid" | "skipped";

export type ScheduledOccurrence = {
  recurringId: string;
  dueDate: string;
  status: OccurrenceStatus;
  amountPaise: number;
  transactionId?: string | null;
};

export function billingFrequencyLabel(frequency: BillingFrequency): string {
  switch (frequency) {
    case "weekly":
      return "Weekly";
    case "biweekly":
      return "Every 2 weeks";
    case "monthly":
      return "Monthly";
    case "quarterly":
      return "Quarterly";
    case "half_yearly":
      return "Half-yearly";
    case "yearly":
      return "Yearly";
  }
}

export function recurringKindLabel(kind: RecurringKind): string {
  switch (kind) {
    case "subscription":
      return "Subscription";
    case "bill":
      return "Bill";
    case "rent":
      return "Rent";
    case "emi":
      return "EMI";
    case "membership":
      return "Membership";
    case "other":
      return "Other";
  }
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const valid = validateDateKey(dateKey);
  const [year, month, day] = valid.split("-").map(Number);
  const d = new Date(year, month - 1, day + days, 12, 0, 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addMonthsPreservingDay(
  dateKey: string,
  monthsToAdd: number,
  preferredBillingDay?: number | null,
): string {
  const valid = validateDateKey(dateKey);
  const [year, month, day] = valid.split("-").map(Number);
  const targetDay = preferredBillingDay && preferredBillingDay >= 1 && preferredBillingDay <= 31
    ? preferredBillingDay
    : day;

  const totalMonths = year * 12 + (month - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthZero = ((totalMonths % 12) + 12) % 12;
  const targetMonthOne = targetMonthZero + 1;
  const maxDay = getDaysInMonth(targetYear, targetMonthOne);
  const clampedDay = Math.min(targetDay, maxDay);

  return `${targetYear}-${String(targetMonthOne).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

/**
 * Advances a due date by one billing period deterministically.
 * Preserves intended month-end billing day (e.g. Jan 31 -> Feb 28/29 -> Mar 31).
 */
export function advanceDueDate(
  dateKey: string,
  frequency: BillingFrequency,
  billingDay?: number | null,
): string {
  switch (frequency) {
    case "weekly":
      return addDaysToDateKey(dateKey, 7);
    case "biweekly":
      return addDaysToDateKey(dateKey, 14);
    case "monthly":
      return addMonthsPreservingDay(dateKey, 1, billingDay);
    case "quarterly":
      return addMonthsPreservingDay(dateKey, 3, billingDay);
    case "half_yearly":
      return addMonthsPreservingDay(dateKey, 6, billingDay);
    case "yearly":
      return addMonthsPreservingDay(dateKey, 12, billingDay);
  }
}

export function normalizeToMonthlyPaise(
  amountPaise: number,
  frequency: BillingFrequency,
): number {
  switch (frequency) {
    case "weekly":
      return Math.round((amountPaise * 52) / 12);
    case "biweekly":
      return Math.round((amountPaise * 26) / 12);
    case "monthly":
      return amountPaise;
    case "quarterly":
      return Math.round(amountPaise / 3);
    case "half_yearly":
      return Math.round(amountPaise / 6);
    case "yearly":
      return Math.round(amountPaise / 12);
  }
}

export function estimateMonthlyCommitmentsPaise(
  payments: Array<Pick<RecurringPayment, "amountPaise" | "frequency" | "status">>,
): number {
  return payments
    .filter((p) => p.status === "active")
    .reduce(
      (sum, p) => sum + normalizeToMonthlyPaise(p.amountPaise, p.frequency as BillingFrequency),
      0,
    );
}

/**
 * Generates bounded unresolved occurrences for a recurring payment up to `horizonEndDate`
 * (including any overdue occurrences starting from `nextDueDate`).
 */
export function generatePendingOccurrences(
  payment: Pick<
    RecurringPayment,
    "id" | "amountPaise" | "frequency" | "billingDay" | "nextDueDate" | "endDate" | "status"
  >,
  resolvedOccurrences: RecurringOccurrence[],
  today: string,
  horizonEndDate: string,
  maxCount = 60,
): ScheduledOccurrence[] {
  if (payment.status !== "active") return [];

  const resolvedMap = new Map(
    resolvedOccurrences
      .filter((occ) => occ.recurringId === payment.id)
      .map((occ) => [occ.dueDate, occ]),
  );

  const effectiveEnd =
    payment.endDate && payment.endDate < horizonEndDate
      ? payment.endDate
      : horizonEndDate;

  const result: ScheduledOccurrence[] = [];
  let cursor = payment.nextDueDate;
  let guard = 0;

  while (cursor <= effectiveEnd && guard < maxCount) {
    guard += 1;
    const resolved = resolvedMap.get(cursor);
    if (!resolved) {
      const status: OccurrenceStatus =
        cursor < today ? "overdue" : cursor === today ? "due" : "upcoming";
      result.push({
        recurringId: payment.id,
        dueDate: cursor,
        status,
        amountPaise: payment.amountPaise,
      });
    }
    const next = advanceDueDate(
      cursor,
      payment.frequency as BillingFrequency,
      payment.billingDay,
    );
    if (next <= cursor) break;
    cursor = next;
  }

  return result;
}

export function computeReminderDateKey(
  dueDate: string,
  daysBefore: number,
): string | null {
  if (daysBefore < 0) return null;
  return addDaysToDateKey(dueDate, -daysBefore);
}

export function buildRecurringNotificationId(recurringId: string, dueDate: string): string {
  return `recurring-${recurringId}-${dueDate}`;
}

export function buildRecurringNotificationBody(
  name: string,
  dueDate: string,
  amountPaise: number,
  hideAmounts: boolean,
): string {
  if (hideAmounts) {
    return `${name} is due on ${dueDate}.`;
  }
  const rupees = `₹${(amountPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  return `${name} (${rupees}) is due on ${dueDate}.`;
}

