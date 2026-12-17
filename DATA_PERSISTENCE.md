# Lite 2.0 Data Persistence & Recovery (`DATA_PERSISTENCE.md`)

## 1. Local SQLite Storage Behavior
- **Database File:** `personal-finance-os.db` stored in the app's private Android internal storage (`expo-sqlite`), never temporary or cache directories.
- **Idempotent Initialization:** `initializeDatabase()` uses a single-flight lock (`createSingleFlightInitializer`) and `INSERT ... ON CONFLICT DO NOTHING` (`database/appState.ts`) so repeated launches never overwrite preferences or throw `UNIQUE constraint failed: app_state.key`.
- **Durable Mutations:** Multi-row operations (transfers, goal funding, recurring payment confirmations, backup imports) run inside `sqlite.withTransactionSync` / `withTransactionAsync`.

## 2. Lifecycle & Update Behavior
| Scenario | Financial Data & Settings | Notes |
| --- | --- | --- |
| **App Restart** | Preserved | SQLite, `kv-store` preferences, and SecureStore keys persist. |
| **Force Stop** | Preserved | Committed SQLite writes and SecureStore entries remain intact. |
| **Device Reboot** | Preserved | Local database survives device reboots; scheduled local notifications are OS-managed. |
| **APK Update (Same Key & ID)** | Preserved | Installing a higher `versionCode` signed with the same keystore preserves all data. Non-destructive migrations run automatically. |
| **Uninstall / Clear Storage** | **Deleted** | Android removes private SQLite and SecureStore data. Export a manual backup beforehand. |
| **Phone Loss / Factory Reset** | **Lost Locally** | Because `android:allowBackup="false"` is set for privacy, no automatic cloud copy exists. Restore from an external `.litebackup` file. |

## 3. Manual Backup & Restore
### Exporting a Backup
1. Open **Manage → Data center & Settings**.
2. Tap **Export complete backup** and save/share the `.litebackup` file to your `Downloads` folder or external storage.

### What Is Included vs. Excluded
- **Included:** Profile, accounts, categories, transactions, goals, goal contributions, budgets/spending limits, allocations, recurring payments, recurring occurrences, expected incomes, and import markers.
- **Excluded:** External AI API keys (`expo-secure-store`), Ask Lite chat history, signing credentials, and debug logs.

### Privacy Limitation
> [!WARNING]
> Exported `.litebackup` files are **plaintext JSON**. Store exported backup files in a trusted location and do not share them publicly.

### Restoring a Backup
1. Open **Manage → Data center & Settings → Import backup**.
2. Select a `.litebackup` file. Lite validates the format, version (`1`), and array structure before atomically replacing tables inside a transaction, then reconciles recurring reminders. Older compatible backups restore cleanly.

