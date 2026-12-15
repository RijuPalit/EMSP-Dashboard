import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, DEFAULT_POLL_INTERVAL_MS } from "../api/client";
import type {
  CsmsCharger,
  CsmsHealth,
  CsmsOverview,
  CsmsSession,
  CsmsStation,
  CsmsUser,
  OcpiCdr,
  OcpiLocation,
  OcpiSession,
  OcpiTariff,
  OcpiToken,
} from "../types/ocpi";

export interface MergedSession {
  id: string;
  chargePointId: string;
  stationName: string;
  locationId?: string;
  evseUid?: string;
  connectorId?: string;
  idTag: string;
  status: string;
  startTime: string;
  endTime?: string | null;
  kwh: number;
  powerKw?: number;
  socPercent?: number;
  meterValueWh?: number;
  totalCost: number;
  currency: string;
  externalTxId?: string;
  source: "ocpi" | "csms";
}

export interface EmspState {
  health: CsmsHealth | null;
  overview: CsmsOverview | null;
  locations: OcpiLocation[];
  stations: CsmsStation[];
  chargers: CsmsCharger[];
  ocpiSessions: OcpiSession[];
  csmsSessions: CsmsSession[];
  cdrs: OcpiCdr[];
  tariffs: OcpiTariff[];
  tokens: OcpiToken[];
  users: CsmsUser[];
  loading: boolean;
  error: string | null;
  lastSyncedAt: Date | null;
  sseConnected: boolean;
  pollIntervalMs: number;
}

