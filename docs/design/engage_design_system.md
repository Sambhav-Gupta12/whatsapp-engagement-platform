---
name: "Engage Spatial Glass Design System"
description: "Warm spatial glassmorphism design system for Engage, inspired by GlassyDashboard with frosted cream surfaces, espresso ink, Manrope typography, and teal/coral data accents."
---

## Overview

Engage is a commercial B2B SaaS platform for intelligent WhatsApp customer engagement, automated routine enquiry resolution, lead identification, and campaign analytics. This design system adopts a **spatial glassmorphism** aesthetic: translucent frosted cream panels suspended over a warm architectural studio backdrop, paired with crisp espresso typography, pill-shaped navigation docks, and high-contrast teal and coral data accents.

- **Personality:** Spatial, warm, tactile, data-driven, editorial.
- **Style:** Frosted glassmorphism (`backdrop-filter: blur(12px) saturate(1.24)`) with luminous cream rim highlights, inner bevel shadows, and pill-shaped floating navigation.
- **Iconography:** Lucide outline icons (`stroke-width="1.75"`).

## Colors

The palette pairs warm espresso ink (`#25201E`) and muted umber (`#423731`) over translucent cream glass surfaces (`#F6ECE2`), anchored by deep espresso primary pills (`#261E1B`) and a featured deep-teal (`#09644F`) KPI accent, with terracotta coral (`#A43C27`) and warm ochre (`#996300`) for trends and operational attention.

```yaml
colors:
  primary: "#261E1B"
  on-primary: "#FFFAF5"
  primary-hover: "#3B302C"
  on-primary-hover: "#FFFAF5"
  primary-soft: "#E9DDD2"
  on-primary-soft: "#241B17"
  background: "#AB8E76"
  on-background: "#25201E"
  surface: "#F6ECE2"
  on-surface: "#25201E"
  surface-subtle: "#EDE0D3"
  on-surface-subtle: "#25201E"
  border: "#D8C6B6"
  border-strong: "#BFA995"
  text-primary: "#25201E"
  text-secondary: "#423731"
  text-muted: "#6B5B51"
  success: "#09644F"
  success-soft: "#DCF0EA"
  on-success-soft: "#06493A"
  warning: "#956100"
  warning-soft: "#F7ECD4"
  on-warning-soft: "#6E4600"
  error: "#A43C27"
  on-error: "#FFFFFF"
  error-soft: "#F9E2DC"
  on-error-soft: "#7D2A19"
  teal-40: "#09644F"
  teal-50: "#1E7461"
  teal-60: "#3A9381"
  teal-80: "#75DAC0"
  teal-90: "#B8F1DD"
  coral: "#A43C27"
  ochre: "#996300"
  graph-ink: "#40332D"
```

## Typography

**Manrope** (`Manrope`, Google Fonts) is used throughout the entire application with `tabular-nums` and tight negative letter-spacing on large display headers and KPI figures.

Icons: Lucide

```yaml
typography:
  headline-lg:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -1.6px
  headline-lg-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -1.0px
  headline-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: -0.4px
  headline-sm:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 800
    lineHeight: 20px
    letterSpacing: -0.3px
  kpi-lg:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 34px
    letterSpacing: -1.2px
  kpi-md:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 800
    lineHeight: 26px
    letterSpacing: -0.8px
  title-md:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 700
    lineHeight: 18px
    letterSpacing: -0.15px
  body-md:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 19px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 17px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 14px
    letterSpacing: 0.2px
```

## Layout & Spacing

Framed inside a centered spatial stage (`max-w-[1380px]`) with a floating pill top bar, floating left/bottom pill navigation docks, and a frosted glass main stage (`34px` corner radius) containing a multi-column bento grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 16px
  page-margin: 28px
```

## Elevation & Depth

Depth is achieved through layered frosted glass (`backdrop-filter: blur(12px) saturate(1.24)`), luminous 1px cream rim borders (`rgba(255, 253, 246, 0.51)`), subtle top-edge inner specular highlights, and warm ambient drop shadows.

## Shapes

Large organic radii define the spatial glass aesthetic: `34px` for the main stage, `20px` for bento panels and KPI cards, `15px` for nested summary cards, and `9999px` pills for topbars, docks, buttons, and status badges.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 15px
  lg: 20px
  xl: 34px
  full: 9999px
```

## Motion & Micro-interaction

Smooth, tactile transitions (`180ms`–`360ms`) on pill dock indicators, hover states, and chart series.

```yaml
motion:
  state-change:
    duration: 180ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 320ms
    delay: 0ms
    timingFunction: cubic-bezier(0.24, 0.89, 0.26, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, operational, and calm.
- **Numbers & Dates:** Tabular figures everywhere (`486 / 500`, `27.1%`, `Today, 09:00`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
