# eMSP / CSMS Backend API Integration Guide (Mobile App)

> **Purpose:** Self-contained API reference and integration playbook derived directly from the working eMSP Dashboard client (`src/api/client.ts`, `src/types/ocpi.ts`, `src/hooks/useEmspData.ts`, `src/utils/evHelpers.ts`, and UI components). Paste this document into your mobile app project so an AI coding agent or developer can integrate every OCPI 2.2.1 and CSMS endpoint without guesswork.

---

## 1. Base URL Configuration, Headers & Error Handling

### Default Configuration
```ts
export const DEFAULT_API_BASE_URL =
  "https://web-socket.weavers-web.com";

export const DEFAULT_OCPP_WS_URL =
  "wss://web-socket.weavers-web.com/ocpp";

export const DEFAULT_POLL_INTERVAL_MS = 3000;
export const DEFAULT_TOKEN_UID = "TAG-001";
```

> **Important (`https://` required):** Always use `https://web-socket.weavers-web.com` (not `http://`). `http://web-socket.weavers-web.com` returns an Nginx `301 Moved Permanently` redirect to `https://` without CORS headers, which breaks browser CORS preflight `OPTIONS` requests.

### Base URL Normalization
If your app allows overriding the base URL (for example via settings/local storage), normalize it before building request URLs (upgrading `http://web-socket.weavers-web.com` to `https://`):
```ts
function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/^wss:\/\//i, "https://")
    .replace(/^ws:\/\//i, "http://")
    .replace(/^http:\/\/web-socket\.weavers-web\.com/i, "https://web-socket.weavers-web.com")
    .replace(/\/+$/, "");
}
```

### Standard Request Headers
Send JSON `Content-Type` on requests with a body (`POST` / `PUT`) — omit it on `GET` requests without a body so browsers avoid unnecessary CORS preflight `OPTIONS` calls:
```http
Content-Type: application/json
```
*(No `Authorization` header is currently attached by the dashboard client.)*

### Path Parameter Encoding
Always URL-encode dynamic path parameters (`locationId`, `evseUid`, `tokenUid`, `countryCode`, `partyId`, `chargePointId`, `sessionId`) with `encodeURIComponent(...)`.

### OCPI Envelope Unwrapping (`OcpiEnvelope<T>`)
All `/ocpi/*` endpoints return an OCPI 2.2.1 response envelope:
```ts
export interface OcpiEnvelope<T> {
  data: T;
  status_code: number;
  status_message: string;
  timestamp: string;
}
```
```json
{
  "data": [],
  "status_code": 1000,
  "status_message": "Success",
  "timestamp": "2026-12-15T12:00:00.000Z"
}
```

**Unwrapping behavior:**
- **OCPI `GET` endpoints**: Unwrap `env.data` if `"data" in env`:
  ```ts
  async function ocpiGet<T>(path: string): Promise<T> {
    const env = await request<OcpiEnvelope<T>>(path);
    if (env && typeof env === "object" && "data" in env) {
      return env.data;
    }
    return env as unknown as T;
  }
  ```
- **OCPI `PUT` / `POST` endpoints** (`PUT /ocpi/2.2.1/tokens/...`, `POST /ocpi/2.2.1/tokens/{tokenUid}/authorize`, `POST /ocpi/2.2.1/commands/START_SESSION`, `POST /ocpi/2.2.1/commands/STOP_SESSION`): Return the full `OcpiEnvelope<T>` so the caller can inspect `status_message` and `data.result`.
- **CSMS `/api/*` endpoints**: Return raw JSON payloads directly (no `OcpiEnvelope` wrapper).

### HTTP Error Handling
When `!res.ok`, parse the JSON body (if valid) and prefer the first non-empty message field before falling back to the HTTP status text:
```ts
if (!res.ok) {
  let detail = `${res.status} ${res.statusText}`;
  try {
    const errBody = await res.json();
    detail = errBody.status_message || errBody.error || errBody.message || detail;
  } catch {
    // ignore non-json error body
  }
  throw new Error(detail);
}
```

---

## 2. Complete Endpoint Reference

### 2.1 Discovery & Health

#### `GET /ocpi/versions`
- **Use case:** Discover supported OCPI protocol versions.
- **Params:** None
- **Response (`OcpiEnvelope<OcpiVersion[]>` -> unwrapped to `OcpiVersion[]`):**
```ts
export interface OcpiVersion {
  version: string;
  url: string;
}
```
```json
{
  "data": [
    {
      "version": "2.2.1",
      "url": "https://web-socket.weavers-web.com/ocpi/2.2.1"
    }
  ],
  "status_code": 1000,
  "status_message": "Success",
  "timestamp": "2026-12-15T12:00:00.000Z"
}
```

