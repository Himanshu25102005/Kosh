# Lite 2.0 Production Readiness Report (`PRODUCTION_READINESS.md`)

## 1. Executive Summary
Phases 1–4 of Lite 2.0 are implemented and stabilized for Phase 5. All automated TypeScript (`tsc --noEmit`), Jest (`18 suites, 66 tests`), and Expo dependency (`npx expo install --check`) checks pass. **Two P0 release blockers remain in native Android configuration (`android/app/build.gradle` uses `signingConfigs.debug` for release builds, and `AndroidManifest.xml` retains unused `RECORD_AUDIO`/`SYSTEM_ALERT_WINDOW` permissions and `allowBackup="true"`)**, which must be addressed in Phase 5E before standalone Play Store / production APK signing.

## 2. Initial Audit Findings & Confirmed Issues by Severity

| Severity | Area | Finding | Status |
| --- | --- | --- | --- |
| **P0** | AI Provider (`services/aiProvider.ts`) | External AI `baseUrl` allowed non-HTTPS URLs, had no `redirect: "error"`, and had no request timeout/cancellation. | **Fixed** |
| **P0** | AI Credentials (`app/profile-settings.tsx`) | Changing `baseUrl` could retain an old provider's API key. | **Fixed** |
| **P0** | Forecast (`domain/forecast.ts`) | Excluded historical expenses by matching recurring payment names (`merchant`), risking false exclusions of unrelated expenses. | **Fixed** |
| **P0** | Android Release Build (`android/app/build.gradle`) | `buildTypes.release` currently signs with `signingConfigs.debug`. | **Open (Phase 5E)** |
| **P1** | Privacy (`app/ask-lite.tsx`, `domain/masking.ts`) | User chat bubbles containing `₹` amounts were not masked when `Hide balances` was enabled. | **Fixed** |
| **P1** | Notifications (`components/BalanceVisibilityContext.tsx`) | Toggling `Hide balances` did not re-reconcile already-scheduled recurring reminders. | **Fixed** |
| **P1** | Backups (`repositories/backupRepository.ts`) | `assertBackup` did not validate per-section array types before transactional restore. | **Fixed** |
| **P2** | SQLite Indexes (`database/client.ts`) | Missing `transactions(date, type)` and `recurring_occurrences(due_date)` indexes. | **Fixed** |
| **P2** | Android Permissions (`AndroidManifest.xml`) | `RECORD_AUDIO` and `SYSTEM_ALERT_WINDOW` are present from template defaults; `allowBackup="true"` allows Android cloud backup of unencrypted SQLite. | **Open (Phase 5E)** |

## 3. Security & Privacy Fixes Implemented
- **HTTPS & Redirect Guard:** `validateAIProviderUrl` enforces `https://` (allowing `http://localhost` / `127.0.0.1` / `10.0.2.2` only when `__DEV__` is true), `fetch` uses `redirect: "error"`, `12000ms` `AbortController` timeout, and sanitized 401/429/500 errors.
- **Provider Switch Protection:** Changing `baseUrl` in `app/profile-settings.tsx` without entering a new key clears the previous SecureStore key and disables external AI.
- **Backup Disclosure:** Exported `.litebackup` files are **plaintext JSON** (excluding API keys and Ask Lite chat history). Users are advised in-app and in `README.md`.
- **Balance Masking Scope:** `Hide balances` masks UI amounts, charts, Ask Lite assistant + user messages, accessibility labels, Android widget data, and recurring reminder bodies. (Note: Balance hiding is a UI/notification privacy feature, not database encryption.)

## 4. Financial Correctness & Database Reliability
- **Verified Invariants:** Integer-paise storage, transfer pairing/exclusion, allocation/budget/recurring non-mutation, and deterministic forecasting (`domain/forecast.ts` now excludes only explicitly linked `recurring_occurrences.transaction_id` rows).
- **Database Reliability:** Single-flight initializer (`database/appState.ts`) + atomic `INSERT ... ON CONFLICT DO NOTHING` + non-destructive `CREATE INDEX IF NOT EXISTS` (`transactions_date_type_idx`, `recurring_occurrences_due_idx`).

## 5. Performance Optimizations
- Added composite `transactions(date, type)` and `recurring_occurrences(due_date)` indexes for faster monthly calendar, budget, and forecast queries.
- Startup non-critical services (`scheduleDailyTransactionReminders`, `reconcileRecurringReminders`) run asynchronously in `useEffect` without blocking UI rendering.

## 6. Modified & Created Files in Phase 5
- Modified: `services/aiProvider.ts`, `app/profile-settings.tsx`, `domain/masking.ts`, `app/ask-lite.tsx`, `components/BalanceVisibilityContext.tsx`, `domain/forecast.ts`, `repositories/backupRepository.ts`, `database/client.ts`, `ARCHITECTURE.md`, `IMPLEMENTATION_STATUS.md`
- Created: `tests/domain/securityAndPrivacy.test.ts`, `PRODUCTION_READINESS.md`

## 7. Automated Verification Results
- `npm run typecheck` (`tsc --noEmit`): **Passed** (0 errors).
- `npm test` (`jest --runInBand --forceExit`): **Passed** — **18 suites, 66 tests**.
- `npx expo install --check`: **Passed** (`Dependencies are up to date`).
- `npm audit --omit=dev`: Reported 39 transitive vulnerabilities (26 moderate, 11 high, 2 critical in transitive build/CLI packages such as `tar`, `cross-spawn`, `shell-quote`, `ws`, `decode-uri-component`); no `npm audit fix --force` was run to preserve Expo SDK 54 stability.
- `npm run lint`: Not run (no ESLint config file; `expo lint` cache write is blocked in sandbox).

## 8. Android Release Configuration & Build Verification (Phase 5E Completed)
- **App ID:** `com.kosh.finance` | **Name:** `कOSH:` | **Version:** `2.0.0` (`versionCode 2`, `minSdkVersion 24`, `targetSdk 36`)
- **Resolved & Built in Phase 5E:**
  - Configured `signingConfigs.release` in `android/app/build.gradle` using `D:\Lite-Release-Signing\lite-release.jks` (`lite-release`).
  - Removed unused `RECORD_AUDIO` and `SYSTEM_ALERT_WINDOW` permissions and set `android:allowBackup="false"` in `AndroidManifest.xml`.
  - Built signed standalone release APK: `D:\Lite-Finance-App\android\app\build\outputs\apk\release\app-release.apk` (`93,688,095` bytes / ~89.3 MB).
  - Verified with `apksigner`: **Verifies** (APK Signature Scheme v2, RSA 2048-bit, SHA-256 `07ee6c01c7283c0d04cd2619e65e12fac9fe1984b5a348eb3c6db1ad4647b548`).
  - Verified ABIs (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`), embedded `assets/index.android.bundle` (`4,129,424` bytes), and `POST_NOTIFICATIONS` in merged manifest.

## 9. Native Rebuild Requirement
**Yes** (if not yet rebuilt after Phase 4 added `expo-secure-store`). Run:
```powershell
npx expo run:android
npx expo start --clear
```

## 10. Manual Emulator & Device Testing Checklist
- **Emulator:** Verify Home quick actions + NL entry, Activity List/Calendar, Goals, Insights + Forecast + Ask Lite, Manage + Recurring + Spending Limits, Data Center backup/restore + AI settings, and Hide Balances persistence across app restart.
- **Physical Device:** Verify Android 4×2 widget updates & masking, local notification delivery/permissions, soft keyboard avoidance in all modals/sheets, and release-mode performance.

