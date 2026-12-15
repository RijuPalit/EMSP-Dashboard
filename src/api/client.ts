import type {
  CsmsCharger,
  CsmsHealth,
  CsmsInvoice,
  CsmsOverview,
  CsmsSession,
  CsmsStation,
  CsmsUser,
  OcpiCdr,
  OcpiCommandResult,
  OcpiEndpoint,
  OcpiEnvelope,
  OcpiEvse,
  OcpiLocation,
  OcpiSession,
  OcpiTariff,
  OcpiToken,
  OcpiVersion,
} from "../types/ocpi";

export const DEFAULT_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ??
  "https://web-socket.weavers-web.com";

export const DEFAULT_OCPP_WS_URL =
  import.meta.env.VITE_OCPP_WS_URL ??
  "wss://web-socket.weavers-web.com/ocpp";

export const DEFAULT_POLL_INTERVAL_MS =
  Number(import.meta.env.VITE_METER_POLL_INTERVAL_MS) || 3000;

export const DEFAULT_TOKEN_UID =
  import.meta.env.VITE_DEFAULT_TOKEN_UID ?? "TAG-001";

export function getApiBaseUrl(): string {
  const stored = localStorage.getItem("emsp_api_base_url_override");
  return (stored || DEFAULT_API_BASE_URL)
    .replace(/^wss:\/\//i, "https://")
    .replace(/^ws:\/\//i, "http://")
    .replace(/^http:\/\/web-socket\.weavers-web\.com/i, "https://web-socket.weavers-web.com")
    .replace(/\/+$/, "");
}

export function setApiBaseUrl(url: string): void {
  localStorage.setItem(
    "emsp_api_base_url_override",
    url.trim().replace(/\/+$/, "")
  );
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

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

  return res.json() as Promise<T>;
}

async function ocpiGet<T>(path: string): Promise<T> {
  const env = await request<OcpiEnvelope<T>>(path);
  if (env && typeof env === "object" && "data" in env) {
    return env.data;
  }
  return env as unknown as T;
}

export const api = {
  // OCPI Discovery
  getOcpiVersions: () => ocpiGet<OcpiVersion[]>("/ocpi/versions"),
  getOcpi221: () =>
    ocpiGet<{ version: string; endpoints: OcpiEndpoint[] }>("/ocpi/2.2.1"),

  // OCPI Locations
  getLocations: () => ocpiGet<OcpiLocation[]>("/ocpi/2.2.1/locations"),
  getLocation: (locationId: string) =>
    ocpiGet<OcpiLocation>(`/ocpi/2.2.1/locations/${encodeURIComponent(locationId)}`),
  getEvse: (locationId: string, evseUid: string) =>
    ocpiGet<OcpiEvse>(
      `/ocpi/2.2.1/locations/${encodeURIComponent(locationId)}/${encodeURIComponent(evseUid)}`
    ),

  // OCPI Tariffs
  getOcpiTariffs: () => ocpiGet<OcpiTariff[]>("/ocpi/2.2.1/tariffs"),

  // OCPI Sessions & CDRs
  getOcpiSessions: () => ocpiGet<OcpiSession[]>("/ocpi/2.2.1/sessions"),
  getOcpiCdrs: () => ocpiGet<OcpiCdr[]>("/ocpi/2.2.1/cdrs"),

  // OCPI Tokens
  getOcpiTokens: () => ocpiGet<OcpiToken[]>("/ocpi/2.2.1/tokens"),
  putOcpiToken: (
    countryCode: string,
    partyId: string,
    tokenUid: string,
    body: { uid: string; valid: boolean; issuer: string }
  ) =>
    request<OcpiEnvelope<OcpiToken>>(
      `/ocpi/2.2.1/tokens/${encodeURIComponent(countryCode)}/${encodeURIComponent(partyId)}/${encodeURIComponent(tokenUid)}`,
      {
        method: "PUT",
        body: JSON.stringify(body),
      }
    ),
  authorizeToken: (tokenUid: string) =>
    request<OcpiEnvelope<Record<string, unknown>>>(
      `/ocpi/2.2.1/tokens/${encodeURIComponent(tokenUid)}/authorize`,
      {
        method: "POST",
        body: JSON.stringify({}),
      }
    ),

  // OCPI Commands (Start / Stop)
  startSessionCommand: (payload: {
    response_url?: string;
    authorization_reference?: string;
    token: { uid: string; type?: string; contract_id?: string };
    location_id: string;
    evse_uid?: string;
    connector_id?: string;
  }) =>
    request<OcpiEnvelope<OcpiCommandResult>>("/ocpi/2.2.1/commands/START_SESSION", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  stopSessionCommand: (payload: {
    response_url?: string;
    session_id: string;
  }) =>
    request<OcpiEnvelope<OcpiCommandResult>>("/ocpi/2.2.1/commands/STOP_SESSION", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // CSMS Management & Telemetry APIs
  getHealth: () => request<CsmsHealth>("/api/health"),
  getOverview: () => request<CsmsOverview>("/api/overview"),
  getStations: () => request<CsmsStation[]>("/api/stations"),
  getChargers: () => request<CsmsCharger[]>("/api/chargers"),
  getCsmsSessions: (status?: string) =>
    request<CsmsSession[]>(
      status ? `/api/sessions?status=${encodeURIComponent(status)}` : "/api/sessions"
    ),
  getSessionInvoice: (sessionId: string | number) =>
    request<CsmsInvoice>(`/api/sessions/${encodeURIComponent(String(sessionId))}/invoice`),
  getCsmsTariffs: () => request<OcpiTariff[]>("/api/tariffs"),
  getUsers: () => request<CsmsUser[]>("/api/users"),
  createUser: (payload: {
    id_tag: string;
    name: string;
    email?: string;
    phone?: string;
    wallet_balance?: number;
  }) =>
    request<CsmsUser>("/api/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Direct OCPP Remote Start/Stop fallback
  remoteStart: (
    chargePointId: string,
    payload: { connectorNumber?: number; evseId?: number; idTag: string }
  ) =>
    request<Record<string, unknown>>(
      `/api/chargers/${encodeURIComponent(chargePointId)}/remote-start`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  remoteStop: (
    chargePointId: string,
    payload: { sessionId?: number; externalTxId?: string }
  ) =>
    request<Record<string, unknown>>(
      `/api/chargers/${encodeURIComponent(chargePointId)}/remote-stop`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  // SSE URL
  getEventsUrl: () => `${getApiBaseUrl()}/api/events`,
};
