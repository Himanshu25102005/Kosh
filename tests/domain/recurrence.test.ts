import type { RecurringOccurrence } from "@/database/schema";
import {
  advanceDueDate,
  buildRecurringNotificationBody,
  buildRecurringNotificationId,
  computeReminderDateKey,
  estimateMonthlyCommitmentsPaise,
  generatePendingOccurrences,
} from "@/domain/recurrence";

describe("recurrence date arithmetic", () => {
  it("advances weekly and biweekly schedules across month/year boundaries", () => {
    expect(advanceDueDate("2026-12-28", "weekly")).toBe("2027-01-04");
    expect(advanceDueDate("2026-02-20", "biweekly")).toBe("2026-03-06");
  });

  it("preserves intended billing day on month-end schedules (Jan 31 -> Feb 28 -> Mar 31)", () => {
    const feb = advanceDueDate("2026-01-31", "monthly", 31);
    expect(feb).toBe("2026-02-28");
    const mar = advanceDueDate(feb, "monthly", 31);
    expect(mar).toBe("2026-03-31");
  });

  it("handles leap years on monthly and yearly schedules", () => {
    expect(advanceDueDate("2024-01-31", "monthly", 31)).toBe("2024-02-29");
    expect(advanceDueDate("2024-02-29", "yearly", 29)).toBe("2025-02-28");
    expect(advanceDueDate("2027-02-28", "yearly", 29)).toBe("2028-02-29");
  });

  it("handles quarterly and half-yearly schedules", () => {
    expect(advanceDueDate("2026-01-31", "quarterly", 31)).toBe("2026-04-30");
    expect(advanceDueDate("2026-04-30", "quarterly", 31)).toBe("2026-07-31");
    expect(advanceDueDate("2026-08-31", "half_yearly", 31)).toBe("2027-02-28");
  });
});

describe("occurrence generation, monthly normalization, and reminders", () => {
  it("generates multiple overdue, due, and upcoming occurrences while skipping resolved ones", () => {
    const payment = {
      id: "rec-1",
      amountPaise: 50000,
      frequency: "monthly",
      billingDay: 1,
      nextDueDate: "2026-01-01",
      endDate: "2026-04-01",
      status: "active",
    };

    const resolved: RecurringOccurrence[] = [
      {
        id: "occ-1",
        recurringId: "rec-1",
        dueDate: "2026-02-01",
        status: "skipped",
        amountPaise: 50000,
        transactionId: null,
        resolvedAt: "2026-02-01T10:00:00.000Z",
        createdAt: "2026-02-01T10:00:00.000Z",
      },
    ];

    const items = generatePendingOccurrences(payment, resolved, "2026-03-01", "2026-06-01");
    expect(items.map((i) => [i.dueDate, i.status])).toEqual([
      ["2026-01-01", "overdue"],
      ["2026-03-01", "due"],
      ["2026-04-01", "upcoming"],
    ]);
  });

  it("excludes paused and archived schedules", () => {
    expect(
      generatePendingOccurrences(
        {
          id: "rec-p",
          amountPaise: 10000,
          frequency: "monthly",
          billingDay: 10,
          nextDueDate: "2026-03-10",
          endDate: null,
          status: "paused",
        },
        [],
        "2026-03-01",
        "2026-04-01",
      ),
    ).toEqual([]);
  });

  it("normalizes different billing frequencies into monthly estimate in integer paise", () => {
    const total = estimateMonthlyCommitmentsPaise([
      { amountPaise: 100000, frequency: "monthly", status: "active" },
      { amountPaise: 120000, frequency: "yearly", status: "active" },
      { amountPaise: 999999, frequency: "monthly", status: "paused" },
    ]);
    expect(total).toBe(110000);
  });

  it("computes stable reminder identifiers, dates, and privacy-safe notification text", () => {
    expect(computeReminderDateKey("2026-03-01", 1)).toBe("2026-02-28");
    expect(computeReminderDateKey("2026-03-01", -1)).toBeNull();
    expect(buildRecurringNotificationId("rec-1", "2026-03-01")).toBe("recurring-rec-1-2026-03-01");

    expect(buildRecurringNotificationBody("Netflix", "2026-03-01", 64900, true)).toBe(
      "Netflix is due on 2026-03-01.",
    );
    expect(buildRecurringNotificationBody("Netflix", "2026-03-01", 64900, false)).toContain("₹649");
  });
});

