# कOSH: Brand Guidelines (`BRAND_GUIDELINES.md`)

## 1. Brand Identity
- **Official Display Name:** `कOSH:`
- **Pronunciation:** *Kosh*
- **Meaning:** Inspired by the Sanskrit word *कोष* (treasury / store of wealth).
- **AI Assistant Name:** `Ask Kosh`
- **Tagline:** *Your money. Your control.*
- **Personality:** Private, intelligent, precise, modern, financially responsible.

> [!IMPORTANT]
> Always preserve the exact Devanagari `क` (U+0915), uppercase `OSH`, and trailing colon `:`. Never substitute Latin `K` or drop the colon in primary branding.

## 2. Logo & Variants (`components/KoshBrand.tsx`)
Source artwork: white dot-matrix Devanagari `क` with a contrasting red colon `:` on a pure `#000000` background.
- `logo`: Dot-matrix symbol only (`assets/kosh-symbol.png`).
- `wordmark`: Styled `कOSH:` (`#FFFFFF` `कOSH` + `#FF3B30` `:`).
- `combined`: Symbol + wordmark (used in About/Settings).
- `compact`: Compact header variant (used in Home header).

## 3. Color Palette
- **Brand Background:** `#000000` (pure black for launcher & splash)
- **App Canvas:** `#080808` (AMOLED dark)
- **Surface / Elevated:** `#141414` / `#1C1C1C`
- **Brand Foreground:** `#FFFFFF` / `#F5F5F5`
- **Brand Accent:** `#FF3B30` (used selectively for brand colon, active tab, and primary CTAs; semantic income `#34D399` and expense `#FF6262` remain unchanged)

## 4. Typography & Devanagari Handling
- On Android, `KoshBrand` uses `fontFamily: "sans-serif"` and `includeFontPadding: false` so Devanagari `क` aligns cleanly on the same baseline as uppercase Latin `OSH` without missing glyphs or extra vertical padding.

## 5. Launcher Icon & Splash Specifications
- **Standard Icon:** `assets/icon.png` (1024×1024, `#000000` background, symbol at 64% width).
- **Adaptive Foreground:** `assets/adaptive-icon-foreground.png` (1024×1024 transparent, symbol inside 56% safe zone).
- **Monochrome Icon:** `assets/adaptive-icon-monochrome.png` (1024×1024 white silhouette for Android 13+ themed launchers).
- **Splash Logo:** `assets/splash-logo.png` + `android/app/src/main/res/drawable-*/splashscreen_logo.png` on `#000000` (`splashscreen_background`).
- **Notification Small Icon:** `assets/notification-icon.png` (96×96 white monochrome silhouette).

## 6. Correct & Incorrect Usage
- **Do:** Keep generous negative space around the dot-matrix symbol; render on pure black or `#141414` surfaces.
- **Don't:** Replace `क` with `K`, drop the colon `:`, stretch/skew the dot matrix, add drop shadows/glows, or recolor the entire UI red.

