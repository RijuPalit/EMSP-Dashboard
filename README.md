<div align="center">

# BharatGrid

### The eMSP Driver Dashboard for OCPI 2.2.1 Charging Networks

Find a charger. Start a session. Watch the meter. Settle the invoice.

[![Tech Stack](https://img.shields.io/badge/Stack-React%2019%20%7C%20Vite%206%20%7C%20TypeScript%205.7-0f172a?style=flat-square)](#technology-stack)
[![Protocol](https://img.shields.io/badge/Protocol-OCPI%202.2.1-0ea5e9?style=flat-square)](#standards--interoperability)
[![OCPP](https://img.shields.io/badge/Charging-OCPP%20Fallback-10b981?style=flat-square)](#charging-command-fallback-chain)
[![UI](https://img.shields.io/badge/UI-HeroUI%20v3%20%2B%20Tailwind%204-8b5cf6?style=flat-square)](#design-system)
[![Status](https://img.shields.io/badge/Version-0.1.0-64748b?style=flat-square)](#roadmap)

</div>

---

## Table of Contents

- [Why this project](#why-this-project)
- [Feature Highlights](#feature-highlights)
- [Architecture](#architecture)
- [Technology Stack](#technology-stack)
- [Quick Start](#quick-start)
- [Environment Variables](#environment-variables)
- [Scripts](#scripts)
- [Project Structure](#project-structure)
- [API Surface](#api-surface)
- [Data Flow](#data-flow)
  - [Live telemetry pipeline](#live-telemetry-pipeline)
  - [Session merging](#session-merging)
  - [Charging command fallback chain](#charging-command-fallback-chain)
  - [State of Charge resolution](#state-of-charge-resolution)
- [Standards & Interoperability](#standards--interoperability)
- [Design System](#design-system)
- [Engineering Notes](#engineering-notes)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

---

## Why this project

Electric mobility in India runs on multiple systems that were never designed to talk to each other: OCPI between eMSP and CPO, OCPP between the station and the CSMS, and a billing layer that owes you a GST invoice at the end of it all. Most dashboards pick one and pretend the others do not exist. This one does not.

BharatGrid is a driver-facing eMSP dashboard that treats **OCPI 2.2.1 as the primary contract**, **the CSMS as the source of operational truth**, and **OCPP as the last line of defense** when a command is rejected. It discovers locations, streams sessions, merges two independent session feeds into one canonical model, survives malformed coordinates, and knows the difference between a BMS-reported SoC and a battery-capacity estimate.

It is intentionally a single-page, dependency-light application: one hook owns the data plane, one map owns the geography, and every screen reads from the same merged state.

---

## Feature Highlights

| Area | What it does |
| --- | --- |
| **Charge Map** | Interactive Leaflet map of OCPI locations, EVSEs and connectors, with station detail sheets and live connector status. |
| **Live Session Bar** | Persistent banner that tracks every active session, polls meter values, and renders a charge orb driven by real SoC or a calculated estimate. |
| **Sessions & CDRs** | Unified history of OCPI sessions, CSMS sessions and finalized Charge Detail Records, with GST invoice drill-down. |
| **Tokens & Wallet** | OCPI token provisioning, token authorization, driver profiles and prepaid wallet balances. |
| **Tariffs & API** | Tariff catalog, ENERGY and time-component rate labels, CSMS health, SSE connection state and endpoint reference. |
| **Sample Grid Preview** | A fully simulated charging grid so the entire UI can be demonstrated without a live backend. |
| **Dark / Light** | Semantic, token-driven theming with no per-component color branching. |

---

## Architecture

```mermaid
flowchart LR
    subgraph Browser["React 19 SPA (Vite 6)"]
        APP["App shell<br/>tabs · KPIs · theme"]
        HOOK["useEmspData<br/>poll · merge · derive"]
        MAP["EvMapView<br/>Leaflet"]
        LIVE["LiveSessionBar"]
        SESS["SessionsView"]
        WALLET["WalletTokensView"]
        TARIFF["TariffsAndApiView"]
        HELP["evHelpers<br/>coords · SoC · tariffs"]

        APP --> HOOK
        APP --> MAP & LIVE & SESS & WALLET & TARIFF
        HOOK --> HELP
        MAP --> HELP
        LIVE --> HELP
    end

    subgraph Backend["eMSP / CSMS Backend"]
        OCPI["OCPI 2.2.1<br/>locations · sessions · tokens<br/>tariffs · cdrs · commands"]
        CSMS["CSMS REST<br/>sessions · chargers · users<br/>overview · invoices"]
        SSE["SSE stream<br/>/api/events"]
        OCPP["OCPP WebSocket<br/>remote-start · remote-stop"]
    end

    HOOK -- "poll every 3s" --> OCPI
    HOOK -- "poll every 3s" --> CSMS
    SSE -. "push trigger" .-> HOOK
    MAP -- "start / stop" --> OCPI
    MAP -- "fallback" --> CSMS
    CSMS --> OCPP
```

The application is deliberately **unidirectional at the data level**: `useEmspData` is the only place that talks to the network, and every view is a pure consumer of its output. Commands (start/stop) are the only writes, and they are executed from the map/detail panel through an explicit fallback chain.

---

## Technology Stack

| Layer | Choice | Why |
| --- | --- | --- |
| **Runtime UI** | React 19 | Concurrent rendering, modern hooks, no legacy class components. |
| **Build** | Vite 6 | Instant HMR, native ESM, Tailwind v4 plugin. |
| **Language** | TypeScript 5.7 | Discriminated unions and exact types for polymorphic API payloads. |
| **Components** | HeroUI v3 (`@heroui/react`) | Accessible primitives built on React Aria. |
| **Styling** | Tailwind CSS 4 + `@heroui/styles` | Semantic tokens, `color-mix()` derivatives, dark mode via class. |
| **Map** | Leaflet | Mature, lightweight, no API key required. |
| **Icons** | Lucide React | Consistent 24px stroke iconography. |
| **Motion** | Framer Motion (`motion`) | Purposeful transitions only. |
| **Primitives** | Radix UI + React Aria Components | Focus management, dismissal, keyboard behavior. |
| **Data** | Native `fetch` + `EventSource` | Zero HTTP dependencies; SSE with polling fallback. |

---

## Quick Start

### Requirements

- Node.js **20 or newer**
- npm, pnpm or yarn

### Install and run

```bash
# 1. Clone
git clone https://github.com/your-org/emsp-dashboard.git
cd emsp-dashboard

# 2. Install dependencies
npm install

# 3. Configure the environment (see next section)
cp .env.example .env

# 4. Start the dev server
npm run dev
# -> http://localhost:5173
```

### Production build

```bash
npm run build     # tsc -b && vite build  -> dist/
npm run preview   # serve the built bundle locally
```

---

## Environment Variables

All variables are optional and prefixed with `VITE_`. Defaults are compiled in, so the app runs against the demo backend with no `.env` at all.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `https://web-socket.weavers-web.com` | eMSP/CSMS REST origin. Must be `https://` in the browser (an `http://` origin 301-redirects without CORS headers). |
| `VITE_OCPP_WS_URL` | `wss://web-socket.weavers-web.com/ocpp` | OCPP WebSocket endpoint for charge points. |
| `VITE_METER_POLL_INTERVAL_MS` | `3000` | Meter-value polling cadence in milliseconds. |
| `VITE_DEFAULT_TOKEN_UID` | `TAG-001` | Token selected on first load. |

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite with HMR on port 5173. |
| `npm run build` | Type-check the project (`tsc -b`) and emit a production bundle. |
| `npm run preview` | Serve the production build for local verification. |

---

## Project Structure

```text
.
├── src/
│   ├── api/
│   │   └── client.ts            # Typed OCPI + CSMS client, base-URL normalization, envelope unwrapping
│   ├── components/
│   │   ├── EvMapView.tsx       # Leaflet map, station selection, connector sheet
│   │   ├── StationDetailPanel.tsx  # EVSE detail, start/stop flow, tariff + SoC display
│   │   ├── LiveSessionBar.tsx  # Persistent active-session banner and charge orb
│   │   ├── SessionsView.tsx    # Session history, CDRs, GST invoices
│   │   ├── WalletTokensView.tsx# Tokens, drivers, wallet, vehicle capacity
│   │   ├── TariffsAndApiView.tsx   # Tariff catalog, health, SSE status, API reference
│   │   ├── ui/                # HeroUI/Radix primitives (button, card, dialog, tabs, ...)
│   │   ├── CountUp.tsx         # Animated numeric counters
│   │   ├── BlurText.tsx        # Word-level blur-in headline
│   │   ├── ShinyText.tsx       # Shimmer text treatment
│   │   ├── SpotlightCard.tsx   # Pointer-tracking spotlight surface
│   │   ├── CrystalizedBall.jsx # WebGL charge orb (OGL)
│   │   └── ElectricBorder.*    # Animated border effect
│   ├── data/
│   │   └── sampleGrid.ts       # Offline demo locations + tariffs
│   ├── hooks/
│   │   └── useEmspData.ts      # The data plane: polling, SSE, merging, derived state
│   ├── types/
│   │   └── ocpi.ts             # OCPI 2.2.1 + CSMS type definitions
│   ├── utils/
│   │   └── evHelpers.ts        # Coordinate parsing, SoC calculation, availability, tariffs
│   ├── lib/
│   │   └── utils.ts            # cn() class merge helper
│   ├── App.tsx                 # Shell: header, KPI strip, tabs, theme
│   ├── main.tsx                # Entry point
│   └── index.css               # Tailwind + design tokens
├── index.html
├── vite.config.ts              # React + Tailwind plugins, @ -> src alias, CORS dev server
├── tsconfig.json
├── components.json             # HeroUI component registry config
├── API_INTEGRATION.md          # Complete endpoint reference for the mobile app
├── CHARGING_LOGIC.md           # Start/stop, merging and SoC specification
└── DESIGN.md                   # HeroUI theme contract
```

---

## API Surface

The dashboard speaks two dialects over one origin. OCPI responses are wrapped in an envelope and unwrapped at the client boundary; CSMS responses are raw JSON.

```ts
interface OcpiEnvelope<T> {
  data: T;
  status_code: number;
  status_message: string;
  timestamp: string;
}
```

| Domain | OCPI 2.2.1 | CSMS |
| --- | --- | --- |
| Discovery | `GET /ocpi/versions`, `GET /ocpi/2.2.1` | `GET /api/health`, `GET /api/overview` |
| Locations | `GET /ocpi/2.2.1/locations`, `.../locations/{id}`, `.../{id}/{evseUid}` | `GET /api/stations`, `GET /api/chargers` |
| Sessions | `GET /ocpi/2.2.1/sessions` | `GET /api/sessions?status=` |
| Commands | `POST .../commands/START_SESSION`, `POST .../commands/STOP_SESSION` | `POST /api/chargers/{cpId}/remote-start`, `.../remote-stop` |
| Tokens | `GET /ocpi/2.2.1/tokens`, `PUT .../tokens/{cc}/{party}/{uid}`, `POST .../tokens/{uid}/authorize` | `GET /api/users`, `POST /api/users` |
| Tariffs | `GET /ocpi/2.2.1/tariffs` | `GET /api/tariffs` |
| Billing | `GET /ocpi/2.2.1/cdrs` | `GET /api/sessions/{id}/invoice` |
| Realtime | - | `GET /api/events` (SSE) |

The complete request/response reference - every field, every gotcha - lives in [`API_INTEGRATION.md`](./API_INTEGRATION.md).

---

## Data Flow

### Live telemetry pipeline

```mermaid
sequenceDiagram
    participant E as EventSource
    participant H as useEmspData
    participant API as Backend
    participant UI as Views

    H->>API: connect GET /api/events
    API-->>E: open
    E-->>H: message
    H->>API: poll (Promise.allSettled)
    Note over H,API: sessions · csms sessions · overview · locations
    API-->>H: payloads
    H->>H: merge + derive (active, KPIs)
    H-->>UI: re-render
    loop every pollIntervalMs (3000ms default)
        H->>API: poll again (skipped if a poll is in flight)
    end
```

Two rules keep this honest:

1. **SSE is an accelerator, not a dependency.** A push message triggers an immediate poll; if the stream drops, the interval keeps the UI fresh.
2. **Polls never overlap.** An in-flight ref (`fetchingMeterRef`) drops a tick rather than stacking requests.

### Session merging

The backend can report the same charging session twice - once as an OCPI session, once as a CSMS session - with different field coverage. `useEmspData` folds them into one `MergedSession` keyed by session id:

1. **Pass 1 - CSMS seeds the map.** Operational fields (`station_name`, `soc_percent`, `external_tx_id`, meter values, invoice metadata) are authoritative here.
2. **Pass 2 - OCPI overlays.** Standardized fields (`location_id`, `evse_uid`, `connector_id`, `cdr_token`, OCPI total cost) replace CSMS values, but a `null` from OCPI never clobbers a real CSMS value.
3. **Sort** descending by start time.

The result is one list where a session is neither "OCPI" nor "CSMS" - it is simply the best known truth, tagged with the source that last enriched it.

### Charging command fallback chain

```mermaid
flowchart TD
    A["Driver verifies mobile + OTP"] --> B["Silently generate 3-digit idTag"]
    B --> C["POST /tokens/{idTag}/authorize<br/>(best effort, errors ignored)"]
    C --> D["POST /commands/START_SESSION"]
    D -->|ACCEPTED| F["Poll immediately"]
    D -->|REJECTED or error| E["POST /api/chargers/{evseUid}/remote-start<br/>connectorNumber · evseId · idTag"]
    E --> F
    F --> G["Active session appears in LiveSessionBar"]

    H["Stop requested"] --> I["POST /commands/STOP_SESSION"]
    I -->|ok| K["Poll immediately"]
    I -->|error| J["POST /api/chargers/{cpId}/remote-stop<br/>sessionId · externalTxId"]
    J --> K
```

The numeric `evseId` required by OCPP is not trusted from the OCPI payload. `resolveNumericEvseId` walks `/api/chargers` to match the charger by `charge_point_id`/`evse_id`, picks the connector, and only then falls back to parsing `evse.evse_id`, then the raw connector id.

The full specification, including exact request bodies, lives in [`CHARGING_LOGIC.md`](./CHARGING_LOGIC.md).

### State of Charge resolution

SoC is displayed with a strict three-tier priority so the UI never lies:

| Priority | Source | Condition | Label |
| --- | --- | --- | --- |
| 1 | `backend` | BMS-reported `soc_percent` / `soc` is finite | `SoC` |
| 2 | `calculated` | No BMS SoC, but a valid vehicle battery capacity is configured | `Charged` |
| 3 | `none` | Neither available | raw `kWh` |

Calculated percentage is `min(100, max(0, round((kwh / capacity) * 100, 1)))`, clamped to one decimal place. Battery capacity is persisted in `localStorage` under `emsp_vehicle_battery_kwh`.

---

## Standards & Interoperability

- **OCPI 2.2.1** - locations, sessions, tokens, tariffs, CDRs and commands, including envelope status codes (`1000` = success).
- **OCPP 1.6J / 2.0.1** - via the CSMS `remote-start` / `remote-stop` endpoints when OCPI commands fail.
- **Indian GST billing** - CGST 9% + SGST 9% breakdown surfaced from CSMS invoices, with `total_gst` fallback to `cgst_9 + sgst_9`.

---

## Design System

The visual language follows [`DESIGN.md`](./DESIGN.md), which pins the app to the HeroUI v3 default theme:

- **Semantic surfaces over raw colors** - `bg-background`, `bg-surface`, `bg-surface-secondary`, `border-separator`; no `gray-*` in product code.
- **One accent, meaningful status colors** - accent for primary action, success/warning/danger only for their actual meanings.
- **4px spacing rhythm** and the HeroUI radius scale (`--radius: 0.5rem`, fields at 12px).
- **Light and dark mode from the same tokens** - `class="light"` / `class="dark"` on the root, never per-component color branching.
- **Accessible by construction** - visible focus rings, keyboard-operable overlays, labeled icon buttons, reduced-motion respected.

---

## Engineering Notes

A few decisions worth calling out, because they are the difference between a demo and a dashboard:

- **Coordinates are guilty until proven innocent.** Backends happily return `"0"`, `""`, or `(0, 0)` for unconfigured stations. `getLocationCoords` validates location-level coordinates first, then EVSE-level, rejecting null, empty, non-finite, zero and out-of-range pairs - better no pin than a pin in the Atlantic.
- **Polymorphic payloads are normalized once.** `total_cost` is `number` from CSMS but `number | { excl_vat, incl_vat }` from OCPI; snake_case and camelCase both appear. The client and merge layer coalesce both forms so no view has to care.
- **Units are explicit.** OCPI `max_electric_power` is watts; CSMS `max_power_kw` is kilowatts; meter values are watt-hours. Conversion happens at the boundary where the value enters the UI.
- **Empty OCPI does not mean empty grid.** If `/locations` returns `[]` but the CSMS knows stations and chargers, locations are synthesized from `/api/stations` + `/api/chargers` so the map is never blank when hardware exists.
- **The demo is a first-class mode.** The sample grid simulates meter growth on the same poll interval, so the UI can be shown and tested with zero backend.

---

## Documentation

| Document | Contents |
| --- | --- |
| [`API_INTEGRATION.md`](./API_INTEGRATION.md) | Full OCPI + CSMS endpoint reference, payloads, merging rules and mobile integration playbook. |
| [`CHARGING_LOGIC.md`](./CHARGING_LOGIC.md) | Start/stop command chain, EVSE id resolution, polling, merging, SoC math with worked examples. |
| [`DESIGN.md`](./DESIGN.md) | HeroUI theme contract: tokens, typography, radius, elevation, interaction rules. |

---

## Contributing

1. Fork the repository and create a branch: `git checkout -b feat/your-feature`.
2. Keep changes consistent with the existing structure - network access belongs in `useEmspData`/`client.ts`, derivation in `evHelpers.ts`, presentation in components.
3. Run `npm run build` before opening a pull request; it type-checks the whole project.
4. Describe the change, the motivation, and any API assumptions in the PR.

Bug reports and feature requests are welcome via GitHub Issues.

---

## Roadmap

- [ ] Authenticated API access (bearer tokens / OAuth)
- [ ] Payment and top-up flow for driver wallets
- [ ] Reservations (`RESERVATION` session status)
- [ ] Push notifications for session completion
- [ ] i18n (English / Hindi / Bengali)
- [ ] PWA install + offline shell

---

## License

Released under the **MIT License**. See [LICENSE](./LICENSE) for details.

<div align="center">

**Built for the electric road, one session at a time.**

</div>
