export interface OcpiEnvelope<T> {
  data: T;
  status_code: number;
  status_message: string;
  timestamp: string;
}

export interface OcpiVersion {
  version: string;
  url: string;
}

export interface OcpiEndpoint {
  identifier: string;
  role?: string;
  url: string;
}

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
  max_electric_power?: number;
  tariff_ids?: string[];
  last_updated?: string;
  status?: string;
}

export interface OcpiEvse {
  uid: string;
  evse_id?: string;
  status: string; // AVAILABLE, CHARGING, RESERVED, OUTOFORDER, UNKNOWN, etc.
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

export interface OcpiCommandResult {
  result: "ACCEPTED" | "REJECTED" | "UNKNOWN_SESSION" | "TIMEOUT" | string;
  timeout?: number;
  message?: Array<{ language: string; text: string }> | string;
}

export interface CsmsHealth {
  status: string;
  timestamp: string;
  connectedChargers: number;
}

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

export interface CsmsUser {
  id?: number;
  id_tag: string;
  name: string;
  email?: string;
  phone?: string;
  wallet_balance?: number;
}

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
