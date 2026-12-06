---
name: "KnightAngle Industrial"
description: "Rugged, high-contrast dark-mode design system for workshop ADAS camera calibration with semantic telemetry states and 48px gloved touch targets."
---

## Overview

KnightAngle is an industrial-grade mobile calibration instrument built for automotive workshop mechanics. The interface rejects generic SaaS clutter in favor of a rugged, dark-first telemetry cockpit: deep slate-navy grounds (`#0B1220`) eliminate bay glare, while subtly glassmorphic instrument cards (`#121826`) surface live IMU, floor-tilt, and optical keystone readings at arm's length. Every interactive control meets a strict 48px minimum touch target for reliable operation with workshop gloves.

## Colors

Semantic color is strictly reserved for calibration state and sensor telemetry—never decorative:

- **Surface & Ground:** `#0B1220` primary background with `#121826` glassmorphic card surfaces and `#1A2234` elevated controls.
- **Emerald (`#10B981`):** Safe, datum locked, OEM certified ADAS feed, and isolated error B1 telemetry. Paired with `#002113` (`on-emerald`) for WCAG AA contrast on solid fills, and `#6FFBBE` on dark emerald containers.
- **Amber (`#F59E0B`):** Active software compensation (Smart Target Engine). Paired with `#2A1700` (`on-amber`) on solid fills and `#FFDDB8` on dark amber containers.
- **Orange (`#F97316`):** Uncompensated or rejected state (Traditional Bay). Paired with `#341100` (`on-orange`) on solid fills and `#FFDBCA` on dark orange containers.
- **Telemetry Channels:** Cyan (`#06B6D4` / `#4CD7F6`) for IMU 1, Violet (`#8B5CF6` / `#D0BCFF`) for IMU 2, and Emerald (`#10B981`) for isolated error B1.

```yaml
colors:
  surface: "#0B1220"
  on-surface: "#EDF0FF"
  on-surface-variant: "#A4ABBE"
  surface-container-low: "#0E1524"
  surface-container: "#121826"
  surface-container-high: "#1A2234"
  surface-container-highest: "#242D42"
  outline: "#404757"
  outline-variant: "#2A3040"
  primary: "#10B981"
  on-primary: "#002113"
  primary-container: "#003824"
  on-primary-container: "#6FFBBE"
  emerald: "#10B981"
  on-emerald: "#002113"
  emerald-container: "#003824"
  on-emerald-container: "#6FFBBE"
  amber: "#F59E0B"
  on-amber: "#2A1700"
  amber-container: "#472A00"
  on-amber-container: "#FFDDB8"
  orange: "#F97316"
  on-orange: "#341100"
  orange-container: "#552100"
  on-orange-container: "#FFDBCA"
  cyan: "#06B6D4"
  cyan-bright: "#4CD7F6"
  violet: "#8B5CF6"
  violet-bright: "#D0BCFF"
```

## Typography

**Inter** handles all interface labels, instructions, and navigation copy for crisp legibility at arm's length. **JetBrains Mono** is mandatory for every numerical readout, angle, timestamp, and telemetry chip, always paired with `tabular-nums` so live values never jitter horizontally.

```yaml
typography:
  display-lg:
    fontFamily: "JetBrains Mono"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "JetBrains Mono"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.4px
  mono-lg:
    fontFamily: "JetBrains Mono"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: -0.25px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
```

## Layout & Spacing

Designed for a 390×844 mobile viewport with a single-column vertical telemetry flow. Outer page margins stay at `16px` (`page-margin`), cards separate on a `12px`–`16px` vertical rhythm, and every interactive element (buttons, toggles, tabs, chips, dropdowns) enforces a `48px` minimum height (`min-h-[48px]`).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 16px
```

## Elevation & Depth

Subtle glassmorphism conveys instrument layering without heavy drop shadows. Primary cards use `#121826` at high opacity (`bg-surface-container/90`) with `backdrop-blur-md` and a crisp `1px` `border-outline-variant` hairline. Elevated bottom sheets and active controls step up to `#1A2234` (`surface-container-high`). Active lock events emit a restrained emerald outer ring (`ring-1 ring-emerald/40`) rather than diffuse neon blobs.

## Shapes

Rugged, precision-machined corners: `8px` for chips and inputs, `12px` for metric tiles and action buttons, `16px` for primary instrument cards and bottom sheets, and `9999px` for status pills and toggle thumbs.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Telemetry values tween smoothly via `requestAnimationFrame` interpolation so degree and pixel shifts read like physical damped gauges. When datum lock is achieved, the lock chip pulses once with an emerald glow and unlocks the primary `START CALIBRATION` button, which pulses gently to signal readiness. All animations and transitions honor `prefers-reduced-motion: reduce`, snapping values immediately and disabling pulsing keyframes.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
  lock-pulse:
    duration: 1600ms
    delay: 0ms
    timingFunction: ease-in-out
```

## Voice & Content Strategy

Copy is terse, direct, and workshop-ready. Live Coach instructions give one physical action at a time in plain imperative sentences ("Hold target steady for 1.5s to lock datum"). Status chips and telemetry headers use concise uppercase or short labels (`DATUM LOCKED`, `CERTIFIED`, `REJECTED`). Numbers always carry explicit units (`°`, `px`, `m`, `Hz`) and consistent precision (`0.00°`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
