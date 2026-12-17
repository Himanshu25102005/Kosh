import * as SQLite from "expo-sqlite";
import { drizzle } from "drizzle-orm/expo-sqlite";
import { createSingleFlightInitializer, ensureAppStateDefault, getAppStateValue } from "@/database/appState";

export const sqlite = SQLite.openDatabaseSync("personal-finance-os.db");
export const db = drizzle(sqlite);

async function runInitializeDatabase() {
  await sqlite.execAsync(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      is_savings INTEGER NOT NULL DEFAULT 0,
      is_spending INTEGER NOT NULL DEFAULT 1,
      system_account INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      opening_balance_paise INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      icon TEXT,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY NOT NULL,
      type TEXT NOT NULL,
      direction TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      account_id TEXT NOT NULL REFERENCES accounts(id),
      category_id TEXT REFERENCES categories(id),
      related_account_id TEXT REFERENCES accounts(id),
      goal_id TEXT REFERENCES goals(id),
      allocation_id TEXT REFERENCES planned_allocations(id),
      transfer_group_id TEXT,
      date TEXT NOT NULL,
      occurred_at TEXT,
      merchant TEXT,
      note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS transactions_date_idx ON transactions(date);
    CREATE INDEX IF NOT EXISTS transactions_account_idx ON transactions(account_id);
    CREATE INDEX IF NOT EXISTS transactions_category_idx ON transactions(category_id);
    CREATE INDEX IF NOT EXISTS transactions_type_idx ON transactions(type);
    CREATE INDEX IF NOT EXISTS transactions_date_type_idx ON transactions(date, type);
    CREATE INDEX IF NOT EXISTS transactions_transfer_group_idx ON transactions(transfer_group_id);
    CREATE TABLE IF NOT EXISTS import_markers (
      key TEXT PRIMARY KEY NOT NULL,
      imported_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      target_amount_paise INTEGER NOT NULL,
      deadline TEXT NOT NULL,
      deadline_at TEXT,
      monthly_pace_paise INTEGER,
      notes TEXT,
      priority INTEGER NOT NULL DEFAULT 0,
      icon TEXT,
      color TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      completion_transfer_group_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS goal_contributions (
      id TEXT PRIMARY KEY NOT NULL,
      goal_id TEXT NOT NULL REFERENCES goals(id),
      amount_paise INTEGER NOT NULL,
      date TEXT NOT NULL,
      occurred_at TEXT,
      note TEXT,
      transaction_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS goal_contributions_goal_idx ON goal_contributions(goal_id);
    CREATE INDEX IF NOT EXISTS goal_contributions_date_idx ON goal_contributions(date);
    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY NOT NULL,
      month TEXT NOT NULL,
      category_id TEXT REFERENCES categories(id),
      limit_paise INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS budgets_month_idx ON budgets(month);
    CREATE INDEX IF NOT EXISTS budgets_category_idx ON budgets(category_id);
    CREATE TABLE IF NOT EXISTS investment_holdings (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      symbol TEXT,
      asset_class TEXT NOT NULL,
      current_value_paise INTEGER NOT NULL DEFAULT 0,
      current_value_at TEXT,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investment_transactions (
      id TEXT PRIMARY KEY NOT NULL,
      holding_id TEXT NOT NULL REFERENCES investment_holdings(id),
      type TEXT NOT NULL,
      quantity_micros INTEGER NOT NULL DEFAULT 0,
      price_paise INTEGER,
      amount_paise INTEGER NOT NULL,
      date TEXT NOT NULL,
      occurred_at TEXT,
      note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS investment_transactions_holding_idx ON investment_transactions(holding_id);
    CREATE INDEX IF NOT EXISTS investment_transactions_date_idx ON investment_transactions(date);
    CREATE TABLE IF NOT EXISTS planning_profile (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL DEFAULT 'Saish',
      avatar_uri TEXT,
      fixed_salary_paise INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS planned_allocations (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      basis TEXT NOT NULL,
      percentage_bps INTEGER,
      fixed_amount_paise INTEGER,
      goal_id TEXT REFERENCES goals(id),
      notes TEXT,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS recurring_payments (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      frequency TEXT NOT NULL,
      billing_day INTEGER,
      next_due_date TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      account_id TEXT REFERENCES accounts(id),
      category_id TEXT REFERENCES categories(id),
      notes TEXT,
      reminder_days_before INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS recurring_payments_status_idx ON recurring_payments(status);
    CREATE INDEX IF NOT EXISTS recurring_payments_due_idx ON recurring_payments(next_due_date);
    CREATE TABLE IF NOT EXISTS recurring_occurrences (
      id TEXT PRIMARY KEY NOT NULL,
      recurring_id TEXT NOT NULL REFERENCES recurring_payments(id),
      due_date TEXT NOT NULL,
      status TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      transaction_id TEXT REFERENCES transactions(id),
      resolved_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS recurring_occurrences_unique_idx ON recurring_occurrences(recurring_id, due_date);
    CREATE INDEX IF NOT EXISTS recurring_occurrences_due_idx ON recurring_occurrences(due_date);
    CREATE INDEX IF NOT EXISTS recurring_occurrences_tx_idx ON recurring_occurrences(transaction_id);
    CREATE TABLE IF NOT EXISTS expected_incomes (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      frequency TEXT NOT NULL,
      billing_day INTEGER,
      next_due_date TEXT NOT NULL,
      end_date TEXT,
      account_id TEXT REFERENCES accounts(id),
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  try { await sqlite.execAsync("ALTER TABLE transactions ADD COLUMN occurred_at TEXT"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE goal_contributions ADD COLUMN occurred_at TEXT"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE goals ADD COLUMN deadline_at TEXT"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE accounts ADD COLUMN is_savings INTEGER NOT NULL DEFAULT 0"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE accounts ADD COLUMN is_spending INTEGER NOT NULL DEFAULT 1"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE accounts ADD COLUMN system_account INTEGER NOT NULL DEFAULT 0"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE accounts ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE transactions ADD COLUMN goal_id TEXT"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE transactions ADD COLUMN allocation_id TEXT"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("CREATE INDEX IF NOT EXISTS transactions_goal_idx ON transactions(goal_id)"); } catch { /* index already exists */ }
  try { await sqlite.execAsync("CREATE INDEX IF NOT EXISTS transactions_allocation_idx ON transactions(allocation_id)"); } catch { /* index already exists */ }
  try { await sqlite.execAsync("ALTER TABLE goals ADD COLUMN notes TEXT"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE goals ADD COLUMN monthly_pace_paise INTEGER"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE goals ADD COLUMN completion_transfer_group_id TEXT"); } catch { /* column already exists */ }
  await sqlite.execAsync("INSERT OR IGNORE INTO planning_profile (id, name, fixed_salary_paise, updated_at) VALUES ('profile_default', 'Saish', 0, datetime('now'))");
  try { await sqlite.execAsync("ALTER TABLE planning_profile ADD COLUMN avatar_uri TEXT"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE goal_contributions ADD COLUMN transaction_id TEXT"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("ALTER TABLE goal_contributions ADD COLUMN source_account_id TEXT"); } catch { /* column already exists */ }
  try { await sqlite.execAsync("CREATE INDEX IF NOT EXISTS goal_contributions_source_account_idx ON goal_contributions(source_account_id)"); } catch { /* index already exists */ }
  try { await sqlite.execAsync("ALTER TABLE categories ADD COLUMN archived INTEGER NOT NULL DEFAULT 0"); } catch { /* column already exists */ }
  const cleanStart = await getAppStateValue(sqlite, "clean_start_2026_08_22");
  if (!cleanStart) {
    await sqlite.execAsync("DELETE FROM investment_transactions; DELETE FROM investment_holdings; DELETE FROM goal_contributions; DELETE FROM transactions; DELETE FROM budgets; DELETE FROM planned_allocations; DELETE FROM goals; DELETE FROM categories; DELETE FROM accounts; DELETE FROM planning_profile; DELETE FROM import_markers;");
    await ensureAppStateDefault(sqlite, "clean_start_2026_08_22", "complete");
  }
  await sqlite.execAsync("UPDATE accounts SET is_spending = 0 WHERE system_account = 1 OR is_savings = 1");
  await sqlite.execAsync("UPDATE transactions SET occurred_at = date || 'T12:00:00.000' WHERE occurred_at IS NULL");
  await sqlite.execAsync("UPDATE goal_contributions SET occurred_at = date || 'T12:00:00.000' WHERE occurred_at IS NULL");
  await sqlite.execAsync("UPDATE goals SET deadline_at = deadline || 'T23:59:59.000' WHERE deadline_at IS NULL AND deadline <> ''");
  await sqlite.execAsync("UPDATE transactions SET type = 'balance_adjustment', category_id = NULL WHERE category_id IN (SELECT id FROM categories WHERE name = 'Modified Bal.')");
  await sqlite.execAsync("UPDATE transactions SET note = 'Balance adjusted to match the external account balance.' WHERE type = 'balance_adjustment' AND note LIKE 'Account balance changed from % paise.'");
  const reservationMigration = await getAppStateValue(sqlite, "goal_reservations_v1");
  if (!reservationMigration) {
    await sqlite.execAsync(`
      UPDATE goal_contributions
      SET source_account_id = (
        SELECT account_id FROM transactions
        WHERE transactions.id = goal_contributions.transaction_id
          AND transactions.type = 'goal_contribution'
          AND transactions.direction = 'out'
      )
      WHERE source_account_id IS NULL AND transaction_id IS NOT NULL;
    `);
    await ensureAppStateDefault(sqlite, "goal_reservations_v1", "complete");
  }
}

const initializer = createSingleFlightInitializer(runInitializeDatabase);

export function initializeDatabase(): Promise<void> {
  return initializer.initialize();
}
