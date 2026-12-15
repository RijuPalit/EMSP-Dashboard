# Charging Logic Reference (Mobile App Parity)

Implementation spec verified against `src/api/client.ts`, `src/hooks/useEmspData.ts`, `src/utils/evHelpers.ts`, `src/components/StationDetailPanel.tsx`, and `src/components/LiveSessionBar.tsx`.

---

## 1. Start Charging Flow

### 1.1 Pre-Start Verification & Hidden `idTag`
1. **Mobile input:** Strip non-digits (`mobileNumber.replace(/\D/g, "")`); require `digits.length >= 10`.
2. **OTP verification:** Clean input to 6 digits (`value.replace(/\D/g, "").slice(0, 6)`). Verified when `otpInput === "123456"` (`STATIC_DEMO_OTP`).
3. **Silent `idTag` generation:** On Start submit, silently generate a random 3-digit string (`"100"`–`"999"`). Do not render or expose `idTag` in the UI.
   ```ts
   function generateRandomThreeDigitTag(): string {
     return String(Math.floor(100 + Math.random() * 900));
   }
   ```

### 1.2 Start Command Execution Chain
Execute sequentially for `(detailedLocation, evse, connectorId, chargers)`:

1. **Best-effort Token Authorize (non-blocking):**
   ```http
   POST /ocpi/2.2.1/tokens/{encodeURIComponent(idTag)}/authorize
   Content-Type: application/json

   {}
   ```
   Wrap in `try / catch` and ignore errors; continue regardless.

2. **Primary OCPI Start:**
   ```http
   POST /ocpi/2.2.1/commands/START_SESSION
   Content-Type: application/json
   ```
   ```json
   {
     "authorization_reference": "472",
     "token": {
       "uid": "472",
       "type": "APP_USER",
       "contract_id": "472"
     },
     "location_id": "1",
     "evse_uid": "CP-001",
     "connector_id": "1"
   }
   ```
   Returns `OcpiEnvelope<{ result: "ACCEPTED" | "REJECTED" | "UNKNOWN_SESSION" | "TIMEOUT" | string }>`.

3. **OCPP Fallback Start (`remote-start`):**
   Triggered if `res?.data?.result === "REJECTED"` **or** `START_SESSION` throws:
   ```http
   POST /api/chargers/{encodeURIComponent(evse.uid)}/remote-start
   Content-Type: application/json
   ```
   ```json
   {
     "connectorNumber": 1,
     "evseId": 1,
     "idTag": "472"
   }
   ```
   - `connectorNumber`: `Number(connectorId) || 1`
   - `evseId`: `resolveNumericEvseId(evse, connectorId, chargers)`

4. **Post-Start:** Trigger immediate data refresh (`onSessionChanged()`).

### 1.3 `resolveNumericEvseId(evse, connectorId, chargers)`
```ts
function resolveNumericEvseId(
  evse: OcpiEvse,
  connectorId: string,
  chargers: CsmsCharger[]
): number {
  const matchedCharger = chargers.find((c) => {
    const cpId = c.charge_point_id ?? c.chargePointId;
    return cpId === evse.uid || (evse.evse_id != null && cpId === evse.evse_id);
  });

  const connectors = matchedCharger?.connectors ?? [];
  const matchedConn =
    connectors.find(
      (conn) =>
        String(conn.connector_number ?? conn.connectorNumber ?? conn.id) ===
        String(connectorId)
    ) ?? connectors[0];

  const connEvseId =
    matchedConn?.evse_id ?? (matchedConn as { evseId?: number } | undefined)?.evseId;
  if (typeof connEvseId === "number" && Number.isFinite(connEvseId) && connEvseId > 0) {
    return connEvseId;
  }

  if (evse.evse_id && /^\d+$/.test(evse.evse_id) && Number(evse.evse_id) > 0) {
    return Number(evse.evse_id);
  }

  return Number(connectorId) || 1;
}
```

---

## 2. Live Telemetry, SSE & Polling

### 2.1 SSE & Polling Cadence
- **SSE stream:** `GET /api/events`
  - `onopen` -> `sseConnected = true`
  - `onmessage` -> call `pollMeterValues()` immediately
  - `onerror` -> `sseConnected = false` (polling continues independently)
- **Polling interval:** `DEFAULT_POLL_INTERVAL_MS = 3000` (`3000ms`; selectable presets: `2000`, `3000`, `5000`, `10000`).
- **In-flight lock:** Skip tick if `fetchingMeterRef.current === true`.
- **Poll batch (`Promise.allSettled`):**
  1. `GET /ocpi/2.2.1/sessions` (unwrap `OcpiEnvelope.data`)
  2. `GET /api/sessions`
  3. `GET /api/overview`
  4. `GET /ocpi/2.2.1/locations` (unwrap `OcpiEnvelope.data`)
