import type { OcpiLocation, OcpiTariff } from "../types/ocpi";

export const SAMPLE_LOCATIONS: OcpiLocation[] = [
  {
    id: "LOC-KOL-01",
    name: "Sector V Fast Charging Hub",
    address: "Block EP & GP, Salt Lake",
    city: "Kolkata",
    coordinates: { latitude: 22.5726, longitude: 88.4339 },
    evses: [
      {
        uid: "WBSEDCL-DC-01",
        evse_id: "IN*WBS*E001",
        status: "AVAILABLE",
        connectors: [
          {
            id: "1",
            standard: "IEC_62196_T2_COMBO",
            format: "CABLE",
            power_type: "DC",
            max_electric_power: 60000,
          },
          {
            id: "2",
            standard: "IEC_62196_T2_COMBO",
            format: "CABLE",
            power_type: "DC",
            max_electric_power: 60000,
          },
        ],
      },
      {
        uid: "WBSEDCL-AC-02",
        evse_id: "IN*WBS*E002",
        status: "CHARGING",
        connectors: [
          {
            id: "1",
            standard: "IEC_62196_T2",
            format: "SOCKET",
            power_type: "AC_3_PHASE",
            max_electric_power: 22000,
          },
        ],
      },
    ],
  },
  {
    id: "LOC-KOL-02",
    name: "Park Street EV Plaza",
    address: "18 Park Street, Taltala",
    city: "Kolkata",
    coordinates: { latitude: 22.5535, longitude: 88.3532 },
    evses: [
      {
        uid: "WBSEDCL-DC-03",
        evse_id: "IN*WBS*E003",
        status: "AVAILABLE",
        connectors: [
          {
            id: "1",
            standard: "IEC_62196_T2_COMBO",
            format: "CABLE",
            power_type: "DC",
            max_electric_power: 120000,
          },
        ],
      },
    ],
  },
  {
    id: "LOC-KOL-03",
    name: "New Town Eco Park Station",
    address: "Major Arterial Road, New Town",
    city: "Kolkata",
    coordinates: { latitude: 22.6012, longitude: 88.4675 },
    evses: [
      {
        uid: "WBSEDCL-AC-04",
        evse_id: "IN*WBS*E004",
        status: "AVAILABLE",
        connectors: [
          {
            id: "1",
            standard: "IEC_62196_T2",
            format: "SOCKET",
            power_type: "AC_3_PHASE",
            max_electric_power: 22000,
          },
        ],
      },
    ],
  },
];

export const SAMPLE_TARIFFS: OcpiTariff[] = [
  {
    id: "TAR-TOD-01",
    name: "DC Fast ToD Tariff",
    currency: "INR",
    base_rate_per_kwh: 16,
    peak_rate_per_kwh: 22,
    peak_start_hour: 18,
    peak_end_hour: 22,
    gst_percent: 18,
  },
];