export function useEmspData() {
  const [state, setState] = useState<EmspState>({
    health: null,
    overview: null,
    locations: [],
    stations: [],
    chargers: [],
    ocpiSessions: [],
    csmsSessions: [],
    cdrs: [],
    tariffs: [],
    tokens: [],
    users: [],
    loading: true,
    error: null,
    lastSyncedAt: null,
    sseConnected: false,
    pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
  });

  const [pollIntervalMs, setPollIntervalMs] = useState<number>(DEFAULT_POLL_INTERVAL_MS);
  const fetchingMeterRef = useRef(false);

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) {
      setState((prev) => ({ ...prev, loading: true, error: null }));
    }
    try {
      const [
        healthRes,
        overviewRes,
        locationsRes,
        stationsRes,
        chargersRes,
        ocpiSessionsRes,
        csmsSessionsRes,
        cdrsRes,
        ocpiTariffsRes,
        csmsTariffsRes,
        tokensRes,
        usersRes,
      ] = await Promise.allSettled([
        api.getHealth(),
        api.getOverview(),
        api.getLocations(),
        api.getStations(),
        api.getChargers(),
        api.getOcpiSessions(),
        api.getCsmsSessions(),
        api.getOcpiCdrs(),
        api.getOcpiTariffs(),
        api.getCsmsTariffs(),
        api.getOcpiTokens(),
        api.getUsers(),
      ]);

      const health = healthRes.status === "fulfilled" ? healthRes.value : null;
      const overview = overviewRes.status === "fulfilled" ? overviewRes.value : null;
      const locations =
        locationsRes.status === "fulfilled" && Array.isArray(locationsRes.value)
          ? locationsRes.value
          : [];
      const stations =
        stationsRes.status === "fulfilled" && Array.isArray(stationsRes.value)
          ? stationsRes.value
          : [];
      const chargers =
        chargersRes.status === "fulfilled" && Array.isArray(chargersRes.value)
          ? chargersRes.value
          : [];
      const ocpiSessions =
        ocpiSessionsRes.status === "fulfilled" && Array.isArray(ocpiSessionsRes.value)
          ? ocpiSessionsRes.value
          : [];
      const csmsSessions =
        csmsSessionsRes.status === "fulfilled" && Array.isArray(csmsSessionsRes.value)
          ? csmsSessionsRes.value
          : [];
      const cdrs =
        cdrsRes.status === "fulfilled" && Array.isArray(cdrsRes.value)
          ? cdrsRes.value
          : [];
      const ocpiTariffs =
        ocpiTariffsRes.status === "fulfilled" && Array.isArray(ocpiTariffsRes.value)
          ? ocpiTariffsRes.value
          : [];
      const csmsTariffs =
        csmsTariffsRes.status === "fulfilled" && Array.isArray(csmsTariffsRes.value)
          ? csmsTariffsRes.value
          : [];
      const tokens =
        tokensRes.status === "fulfilled" && Array.isArray(tokensRes.value)
          ? tokensRes.value
          : [];
      const users =
        usersRes.status === "fulfilled" && Array.isArray(usersRes.value)
          ? usersRes.value
          : [];

      const mergedTariffs = ocpiTariffs.length > 0 ? ocpiTariffs : csmsTariffs;

      const allFailed =
        healthRes.status === "rejected" &&
        locationsRes.status === "rejected" &&
        overviewRes.status === "rejected";

      setState((prev) => ({
        ...prev,
        health,
        overview,
        locations,
        stations,
        chargers,
        ocpiSessions,
        csmsSessions,
        cdrs,
        tariffs: mergedTariffs,
        tokens,
        users,
        loading: false,
        error: allFailed
          ? "Unable to reach CSMS backend. Check network or API URL in Settings."
          : null,
        lastSyncedAt: new Date(),
      }));
    } catch (err) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : "Failed to fetch CSMS data",
      }));
    }
  }, []);

  // Fast interval polling for meter values (sessions + overview + locations)
  const pollMeterValues = useCallback(async () => {
    if (fetchingMeterRef.current) return;
    fetchingMeterRef.current = true;
    try {
      const [ocpiSessionsRes, csmsSessionsRes, overviewRes, locationsRes] =
        await Promise.allSettled([
          api.getOcpiSessions(),
          api.getCsmsSessions(),
          api.getOverview(),
          api.getLocations(),
        ]);

      setState((prev) => ({
        ...prev,
        ocpiSessions:
          ocpiSessionsRes.status === "fulfilled" && Array.isArray(ocpiSessionsRes.value)
            ? ocpiSessionsRes.value
            : prev.ocpiSessions,
        csmsSessions:
          csmsSessionsRes.status === "fulfilled" && Array.isArray(csmsSessionsRes.value)
            ? csmsSessionsRes.value
            : prev.csmsSessions,
        overview:
          overviewRes.status === "fulfilled" ? overviewRes.value : prev.overview,
        locations:
          locationsRes.status === "fulfilled" && Array.isArray(locationsRes.value)
            ? locationsRes.value
            : prev.locations,
        lastSyncedAt: new Date(),
      }));
    } finally {
      fetchingMeterRef.current = false;
    }
  }, []);

  // Initial load
  useEffect(() => {
    fetchAll(false);
  }, [fetchAll]);

  // MeterValue polling interval
  useEffect(() => {
    const id = window.setInterval(() => {
      pollMeterValues();
    }, pollIntervalMs);
    return () => window.clearInterval(id);
  }, [pollIntervalMs, pollMeterValues]);

  // Live SSE stream from /api/events
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource(api.getEventsUrl());
      es.onopen = () => {
        setState((prev) => ({ ...prev, sseConnected: true }));
      };
      es.onmessage = () => {
        pollMeterValues();
      };
      es.onerror = () => {
        setState((prev) => ({ ...prev, sseConnected: false }));
      };
    } catch {
      setState((prev) => ({ ...prev, sseConnected: false }));
    }
    return () => {
      es?.close();
    };
  }, [pollMeterValues]);

  // Merge OCPI sessions & CSMS sessions into a unified driver-friendly list
  const mergedSessions = useMemo<MergedSession[]>(() => {
    const map = new Map<string, MergedSession>();

    for (const s of state.csmsSessions) {
      const id = String(s.id);
      map.set(id, {
        id,
        chargePointId: s.charge_point_id || s.chargePointId || "Unknown",
        stationName: s.station_name || "EV Charging Station",
        locationId: s.station_id != null ? String(s.station_id) : undefined,
        evseUid: s.charge_point_id || s.chargePointId || undefined,
        connectorId:
          s.connector_number != null
            ? String(s.connector_number)
            : s.connector_id != null
              ? String(s.connector_id)
              : undefined,
        idTag: s.id_tag || "DRIVER",
        status: (s.status || "ACTIVE").toUpperCase(),
        startTime: s.started_at || s.start_time || new Date().toISOString(),
        endTime: s.ended_at ?? s.end_time,
        kwh: Number(s.energy_kwh ?? s.last_meter_kwh ?? s.kwh ?? 0),
        powerKw: s.current_power_kw ?? s.power_kw ?? undefined,
        socPercent:
          s.soc_percent != null && Number.isFinite(Number(s.soc_percent))
            ? Number(s.soc_percent)
            : s.soc != null && Number.isFinite(Number(s.soc))
              ? Number(s.soc)
              : undefined,
        meterValueWh:
          s.meter_value != null
            ? Number(s.meter_value)
            : s.last_meter_kwh != null
              ? Math.round(Number(s.last_meter_kwh) * 1000)
              : s.meter_start != null
                ? Number(s.meter_stop ?? s.meter_start)
                : undefined,
        totalCost: Number(s.total_cost ?? 0),
        currency: s.currency || "INR",
        externalTxId: s.external_tx_id,
        source: "csms",
      });
    }

    for (const s of state.ocpiSessions) {
      const id = String(s.id);
      const existing = map.get(id);
      const costVal =
        typeof s.total_cost === "number"
          ? s.total_cost
          : s.total_cost?.incl_vat ?? s.total_cost?.excl_vat ?? existing?.totalCost ?? 0;

      map.set(id, {
        id,
        chargePointId: s.charge_point_id || s.evse_uid || existing?.chargePointId || "EVSE",
        stationName: existing?.stationName || `Location ${s.location_id ?? ""}`.trim(),
        locationId: s.location_id ?? existing?.locationId,
        evseUid: s.evse_uid ?? existing?.evseUid,
        connectorId: s.connector_id ?? existing?.connectorId,
        idTag: s.cdr_token?.uid || existing?.idTag || "DRIVER",
        status: (s.status || existing?.status || "ACTIVE").toUpperCase(),
        startTime: s.start_date_time || existing?.startTime || new Date().toISOString(),
        endTime: s.end_date_time ?? existing?.endTime,
        kwh: Number(s.kwh ?? existing?.kwh ?? 0),
        powerKw: s.power_kw ?? existing?.powerKw,
        socPercent:
          s.soc_percent != null && Number.isFinite(Number(s.soc_percent))
            ? Number(s.soc_percent)
            : existing?.socPercent,
        meterValueWh: s.meter_value_wh ?? existing?.meterValueWh,
        totalCost: Number(costVal),
        currency: s.currency || existing?.currency || "INR",
        externalTxId: existing?.externalTxId,
        source: "ocpi",
      });
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
    );
  }, [state.csmsSessions, state.ocpiSessions]);

  const activeSessions = useMemo(
    () =>
      mergedSessions.filter((s) =>
        ["ACTIVE", "CHARGING", "STARTED", "IN_PROGRESS", "PENDING"].includes(s.status)
      ),
    [mergedSessions]
  );

  // Build effective locations (from /ocpi/2.2.1/locations, or fallback from /api/stations + /api/chargers)
  const effectiveLocations = useMemo<OcpiLocation[]>(() => {
    if (state.locations.length > 0) return state.locations;
    if (state.stations.length === 0) return [];

    return state.stations.map((st) => {
      const stationChargers = state.chargers.filter(
        (c) => (c.station_id ?? c.stationId) === st.id
      );
      return {
        id: String(st.id),
        name: st.name,
        address: st.address,
        city: st.city,
        coordinates:
          st.latitude != null && st.longitude != null
            ? { latitude: st.latitude, longitude: st.longitude }
            : undefined,
        evses: stationChargers.map((ch) => {
          const cpId = ch.charge_point_id || ch.chargePointId || String(ch.id);
          return {
            uid: cpId,
            evse_id: cpId,
            status:
              ch.status?.toUpperCase() ||
              (ch.is_online || ch.isOnline ? "AVAILABLE" : "UNKNOWN"),
            connectors: (ch.connectors ?? []).map((conn, idx) => ({
              id: String(conn.connector_number ?? conn.connectorNumber ?? conn.id ?? idx + 1),
              standard: conn.standard || conn.type || "IEC_62196_T2",
              format: "SOCKET",
              power_type: "AC_3_PHASE",
              max_electric_power: conn.max_power_kw ? conn.max_power_kw * 1000 : 22000,
              status: conn.status,
            })),
          };
        }),
      };
    });
  }, [state.locations, state.stations, state.chargers]);

  return {
    ...state,
    effectiveLocations,
    mergedSessions,
    activeSessions,
    pollIntervalMs,
    setPollIntervalMs,
    refresh: fetchAll,
    pollMeterValues,
  };
}
