---
name: "KnightAngle OEM Diagnostic System"
description: "Clean, high-contrast light-mode design system for a precision automotive ADAS calibration workstation."
---

## Overview

KnightAngle is a technician-guided front ADAS camera calibration diagnostic workstation engineered for professional vehicle service centres. The interface prioritizes operational clarity, unmistakable step progression, and zero visual ambiguity. Every screen surfaces only the active calibration procedure, clear physical instructions, real-time hardware/calculation status, and one primary action at a time.

The visual language is **Corporate / Modern** automotive diagnostic software: crisp white workspaces (`#FFFFFF`) resting on a cool, very light grey canvas (`#F5F7FA`), anchored by authoritative dark navy typography (`#172B4D`), precision blue primary actions (`#2563EB`), and strict semantic status indicators (green for verified/passed, amber for technician checks/warnings, red for faults/failures).

### Do's and Don'ts
- **Do** keep the interface strictly in light mode with generous breathing room and subtle `1px` borders (`#E2E8F0`).
- **Do** pair every status color with an explicit text label and Material Symbol icon.
- **Do** keep `tabular-nums` on all sensor readings, angles, errors, and timestamps.
- **Don't** use dark themes, neon colors, decorative gradients, glassmorphism, `backdrop-blur`, or generic analytics cards.
- **Don't** crowd screens with raw numerical matrices; hide advanced telemetry inside expandable "Technical Details" panels.

## Colors

The palette is derived from professional OEM diagnostic tooling. Neutrals provide high legibility under bright service bay lighting, while semantic hues are reserved strictly for calibration state.

```yaml
colors:
  primary: "#2563EB"
  on-primary: "#FFFFFF"
  primary-container: "#EFF6FF"
  on-primary-container: "#1E40AF"
  secondary: "#475569"
  on-secondary: "#FFFFFF"
  secondary-container: "#F1F5F9"
  on-secondary-container: "#172B4D"
  navy: "#172B4D"
  on-navy: "#FFFFFF"
  background: "#F5F7FA"
  on-background: "#172B4D"
  surface: "#FFFFFF"
  on-surface: "#172B4D"
  surface-container-low: "#F8FAFC"
  surface-container: "#F1F5F9"
  surface-container-high: "#E2E8F0"
  on-surface-variant: "#475569"
  outline: "#CBD5E1"
  outline-variant: "#E2E8F0"
  success: "#16A36A"
  on-success: "#042F1E"
  success-container: "#ECFDF5"
  on-success-container: "#065F46"
  warning: "#D99A21"
  on-warning: "#172B4D"
  warning-container: "#FFFBEB"
  on-warning-container: "#78350F"
  error: "#DC4444"
  on-error: "#0F0F0F"
  error-container: "#FEF2F2"
  on-error-container: "#991B1B"
```

## Typography

**Inter** handles all interface headings, instructions, and controls for maximum legibility at workstation viewing distance. **Red Hat Mono** is used for vehicle VINs, quaternion/rotation values, error metrics, and diagnostic codes with strict tabular alignment.

```yaml
typography:
  headline-lg:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.3px
  headline-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Red Hat Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Red Hat Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The workstation uses a fixed-shell desktop layout (`1280px+`): a `60px` top status bar, a `272px` left guided-stage sidebar, and a fluid main procedure workspace with `24px` outer padding and a `16px`–`24px` internal grid rhythm built on an `8px` base unit.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is established primarily through surface contrast (`#FFFFFF` cards on `#F5F7FA` background) and crisp `1px` borders (`#E2E8F0`). Subtle ambient shadows (`0 1px 2px rgba(23, 43, 77, 0.04)`) are used sparingly on primary procedure cards. No heavy drop shadows or translucent blurs.

## Shapes

Corners are disciplined and technical—structured enough for an engineering workstation without feeling harsh. Buttons and inputs use `6px` (`DEFAULT`), procedure cards use `8px` (`md`), and status pills use `full`.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp, deterministic, and understated. Interactive controls respond immediately; status transitions fade cleanly without bouncy or decorative motion.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  panel-toggle:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, procedural, and calm. Write like an OEM service manual paired with a senior diagnostic lead.
- **Capitalisation:** Sentence case for instructions and descriptions; Title Case for screen titles and sidebar stages; uppercase for primary CTA buttons (`CONFIRM VEHICLE & CONTINUE`, `START ADAS CALIBRATION`) and major completion banners.
- **Precision & Honesty:** Clearly distinguish measured sensor values, calculated transformations, and demo/simulated data sources. Never claim an OEM ECU calibration succeeded unless a genuine diagnostic response is received.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Alert** → `@components/alert.html` — `alert-info`
- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
