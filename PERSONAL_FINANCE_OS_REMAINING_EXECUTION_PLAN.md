# Lite — Remaining Execution Plan

## Purpose

This is the working roadmap for completing Lite after the current Goals iteration. Every implementation stage must be tested on Android through Expo Go, verified with automated checks, committed, and pushed before moving on.

## Current baseline

Completed and pushed:

- Expo SDK 54 compatibility for the available Expo Go version.
- Local-first SQLite ledger with Android as the source of truth.
- Excel import with exact dates, times, accounts, categories, notes, and historical transactions.
- Editable and archivable accounts and categories.
- Account balances and Balance Adjustment transactions.
- Activity month/category filters, search, date grouping, color-coded types, notes, and transaction editing.
- Transfer duplicate-display fix.
- Savings account tagging and Savings dashboard metric.
- Investment feature removed.
- Protected internal Goals account and goal-linked funding transactions.
- Optional goal deadlines and goal notes at creation.
- Existing-database migration fix, commit `6ad4226`.

The next implementation slice is the current UX pass requested by the user.

## Mandatory workflow for every stage

1. Implement one focused slice.
2. Run:

   ```powershell
   & .\\node_modules\\.bin\\tsc.cmd --noEmit
   & .\\node_modules\\.bin\\jest.cmd --runInBand --forceExit
   & .\\node_modules\\.bin\\expo.cmd export --platform android
   ```

3. Test manually in Expo Go:

   ```powershell
   npx expo start --go --offline -c
   ```

4. Verify old data is still present after schema changes.
5. Commit with a focused message.
6. Push to `origin main`.
7. Report exactly what changed and how to test it.

Never delete the SQLite database as a first troubleshooting step. Existing imported data must be preserved.

---

## Stage 1 — Finish current UX and usability pass

### Scope

- Hide vertical scroll indicators everywhere.
- Make goal editing possible: name, target, deadline, notes, and priority.
- When a goal has no deadline, explicitly confirm that choice before saving.
- Make Add Transaction, Add Goal, Edit Goal, Manage, and Balance Adjustment keyboard-safe.
- Keep focused fields visible above the keyboard and add sufficient bottom inset.
- Show current balance next to every account in transaction account pickers.
- Display goal completion rounded normally to two decimals, such as `42.37%`.
- Add draggable account ordering in Manage.
- Persist account order locally.
- Keep archived accounts at the bottom.
- Keep the protected Goals account hidden from normal account management.

### Data changes

- Add a persistent account sort-order field.
- Add a safe migration for existing databases.
- Keep order stable after app restart.

### Test checklist

- Open every tab and confirm no visible scroll bar appears.
- Type into the lowest field of Add Transaction and Add/Edit Goal while the keyboard is open.
- Confirm the focused field and typed text remain visible.
- Create a goal without a deadline and confirm the explicit confirmation dialog appears.
- Cancel the dialog and verify the goal is not saved.
- Confirm the goal and verify `No deadline` appears.
- Edit that goal, add a deadline, save, then remove the deadline again.
- Edit goal notes and verify existing funding history is unchanged.
- Open an account picker and verify every account shows its current rupee balance.
- Fund a goal and verify the source balance changes correctly.
- Verify two-decimal completion formatting.
- Drag accounts into a new order, leave Manage, return, and restart the app.
- Confirm order persists and archived accounts remain below active accounts.

---

## Stage 2 — Profile, fixed salary, and planned allocations

### Scope

- Add the Profile section for Saish.
- Add editable fixed salary/income amount.
- Treat salary as a planning value, not an automatic ledger transaction.
- Add planned allocations with name, percentage or fixed amount, optional goal link, notes, active/inactive state, and order.
- Calculate percentage allocations against fixed salary only.
- Show fixed salary, total planned amount, remaining unallocated amount, over-allocation warning, and deficit amount.
- Never create automatic transactions from allocations.

### Test checklist

- Set salary to ₹50,000.
- Add a 10% allocation and verify ₹5,000.
- Add a fixed ₹2,000 allocation and verify the total.
- Change salary and verify percentage allocations recalculate.
- Confirm fixed allocations do not change when salary changes.
- Over-allocate deliberately and verify warning and deficit amount.
- Confirm no transaction is created automatically.
- Disable an allocation and verify it leaves the active plan.
- Restart and verify profile/allocation persistence.

---

## Stage 3 — Import, export, and local rolling backups

### Scope

- Export and import complete application data.
- Include accounts, categories, transactions, goals, goal links, budgets, profile, salary, allocations, preferences, and account ordering.
- Use a versioned export format.
- Validate imports before changing live data.
- Add automatic local backup every 24 hours.
- Maintain a rolling maximum of seven backup files.
- Replace the oldest backup when creating number eight.
- Provide manual Export Now and Backup Now actions.