#### `GET /ocpi/2.2.1`
- **Use case:** Discover OCPI 2.2.1 module endpoints and roles.
- **Params:** None
- **Response (`OcpiEnvelope<{ version: string; endpoints: OcpiEndpoint[] }>` -> unwrapped):**
```ts
export interface OcpiEndpoint {
  identifier: string;
  role?: string;
  url: string;
}
```
```json
{
  "data": {
    "version": "2.2.1",
    "endpoints": [
      { "identifier": "locations", "role": "CPO", "url": "https://.../ocpi/2.2.1/locations" },
      { "identifier": "sessions", "role": "CPO", "url": "https://.../ocpi/2.2.1/sessions" },
      { "identifier": "cdrs", "role": "CPO", "url": "https://.../ocpi/2.2.1/cdrs" },
      { "identifier": "tariffs", "role": "CPO", "url": "https://.../ocpi/2.2.1/tariffs" },
      { "identifier": "tokens", "role": "EMSP", "url": "https://.../ocpi/2.2.1/tokens" },
      { "identifier": "commands", "role": "CPO", "url": "https://.../ocpi/2.2.1/commands" }
    ]
  },
  "status_code": 1000,
  "status_message": "Success",
  "timestamp": "2026-12-15T12:00:00.000Z"
}
```

#### `GET /api/health`
- **Use case:** Check CSMS backend reachability and connected OCPP charger count. Backend is considered online when `status === "ok"`.
- **Params:** None
- **Response (`CsmsHealth`):**
```ts
export interface CsmsHealth {
  status: string;
  timestamp: string;
  connectedChargers: number;
}
```
```json
{
  "status": "ok",
  "timestamp": "2026-12-15T12:00:00.000Z",
  "connectedChargers": 4
}
```

#### `GET /api/overview`
- **Use case:** Fetch dashboard KPIs, station/connector breakdown, and currently active sessions. Polled alongside sessions and locations.
- **Params:** None
- **Response (`CsmsOverview`):**
```ts
export interface CsmsOverview {
  kpis: {
    onlineChargers: number;
    totalChargers: number;
    activeSessions: number;
    totalEnergyKwh: number;
    totalRevenueInr: number;
  };
  stationBreakdown: Array<Record<string, unknown>>;
  connectorDistribution: Array<Record<string, unknown>>;
  activeSessions: CsmsSession[];
}
```

---

### 2.2 Stations, Locations & Chargers (Map & Detail)

#### `GET /ocpi/2.2.1/locations`
- **Use case:** Primary source for rendering stations on the map and listing EVSEs/connectors.
- **Params:** None
- **Response (`OcpiEnvelope<OcpiLocation[]>` -> unwrapped to `OcpiLocation[]`):**
```ts
export interface OcpiGeoLocation {
  latitude: string | number;
  longitude: string | number;
}

export interface OcpiConnector {
  id: string;
  standard: string;
  format: string;
  power_type: string;
  max_voltage?: number;
  max_amperage?: number;
  max_electric_power?: number; // Watts (divide by 1000 for kW)
  tariff_ids?: string[];
  last_updated?: string;
  status?: string;
}

export interface OcpiEvse {
  uid: string;
  evse_id?: string;
  status: string; // AVAILABLE, CHARGING, RESERVED, INOPERATIVE, OUTOFORDER, FAULTED, BLOCKED, PLANNED, UNKNOWN
  capabilities?: string[];
  connectors: OcpiConnector[];
  coordinates?: OcpiGeoLocation;
  physical_reference?: string;
  last_updated?: string;
}

export interface OcpiLocation {
  country_code?: string;
  party_id?: string;
  id: string;
  publish?: boolean;
  name: string;
  address: string;
  city?: string;
  postal_code?: string;
  country?: string;
  coordinates?: OcpiGeoLocation;
  latitude?: number;
  longitude?: number;
  evses: OcpiEvse[];
  operator?: { name: string };
  time_zone?: string;
  last_updated?: string;
}
```
```json
{
  "data": [
    {
      "country_code": "IN",
      "party_id": "WBS",
      "id": "1",
      "name": "Salt Lake Sector V Hub",
      "address": "Plot EP & GP, Sector V",
      "city": "Kolkata",
      "postal_code": "700091",
      "country": "IND",
      "coordinates": {
        "latitude": "22.5726",
        "longitude": "88.4339"
      },
      "time_zone": "Asia/Kolkata",
      "operator": { "name": "WBSEDCL" },
      "evses": [
        {
          "uid": "CP-001",
          "evse_id": "IN*WBS*E001",
          "status": "AVAILABLE",
          "connectors": [
            {
              "id": "1",
              "standard": "IEC_62196_T2_COMBO",
              "format": "CABLE",
              "power_type": "DC",
              "max_electric_power": 60000,
              "tariff_ids": ["1"],
              "status": "AVAILABLE"
            }
          ]
        }
      ]
    }
  ],
  "status_code": 1000,
  "status_message": "Success",
  "timestamp": "2026-12-15T12:00:00.000Z"
}
```

#### `GET /ocpi/2.2.1/locations/{locationId}`
- **Use case:** Fetch fresh station details (live EVSE & connector states) when the user opens a station detail sheet/screen. Keep the summary `OcpiLocation` from `/locations` as fallback if this request fails.
- **Path Params:** `locationId` (string, URL-encoded)
- **Response (`OcpiEnvelope<OcpiLocation>` -> unwrapped to `OcpiLocation`)**

