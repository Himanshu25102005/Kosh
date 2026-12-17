import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import { initializeDatabase, sqlite } from "@/database/client";

export const BACKUP_FORMAT = "lite-finance-backup";
export const BACKUP_VERSION = 1;

type Row = Record<string, unknown>;
export type LiteBackup = {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  appVersion: string;
  currency: "INR";
  data: Record<string, Row[]>;
};
export type LocalBackupFile = { uri: string; name: string; size: number; modifiedAt?: number };

const tables = {
  profile: ["planning_profile", "SELECT * FROM planning_profile"],
  accounts: ["accounts", "SELECT * FROM accounts ORDER BY sort_order, created_at"],
  categories: ["categories", "SELECT * FROM categories ORDER BY created_at"],
  transactions: ["transactions", "SELECT * FROM transactions ORDER BY occurred_at, created_at"],
  goals: ["goals", "SELECT * FROM goals ORDER BY created_at"],
  goalContributions: ["goal_contributions", "SELECT * FROM goal_contributions ORDER BY occurred_at, created_at"],
  budgets: ["budgets", "SELECT * FROM budgets ORDER BY month, created_at"],
  allocations: ["planned_allocations", "SELECT * FROM planned_allocations ORDER BY created_at"],
  recurringPayments: ["recurring_payments", "SELECT * FROM recurring_payments ORDER BY next_due_date, created_at"],
  recurringOccurrences: ["recurring_occurrences", "SELECT * FROM recurring_occurrences ORDER BY due_date, created_at"],
  expectedIncomes: ["expected_incomes", "SELECT * FROM expected_incomes ORDER BY next_due_date, created_at"],
  investmentHoldings: ["investment_holdings", "SELECT * FROM investment_holdings ORDER BY created_at"],
  investmentTransactions: ["investment_transactions", "SELECT * FROM investment_transactions ORDER BY date, created_at"],
  importMarkers: ["import_markers", "SELECT * FROM import_markers ORDER BY imported_at"]
} as const;

async function rows(sql: string): Promise<Row[]> {
  return (await sqlite.getAllAsync<Row>(sql)) ?? [];
}

export async function createBackup(): Promise<LiteBackup> {
  await initializeDatabase();
  const data: Record<string, Row[]> = {};
  for (const [key, [, query]] of Object.entries(tables)) data[key] = await rows(query);
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), appVersion: "0.1.0", currency: "INR", data };
}