### Safety requirements

- Imports run inside a database transaction.
- Invalid imports leave existing data untouched.
- Duplicate IDs are detected and reported.
- Backup filenames include timestamp and schema version.

### Test checklist

- Export a populated database and verify all entity types are present.
- Import into a clean test database and compare balances, counts, goal progress, salary, and allocations.
- Import malformed data and confirm no data changes.
- Create eight controlled backup cycles and verify only seven remain.
- Verify the oldest backup is replaced.
- Restart and confirm backup metadata persists.

---

## Stage 4 — Insights and analysis improvements

### Scope

- Add interactive filters for month range, account, category, transaction type, savings accounts, and goals.
- Add selected-point details/tooltips, exact rupee values, legends, empty states, and accessible labels.
- Add current-month versus previous-month comparisons.
- Exclude transfers and goal funding from expenses.
- Distinguish savings-account balances from goal savings while showing both in total Savings.

### Test checklist

- Filter by account and reconcile against its ledger.
- Filter by category and reconcile against Activity.
- Verify transfers and goal funding never inflate expenses.
- Verify savings-account balances and goal savings are both represented.
- Test chart points, empty ranges, zero values, negative balances, and over-budget months.

---

## Stage 5 — Identity, branding, and consistency

### Scope

- Confirm app name `Lite` everywhere, including configuration and user-facing copy.
- Confirm user name `Saish` everywhere.
- Remove stale Personal Finance OS and old-name references.
- Standardize rupee, date, and time formatting.
- Standardize colors: income green, expense red, transfer neutral/blue, adjustment orange, goal funding accent/neutral.

### Test checklist

- Search the source tree for old app and user names.
- Check Home, Activity, Goals, Manage, Insights, Profile, and modals.
- Confirm no accidental paise display.
- Confirm date/time pickers use the same format.

---

## Stage 6 — Phase 7: Quick Actions and home-screen widgets

This is the final product phase after the 21 requested changes are complete.

### Quick Actions

Recommended actions:

- Add expense.
- Add income.
- Transfer money.
- Adjust account balance.
- Fund a goal.
- Open Activity.
- Open Insights.

They should open existing validated flows with the correct mode selected and must never create transactions silently.

### Home-screen widgets

Start with Android widgets:

- Net worth.
- Current Savings.
- Monthly income and spending.
- One-tap Add Expense.
- One-tap Add Income.
- Optional top goal progress.

Widgets should read a safe local snapshot with a last-updated timestamp. If widgets cannot safely access SQLite, maintain a serialized widget snapshot updated after database writes.

### Test checklist

- Verify every quick action opens the correct flow.
- Confirm archived accounts/categories are respected.
- Confirm goal funding still requires a specific goal and source account.
- Confirm widgets update after a transaction.
- Test empty state, app restart, device restart, and stale widget data.
- Do not expose sensitive notes or transaction details in widgets.

---

## Stage 7 — Final hardening and release readiness

### Scope

- Add repository tests for goal funding pairs, Goals account balance, account ordering, backup rotation, import rollback, and allocation warnings.
- Add migration tests from the current database shape.
- Test old Excel data after every migration.
- Replace temporary workarounds and stale comments.
- Ensure database failures show useful development diagnostics instead of a misleading web-preview message.
- Verify duplicate transfer and goal-funding rows are not shown in Activity.
- Verify archiving preserves old history and prevents new transactions.

### Final acceptance checklist

- Existing phone data survives upgrade.
- Every tab opens on Android.
- Add, edit, archive, and reorder flows work.
- Date and time can be selected everywhere required.
- Keyboard never hides the active input.
- Savings, goals, net worth, income, and spending reconcile.
- Import/export round trip succeeds.
- Seven-backup rotation works.
- Planned allocations never create automatic transactions.
- Goal funding is separate from expenses.
- Quick actions and widgets work or are explicitly deferred with a documented reason.

## Recommended execution order

1. Finish current UX pass.
2. Profile, salary, and planned allocations.
3. Import/export and seven-day backups.
4. Interactive Insights.
5. Branding and consistency sweep.
6. Phase 7 quick actions.
7. Home-screen widgets.
8. Final hardening and release checks.

## Definition of done

Lite is complete when users can maintain accounts, categories, transactions, savings accounts, goals, salary planning, allocations, backups, imports/exports, and insights without editing the database; historical data remains intact; every critical flow is date/time aware and keyboard-safe; and quick actions/widgets provide convenient entry points without bypassing validation.