#### `GET /ocpi/2.2.1/locations/{locationId}/{evseUid}`
- **Use case:** Fetch a single EVSE's current status and connectors.
- **Path Params:** `locationId` (string), `evseUid` (string)
- **Response (`OcpiEnvelope<OcpiEvse>` -> unwrapped to `OcpiEvse`)**

#### `GET /api/stations`
- **Use case:** CSMS station list. Used as a fallback to construct `effectiveLocations` if `/ocpi/2.2.1/locations` returns an empty array.
- **Params:** None
- **Response (`CsmsStation[]`):**
```ts
export interface CsmsStation {
  id: number;
  cpo_id: number;
  name: string;
  address: string;
  city?: string;
  state?: string;
  latitude?: number;
  longitude?: number;
}
```

#### `GET /api/chargers`
- **Use case:**
  1. Supplies connector metadata (`evse_id` / `evseId`, `connector_number` / `connectorNumber`) needed by the OCPP `remote-start` fallback!
  2. Combined with `/api/stations` (matching `(c.station_id ?? c.stationId) === st.id`) to synthesize `OcpiLocation[]` if `/ocpi/2.2.1/locations` is empty.
- **Params:** None
- **Response (`CsmsCharger[]`):**
```ts
export interface CsmsChargerConnector {
  id?: number;
  connector_number?: number;
  connectorNumber?: number;
  evse_id?: number;
  type?: string;
  standard?: string;
  max_power_kw?: number;
  status?: string;
}

export interface CsmsCharger {
  id?: number;
  charge_point_id?: string;
  chargePointId?: string;
  station_id?: number;
  stationId?: number;
  ocpp_version?: string;
  status?: string;
  is_online?: boolean;
  isOnline?: boolean;
  connectors?: CsmsChargerConnector[];
}
```
```json
[
  {
    "id": 1,
    "charge_point_id": "CP-001",
    "station_id": 1,
    "ocpp_version": "2.0.1",
    "status": "AVAILABLE",
    "is_online": true,
    "connectors": [
      {
        "id": 10,
        "connector_number": 1,
        "evse_id": 1,
        "standard": "IEC_62196_T2_COMBO",
        "max_power_kw": 60,
        "status": "AVAILABLE"
      }
    ]
  }
]
```

#### Coordinate Parsing Rules (`getLocationCoords`)
Do **not** blindly trust `coordinates` or parse `Number("0")` as valid GPS! Follow these exact rules:
1. Validate any `(latVal, lngVal)` pair with:
   - Reject `null`, `undefined`, or empty/whitespace-only strings (`""`, `"   "`).
   - Convert via `Number(...)`; reject `!Number.isFinite(lat) || !Number.isFinite(lng)`.
   - **Reject `0, 0`** (`lat === 0 && lng === 0`, including `"0"` / `"0"`).
   - Reject out-of-range coordinates (`Math.abs(lat) > 90 || Math.abs(lng) > 180`).
2. **Lookup order:**
   - First check location-level coordinates: `loc.coordinates?.latitude ?? loc.latitude` and `loc.coordinates?.longitude ?? loc.longitude`.
   - If invalid or missing, iterate over `loc.evses ?? []` and return the first valid `[lat, lng]` from `evse.coordinates?.latitude` and `evse.coordinates?.longitude`.
   - If none are valid, return `null` (hide map pin / show "Location coordinates unavailable").

#### Numeric `evseId` Lookup Rule (`resolveNumericEvseId`)
When calling the OCPP fallback `POST /api/chargers/{chargePointId}/remote-start`, resolve `evseId` (numeric) from `/api/chargers` in this order:
1. Find the charger in `chargers` where `(c.charge_point_id ?? c.chargePointId) === evse.uid` or `(evse.evse_id != null && (c.charge_point_id ?? c.chargePointId) === evse.evse_id)`.
2. In `matchedCharger?.connectors ?? []`, find the connector where `String(conn.connector_number ?? conn.connectorNumber ?? conn.id) === String(connectorId)`, or fall back to `connectors[0]`.
3. Read `connEvseId = matchedConn?.evse_id ?? (matchedConn as { evseId?: number })?.evseId`. If `typeof connEvseId === "number" && Number.isFinite(connEvseId) && connEvseId > 0`, return `connEvseId`.
4. Else if `evse.evse_id` matches `/^\d+$/` and `Number(evse.evse_id) > 0`, return `Number(evse.evse_id)`.
5. Else return `Number(connectorId) || 1`.

#### Synthesizing `effectiveLocations` when `/ocpi/2.2.1/locations` is empty
If `/ocpi/2.2.1/locations` returns `[]` and `/api/stations` is non-empty:
- Map each `CsmsStation` (`id: String(st.id)`, `coordinates` if `st.latitude != null && st.longitude != null`).
- Filter `/api/chargers` where `(c.station_id ?? c.stationId) === st.id`.
- Map each charger to an `OcpiEvse`:
  - `uid` & `evse_id`: `ch.charge_point_id || ch.chargePointId || String(ch.id)`
  - `status`: `ch.status?.toUpperCase() || (ch.is_online || ch.isOnline ? "AVAILABLE" : "UNKNOWN")`
  - `connectors`:
    - `id`: `String(conn.connector_number ?? conn.connectorNumber ?? conn.id ?? idx + 1)`
    - `standard`: `conn.standard || conn.type || "IEC_62196_T2"`
    - `format`: `"SOCKET"`
    - `power_type`: `"AC_3_PHASE"`
    - `max_electric_power`: `conn.max_power_kw ? conn.max_power_kw * 1000 : 22000`
    - `status`: `conn.status`

