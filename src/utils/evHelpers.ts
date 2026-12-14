import type { OcpiEvse, OcpiLocation, OcpiTariff } from "../types/ocpi";

function parseValidCoords(
  latVal: unknown,
  lngVal: unknown
): [number, number] | null {
  if (latVal === null || latVal === undefined || lngVal === null || lngVal === undefined) {
    return null;
  }
  if (typeof latVal === "string" && latVal.trim() === "") return null;
  if (typeof lngVal === "string" && lngVal.trim() === "") return null;

  const lat = Number(latVal);
  const lng = Number(lngVal);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;

  return [lat, lng];
}

export function getLocationCoords(loc: OcpiLocation): [number, number] | null {
  const direct = parseValidCoords(
    loc.coordinates?.latitude ?? loc.latitude,
    loc.coordinates?.longitude ?? loc.longitude
  );
  if (direct) return direct;

  for (const evse of loc.evses ?? []) {
    const evseCoords = parseValidCoords(
      evse.coordinates?.latitude,
      evse.coordinates?.longitude
    );
    if (evseCoords) return evseCoords;
  }
  return null;
}

export function getEvseStatusColor(
  status?: string
): "success" | "accent" | "warning" | "danger" | "default" {
  const s = (status || "").toUpperCase();
  if (s === "AVAILABLE") return "success";
  if (s === "CHARGING" || s === "RESERVED") return "accent";
  if (s === "INOPERATIVE" || s === "OUTOFORDER" || s === "FAULTED") return "danger";
  if (s === "BLOCKED" || s === "PLANNED") return "warning";
  return "default";
}

export function getStationAvailability(loc: OcpiLocation): {
  totalEvses: number;
  availableEvses: number;
  chargingEvses: number;
  maxPowerKw: number;
  status: "AVAILABLE" | "CHARGING" | "OFFLINE";
} {
  const evses = loc.evses ?? [];
  let availableEvses = 0;
  let chargingEvses = 0;
  let maxPowerKw = 0;

  for (const evse of evses) {
    const s = (evse.status || "").toUpperCase();
    if (s === "AVAILABLE") availableEvses++;
    if (s === "CHARGING") chargingEvses++;
    for (const c of evse.connectors ?? []) {
      const kw = c.max_electric_power ? c.max_electric_power / 1000 : 0;
      if (kw > maxPowerKw) maxPowerKw = kw;
    }
  }

  const status =
    availableEvses > 0
      ? "AVAILABLE"
      : chargingEvses > 0
        ? "CHARGING"
        : "OFFLINE";

  return {
    totalEvses: evses.length,
    availableEvses,
    chargingEvses,
    maxPowerKw,
    status,
  };
}

export function formatConnectorStandard(standard?: string): string {
  if (!standard) return "Type 2";
  const map: Record<string, string> = {
    IEC_62196_T2: "Type 2 (AC)",
    IEC_62196_T2_COMBO: "CCS2 (DC Fast)",
    CHADEMO: "CHAdeMO (DC)",
    IEC_60309_2_single_16: "3-Pin 16A",
    DOMESTIC_D: "15A Socket",
  };
  return map[standard] || standard.replace(/_/g, " ");
}

export function getTariffRateLabel(tariff?: OcpiTariff): string {
  if (!tariff) return "Standard Tariff";
  if (tariff.base_rate_per_kwh != null) {
    return `${tariff.currency || "INR"} ${tariff.base_rate_per_kwh}/kWh`;
  }
  const energyComp = tariff.elements?.[0]?.price_components?.find(
    (p) => p.type === "ENERGY"
  );
  if (energyComp) {
    return `${tariff.currency || "INR"} ${energyComp.price}/kWh`;
  }
  return tariff.name || "Standard Tariff";
}

export function formatDuration(startIso: string, endIso?: string | null): string {
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  const diffSec = Math.max(0, Math.floor((end - start) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function isDcEvse(evse: OcpiEvse): boolean {
  return (evse.connectors ?? []).some(
    (c) =>
      c.power_type === "DC" ||
      c.standard?.includes("COMBO") ||
      c.standard?.includes("CHADEMO") ||
      (c.max_electric_power ?? 0) >= 25000
  );
}

export function getDistanceKm(
  a: [number, number],
  b: [number, number]
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function getShortConnectorLabel(standard?: string): string {
  if (!standard) return "Type 2";
  if (standard.includes("COMBO")) return "CCS2";
  if (standard.includes("CHADEMO")) return "CHAdeMO";
  if (standard.includes("T2")) return "Type 2";
  return standard.replace(/_/g, " ");
}

export const VEHICLE_CAPACITY_STORAGE_KEY = "emsp_vehicle_battery_kwh";

export function getStoredVehicleCapacityKwh(): number | null {
  try {
    const raw = localStorage.getItem(VEHICLE_CAPACITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredVehicleCapacityKwh(kwh: number | null): void {
  try {
    if (kwh != null && Number.isFinite(kwh) && kwh > 0) {
      localStorage.setItem(VEHICLE_CAPACITY_STORAGE_KEY, String(kwh));
    } else {
      localStorage.removeItem(VEHICLE_CAPACITY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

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