- **Duration UI ticker:** `1000ms` timer when `activeSessions.length > 0` to update elapsed `formatDuration(startTime, endTime)`.

### 2.2 CSMS + OCPI Session Merging (`MergedSession`)
Build `Map<string, MergedSession>` keyed by `String(s.id)`:

1. **Pass 1 — `csmsSessions` (`/api/sessions` fields include `soc_percent`, `started_at`, `ended_at`, `last_meter_kwh`, `station_id`, `connector_number`, `evse_id`, `voltage_v`, `current_a`, `energy_cost`, `gst_amount`, `invoice_number`):**
   - `id`: `String(s.id)`
   - `chargePointId`: `s.charge_point_id || s.chargePointId || "Unknown"`
   - `stationName`: `s.station_name || "EV Charging Station"`
   - `locationId`: `s.station_id != null ? String(s.station_id) : undefined`
   - `evseUid`: `s.charge_point_id || s.chargePointId || undefined`
   - `connectorId`: `s.connector_number != null ? String(s.connector_number) : s.connector_id != null ? String(s.connector_id) : undefined`
   - `idTag`: `s.id_tag || "DRIVER"`
   - `status`: `(s.status || "ACTIVE").toUpperCase()`
   - `startTime`: `s.started_at || s.start_time || new Date().toISOString()`
   - `endTime`: `s.ended_at ?? s.end_time`
   - `kwh`: `Number(s.energy_kwh ?? s.last_meter_kwh ?? s.kwh ?? 0)`
   - `powerKw`: `s.current_power_kw ?? s.power_kw ?? undefined`
   - `socPercent`: `s.soc_percent != null && Number.isFinite(Number(s.soc_percent)) ? Number(s.soc_percent) : s.soc != null && Number.isFinite(Number(s.soc)) ? Number(s.soc) : undefined`
   - `meterValueWh`: `s.meter_value != null ? Number(s.meter_value) : s.last_meter_kwh != null ? Math.round(Number(s.last_meter_kwh) * 1000) : s.meter_start != null ? Number(s.meter_stop ?? s.meter_start) : undefined`
   - `totalCost`: `Number(s.total_cost ?? 0)`
   - `currency`: `s.currency || "INR"`
   - `externalTxId`: `s.external_tx_id`
   - `source`: `"csms"`

2. **Pass 2 — `ocpiSessions` (overlay matching `id`, fallback to CSMS values when OCPI is `null`/missing):**
   - `chargePointId`: `s.charge_point_id || s.evse_uid || existing?.chargePointId || "EVSE"`
   - `stationName`: `existing?.stationName || ("Location " + (s.location_id ?? "")).trim()`
   - `locationId`: `s.location_id ?? existing?.locationId`
   - `evseUid`: `s.evse_uid ?? existing?.evseUid`
   - `connectorId`: `s.connector_id ?? existing?.connectorId`
   - `idTag`: `s.cdr_token?.uid || existing?.idTag || "DRIVER"`
   - `status`: `(s.status || existing?.status || "ACTIVE").toUpperCase()`
   - `startTime`: `s.start_date_time || existing?.startTime || new Date().toISOString()`
   - `endTime`: `s.end_date_time ?? existing?.endTime`
   - `kwh`: `Number(s.kwh ?? existing?.kwh ?? 0)`
   - `powerKw`: `s.power_kw ?? existing?.powerKw`
   - `socPercent`: `s.soc_percent != null && Number.isFinite(Number(s.soc_percent)) ? Number(s.soc_percent) : existing?.socPercent`
   - `meterValueWh`: `s.meter_value_wh ?? existing?.meterValueWh`
   - `totalCost`: `Number(typeof s.total_cost === "number" ? s.total_cost : s.total_cost?.incl_vat ?? s.total_cost?.excl_vat ?? existing?.totalCost ?? 0)`
   - `currency`: `s.currency || existing?.currency || "INR"`
   - `externalTxId`: `existing?.externalTxId`
   - `source`: `"ocpi"`

3. **Sort:** Descending by `startTime`:
   ```ts
   Array.from(map.values()).sort(
     (a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
   )
   ```

### 2.3 Active Session Filtering & EVSE Matching
- **Active statuses (`activeSessions`):**
  ```ts
  const ACTIVE_STATUSES = ["ACTIVE", "CHARGING", "STARTED", "IN_PROGRESS", "PENDING"];
  ```
- **Match active session to an EVSE (`StationDetailPanel.tsx`):**
  ```ts
  const activeOnEvse = activeSessions.find(
    (s) =>
      s.evseUid === evse.uid ||
      s.chargePointId === evse.uid ||
      s.chargePointId === evse.evse_id
  );
  ```

