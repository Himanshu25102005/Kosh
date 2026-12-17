import { desc, eq } from "drizzle-orm";
import { db, initializeDatabase, sqlite } from "@/database/client";
import {
  accounts,
  categories,
  expectedIncomes,
  recurringOccurrences,
  recurringPayments,
  transactions,
  type ExpectedIncome,
  type RecurringOccurrence,
  type RecurringPayment,
} from "@/database/schema";
import { todayLocalDateKey, validateDateKey, validateLocalDateTime } from "@/domain/dates";
import {
  addDaysToDateKey,
  advanceDueDate,
  estimateMonthlyCommitmentsPaise,
  generatePendingOccurrences,
  type BillingFrequency,
  type RecurringKind,
  type ScheduledOccurrence,
} from "@/domain/recurrence";
import { seedDefaults } from "@/repositories/financeRepository";
import { reconcileRecurringReminders } from "@/services/recurringReminders";

export type RecurringPaymentWithHistory = RecurringPayment & {
  accountName: string | null;
  categoryName: string | null;
  history: RecurringOccurrence[];
  nextPending: ScheduledOccurrence[];
};

export type UpcomingOccurrenceItem = ScheduledOccurrence & {
  name: string;
  kind: RecurringKind;
  frequency: BillingFrequency;
  accountId: string | null;
  categoryId: string | null;
  accountName: string | null;
  categoryName: string | null;
};

