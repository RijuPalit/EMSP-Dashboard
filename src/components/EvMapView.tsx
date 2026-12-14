import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  Button,
  Card,
  Chip,
  SearchField,
} from "@heroui/react";
import {
  Crosshair,
  MapPin,
  Navigation,
  RefreshCw,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import type { MergedSession } from "../hooks/useEmspData";
import type { OcpiEvse, OcpiLocation, OcpiTariff, OcpiToken } from "../types/ocpi";
import {
  getDistanceKm,
  getLocationCoords,
  getShortConnectorLabel,
  getStationAvailability,
  isDcEvse,
} from "../utils/evHelpers";
import { StationDetailPanel } from "./StationDetailPanel";

interface EvMapViewProps {
  locations: OcpiLocation[];
  selectedLocation: OcpiLocation | null;
  onSelectLocation: (loc: OcpiLocation | null) => void;
  onRefresh: () => void;
  isDark: boolean;
  isPreviewMode: boolean;
  onTogglePreviewMode: () => void;
  hasLiveLocations: boolean;
  tariffs: OcpiTariff[];
  tokens: OcpiToken[];
  selectedTokenUid: string;
  onSelectTokenUid: (uid: string) => void;
  activeSessions: MergedSession[];
  onSessionChanged: () => void;
  onSimulateStart?: (loc: OcpiLocation, evse: OcpiEvse, connectorId: string) => void;
  onSimulateStop?: (sessionId: string) => void;
}

const DEFAULT_CENTER: [number, number] = [22.5726, 88.3639]; // Kolkata

export function EvMapView({
  locations,
  selectedLocation,
  onSelectLocation,
  onRefresh,
  isDark,
  isPreviewMode,
  onTogglePreviewMode,
  hasLiveLocations,
  tariffs,
  tokens,
  selectedTokenUid,
  onSelectTokenUid,
  activeSessions,
  onSessionChanged,
  onSimulateStart,
  onSimulateStop,
}: EvMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "available" | "dc">("all");
  const [locating, setLocating] = useState(false);
  const [userCoords, setUserCoords] = useState<[number, number] | null>(null);

  const filteredLocations = useMemo(() => {
    const list = locations.filter((loc) => {
      const q = searchQuery.trim().toLowerCase();
      if (q) {
        const hay = `${loc.name} ${loc.address} ${loc.city ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const avail = getStationAvailability(loc);
      if (filterMode === "available" && avail.availableEvses === 0) return false;
      if (filterMode === "dc" && !(loc.evses ?? []).some(isDcEvse)) return false;
      return true;
    });

    if (userCoords) {
      return [...list].sort((a, b) => {
        const ca = getLocationCoords(a);
        const cb = getLocationCoords(b);
        if (!ca) return 1;
        if (!cb) return -1;
        return getDistanceKm(userCoords, ca) - getDistanceKm(userCoords, cb);
      });
    }
    return list;
  }, [locations, searchQuery, filterMode, userCoords]);

  const totalFree = useMemo(
    () =>
      filteredLocations.reduce(
        (acc, loc) => acc + getStationAvailability(loc).availableEvses,
        0
      ),
    [filteredLocations]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 12,
      zoomControl: false,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);
    const markersLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Update OpenStreetMap tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const tileUrl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

    const layer = L.tileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    });
    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [isDark]);

  // Update station markers whenever filteredLocations or selectedLocation changes
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds: [number, number][] = [];

    for (const loc of filteredLocations) {
      const avail = getStationAvailability(loc);
      const isSelected = loc.id === selectedLocation?.id;

      // Collect unique valid coordinates from EVSEs first, or fall back to location coordinates
      const coordPoints: Array<{ coords: [number, number]; label: string }> = [];
      const seenKeys = new Set<string>();

      for (const evse of loc.evses ?? []) {
        const lat = Number(evse.coordinates?.latitude);
        const lng = Number(evse.coordinates?.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
          const key = `${lat.toFixed(6)},${lng.toFixed(6)}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            coordPoints.push({
              coords: [lat, lng],
              label: `${loc.name} (${evse.evse_id || evse.uid})`,
            });
          }
        }
      }

      if (coordPoints.length === 0) {
        const fallback = getLocationCoords(loc);
        if (fallback) {
          coordPoints.push({ coords: fallback, label: loc.name });
        }
      }

      for (const pt of coordPoints) {
        const { coords, label } = pt;
        bounds.push(coords);

        const bgColor =
          avail.status === "AVAILABLE"
            ? "#17c964"
            : avail.status === "CHARGING"
              ? "#006fee"
              : "#71717a";

        const ringStyle = isSelected
          ? "box-shadow: 0 0 0 4px rgba(0,111,238,0.4), 0 10px 24px rgba(0,0,0,0.32); transform: scale(1.14);"
          : "box-shadow: 0 4px 12px rgba(0,0,0,0.25);";

        const iconHtml = `
          <div style="
            display:flex;
            align-items:center;
            gap:5px;
            padding:5px 10px;
            border-radius:9999px;
            background:${bgColor};
            color:#ffffff;
            font-weight:700;
            font-size:12px;
            border:2px solid #ffffff;
            white-space:nowrap;
            transition:transform 0.15s ease;
            ${ringStyle}
          ">
            <span>⚡</span>
            <span>${avail.availableEvses}/${avail.totalEvses}</span>
          </div>
        `;

        const icon = L.divIcon({
          html: iconHtml,
          className: "emsp-ev-marker",
          iconSize: [68, 32],
          iconAnchor: [34, 16],
        });

        const marker = L.marker(coords, { icon });
        marker.bindTooltip(
          `<strong>${label}</strong><br/>${avail.availableEvses}/${avail.totalEvses} free • Up to ${avail.maxPowerKw || 22} kW`,
          { direction: "top", offset: [0, -14] }
        );
        marker.on("click", () => {
          onSelectLocation(loc);
          map.flyTo(coords, Math.max(map.getZoom(), 14), { duration: 0.45 });
        });
        marker.addTo(layer);
      }
    }

    if (bounds.length > 0 && !selectedLocation) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14 });
    }
  }, [filteredLocations, selectedLocation, onSelectLocation]);

  const handleLocateMe = () => {
    if (!navigator.geolocation || !mapRef.current) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [
          pos.coords.latitude,
          pos.coords.longitude,
        ];
        setUserCoords(coords);
        const map = mapRef.current;
        if (map) {
          if (userMarkerRef.current) {
            userMarkerRef.current.setLatLng(coords);
          } else {
            userMarkerRef.current = L.circleMarker(coords, {
              radius: 8,
              color: "#ffffff",
              weight: 3,
              fillColor: "#006fee",
              fillOpacity: 1,
            }).addTo(map);
          }
          map.flyTo(coords, 14, { duration: 0.6 });
        }
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const handleCardSelect = (loc: OcpiLocation) => {
    onSelectLocation(loc);
    const coords = getLocationCoords(loc);
    if (coords && mapRef.current) {
      mapRef.current.flyTo(coords, 15, { duration: 0.45 });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-14.5rem)] min-h-[560px]">
      {/* Left Sidebar: Search, Quick Filter Chips & Station List */}
      <div className="lg:col-span-4 flex flex-col gap-3 h-full overflow-hidden">
        <Card className="p-3.5 shrink-0 border border-border">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <SearchField
                value={searchQuery}
                onChange={setSearchQuery}
                aria-label="Search charging stations"
                className="flex-1"
              >
                <SearchField.Group>
                  <SearchField.SearchIcon />
                  <SearchField.Input placeholder="Search station, street, or city..." />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>

              <Button
                size="sm"
                variant="outline"
                isIconOnly
                aria-label="Refresh stations"
                onPress={onRefresh}
              >
                <RefreshCw className="w-4 h-4" />
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <SlidersHorizontal className="w-3.5 h-3.5 text-muted mr-0.5" />
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "available", label: "Available" },
                    { id: "dc", label: "DC Fast" },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.id}
                    size="sm"
                    variant={filterMode === item.id ? "primary" : "tertiary"}
                    onPress={() => setFilterMode(item.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {item.label}
                  </Button>
                ))}
              </div>

              <span className="text-[11px] text-muted tabular-nums shrink-0">
                {filteredLocations.length} sites
              </span>
            </div>
          </div>
        </Card>

        {/* Station List */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {filteredLocations.length === 0 ? (
            <Card className="p-6 text-center border border-border">
              <Card.Content className="flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-surface-secondary flex items-center justify-center text-muted">
                  <MapPin className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    {hasLiveLocations
                      ? "No stations match your filters"
                      : "No stations published by CSMS yet"}
                  </p>
                  <p className="text-xs text-muted max-w-xs mx-auto">
                    {hasLiveLocations
                      ? "Try clearing your search or switching to All."
                      : "Your CSMS backend returned 0 OCPI locations. Connect an OCPP charger or preview sample stations to test the driver flow."}
                  </p>
                </div>
                {!hasLiveLocations && (
                  <Button
                    size="sm"
                    variant={isPreviewMode ? "secondary" : "primary"}
                    onPress={onTogglePreviewMode}
                  >
                    {isPreviewMode ? "Exit Sample Preview" : "Preview Sample Grid"}
                  </Button>
                )}
              </Card.Content>
            </Card>
          ) : (
            filteredLocations.map((loc) => {
              const avail = getStationAvailability(loc);
              const isSelected = loc.id === selectedLocation?.id;
              const coords = getLocationCoords(loc);
              const distKm =
                userCoords && coords ? getDistanceKm(userCoords, coords) : null;
              const connectorLabels = Array.from(
                new Set(
                  (loc.evses ?? []).flatMap((e) =>
                    (e.connectors ?? []).map((c) =>
                      getShortConnectorLabel(c.standard)
                    )
                  )
                )
              ).slice(0, 3);

              return (
                <Card
                  key={loc.id}
                  onClick={() => handleCardSelect(loc)}
                  className={`cursor-pointer transition-all p-3.5 border ${
                    isSelected
                      ? "border-accent bg-accent-soft/20 shadow-sm"
                      : "border-border hover:border-accent/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm text-foreground truncate">
                        {loc.name}
                      </h3>
                      <p className="text-xs text-muted truncate mt-0.5">
                        {loc.address}
                        {loc.city ? `, ${loc.city}` : ""}
                      </p>
                    </div>
                    <Chip
                      size="sm"
                      variant="soft"
                      color={
                        avail.status === "AVAILABLE"
                          ? "success"
                          : avail.status === "CHARGING"
                            ? "accent"
                            : "default"
                      }
                    >
                      {avail.availableEvses}/{avail.totalEvses} Free
                    </Chip>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                    {connectorLabels.map((label) => (
                      <Chip key={label} size="sm" variant="secondary">
                        {label}
                      </Chip>
                    ))}
                    {distKm != null && (
                      <span className="text-[11px] text-muted ml-auto tabular-nums">
                        {distKm.toFixed(1)} km away
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between mt-3 pt-2 border-t border-separator text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-foreground tabular-nums">
                      <Zap className="w-3.5 h-3.5 text-accent" />
                      {avail.maxPowerKw > 0 ? `Up to ${avail.maxPowerKw} kW` : "AC/DC"}
                    </span>
                    <span className="inline-flex items-center gap-1 text-accent font-medium">
                      <Navigation className="w-3 h-3" />
                      {isSelected ? "Viewing" : "Charge Here"}
                    </span>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {/* Right Map Container + Slide-Over Station Drawer */}
      <div className="lg:col-span-8 relative rounded-2xl overflow-hidden border border-border bg-surface-secondary min-h-[420px] h-full shadow-surface">
        <div ref={mapContainerRef} className="w-full h-full" />

        {/* Top-Left Floating Availability Pill */}
        <div className="absolute top-3 left-3 z-10 bg-overlay/90 backdrop-blur-md border border-border rounded-xl px-3 py-1.5 shadow-overlay flex items-center gap-2 text-xs">
          <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
          <span className="font-semibold tabular-nums">{totalFree}</span>
          <span className="text-muted">connectors free nearby</span>
        </div>

        {/* Top-Right Floating Map Controls */}
        <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
          {isPreviewMode && (
            <Chip color="warning" variant="primary" size="sm">
              Sample Grid Preview
            </Chip>
          )}
          <Button
            size="sm"
            variant="secondary"
            onPress={handleLocateMe}
            isDisabled={locating}
            className="shadow-overlay"
          >
            <Crosshair className="w-4 h-4" />
            {locating ? "Locating..." : "Locate Me"}
          </Button>
        </div>

        {/* Bottom-Left Map Legend */}
        <div className="absolute bottom-3 left-3 z-10 bg-overlay/90 backdrop-blur-md border border-border rounded-xl px-3 py-2 flex items-center gap-3 text-xs shadow-overlay">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-success" />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-accent" />
            Charging
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-muted" />
            Offline
          </span>
        </div>

        {/* Slide-Over Station Detail Drawer inside Map */}
        {selectedLocation && (
          <div className="absolute inset-y-3 right-3 z-20 w-[calc(100%-1.5rem)] sm:w-[410px] max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl shadow-overlay">
            <StationDetailPanel
              location={selectedLocation}
              onClose={() => onSelectLocation(null)}
              tariffs={tariffs}
              tokens={tokens}
              selectedTokenUid={selectedTokenUid}
              onSelectTokenUid={onSelectTokenUid}
              activeSessions={activeSessions}
              onSessionChanged={onSessionChanged}
              isPreviewMode={isPreviewMode}
              onSimulateStart={onSimulateStart}
              onSimulateStop={onSimulateStop}
            />
          </div>
        )}
      </div>
    </div>
  );
}