---

## 3. SoC & Charge Percentage Logic

### 3.1 Storage & Helper Implementation (`src/utils/evHelpers.ts`)
- **Storage key:** `VEHICLE_CAPACITY_STORAGE_KEY = "emsp_vehicle_battery_kwh"` (presets: `[30, 40.5, 50.3, 60.5, 72.6]`; must be finite `> 0`, otherwise treated as `null`).
- **Priority (`backend` -> `calculated` -> `none`):**
  ```ts
  export function calculateSessionChargePercentage(
    session: { socPercent?: number; kwh: number },
    vehicleCapacityKwh: number | null
  ): { percent: number | null; source: "backend" | "calculated" | "none" } {
    if (session.socPercent != null && Number.isFinite(session.socPercent)) {
      return {
        percent: Math.min(100, Math.max(0, Math.round(session.socPercent * 10) / 10)),
        source: "backend",
      };
    }
    if (
      vehicleCapacityKwh != null &&
      Number.isFinite(vehicleCapacityKwh) &&
      vehicleCapacityKwh > 0
    ) {
      const pct = (Math.max(0, session.kwh) / vehicleCapacityKwh) * 100;
      const percent = Math.min(100, Math.max(0, Math.round(pct * 10) / 10));
      return { percent, source: "calculated" };
    }
    return { percent: null, source: "none" };
  }
  ```

### 3.2 Worked Examples (`vehicleCapacityKwh = 40`, no BMS `socPercent`)
| `session.kwh` | Formula `(kwh / 40) * 100` | 1-Decimal Rounded (`Math.round(pct * 10) / 10`) | Rendered (`decimals = percent % 1 !== 0 ? 1 : 0`) |
| --- | --- | --- | --- |
| `0.4` | `1` | `1` | `1%` |
| `0.8` | `2` | `2` | `2%` |
| `0.5` | `1.25` | `1.3` | `1.3%` |

### 3.3 Display Formatting, Labels & Visual Mapping
- **Number formatting (`LiveSessionBar.tsx`):** `decimals = percent % 1 !== 0 ? 1 : 0` (whole numbers omit `.0`, fractional values render 1 decimal place).
- **Labels per `source`:**
  - `source === "backend"`:
    - `LiveSessionBar`: `{percent}%` with sub-label `SoC`, footer `BMS SoC {percent}%`, progress bar shown (`value={percent}`).
    - `StationDetailPanel`: `{chargeInfo.percent}%` in orb, row `SoC: {chargeInfo.percent}%`.
  - `source === "calculated"`:
    - `LiveSessionBar`: `{percent}%` with sub-label `Charged`, footer `Charged {percent}% of {vehicleCapacityKwh} kWh`, progress bar shown (`value={percent}`).
    - `StationDetailPanel`: `{chargeInfo.percent}%` in orb, row `Charged: {chargeInfo.percent}%`.
  - `source === "none"` (or `percent === null`):
    - `LiveSessionBar`: `{session.kwh.toFixed(2)}` with sub-label `kWh`, footer `"BMS SoC unavailable — add EV battery capacity to calculate %"`, progress bar **hidden**.
    - `StationDetailPanel`: `{activeOnEvse.kwh.toFixed(1)}` in orb, row `SoC: N/A (set EV capacity)`.
- **Orb Fill & Color Mapping (`LiveSessionBar.tsx`):**
  ```ts
  const fill =
    percent !== null ? Math.max(0.12, Math.min(0.98, percent / 100)) : 0.35;
  const powerKw = session.powerKw ?? 22;
  const isFastDc = powerKw >= 50;
  const isHighCharge = percent !== null && percent >= 80;
  const orbColor = isHighCharge || isFastDc ? "#06b6d4" : "#10b981";
  ```

---

## 4. Stop Charging Flow

Execute for a `MergedSession`:

1. **Primary OCPI Stop:**
   ```http
   POST /ocpi/2.2.1/commands/STOP_SESSION
   Content-Type: application/json
   ```
   ```json
   {
     "session_id": "42"
   }
   ```
2. **OCPP Fallback Stop (`remote-stop`):**
   If `STOP_SESSION` throws an error, call:
   ```http
   POST /api/chargers/{encodeURIComponent(session.chargePointId)}/remote-stop
   Content-Type: application/json
   ```
   ```json
   {
     "sessionId": 42,
     "externalTxId": "tx-98765"
   }
   ```
   - `sessionId`: `Number(session.id) || undefined`
   - `externalTxId`: `session.externalTxId`
3. **Post-Stop:** Trigger immediate refresh (`onSessionChanged()` / `onSessionStopped()` / `onRefresh()`).
