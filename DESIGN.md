# कOSH: 2.0 Design System (`DESIGN.md`)

कOSH: (pronounced *Kosh*, formerly Lite) is a local-first personal finance OS for Android with a **Nothing OS-inspired AMOLED dark interface**: crisp typography, tabular numerals, subtle 1dp borders instead of heavy shadows, purposeful micro-interactions, and high-contrast legibility. See `BRAND_GUIDELINES.md` for logo and wordmark specifications.

## 1. Color Palette

| Token | Hex | Usage |
| --- | --- | --- |
| `background` | `#080808` | Primary AMOLED screen canvas |
| `surface` | `#141414` | Primary cards, list rows, inputs, tab bar |
| `surfaceElevated` | `#1C1C1C` | Modals, bottom sheets, active segments, pressed states |
| `border` | `#292929` | 1dp structural dividers and card outlines |
| `accent` | `#FF3B30` | Primary brand accent, active tab, primary CTAs |
| `accentSoft` | `#2A1210` | Subtle accent badge/chip background |
| `income` | `#34D399` | Income, positive balances, on-track indicators |
| `incomeSoft` | `#0F2920` | Income icon/status badge background |
| `expense` | `#FF6262` | Expenses, negative balances, destructive actions |
| `expenseSoft` | `#2D1414` | Expense icon/status badge background |
| `warning` | `#F59E0B` | Balance adjustments, near-limit warnings |
| `warningSoft` | `#291F0C` | Warning badge background |
| `transfer` | `#60A5FA` | Account-to-account transfers |
| `transferSoft` | `#132033` | Transfer icon badge background |
| `goal` | `#A78BFA` | Goal contributions and goal-linked badges |
| `goalSoft` | `#1F1830` | Goal icon badge background |
| `text` | `#F5F5F5` | Primary headings, amounts, labels |
| `textMuted` | `#929292` | Secondary labels, metadata, inactive tabs |

## 2. Spacing Scale (4dp Base Grid)

- `xs`: `4`
- `sm`: `8`
- `md`: `12`
- `base`: `16`
- `lg`: `24`
- `xl`: `32`

## 3. Border Radii

- `xs`: `6` — small tags and progress bars
- `sm`: `8` — segmented control inner items, small badges
- `md`: `12` — buttons, inputs, compact cards, chips
- `lg`: `16` — primary cards, transaction group containers
- `xl`: `20` — bottom sheets and modal containers
- `pill`: `999` — filter pills, circular icon buttons, avatars

## 4. Typography

- **Financial numerals**: Always use `fontVariant: ["tabular-nums"]`.
- `hero`: `32` / `800` / `-0.8` tracking (Net Worth & primary balance)
- `title`: `24` / `800` / `-0.4` tracking (Screen headers)
- `section`: `16` / `700` (Section headers)
- `cardTitle`: `15` / `700`
- `body`: `14` / `500`
- `caption`: `12` / `600`
- `micro`: `10` / `700` / `1.0` tracking uppercase (Eyebrows, metric labels)

## 5. Motion & Haptics

- **Durations**: `150ms` (micro/press), `220ms` (state/toggle/tab), `280ms` (sheet/progress).
- **Reduced Motion**: Respect `useReducedMotion()` from `react-native-reanimated`; skip or shorten non-essential transitions when enabled.
- **Haptics (`expo-haptics`)**:
  - `selectionAsync()` — tab switches, segmented controls, filter chips, visibility toggle.
  - `impactAsync(Light)` — quick action taps, bottom sheet open.
  - `notificationAsync(Success)` — transaction/goal/budget/backup saved.
  - `notificationAsync(Warning)` — destructive confirmations.
  - `notificationAsync(Error)` — validation or save errors.

## 6. Balance Visibility & Masking

- Global toggle (`eye` / `eye-off` in the Home header and Settings/Profile) persists via `expo-sqlite/kv-store`.
- When hidden, all monetary values render as `₹••••` (preserving sign/color context only where appropriate without revealing digits), and chart tooltips/axis values are masked.
- Accessibility labels announce `"Hidden balance"` instead of the underlying amount.
- Android widget: reads the persisted preference from SQLite (`expo-sqlite/kv-store`) when `loadWidgetData()` runs and refreshes when toggled in-app.

