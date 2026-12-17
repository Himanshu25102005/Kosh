<div align="center">

<img src="assets/kosh-symbol.png" alt="कOSH: Logo" width="120" />

# कOSH:

**Your money. Your control.**

A privacy-focused, offline-first personal finance application for Android designed to help users understand spending, manage money, and make informed financial decisions.

[Features](#features) • [Privacy & Architecture](#privacy-first-architecture) • [Tech Stack](#technology-stack) • [Development Setup](#development-setup) • [Android APK](#android-apk-installation) • [Data & Backups](#data-persistence-and-backups) • [Credits](#project-origin-and-credits)

</div>

---

## Overview

**कOSH:** (pronounced *Kosh*, inspired by the Sanskrit word *कोष*, meaning treasury) is built around a simple financial principle: **record what actually happened, keep planning separate from transactions, and keep all financial data local on your device**.

Designed with a Nothing OS-inspired AMOLED dark interface (`#080808` / `#141414`), tabular financial numerals, and deterministic integer-paise accounting, कOSH: requires no cloud account, no bank login, and no mandatory internet connection.

---

## Features

### Core Money & Ledger
- **Home Dashboard:** Consolidated Net Worth, Spendable balance, Savings, Active Goal Savings, monthly income/spending, interactive cash-flow chart, and prioritized Upcoming Payments & Spending Limits.
- **Quick Transaction Entry:** Fast bottom-sheet entry for Expense, Income, and Transfer flows with smart account/category defaults and duplicate-submission prevention.
- **Natural Language Entry:** Offline deterministic parser (`Spent 350 on food yesterday`, `Transferred 5000 from Main Account to Savings`) with editable confirmation before saving.
- **Activity Ledger & Spending Calendar:** Searchable, filterable transaction list with a **List / Calendar** toggle, restrained daily spending-intensity indicators, and per-day transaction breakdowns.
- **Accounts & Categories:** Create, rename, tag (**Spending** / **Savings** / untagged), reorder, archive, and balance-adjust accounts without losing historical data.

### Planning, Limits & Forecasting
- **Category-Wise Spending Limits:** Monthly category and overall expense budgets with utilization progress bars (`On track`, `Near limit` ≥ 80%, `Over budget` ≥ 100%).
- **Unified Recurring Payments:** Track subscriptions, rent, bills, EMIs, and memberships with normalized monthly estimates, month-end/leap-year-safe scheduling, explicit payment confirmation, and local due-date reminders.
- **Deterministic Cash Flow Forecasting:** 7 / 30 / 90-day projections in **Scheduled only** or **Estimated** mode with shortfall detection, expected income schedules, and double-counting prevention.
- **Savings Goals & Monthly Allocations:** Track goal deadlines, monthly pace, transaction-linked funding, and salary-based planning allocations.

### Intelligence, Privacy & Native Android
- **Ask Kosh (Offline-First Assistant):** Read-only conversational analytics answering spending, comparison, category, balance, limit, goal, recurring, forecast, and conditional affordability questions locally.
- **Optional External AI:** Disabled by default; supports OpenAI-compatible endpoints (e.g., Groq) strictly for intent classification, with API keys stored in `expo-secure-store` and HTTPS enforcement.
- **Global Balance Privacy:** One-tap `Hide balances` toggle masking amounts across screens, charts, accessibility labels, Ask Kosh, local reminders, and the widget.
- **Android Home-Screen Widget:** Resizable 4×2 AMOLED widget displaying monthly spending, spendable balance, and spending-account balances.

---

## Privacy-First Architecture

- **Local SQLite Storage:** All financial records live on-device in SQLite (`personal-finance-os.db`).
- **Offline Core:** Every core financial workflow—including natural language transaction parsing, forecasting, and Ask Kosh—works without internet access.
- **No Mandatory Cloud or Accounts:** No user registration, no telemetry, and no automatic cloud sync (`android:allowBackup="false"`).
- **Optional AI Isolation:** When enabled, only the user's question text is sent to classify intent; ledgers, account IDs, and backups never leave the device.
- **Manual Backups Disclosure:** Exported `.json` backups are **plaintext JSON** (excluding API keys and Ask Kosh chat history) so users can store and restore them independently; store exported backup files in a trusted location.

```mermaid
flowchart LR
    UI["UI Layer (Expo Router & Components)"] --> Domain["Domain Logic (Integer-Paise Rules, Parser, Forecast)"]
    Domain --> Repo["Repositories (Accounts, Finance, Budgets, Recurring)"]
    Repo --> DB[("Local SQLite + Drizzle ORM")]
    UI -.->|"Optional (Off by default)"| AI["External AI Intent Classifier (HTTPS + SecureStore)"]
    Repo --> Notif["Local Notifications (expo-notifications)"]
    Repo --> Widget["Android 4x2 Widget"]
```

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| Framework | React Native `0.81` with Expo SDK `54` |
| Language | TypeScript (strict mode) |
| Navigation | Expo Router (`~6.0.0`) |
| Database | Expo SQLite (`~16.0.8`) + Drizzle ORM (`^0.45.2`) |
| Animations & UI | React Native Reanimated (`~4.1.1`), Gesture Handler, Gifted Charts |
| Native & Security | Expo Notifications, Expo SecureStore (`~15.0.8`), Expo Haptics, `react-native-android-widget` |
| Testing | Jest (`ts-jest`) & TypeScript compiler (`tsc --noEmit`) |

---

## Development Setup

### Prerequisites
- **Node.js** (LTS) and **npm**
- **JDK 17** (`JAVA_HOME` configured)
- **Android Studio** with **Android SDK**, platform tools, and build tools (`ANDROID_HOME` / `ANDROID_SDK_ROOT` configured)
- An Android device with USB debugging enabled, or an Android emulator

> **Note:** कOSH: uses native SQLite, SecureStore, Notifications, and Android Widget modules. A native Android development build is required (Expo Go is not supported for full functionality).

### Install & Run
```bash
npm install
npx expo run:android
```

To start Metro with a cleared cache:
```bash
npx expo start --clear
```

---

## Android APK Installation

Standalone signed APKs (`com.kosh.finance`, v2.0.0) are built locally via Gradle (`./gradlew assembleRelease`) and installed without Metro or USB debugging.

1. Transfer the signed `app-release.apk` to your Android phone.
2. Open it from your phone's **Files** app, temporarily allow **Install unknown apps** if prompted, complete installation, and disable that permission afterward.
3. For future updates, install the newer APK **over** the existing app (do not uninstall first) to preserve local SQLite data.

See [`RELEASE_GUIDE.md`](RELEASE_GUIDE.md) for full local signing and build instructions.

---

## Data Persistence and Backups

- Financial records persist across app restarts, force stops, and device reboots in private SQLite storage.
- Uninstalling the app or clearing app storage deletes local data permanently.
- Export regular manual backups from **Manage → Data center & Settings → Export complete backup** and save them outside app storage (e.g., `Downloads`).
- Both new `kosh-backup-*.json` files and legacy `.litebackup` files are supported for atomic restore.

See [`DATA_PERSISTENCE.md`](DATA_PERSISTENCE.md) for complete lifecycle details.

---

## Development and Testing

```bash
npm run typecheck   # TypeScript strict check (tsc --noEmit)
npm test            # Jest domain & database test suites
npx expo install --check
```

Current automated verification: **18 Jest test suites, 66 tests passing** (`tsc --noEmit` 0 errors).

---

## Project Origin and Credits

- **Original Project:** कOSH: is built upon [Lite-Finance-App](https://github.com/Saishhhhhh/Lite-Finance-App), originally developed by [Saishhhhhh](https://github.com/Saishhhhhh). It has since evolved into a reimagined personal finance experience, featuring a redesigned interface, expanded financial management capabilities, intelligent insights, and an enhanced Android experience.
- **Modifications & Extensions (`v2.0.0`):** Rebranded to **कOSH:** with dot-matrix Devanagari brand assets, AMOLED UI/UX system, global balance masking, quick transaction entry, natural language transaction parser, spending calendar, category spending limits, unified recurring payments & reminders, deterministic cash flow forecasting, Ask Kosh analytics, and standalone signed Android release configuration.

---

## Distribution Notice

All rights to the original codebase remain with the original author, and this repository is shared publicly with explicit permission. No separate open-source license is granted unless explicitly added by the rights holders.