export type UpsertRecurringInput = {
  id?: string;
  name: string;
  kind: RecurringKind;
  amountPaise: number;
  frequency: BillingFrequency;
  nextDueDate: string;
  startDate?: string | null;
  endDate?: string | null;
  accountId?: string | null;
  categoryId?: string | null;
  notes?: string | null;
  reminderDaysBefore?: number;
  status?: "active" | "paused" | "archived";
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function syncRemindersSafe(): Promise<void> {
  const rows = db.select().from(recurringPayments).all();
  await reconcileRecurringReminders(rows);
}

export async function listRecurringPayments(includeInactive = true): Promise<RecurringPayment[]> {
  await initializeDatabase();
  await seedDefaults();
  const rows = db.select().from(recurringPayments).orderBy(recurringPayments.nextDueDate).all();
  return includeInactive ? rows : rows.filter((r) => r.status === "active");
}

export async function listRecurringPaymentsSummary(): Promise<{
  payments: RecurringPaymentWithHistory[];
  monthlyEstimatePaise: number;
  activeCount: number;
}> {
  await initializeDatabase();
  await seedDefaults();
  const [paymentRows, occurrenceRows, accountRows, categoryRows] = await Promise.all([
    Promise.resolve(db.select().from(recurringPayments).orderBy(recurringPayments.nextDueDate).all()),
    Promise.resolve(
      db.select().from(recurringOccurrences).orderBy(desc(recurringOccurrences.dueDate)).all(),
    ),
    Promise.resolve(db.select().from(accounts).all()),
    Promise.resolve(db.select().from(categories).all()),
  ]);

  const accountMap = new Map(accountRows.map((a) => [a.id, a.name]));
  const categoryMap = new Map(categoryRows.map((c) => [c.id, c.name]));
  const today = todayLocalDateKey();
  const horizonEnd = addDaysToDateKey(today, 90);

  const payments: RecurringPaymentWithHistory[] = paymentRows.map((payment) => {
    const history = occurrenceRows.filter((o) => o.recurringId === payment.id);
    const nextPending = generatePendingOccurrences(payment, history, today, horizonEnd, 12);
    return {
      ...payment,
      accountName: payment.accountId ? accountMap.get(payment.accountId) ?? null : null,
      categoryName: payment.categoryId ? categoryMap.get(payment.categoryId) ?? null : null,
      history,
      nextPending,
    };
  });

  return {
    payments,
    monthlyEstimatePaise: estimateMonthlyCommitmentsPaise(paymentRows),
    activeCount: paymentRows.filter((p) => p.status === "active").length,
  };
}

export async function listUpcomingOccurrences(daysAhead = 30): Promise<UpcomingOccurrenceItem[]> {
  await initializeDatabase();
  await seedDefaults();
  const [paymentRows, occurrenceRows, accountRows, categoryRows] = await Promise.all([
    Promise.resolve(
      db.select().from(recurringPayments).where(eq(recurringPayments.status, "active")).all(),
    ),
    Promise.resolve(db.select().from(recurringOccurrences).all()),
    Promise.resolve(db.select().from(accounts).all()),
    Promise.resolve(db.select().from(categories).all()),
  ]);

  const accountMap = new Map(accountRows.map((a) => [a.id, a.name]));
  const categoryMap = new Map(categoryRows.map((c) => [c.id, c.name]));
  const today = todayLocalDateKey();
  const horizonEnd = addDaysToDateKey(today, daysAhead);

  const items: UpcomingOccurrenceItem[] = [];
  for (const payment of paymentRows) {
    const pending = generatePendingOccurrences(payment, occurrenceRows, today, horizonEnd, 12);
    for (const occ of pending) {
      items.push({
        ...occ,
        name: payment.name,
        kind: payment.kind as RecurringKind,
        frequency: payment.frequency as BillingFrequency,
        accountId: payment.accountId,
        categoryId: payment.categoryId,
        accountName: payment.accountId ? accountMap.get(payment.accountId) ?? null : null,
        categoryName: payment.categoryId ? categoryMap.get(payment.categoryId) ?? null : null,
      });
    }
  }

  return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export async function upsertRecurringPayment(input: UpsertRecurringInput): Promise<string> {
  await initializeDatabase();
  await seedDefaults();

  const name = input.name.trim();
  if (!name) throw new Error("Enter a payment name.");
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error("Enter a positive amount.");
  }

  const nextDueDate = validateDateKey(input.nextDueDate);
  const startDate = input.startDate ? validateDateKey(input.startDate) : null;
  const endDate = input.endDate ? validateDateKey(input.endDate) : null;
  if (endDate && endDate < nextDueDate) {
    throw new Error("End date cannot be earlier than the next due date.");
  }

  if (input.accountId) {
    const acc = db
      .select()
      .from(accounts)
      .where(eq(accounts.id, input.accountId))
      .all()
      .find((a) => a.archived === 0 && a.systemAccount === 0);
    if (!acc) throw new Error("Choose an active account.");
  }

  if (input.categoryId) {
    const cat = db
      .select()
      .from(categories)
      .where(eq(categories.id, input.categoryId))
      .all()
      .find((c) => c.archived === 0 && c.kind === "expense");
    if (!cat) throw new Error("Choose an active expense category.");
  }

  const billingDay = Number(nextDueDate.slice(8, 10));
  const now = new Date().toISOString();
  const reminderDaysBefore =
    typeof input.reminderDaysBefore === "number" ? input.reminderDaysBefore : 1;

  if (input.id) {
    db.update(recurringPayments)
      .set({
        name,
        kind: input.kind,
        amountPaise: input.amountPaise,
        frequency: input.frequency,
        billingDay,
        nextDueDate,
        startDate,
        endDate,
        accountId: input.accountId ?? null,
        categoryId: input.categoryId ?? null,
        notes: input.notes?.trim() || null,
        reminderDaysBefore,
        status: input.status ?? "active",
        updatedAt: now,
      })
      .where(eq(recurringPayments.id, input.id))
      .run();
    await syncRemindersSafe();
    return input.id;
  }

  const id = makeId("rec");
  db.insert(recurringPayments)
    .values({
      id,
      name,
      kind: input.kind,
      amountPaise: input.amountPaise,
      frequency: input.frequency,
      billingDay,
      nextDueDate,
      startDate,
      endDate,
      accountId: input.accountId ?? null,
      categoryId: input.categoryId ?? null,
      notes: input.notes?.trim() || null,
      reminderDaysBefore,
      status: input.status ?? "active",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  await syncRemindersSafe();
  return id;
}

export async function setRecurringPaymentStatus(
  id: string,
  status: "active" | "paused" | "archived",
): Promise<void> {
  await initializeDatabase();
  db.update(recurringPayments)
    .set({ status, updatedAt: new Date().toISOString() })
    .where(eq(recurringPayments.id, id))
    .run();
  await syncRemindersSafe();
}

export async function deleteRecurringPayment(id: string): Promise<void> {
  await initializeDatabase();
  sqlite.withTransactionSync(() => {
    db.delete(recurringOccurrences).where(eq(recurringOccurrences.recurringId, id)).run();
    db.delete(recurringPayments).where(eq(recurringPayments.id, id)).run();
  });
  await syncRemindersSafe();
}

export async function confirmRecurringPaymentOccurrence(input: {
  recurringId: string;
  dueDate: string;
  accountId: string;
  amountPaise: number;
  occurredAt: string;
  note?: string;
}): Promise<string> {
  await initializeDatabase();
  await seedDefaults();

  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error("Enter a positive amount.");
  }
  const validDueDate = validateDateKey(input.dueDate);
  const validOccurredAt = validateLocalDateTime(input.occurredAt);
  const date = validOccurredAt.slice(0, 10);

  const payment = db
    .select()
    .from(recurringPayments)
    .where(eq(recurringPayments.id, input.recurringId))
    .limit(1)
    .all()[0];
  if (!payment) throw new Error("Recurring payment not found.");

  const account = db
    .select()
    .from(accounts)
    .where(eq(accounts.id, input.accountId))
    .all()
    .find((a) => a.archived === 0 && a.systemAccount === 0);
  if (!account) throw new Error("Choose an active account.");

  const existingOccurrence = db
    .select()
    .from(recurringOccurrences)
    .where(eq(recurringOccurrences.recurringId, input.recurringId))
    .all()
    .find((o) => o.dueDate === validDueDate);
  if (existingOccurrence) {
    throw new Error("This occurrence has already been recorded or skipped.");
  }

  const txnId = makeId("txn");
  const occId = makeId("rocc");
  const now = new Date().toISOString();
  const nextDue =
    validDueDate >= payment.nextDueDate
      ? advanceDueDate(
          validDueDate,
          payment.frequency as BillingFrequency,
          payment.billingDay,
        )
      : payment.nextDueDate;

  sqlite.withTransactionSync(() => {
    db.insert(transactions)
      .values({
        id: txnId,
        type: "expense",
        direction: "out",
        amountPaise: input.amountPaise,
        accountId: account.id,
        categoryId: payment.categoryId ?? null,
        date,
        occurredAt: validOccurredAt,
        merchant: payment.name,
        note: input.note?.trim() || payment.notes || `${payment.name} (recurring)`,
        createdAt: now,
      })
      .run();

    db.insert(recurringOccurrences)
      .values({
        id: occId,
        recurringId: payment.id,
        dueDate: validDueDate,
        status: "paid",
        amountPaise: input.amountPaise,
        transactionId: txnId,
        resolvedAt: now,
        createdAt: now,
      })
      .run();

    db.update(recurringPayments)
      .set({ nextDueDate: nextDue, updatedAt: now })
      .where(eq(recurringPayments.id, payment.id))
      .run();
  });

  await syncRemindersSafe();
  return txnId;
}

export async function skipRecurringOccurrence(
  recurringId: string,
  dueDate: string,
): Promise<void> {
  await initializeDatabase();
  const validDueDate = validateDateKey(dueDate);
  const payment = db
    .select()
    .from(recurringPayments)
    .where(eq(recurringPayments.id, recurringId))
    .limit(1)
    .all()[0];
  if (!payment) throw new Error("Recurring payment not found.");

  const existingOccurrence = db
    .select()
    .from(recurringOccurrences)
    .where(eq(recurringOccurrences.recurringId, recurringId))
    .all()
    .find((o) => o.dueDate === validDueDate);
  if (existingOccurrence) {
    throw new Error("This occurrence has already been resolved.");
  }

  const now = new Date().toISOString();
  const nextDue =
    validDueDate >= payment.nextDueDate
      ? advanceDueDate(
          validDueDate,
          payment.frequency as BillingFrequency,
          payment.billingDay,
        )
      : payment.nextDueDate;

  sqlite.withTransactionSync(() => {
    db.insert(recurringOccurrences)
      .values({
        id: makeId("rocc"),
        recurringId: payment.id,
        dueDate: validDueDate,
        status: "skipped",
        amountPaise: payment.amountPaise,
        transactionId: null,
        resolvedAt: now,
        createdAt: now,
      })
      .run();

    db.update(recurringPayments)
      .set({ nextDueDate: nextDue, updatedAt: now })
      .where(eq(recurringPayments.id, payment.id))
      .run();
  });

  await syncRemindersSafe();
}

export async function listExpectedIncomes(includeInactive = false): Promise<ExpectedIncome[]> {
  await initializeDatabase();
  const rows = db.select().from(expectedIncomes).orderBy(expectedIncomes.nextDueDate).all();
  return includeInactive ? rows : rows.filter((r) => r.status === "active");
}

export async function upsertExpectedIncome(input: {
  id?: string;
  name: string;
  amountPaise: number;
  frequency: BillingFrequency;
  nextDueDate: string;
  endDate?: string | null;
  accountId?: string | null;
  status?: "active" | "paused" | "archived";
}): Promise<string> {
  await initializeDatabase();
  const name = input.name.trim();
  if (!name) throw new Error("Enter an income name.");
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error("Enter a positive expected income amount.");
  }
  const nextDueDate = validateDateKey(input.nextDueDate);
  const endDate = input.endDate ? validateDateKey(input.endDate) : null;
  const billingDay = Number(nextDueDate.slice(8, 10));
  const now = new Date().toISOString();

  if (input.id) {
    db.update(expectedIncomes)
      .set({
        name,
        amountPaise: input.amountPaise,
        frequency: input.frequency,
        billingDay,
        nextDueDate,
        endDate,
        accountId: input.accountId ?? null,
        status: input.status ?? "active",
        updatedAt: now,
      })
      .where(eq(expectedIncomes.id, input.id))
      .run();
    return input.id;
  }

  const id = makeId("expinc");
  db.insert(expectedIncomes)
    .values({
      id,
      name,
      amountPaise: input.amountPaise,
      frequency: input.frequency,
      billingDay,
      nextDueDate,
      endDate,
      accountId: input.accountId ?? null,
      status: input.status ?? "active",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return id;
}

export async function deleteExpectedIncome(id: string): Promise<void> {
  await initializeDatabase();
  db.delete(expectedIncomes).where(eq(expectedIncomes.id, id)).run();
}