export async function writeBackupFile(backup?: LiteBackup): Promise<string> {
  backup ??= await createBackup();
  const directory = FileSystem.documentDirectory;
  if (!directory) throw new Error("Local backup storage is unavailable on this device.");
  const filename = `kosh-backup-${backup.exportedAt.slice(0, 10)}-${backup.exportedAt.slice(11, 19).replace(/:/g, "")}.json`;
  const uri = `${directory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(backup), { encoding: FileSystem.EncodingType.UTF8 });
  return uri;
}

export async function exportBackup(): Promise<string> {
  const uri = await writeBackupFile();
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/json", dialogTitle: "Export कOSH: backup" });
  return uri;
}

export async function listLocalBackups(): Promise<LocalBackupFile[]> {
  const directory = FileSystem.documentDirectory;
  if (!directory) return [];
  const names = await FileSystem.readDirectoryAsync(directory);
  const files: LocalBackupFile[] = [];
  for (const name of names.filter((item) => item.endsWith(".json") || item.endsWith(".litebackup"))) {
    const uri = `${directory}${name}`;
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists) files.push({ uri, name, size: info.size ?? 0, modifiedAt: info.modificationTime });
  }
  return files.sort((a, b) => (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0));
}

export async function shareBackup(uri: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is unavailable on this device.");
  await Sharing.shareAsync(uri, { mimeType: "application/json", dialogTitle: "Share कOSH: backup" });
}

export async function deleteLocalBackup(uri: string): Promise<void> {
  await FileSystem.deleteAsync(uri, { idempotent: true });
}

export async function pruneLocalBackups(keep = 7): Promise<LocalBackupFile[]> {
  const files = await listLocalBackups();
  for (const file of files.slice(keep)) await deleteLocalBackup(file.uri);
  return files.slice(0, keep);
}

export async function ensureDailyBackup(): Promise<LocalBackupFile[]> {
  const files = await listLocalBackups();
  const newest = files[0]?.modifiedAt ?? 0;
  if (!newest || Date.now() - newest > 24 * 60 * 60 * 1000) await writeBackupFile(await createBackup());
  return pruneLocalBackups(7);
}

export function assertBackup(value: unknown): asserts value is LiteBackup {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("This is not a supported कOSH: backup file.");
  }
  const candidate = value as Partial<LiteBackup>;
  if (candidate.format !== BACKUP_FORMAT) {
    throw new Error("This file is not a कOSH: backup.");
  }
  if (candidate.version !== BACKUP_VERSION) {
    throw new Error(`Unsupported backup version (${String(candidate.version)}).`);
  }
  if (!candidate.data || typeof candidate.data !== "object" || Array.isArray(candidate.data)) {
    throw new Error("Backup data is corrupted or incomplete.");
  }
  for (const [key, rowsValue] of Object.entries(candidate.data)) {
    if (!Array.isArray(rowsValue)) {
      throw new Error(`Backup section "${key}" is invalid.`);
    }
  }
}

const insertColumns: Record<string, string[]> = {
  planning_profile: ["id", "name", "avatar_uri", "fixed_salary_paise", "updated_at"],
  accounts: ["id", "name", "type", "is_savings", "is_spending", "system_account", "sort_order", "opening_balance_paise", "archived", "created_at"],
  categories: ["id", "name", "kind", "icon", "archived", "created_at"],
  goals: ["id", "name", "target_amount_paise", "deadline", "deadline_at", "monthly_pace_paise", "notes", "priority", "icon", "color", "status", "completion_transfer_group_id", "created_at"],
  planned_allocations: ["id", "name", "basis", "percentage_bps", "fixed_amount_paise", "goal_id", "notes", "archived", "created_at"],
  transactions: ["id", "type", "direction", "amount_paise", "account_id", "category_id", "related_account_id", "goal_id", "allocation_id", "transfer_group_id", "date", "occurred_at", "merchant", "note", "created_at"],
  goal_contributions: ["id", "goal_id", "amount_paise", "date", "occurred_at", "note", "transaction_id", "source_account_id", "created_at"],
  budgets: ["id", "month", "category_id", "limit_paise", "created_at"],
  recurring_payments: ["id", "name", "kind", "amount_paise", "frequency", "billing_day", "next_due_date", "start_date", "end_date", "account_id", "category_id", "notes", "reminder_days_before", "status", "created_at", "updated_at"],
  recurring_occurrences: ["id", "recurring_id", "due_date", "status", "amount_paise", "transaction_id", "resolved_at", "created_at"],
  expected_incomes: ["id", "name", "amount_paise", "frequency", "billing_day", "next_due_date", "end_date", "account_id", "status", "created_at", "updated_at"],
  investment_holdings: ["id", "name", "symbol", "asset_class", "current_value_paise", "current_value_at", "archived", "created_at"],
  investment_transactions: ["id", "holding_id", "type", "quantity_micros", "price_paise", "amount_paise", "date", "occurred_at", "note", "created_at"],
  import_markers: ["key", "imported_at"]
};

async function insertRows(table: string, source: Row[] = []) {
  const columns = insertColumns[table];
  if (!columns) return;
  const quoted = columns.map((column) => `"${column}"`).join(", ");
  const placeholders = columns.map(() => "?").join(", ");
  for (const row of source) await sqlite.runAsync(`INSERT INTO "${table}" (${quoted}) VALUES (${placeholders})`, ...columns.map((column) => row[column] ?? null) as any[]);
}

export async function importBackup(uri: string): Promise<LiteBackup> {
  await initializeDatabase();
  const raw = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.UTF8 });
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error("The selected backup is not valid JSON."); }
  assertBackup(parsed);
  await sqlite.withTransactionAsync(async () => {
    await sqlite.execAsync("DELETE FROM recurring_occurrences; DELETE FROM recurring_payments; DELETE FROM expected_incomes; DELETE FROM investment_transactions; DELETE FROM investment_holdings; DELETE FROM goal_contributions; DELETE FROM transactions; DELETE FROM budgets; DELETE FROM planned_allocations; DELETE FROM goals; DELETE FROM categories; DELETE FROM accounts; DELETE FROM planning_profile; DELETE FROM import_markers;");
    await insertRows("planning_profile", parsed.data.profile);
    await insertRows("accounts", parsed.data.accounts);
    await insertRows("categories", parsed.data.categories);
    await insertRows("goals", parsed.data.goals);
    await insertRows("planned_allocations", parsed.data.allocations);
    await insertRows("transactions", parsed.data.transactions);
    await insertRows("goal_contributions", parsed.data.goalContributions);
    await insertRows("budgets", parsed.data.budgets);
    await insertRows("recurring_payments", parsed.data.recurringPayments);
    await insertRows("recurring_occurrences", parsed.data.recurringOccurrences);
    await insertRows("expected_incomes", parsed.data.expectedIncomes);
    await insertRows("investment_holdings", parsed.data.investmentHoldings);
    await insertRows("investment_transactions", parsed.data.investmentTransactions);
    await insertRows("import_markers", parsed.data.importMarkers);
  });
  try {
    const [{ listRecurringPayments }, { reconcileRecurringReminders }] = await Promise.all([
      import("@/repositories/recurringRepository"),
      import("@/services/recurringReminders"),
    ]);
    await reconcileRecurringReminders(await listRecurringPayments(true));
  } catch {
    // Non-fatal in environments without native notifications.
  }
  return parsed;
}

export async function pickAndImportBackup(): Promise<LiteBackup | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ["application/json", "application/octet-stream", "*/*"], copyToCacheDirectory: true });
  if (result.canceled || !result.assets[0]?.uri) return null;
  await writeBackupFile(await createBackup());
  return importBackup(result.assets[0].uri);
}