---

### 2.3 Start / Stop Charging Flow (Mobile OTP + OCPI + OCPP Fallback)

#### Pre-Start Driver Verification & Silent `idTag` Generation
In the dashboard flow (`StationDetailPanel.tsx`):
1. Prompt user for a 10+ digit mobile number (`digits.length >= 10`).
2. Verify 6-digit OTP (current demo UI validates against static `"123456"`; in production mobile app, swap with your SMS OTP verification service if applicable).
3. Once verified, **silently** generate a random 3-digit `idTag` (`"100"`–`"999"`) — do **not** show this generated `idTag` to the end user:
   ```ts
   function generateRandomThreeDigitTag(): string {
     return String(Math.floor(100 + Math.random() * 900));
   }
   ```

#### Step 1 (Best-Effort): `POST /ocpi/2.2.1/tokens/{tokenUid}/authorize`
- **Use case:** Best-effort real-time token authorization before dispatching `START_SESSION`. Wrap in `try/catch` and **proceed even if this call fails**.
- **Path Params:** `tokenUid` (the generated `idTag`, or user's RFID token UID)
- **Request Body:** `{}`
- **Response (`OcpiEnvelope<Record<string, unknown>>`)**

#### Step 2 (Primary): `POST /ocpi/2.2.1/commands/START_SESSION`
- **Use case:** Primary OCPI 2.2.1 command to start a charging session.
- **Request Body:**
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
*(Optional field: `response_url?: string`)*
- **Response (`OcpiEnvelope<OcpiCommandResult>`):**
```ts
export interface OcpiCommandResult {
  result: "ACCEPTED" | "REJECTED" | "UNKNOWN_SESSION" | "TIMEOUT" | string;
  timeout?: number;
  message?: Array<{ language: string; text: string }> | string;
}
```
```json
{
  "data": {
    "result": "ACCEPTED",
    "timeout": 30
  },
  "status_code": 1000,
  "status_message": "Success",
  "timestamp": "2026-12-15T12:01:00.000Z"
}
```
- **Fallback Trigger:** If `res?.data?.result === "REJECTED"` **or** the request throws an error, immediately call Step 3 (`remote-start`).

#### Step 3 (Fallback): `POST /api/chargers/{chargePointId}/remote-start`
- **Use case:** Direct OCPP RemoteStartTransaction / RequestStartTransaction fallback when OCPI `START_SESSION` returns `REJECTED` or fails.
- **Path Params:** `chargePointId` = `evse.uid` (URL-encoded)
- **Request Body:**
```json
{
  "connectorNumber": 1,
  "evseId": 1,
  "idTag": "472"
}
```
  - `connectorNumber`: `Number(connectorId) || 1`
  - `evseId`: Resolved via `resolveNumericEvseId(evse, connectorId, chargers)` from `/api/chargers` connectors
  - `idTag`: The generated 3-digit tag (`"100"`–`"999"`)
- **Response:** `Record<string, unknown>`

#### Stop Session (Primary): `POST /ocpi/2.2.1/commands/STOP_SESSION`
- **Use case:** Primary OCPI 2.2.1 command to stop an active session.
- **Request Body:**
```json
{
  "session_id": "42"
}
```
*(Optional field: `response_url?: string`)*
- **Response (`OcpiEnvelope<OcpiCommandResult>`)**
- **Fallback Trigger:** If this request throws an error, call `POST /api/chargers/{chargePointId}/remote-stop`.

#### Stop Session (Fallback): `POST /api/chargers/{chargePointId}/remote-stop`
- **Use case:** Direct OCPP RemoteStop fallback when OCPI `STOP_SESSION` throws.
- **Path Params:** `chargePointId` = `session.chargePointId` (URL-encoded)
- **Request Body:**
```json
{
  "sessionId": 42,
  "externalTxId": "tx-98765"
}
```
  - `sessionId`: `Number(session.id) || undefined`
  - `externalTxId`: `session.externalTxId` (from `CsmsSession.external_tx_id`)
- **Response:** `Record<string, unknown>`

---

### 2.4 Live Telemetry, Polling & SSE

#### `GET /api/events` (Server-Sent Events)
- **Use case:** Real-time push trigger. Whenever an SSE `message` arrives, trigger an immediate poll (`pollMeterValues()`).
- **Connection state:** `onopen` -> `sseConnected = true`; `onerror` -> `sseConnected = false` (polling continues regardless of SSE status).
- **Mobile note:** React Native / iOS / Android do not ship a browser `EventSource` global by default. Use an SSE client library (e.g. `react-native-sse` or native `EventSource` wrapper) or rely on the 3000ms polling loop.

#### `GET /ocpi/2.2.1/sessions`
- **Use case:** Fetch OCPI 2.2.1 charging sessions (active and historical). Polled every `3000ms`.
- **Params:** None
- **Response (`OcpiEnvelope<OcpiSession[]>` -> unwrapped to `OcpiSession[]`):**
```ts
export interface OcpiCdrToken {
  uid: string;
  type?: string;
  contract_id?: string;
}

export interface OcpiSession {
  country_code?: string;
  party_id?: string;
  id: string;
  start_date_time: string;
  end_date_time?: string | null;
  kwh: number;
  cdr_token?: OcpiCdrToken;
  auth_method?: string;
  location_id?: string;
  evse_uid?: string;
  connector_id?: string;
  meter_id?: string;
  currency?: string;
  total_cost?: {
    excl_vat?: number;
    incl_vat?: number;
  } | number;
  status: "ACTIVE" | "COMPLETED" | "INVALID" | "PENDING" | "RESERVATION" | string;
  last_updated?: string;
  // Optional CSMS enriched fields
  charge_point_id?: string;
  power_kw?: number;
  soc_percent?: number;
  voltage?: number;
  current_a?: number;
  meter_value_wh?: number;
}
```

#### `GET /api/sessions`
- **Use case:** Fetch CSMS charging sessions (includes `soc_percent` e.g. `21.6` or `null`, `started_at`, `ended_at`, `last_meter_kwh`, `station_id`, `connector_number`, `evse_id`, `voltage_v`, `current_a`, `energy_cost`, `gst_amount`, `invoice_number`, `external_tx_id`, `station_name`, `current_power_kw`). Polled every `3000ms`.
- **Query Params:** Optional `status` (`GET /api/sessions?status=${encodeURIComponent(status)}`)
- **Response (`CsmsSession[]`):**
```ts
export interface CsmsSession {
  id: number;
  charge_point_id?: string;
  chargePointId?: string;
  station_name?: string;
  station_id?: number;
  connector_id?: number;
  connector_number?: number;
  evse_id?: number;
  id_tag?: string;
  status: string;
  started_at?: string;
  start_time?: string;
  ended_at?: string | null;
  end_time?: string | null;
  energy_kwh?: number;
  last_meter_kwh?: number;
  meter_start_kwh?: number;
  kwh?: number;
  meter_start?: number;
  meter_stop?: number;
  meter_value?: number;
  current_power_kw?: number;
  power_kw?: number;
  soc_percent?: number | null;
  soc?: number;
  voltage_v?: number | null;
  current_a?: number | null;
  energy_cost?: number;
  gst_amount?: number;
  total_cost?: number;
  currency?: string;
  invoice_number?: string | null;
  external_tx_id?: string;
}
```

#### Polling Cadence & Merging Rules
1. **Polling cadence:** Default `3000ms` (`DEFAULT_POLL_INTERVAL_MS`). Prevent overlapping polls with an in-flight boolean lock (`fetchingMeterRef`). Each poll fetches in parallel (`Promise.allSettled`):
   - `GET /ocpi/2.2.1/sessions`
   - `GET /api/sessions`
   - `GET /api/overview`
   - `GET /ocpi/2.2.1/locations`
2. **Merging OCPI + CSMS sessions (`MergedSession`):**
   - Key a `Map<string, MergedSession>` by `String(s.id)`.
   - **First pass (`csmsSessions`):**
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
   - **Second pass (`ocpiSessions`, overriding/enriching matching `id` while preserving CSMS fields when OCPI returns `null`/missing):**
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
     - `socPercent`: `s.soc_percent != null && Number.isFinite(Number(s.soc_percent)) ? Number(s.soc_percent) : existing?.socPercent` (ensures `null`/missing OCPI `soc_percent` never overwrites CSMS `soc_percent`)
     - `meterValueWh`: `s.meter_value_wh ?? existing?.meterValueWh`
     - `totalCost`: `Number(typeof s.total_cost === "number" ? s.total_cost : s.total_cost?.incl_vat ?? s.total_cost?.excl_vat ?? existing?.totalCost ?? 0)`
     - `currency`: `s.currency || existing?.currency || "INR"`
     - `externalTxId`: `existing?.externalTxId`
     - `source`: `"ocpi"`
   - **Sort:** Descending by `startTime` (`new Date(b.startTime).getTime() - new Date(a.startTime).getTime()`).

3. **Active Status Lists:**
   - **Live session bar & EVSE active matching (`useEmspData.ts`):**
     ```ts
     ["ACTIVE", "CHARGING", "STARTED", "IN_PROGRESS", "PENDING"]
     ```
   - **Sessions history active tab (`SessionsView.tsx`):**
     ```ts
     ["ACTIVE", "CHARGING", "STARTED", "IN_PROGRESS"]
     ```

4. **SoC / kWh Charge Percentage Fallback Rules (`calculateSessionChargePercentage`):**
   - **Priority 1 (Backend BMS SoC):** If `session.socPercent != null && Number.isFinite(session.socPercent)` (sourced from `CsmsSession.soc_percent` / `CsmsSession.soc` or `OcpiSession.soc_percent`), clamp to `[0, 100]` rounded to 1 decimal place: `Math.min(100, Math.max(0, Math.round(session.socPercent * 10) / 10))` (`source: "backend"`).
   - **Priority 2 (Calculated from user's EV battery capacity):** Else if `vehicleCapacityKwh != null && Number.isFinite(vehicleCapacityKwh) && vehicleCapacityKwh > 0`, compute:
     ```ts
     const pct = (Math.max(0, session.kwh) / vehicleCapacityKwh) * 100;
     const percent = Math.min(100, Math.max(0, Math.round(pct * 10) / 10));
     // source: "calculated"
     ```
   - **Priority 3 (Fallback):** Return `{ percent: null, source: "none" }` and display raw `session.kwh` instead of a percentage.

---

### 2.5 CDRs & GST Invoices

#### `GET /ocpi/2.2.1/cdrs`
- **Use case:** Fetch finalized Charge Detail Records (CDRs) generated after sessions complete.
- **Params:** None
- **Response (`OcpiEnvelope<OcpiCdr[]>` -> unwrapped to `OcpiCdr[]`):**
```ts
export interface OcpiCdr {
  country_code?: string;
  party_id?: string;
  id: string;
  start_date_time: string;
  end_date_time: string;
  session_id?: string;
  cdr_token?: OcpiCdrToken;
  cdr_location?: {
    id?: string;
    name?: string;
    address?: string;
    city?: string;
    evse_uid?: string;
    connector_id?: string;
  };
  currency: string;
  total_cost: {
    excl_vat: number;
    incl_vat?: number;
  };
  total_energy: number;
  total_time: number;
  last_updated?: string;
}
```
```json
{
  "data": [
    {
      "id": "101",
      "session_id": "42",
      "start_date_time": "2026-12-15T10:00:00.000Z",
      "end_date_time": "2026-12-15T10:45:00.000Z",
      "cdr_token": { "uid": "472", "type": "APP_USER" },
      "cdr_location": {
        "id": "1",
        "name": "Salt Lake Sector V Hub",
        "evse_uid": "CP-001",
        "connector_id": "1"
      },
      "currency": "INR",
      "total_cost": { "excl_vat": 250.0, "incl_vat": 295.0 },
      "total_energy": 12.5,
      "total_time": 0.75
    }
  ],
  "status_code": 1000,
  "status_message": "Success",
  "timestamp": "2026-12-15T10:45:05.000Z"
}
```

#### `GET /api/sessions/{sessionId}/invoice`
- **Use case:** Fetch GST tax invoice for a completed charging session.
- **Path Params:** `sessionId` (`string | number`, URL-encoded)
- **Important:** Mobile apps **must** read `energy_charges` (base amount) and `total_paid` (final total payable) — **not** `base_amount` / `total_amount`, which are only legacy fallback aliases. Likewise read `cgst_amount` / `sgst_amount` (and `cgst_percent` / `sgst_percent` / `gst_percent`) and `started_at` / `ended_at`.
- **Response (`CsmsInvoice`):**
```ts
export interface CsmsInvoice {
  session_id?: number;
  invoice_number?: string;
  external_tx_id?: string;
  issued_at?: string;
  cpo_name?: string;
  cpo_code?: string;
  cpo_gstin?: string;
  station_name?: string;
  charge_point_id?: string;
  charger_type?: string;
  ocpp_version?: string;
  user_name?: string;
  id_tag?: string;
  tariff_name?: string;
  applied_rate_per_kwh?: number;
  is_peak_applied?: boolean;
  started_at?: string;
  ended_at?: string;
  start_time?: string;
  end_time?: string;
  stop_reason?: string;
  energy_kwh?: number;
  energy_charges?: number;
  gst_percent?: number;
  cgst_percent?: number;
  cgst_amount?: number;
  sgst_percent?: number;
  sgst_amount?: number;
  total_gst?: number;
  total_paid?: number;
  currency?: string;
  // Legacy aliases
  base_amount?: number;
  cgst_9?: number;
  sgst_9?: number;
  total_amount?: number;
  [key: string]: unknown;
}
```
```json
{
  "invoice_number": "INV-WB-2026-0009",
  "session_id": 9,
  "external_tx_id": "517828",
  "issued_at": "2026-12-15T11:40:33.719Z",
  "cpo_name": "Connected OCPP Network",
  "cpo_code": "LIVE-CPO",
  "cpo_gstin": "",
  "station_name": "Socket-Connected Chargers",
  "charge_point_id": "sukku",
  "charger_type": "AC",
  "ocpp_version": "1.6",
  "user_name": "Guest EV Driver",
  "id_tag": "686",
  "tariff_name": "Default Standard Tariff",
  "applied_rate_per_kwh": 12,
  "is_peak_applied": false,
  "energy_kwh": 0.153,
  "energy_charges": 1.83,
  "gst_percent": 18,
  "cgst_percent": 9,
  "cgst_amount": 0.17,
  "sgst_percent": 9,
  "sgst_amount": 0.16,
  "total_gst": 0.33,
  "total_paid": 2.16,
  "currency": "INR",
  "started_at": "2026-12-15T11:40:08.720Z",
  "ended_at": "2026-12-15T11:40:33.719Z",
  "stop_reason": "Local"
}
```
- **Field Coalescing (`SessionsView.tsx`):**
  - **Base Amount:** `Number(invoice.energy_charges ?? invoice.base_amount ?? 0)`
  - **CGST / SGST:** `Number(invoice.cgst_amount ?? invoice.cgst_9 ?? 0)` (`invoice.cgst_percent ?? 9`%) and `Number(invoice.sgst_amount ?? invoice.sgst_9 ?? 0)` (`invoice.sgst_percent ?? 9`%)
  - **Total GST:** `Number(invoice.total_gst ?? (cgstAmt + sgstAmt))`
  - **Total Payable:** `Number(invoice.total_paid ?? invoice.total_amount ?? 0)`
  - **Timestamps:** `invoice.started_at || invoice.start_time`, `invoice.ended_at ?? invoice.end_time`

---

### 2.6 Tokens & Driver Wallet

#### `GET /ocpi/2.2.1/tokens`
- **Use case:** List all OCPI RFID/eMSP tokens.
- **Params:** None
- **Response (`OcpiEnvelope<OcpiToken[]>` -> unwrapped to `OcpiToken[]`):**
```ts
export interface OcpiToken {
  country_code: string;
  party_id: string;
  uid: string;
  type: string;
  contract_id?: string;
  visual_number?: string;
  issuer: string;
  valid: boolean;
  whitelist?: string;
  last_updated?: string;
}
```

#### `PUT /ocpi/2.2.1/tokens/{countryCode}/{partyId}/{tokenUid}`
- **Use case:** Provision or update an OCPI 2.2.1 token (e.g., `countryCode = "IN"`, `partyId = "WBS"`).
- **Path Params:** `countryCode` (e.g. `"IN"`), `partyId` (e.g. `"WBS"`), `tokenUid` (string)
- **Request Body:**
```json
{
  "uid": "TAG-EV-101",
  "valid": true,
  "issuer": "WBSEDCL eMSP"
}
```
- **Response (`OcpiEnvelope<OcpiToken>`)**

#### `POST /ocpi/2.2.1/tokens/{tokenUid}/authorize`
- **Use case:** Verify/authorize a token in real time (used both on the Wallet screen's "Verify" action and as a best-effort check before `START_SESSION`).
- **Path Params:** `tokenUid` (string, URL-encoded)
- **Request Body:** `{}`
- **Response (`OcpiEnvelope<Record<string, unknown>>`)**: Check `res?.status_message || "ALLOWED"`.

#### `GET /api/users`
- **Use case:** Fetch driver profiles and prepaid wallet balances. Match a driver to an active token via `u.id_tag === selectedTokenUid`.
- **Params:** None
- **Response (`CsmsUser[]`):**
```ts
export interface CsmsUser {
  id?: number;
  id_tag: string;
  name: string;
  email?: string;
  phone?: string;
  wallet_balance?: number;
}
```

#### `POST /api/users`
- **Use case:** Create a driver profile with an initial prepaid wallet balance (dashboard registers driver + token concurrently using `Promise.allSettled` with `POST /api/users` and `PUT /ocpi/2.2.1/tokens/IN/WBS/{uid}`).
- **Request Body:**
```json
{
  "id_tag": "TAG-EV-101",
  "name": "Arjun Sen",
  "email": "driver@example.com",
  "phone": "+919876543210",
  "wallet_balance": 1000
}
```
*(Only `id_tag` and `name` are required; `email`, `phone`, and `wallet_balance` are optional.)*
- **Response (`CsmsUser`)**

---

### 2.7 Tariffs

#### `GET /ocpi/2.2.1/tariffs`
- **Use case:** Primary source for charging tariffs (supports Time-of-Day peak rates and OCPI `elements` price components).
- **Params:** None
- **Response (`OcpiEnvelope<OcpiTariff[]>` -> unwrapped to `OcpiTariff[]`):**
```ts
export interface OcpiPriceComponent {
  type: "ENERGY" | "FLAT" | "PARKING_TIME" | "TIME" | string;
  price: number;
  vat?: number;
  step_size?: number;
}

export interface OcpiTariffElement {
  price_components: OcpiPriceComponent[];
  restrictions?: {
    start_time?: string;
    end_time?: string;
    min_kwh?: number;
    max_kwh?: number;
  };
}

export interface OcpiTariff {
  country_code?: string;
  party_id?: string;
  id: string;
  currency: string;
  type?: string;
  name?: string;
  elements?: OcpiTariffElement[];
  base_rate_per_kwh?: number;
  peak_rate_per_kwh?: number;
  peak_start_hour?: number;
  peak_end_hour?: number;
  gst_percent?: number;
  is_default?: boolean;
  last_updated?: string;
}
```

#### `GET /api/tariffs`
- **Use case:** Secondary CSMS tariff endpoint.
- **Params:** None
- **Response (`OcpiTariff[]`)**

#### Tariff Preference Order & Connector Matching
1. **Preference order (`useEmspData.ts`):** Fetch both `/ocpi/2.2.1/tariffs` and `/api/tariffs` in parallel (`Promise.allSettled`). Use `ocpiTariffs` if `ocpiTariffs.length > 0`; otherwise fall back to `csmsTariffs`.
2. **Matching to a connector (`StationDetailPanel.tsx`):**
   ```ts
   const connTariff =
     tariffs.find((t) => conn.tariff_ids?.includes(t.id)) ?? tariffs[0];
   ```
3. **Display label (`getTariffRateLabel`):**
   - If `tariff.base_rate_per_kwh != null` -> `${tariff.currency || "INR"} ${tariff.base_rate_per_kwh}/kWh`
   - Else check `tariff.elements?.[0]?.price_components?.find((p) => p.type === "ENERGY")` -> `${tariff.currency || "INR"} ${energyComp.price}/kWh`
   - Else `tariff.name || "Standard Tariff"`

---

## 3. Recommended Mobile App Integration Flows & Gotchas

### 3.1 Start / Stop Charging Fallback Chain
- **Start flow:**
  1. Complete mobile number + OTP verification in UI.
  2. Silently generate a 3-digit `idTag` (`"100"`–`"999"`).
  3. Call `POST /ocpi/2.2.1/tokens/{idTag}/authorize` inside a `try/catch` (ignore failures).
  4. Call `POST /ocpi/2.2.1/commands/START_SESSION` with `{ authorization_reference: idTag, token: { uid: idTag, type: "APP_USER", contract_id: idTag }, location_id, evse_uid, connector_id }`.
  5. If `res?.data?.result === "REJECTED"` **or** the OCPI request throws, call `POST /api/chargers/{evse.uid}/remote-start` with `{ connectorNumber: Number(connectorId) || 1, evseId: resolveNumericEvseId(evse, connectorId, chargers), idTag }`.
  6. Immediately trigger a poll (`pollMeterValues()`) so the active session card appears without waiting for the next 3-second tick.
- **Stop flow:**
  1. Call `POST /ocpi/2.2.1/commands/STOP_SESSION` with `{ session_id: session.id }`.
  2. If it throws, call `POST /api/chargers/{session.chargePointId}/remote-stop` with `{ sessionId: Number(session.id) || undefined, externalTxId: session.externalTxId }`.
  3. Trigger a poll/refresh immediately.

### 3.2 `0,0` GPS Filtering
- Backend locations or EVSEs may return `"0"` / `"0"` or `0` / `0` or empty strings for unconfigured coordinates.
- Always validate with `parseValidCoords`: reject `null`, `undefined`, `""`, non-finite numbers, `(0, 0)`, and out-of-range (`|lat| > 90`, `|lng| > 180`).
- Always check **location-level** `coordinates` (`coordinates.latitude ?? latitude`) first, then fall back to the first **EVSE-level** `evse.coordinates` that passes validation. If none pass, omit the map marker instead of plotting in the ocean at `(0, 0)`.

### 3.3 Active Session Matching by `evseUid` / `chargePointId`
- When rendering EVSE cards on a station detail screen, match an active session against an EVSE using all three identifiers because OCPI sessions use `evse_uid` while CSMS sessions use `charge_point_id`:
  ```ts
  const activeOnEvse = activeSessions.find(
    (s) =>
      s.evseUid === evse.uid ||
      s.chargePointId === evse.uid ||
      s.chargePointId === evse.evse_id
  );
  ```
- Only treat a session as active when `s.status.toUpperCase()` is in `["ACTIVE", "CHARGING", "STARTED", "IN_PROGRESS", "PENDING"]`.

### 3.4 Invoice / CDR Mapping & Mixed Payload Gotchas
- **OCPI CDRs vs. CSMS Invoices:**
  - `/ocpi/2.2.1/cdrs` gives standardized `OcpiCdr[]` where `cdr.session_id` links back to the session `id`, `total_energy` is in kWh, and cost is `cdr.total_cost?.incl_vat ?? cdr.total_cost?.excl_vat ?? 0`.
  - `/api/sessions/{sessionId}/invoice` gives Indian GST breakdown (`energy_charges`, `cgst_percent`, `cgst_amount`, `sgst_percent`, `sgst_amount`, `gst_percent`, `total_gst`, `total_paid`, `invoice_number`, `tariff_name`, `applied_rate_per_kwh`, `cpo_name`, `user_name`, `started_at`, `ended_at`, `stop_reason`). **Always read `energy_charges` and `total_paid` (not `base_amount` / `total_amount`).** Call it on-demand when the user taps "GST Invoice" on a completed session.
- **Session `total_cost` polymorphism:** `CsmsSession.total_cost` is a `number`, whereas `OcpiSession.total_cost` may be either `{ excl_vat?: number; incl_vat?: number }` or a `number`. Always handle both forms when merging.
- **Power units:** `OcpiConnector.max_electric_power` is in **Watts** (`Math.round(max_electric_power / 1000)` for kW), whereas `CsmsChargerConnector.max_power_kw` and `MergedSession.powerKw` are already in **kW**.
- **Energy/Meter units:** `kwh` / `energy_kwh` are in **kWh**; `meter_value_wh` / `meter_value` are in **Wh**.
- **Snake/Camel casing in CSMS endpoints:** `/api/chargers` and `/api/sessions` may return either snake_case (`charge_point_id`, `station_id`, `is_online`, `connector_number`, `evse_id`) or camelCase (`chargePointId`, `stationId`, `isOnline`, `connectorNumber`, `evseId`). Always coalesce both forms.
