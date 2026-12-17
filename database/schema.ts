import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  isSavings: integer("is_savings").notNull().default(0),
  isSpending: integer("is_spending").notNull().default(1),
  systemAccount: integer("system_account").notNull().default(0),
  sortOrder: integer("sort_order").notNull().default(0),
  openingBalancePaise: integer("opening_balance_paise").notNull().default(0),
  archived: integer("archived").notNull().default(0),
  createdAt: text("created_at").notNull()
});

export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  icon: text("icon"),
  archived: integer("archived").notNull().default(0),
  createdAt: text("created_at").notNull()
});

export const transactions = sqliteTable("transactions", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  direction: text("direction").notNull(),
  amountPaise: integer("amount_paise").notNull(),
  accountId: text("account_id").notNull().references(() => accounts.id),
  categoryId: text("category_id").references(() => categories.id),
  relatedAccountId: text("related_account_id").references(() => accounts.id),
  goalId: text("goal_id").references(() => goals.id),
  allocationId: text("allocation_id").references(() => plannedAllocations.id),
  transferGroupId: text("transfer_group_id"),
  date: text("date").notNull(),
  occurredAt: text("occurred_at"),
  merchant: text("merchant"),
  note: text("note"),
  createdAt: text("created_at").notNull()
}, (table) => ({
  dateIndex: index("transactions_date_idx").on(table.date),
  accountIndex: index("transactions_account_idx").on(table.accountId),
  categoryIndex: index("transactions_category_idx").on(table.categoryId),
  goalIndex: index("transactions_goal_idx").on(table.goalId),
  typeIndex: index("transactions_type_idx").on(table.type),
  allocationIndex: index("transactions_allocation_idx").on(table.allocationId),
  transferIndex: index("transactions_transfer_group_idx").on(table.transferGroupId)
}));

export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type GoalContribution = typeof goalContributions.$inferSelect;

export const importMarkers = sqliteTable("import_markers", {
  key: text("key").primaryKey(),
  importedAt: text("imported_at").notNull()
});

export const goals = sqliteTable("goals", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  targetAmountPaise: integer("target_amount_paise").notNull(),
  deadline: text("deadline").notNull(),
  deadlineAt: text("deadline_at"),
  monthlyPacePaise: integer("monthly_pace_paise"),
  notes: text("notes"),
  priority: integer("priority").notNull().default(0),
  icon: text("icon"),
  color: text("color"),
  status: text("status").notNull().default("active"),
  completionTransferGroupId: text("completion_transfer_group_id"),
  createdAt: text("created_at").notNull()
});

export const goalContributions = sqliteTable("goal_contributions", {
  id: text("id").primaryKey(),
  goalId: text("goal_id").notNull().references(() => goals.id),
  amountPaise: integer("amount_paise").notNull(),
  date: text("date").notNull(),
  occurredAt: text("occurred_at"),
  note: text("note"),
  transactionId: text("transaction_id"),
  sourceAccountId: text("source_account_id").references(() => accounts.id),
  createdAt: text("created_at").notNull()
});

export const budgets = sqliteTable("budgets", {
  id: text("id").primaryKey(),
  month: text("month").notNull(),
  categoryId: text("category_id").references(() => categories.id),
  limitPaise: integer("limit_paise").notNull(),
  createdAt: text("created_at").notNull()
}, (table) => ({
  monthIndex: index("budgets_month_idx").on(table.month),
  categoryIndex: index("budgets_category_idx").on(table.categoryId)
}));

export type Budget = typeof budgets.$inferSelect;

export const investmentHoldings = sqliteTable("investment_holdings", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  symbol: text("symbol"),
  assetClass: text("asset_class").notNull(),
  currentValuePaise: integer("current_value_paise").notNull().default(0),
  currentValueAt: text("current_value_at"),
  archived: integer("archived").notNull().default(0),
  createdAt: text("created_at").notNull()
});

export const investmentTransactions = sqliteTable("investment_transactions", {
  id: text("id").primaryKey(),
  holdingId: text("holding_id").notNull().references(() => investmentHoldings.id),
  type: text("type").notNull(),
  quantityMicros: integer("quantity_micros").notNull().default(0),
  pricePaise: integer("price_paise"),
  amountPaise: integer("amount_paise").notNull(),
  date: text("date").notNull(),
  occurredAt: text("occurred_at"),
  note: text("note"),
  createdAt: text("created_at").notNull()
});

export type InvestmentHolding = typeof investmentHoldings.$inferSelect;
export type InvestmentTransaction = typeof investmentTransactions.$inferSelect;

export const planningProfile = sqliteTable("planning_profile", {
  id: text("id").primaryKey(),
  name: text("name").notNull().default("Saish"),
  avatarUri: text("avatar_uri"),
  fixedSalaryPaise: integer("fixed_salary_paise").notNull().default(0),
  updatedAt: text("updated_at").notNull()
});

export const plannedAllocations = sqliteTable("planned_allocations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  basis: text("basis").notNull(),
  percentageBps: integer("percentage_bps"),
  fixedAmountPaise: integer("fixed_amount_paise"),
  goalId: text("goal_id").references(() => goals.id),
  notes: text("notes"),
  archived: integer("archived").notNull().default(0),
  createdAt: text("created_at").notNull()
});

export type PlanningProfile = typeof planningProfile.$inferSelect;
export type PlannedAllocation = typeof plannedAllocations.$inferSelect;

export const recurringPayments = sqliteTable("recurring_payments", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  amountPaise: integer("amount_paise").notNull(),
  frequency: text("frequency").notNull(),
  billingDay: integer("billing_day"),
  nextDueDate: text("next_due_date").notNull(),
  startDate: text("start_date"),
  endDate: text("end_date"),
  accountId: text("account_id").references(() => accounts.id),
  categoryId: text("category_id").references(() => categories.id),
  notes: text("notes"),
  reminderDaysBefore: integer("reminder_days_before").notNull().default(1),
  status: text("status").notNull().default("active"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => ({
  statusIndex: index("recurring_payments_status_idx").on(table.status),
  dueIndex: index("recurring_payments_due_idx").on(table.nextDueDate),
}));

export const recurringOccurrences = sqliteTable("recurring_occurrences", {
  id: text("id").primaryKey(),
  recurringId: text("recurring_id").notNull().references(() => recurringPayments.id),
  dueDate: text("due_date").notNull(),
  status: text("status").notNull(),
  amountPaise: integer("amount_paise").notNull(),
  transactionId: text("transaction_id").references(() => transactions.id),
  resolvedAt: text("resolved_at").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => ({
  recurringIndex: index("recurring_occurrences_recurring_idx").on(table.recurringId),
  txIndex: index("recurring_occurrences_tx_idx").on(table.transactionId),
}));

export const expectedIncomes = sqliteTable("expected_incomes", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  amountPaise: integer("amount_paise").notNull(),
  frequency: text("frequency").notNull(),
  billingDay: integer("billing_day"),
  nextDueDate: text("next_due_date").notNull(),
  endDate: text("end_date"),
  accountId: text("account_id").references(() => accounts.id),
  status: text("status").notNull().default("active"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export type RecurringPayment = typeof recurringPayments.$inferSelect;
export type RecurringOccurrence = typeof recurringOccurrences.$inferSelect;
export type ExpectedIncome = typeof expectedIncomes.$inferSelect;
