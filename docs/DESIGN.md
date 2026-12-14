# DESIGN.md — HeatWatch Ahmedabad (Dynamic & Animated UI Spec)

> **Note for implementation:** This spec defines the upgraded dynamic, motion-rich UI for HeatWatch Ahmedabad. Keep all existing API contracts in `frontend/src/api/client.js` and risk thresholds in `frontend/src/lib/risk.js` intact.

---

## 1. Concept & Visual Direction

A **live municipal heat-health command center** for Ahmedabad's 48 wards. The interface should feel alive, responsive, and data-forward—combining clear civic legibility with fluid motion, elevated surfaces, and interactive visual feedback so officials can immediately spot escalating heatwaves across the 5-day outlook.

---

## 2. Recommended Tech & Motion Stack

Add to `frontend/package.json`:
- **`framer-motion`** — page transitions, layout-shared pills (`layoutId`), spring drawers, staggered lists, and animated KPI counters.
- **Existing libraries** (keep using):
  - `tailwindcss` — utility styling, custom color/shadow tokens, `backdrop-blur`.
  - `recharts` — animated time-series, stacked outlook bars, and thermal index charts.
  - `react-leaflet` / `leaflet` — interactive 48-ward choropleth map.
  - `lucide-react` — crisp icons (`strokeWidth={1.75}`).

---

## 3. Color & Surface System (`frontend/tailwind.config.js`)

Preserve the core palette and expand it with subtle elevation and glassmorphic surfaces:

- **Base Neutrals**
  - `ink`: `#22303A` (primary text & strong borders)
  - `paper`: `#F2F4F3` (page canvas, or subtle gradient `from-[#F2F4F3] to-[#E9EEF0]`)
  - `surface`: `#FFFFFF` (elevated cards, drawers, modals)
  - `river`: `#C9D6DB` (dividers, subtle borders)
  - `slate`: `#5E7079` (secondary labels, metadata)
- **Risk Scale (Semantic — always pair color with text label)**
  - `risk-low`: `#BFD8D2` (Low)
  - `risk-moderate`: `#F2C75C` (Moderate)
  - `risk-high`: `#E07B39` (High)
  - `risk-extreme`: `#A4243B` (Extreme)
- **Elevation & Glassmorphism**
  - Floating map controls (day scrubber, legend, search) should use frosted glass: `bg-white/80 backdrop-blur-md border border-river/70 shadow-lg`.
  - Dashboard cards use soft elevation (`rounded-xl shadow-sm hover:shadow-md transition-shadow`).
  - Active/urgent states (`Extreme` risk alerts, live status dot) may use subtle pulsing rings (`animate-ping` / CSS pulse).

---

## 4. Typography

- **Headings & Big KPI Scores**: `Bricolage Grotesque`
- **Interface & Tables**: `Public Sans`
- **Multilingual Advisory Previews**: `Noto Sans Gujarati` & `Noto Sans Devanagari`
- **Numerals**: Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) on every score, temperature, rank, and table column so animated counters never jitter horizontally.

---

## 5. Motion Principles & Global Setup

Wrap the app in `<MotionConfig reducedMotion="user">` so users with OS reduced-motion preferences get instant transitions.

- **Standard Easing**: `[0.22, 1, 0.36, 1]` (smooth deceleration)
- **Spring Preset (Drawers & Pills)**: `{ type: "spring", stiffness: 340, damping: 32 }`
- **Micro-interaction Duration**: `150ms–250ms`
- **View/Page Transitions**: `220ms–300ms`

---

## 6. Page-by-Page Animation & Interaction Spec

### A. App Shell & Navigation (`AppLayout.jsx`, `NavRail.jsx`, `StatusLine.jsx`)
- **Active Nav Pill**: Use Framer Motion `layoutId="nav-active-pill"` so the highlight slides smoothly between `Dashboard`, `Map`, `Forecast`, `Alerts`, and `What-If`.
- **Page Transitions**: Wrap `<Outlet />` in `<AnimatePresence mode="wait">` with a subtle fade + 8px vertical slide on route change.
- **Live Status Line**: Add a subtle pulsing green/amber dot next to `"Forecast issued ..."` to indicate live data freshness (`fresh` vs `stale`).

