# Architecture

Lite 2.0 follows a strict local-first layered architecture:

`UI (app/, components/) -> Domain & Pure Rules (domain/) -> Repositories (repositories/) -> SQLite / Drizzle ORM (database/)`

## Key Architectural Boundaries

- **Financial Source of Truth:** All monetary values are stored as integer **paise** in local SQLite (`expo-sqlite` + Drizzle ORM). Domain modules (`domain/money.ts`, `domain/transactions.ts`, `domain/spendable.ts`, `domain/savings.ts`, `domain/goals.ts`, `domain/budgets.ts`, `domain/recurrence.ts`, `domain/forecast.ts`, `domain/calendar.ts`, `domain/nlTransactionParser.ts`, `domain/financialQueries.ts`) hold pure, independently testable calculations.
- **Database Initialization:** `database/client.ts` uses a single-flight lock (`createSingleFlightInitializer`) and atomic `INSERT ... ON CONFLICT DO NOTHING` (`database/appState.ts`) so concurrent callers and Fast Refresh never trigger `UNIQUE constraint failed: app_state.key`.
- **Global Privacy:** `BalanceVisibilityContext` persists preference in `expo-sqlite/kv-store`, masks all `AmountText`, charts, Ask Lite responses/user messages, and reconciles Android widget and local recurring reminder notifications.
- **Optional AI Isolation:** `services/aiProvider.ts` is disabled by default, stores credentials in `expo-secure-store`, enforces HTTPS, validates LLM intent JSON against `APPROVED_INTENTS`, and never sends ledgers or executes SQL/mutations.