### B. Dashboard (`DashboardPage.jsx`)
- **Animated KPI Hero Strip**:
  - 4 risk-tier summary cards (`Low`, `Moderate`, `High`, `Extreme`) with animated **count-up numbers** on load and subtle hover lift (`whileHover={{ y: -2 }}`).
  - Highlight `High` and `Extreme` counts with a soft accent border or subtle glow when `> 0`.
- **5-Day Outlook Chart**:
  - Use Recharts `<BarChart>` or `<AreaChart>` with `isAnimationActive={true}` and interactive hover tooltips showing exact ward counts per day (`Low + Moderate + High + Extreme = 48`).
- **Top 10 High-Risk Wards Table**:
  - Staggered row entrance (`staggerChildren: 0.04`).
  - Animated horizontal risk-score bar inside each row that grows from `0%` to `risk_score%` on mount.
  - Clicking any row navigates to `/map?ward=<id>` or opens the ward detail drawer.

### C. Interactive Map (`MapPage.jsx` & `WardSheet.jsx`)
- **Floating Glassmorphic Day Scrubber**:
  - Docked at the bottom center of the map with a `layoutId="day-pill"` sliding indicator across the 5 forecast dates.
  - **Auto-Play Timeline Button (Play / Pause)**: Loops through `Day 0 -> Day 4` every `1.5s` so users can watch heatwaves spread across Ahmedabad in real time.
- **Choropleth Transitions**:
  - Smooth `300ms` CSS transition on SVG polygon `fill` and `fillOpacity` when scrubbing between days.
  - Hovering a ward highlights its border (`weight: 2.5`) and shows a floating tooltip with ward name, risk score, category, and `UTCI` / `Tmax`.
  - Clicking a ward smoothly pans/zooms (`map.flyToBounds(...)`) and highlights the selected polygon (`3px Ink`).
- **Ward Detail Sheet (`WardSheet.jsx`)**:
  - Spring-animated slide-in drawer from the right (`x: "100%" -> 0`).
  - Staggered reveal of demographic vulnerability bars, SHAP top risk drivers, 5-day mini-sparkline, and action recommendations.

### D. 5-Day Forecast (`ForecastPage.jsx`)
- Animated multi-line / area charts (`UTCI`, `WBGT`, `Heat Index`, `Tmax`, `Night Tmin`) with smooth curve transitions when switching wards.
- Animated ward search/filter dropdown and smooth skeleton shimmer loaders while fetching.

### E. What-If Simulator (`WhatIfPage.jsx`)
- Interactive temperature (`ΔTmax`), humidity (`ΔRH`), and wind (`ΔWind`) sliders with real-time animated risk gauge / score ring.
- Smooth animated delta badge (e.g., `+14.2 pts`, `Moderate -> High`) showing how weather shifts change ward risk and estimated excess mortality.

### F. Alerts Workflow (`AlertsPage.jsx`)
- Animated status filter tabs (`All`, `Draft`, `Approved`, `Sent`) using `layoutId`.
- Smooth modal/drawer expansion for bilingual advisory previews (`English`, `Gujarati`, `Hindi`).
- Clear animated feedback toast/banner on `Approve` and `Send` actions.

---

## 7. Accessibility & Consistency Guardrails

1. **Keyboard & Focus**: Maintain visible `2px` focus rings (`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink`).
2. **Never Color-Only**: Every risk badge, map legend, and chart tooltip must display the category text (`Low`, `Moderate`, `High`, `Extreme`) alongside its color.
3. **Skeleton Loading**: Replace blank loading states with subtle `animate-pulse` skeletons matching card/table geometry.
4. **Data Integrity**: Do not alter ward IDs (`"01"`–`"48"`), date sorting, or backend API payloads.
