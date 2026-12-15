import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import {
  Crosshair,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
  Zap,
} from "lucide-react";
import CountUp from "@/components/CountUp";
import ShinyText from "@/components/ShinyText";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { MergedSession } from "../hooks/useEmspData";
import type {
  CsmsCharger,
  OcpiEvse,
  OcpiLocation,
  OcpiTariff,
  OcpiToken,
} from "../types/ocpi";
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
  chargers?: CsmsCharger[];
  vehicleCapacityKwh?: number | null;
  onSimulateStart?: (
    loc: OcpiLocation,
    evse: OcpiEvse,
    connectorId: string
  ) => void;
  onSimulateStop?: (sessionId: string) => void;
}

const DEFAULT_CENTER: [number, number] = [22.5726, 88.3639]; // Kolkata

function getStatusBadgeClasses(status: "AVAILABLE" | "CHARGING" | "OFFLINE") {
  if (status === "AVAILABLE") {
    return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25";
  }
  if (status === "CHARGING") {
    return "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/25";
  }
  return "bg-muted text-muted-foreground border-border";
}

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
  chargers,
  vehicleCapacityKwh,
  onSimulateStart,
  onSimulateStop,
}: EvMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const lastBoundsKeyRef = useRef<string>("");

  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "available" | "dc">(
    "all"
  );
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

  const mappedCount = useMemo(
    () => filteredLocations.filter((loc) => getLocationCoords(loc) !== null).length,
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
      const coordPoints: Array<{ coords: [number, number]; label: string }> =
        [];
      const seenKeys = new Set<string>();

      for (const evse of loc.evses ?? []) {
        const lat = Number(evse.coordinates?.latitude);
        const lng = Number(evse.coordinates?.longitude);
        if (
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          (lat !== 0 || lng !== 0)
        ) {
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
            ? "#10b981"
            : avail.status === "CHARGING"
              ? "#0ea5e9"
              : "#71717a";

        const ringStyle = isSelected
          ? "box-shadow: 0 0 0 4px rgba(14,165,233,0.4), 0 10px 24px rgba(0,0,0,0.32); transform: scale(1.14);"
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

    const boundsKey = bounds
      .map(([lat, lng]) => `${lat.toFixed(6)},${lng.toFixed(6)}`)
      .sort()
      .join("|");

    if (bounds.length === 0) {
      lastBoundsKeyRef.current = "";
    } else if (!selectedLocation && boundsKey !== lastBoundsKeyRef.current) {
      lastBoundsKeyRef.current = boundsKey;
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
              fillColor: "#0ea5e9",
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
        <Card className="p-3.5 gap-0 shrink-0">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search station, street, or city..."
                  aria-label="Search charging stations"
                  className="pl-9 pr-8 h-9"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="icon-sm"
                    variant="outline"
                    aria-label="Refresh stations"
                    onClick={onRefresh}
                  >
                    <RefreshCw className="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Refresh stations</TooltipContent>
              </Tooltip>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <SlidersHorizontal className="size-3.5 text-muted-foreground mr-0.5" />
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "available", label: "Available" },
                    { id: "dc", label: "DC Fast" },
                  ] as const
                ).map((item) => (
                  <Button
                    key={item.id}
                    size="xs"
                    variant={filterMode === item.id ? "default" : "secondary"}
                    onClick={() => setFilterMode(item.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {item.label}
                  </Button>
                ))}
              </div>

              <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                <CountUp to={filteredLocations.length} duration={0.6} trigger="load" />{" "}
                sites
                {mappedCount < filteredLocations.length
                  ? ` (${mappedCount} mapped)`
                  : ""}
              </span>
            </div>
          </div>
        </Card>

        {/* Station List */}
        <ScrollArea className="flex-1 min-h-0 pr-1">
          <div className="space-y-2.5 pb-2">
            {filteredLocations.length === 0 ? (
              <Card className="p-6 text-center gap-0">
                <CardContent className="flex flex-col items-center gap-3 p-0">
                  <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
                    <MapPin className="size-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">
                      {hasLiveLocations
                        ? "No stations match your filters"
                        : "No stations published by CSMS yet"}
                    </p>
                    <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                      {hasLiveLocations
                        ? "Try clearing your search or switching to All."
                        : "Your CSMS backend returned 0 OCPI locations. Connect an OCPP charger or preview sample stations to test the driver flow."}
                    </p>
                  </div>
                  {!hasLiveLocations && (
                    <Button
                      size="sm"
                      variant={isPreviewMode ? "secondary" : "default"}
                      onClick={onTogglePreviewMode}
                    >
                      {isPreviewMode
                        ? "Exit Sample Preview"
                        : "Preview Sample Grid"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            ) : (
              filteredLocations.map((loc) => {
                const avail = getStationAvailability(loc);
                const isSelected = loc.id === selectedLocation?.id;
                const coords = getLocationCoords(loc);
                const distKm =
                  userCoords && coords
                    ? getDistanceKm(userCoords, coords)
                    : null;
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
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleCardSelect(loc);
                      }
                    }}
                    className={cn(
                      "cursor-pointer transition-all p-3.5 gap-0 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "border-primary bg-primary/5 ring-1 ring-primary/30 shadow-sm"
                        : "border-border hover:border-primary/40"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-sm text-foreground truncate">
                          {loc.name}
                        </h3>
                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                          {loc.address}
                          {loc.city ? `, ${loc.city}` : ""}
                        </p>
                        {loc.operator?.name && (
                          <p className="text-[11px] text-muted-foreground/80 truncate mt-0.5">
                            {loc.operator.name}
                          </p>
                        )}
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          "shrink-0 tabular-nums",
                          avail.totalEvses === 0
                            ? "bg-muted text-muted-foreground border-border"
                            : getStatusBadgeClasses(avail.status)
                        )}
                      >
                        {avail.totalEvses === 0
                          ? "No EVSEs"
                          : `${avail.availableEvses}/${avail.totalEvses} Free`}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                      {coords ? (
                        <Badge
                          variant="outline"
                          className="text-[11px] font-mono tabular-nums text-muted-foreground gap-1"
                        >
                          <MapPin className="size-3 text-emerald-500" />
                          {coords[0].toFixed(6)}, {coords[1].toFixed(6)}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[11px] text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10"
                        >
                          No GPS pin (0, 0)
                        </Badge>
                      )}
                      {connectorLabels.map((label) => (
                        <Badge
                          key={label}
                          variant="secondary"
                          className="text-[11px] font-medium"
                        >
                          {label}
                        </Badge>
                      ))}
                      {distKm != null && (
                        <span className="text-[11px] text-muted-foreground ml-auto tabular-nums">
                          {distKm.toFixed(1)} km away
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-border text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-foreground tabular-nums">
                        <Zap className="size-3.5 text-emerald-500" />
                        {avail.totalEvses === 0
                          ? "No chargers"
                          : avail.maxPowerKw > 0
                            ? `Up to ${avail.maxPowerKw} kW`
                            : "AC/DC"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-primary font-medium">
                        <Navigation className="size-3" />
                        {isSelected
                          ? "Viewing"
                          : avail.totalEvses === 0
                            ? "View Details"
                            : "Charge Here"}
                      </span>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Right Map Container + Slide-Over Station Drawer */}
      <div className="lg:col-span-8 relative rounded-2xl overflow-hidden border border-border bg-muted/40 min-h-[420px] h-full shadow-sm">
        <div ref={mapContainerRef} className="w-full h-full" />

        {/* Top-Left Floating Availability Pill */}
        <div className="absolute top-3 left-3 z-10 bg-popover/90 backdrop-blur-md border border-border rounded-xl px-3 py-1.5 shadow-lg flex items-center gap-2 text-xs">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <CountUp
            to={totalFree}
            duration={0.8}
            trigger="load"
            className="font-semibold text-foreground"
          />
          <span className="text-muted-foreground">connectors free nearby</span>
        </div>

        {/* Top-Right Floating Map Controls */}
        <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
          {isPreviewMode && (
            <Badge className="bg-amber-500/90 text-white border-amber-400/50 shadow-md px-2.5 py-1">
              <ShinyText
                text="Sample Grid Preview"
                color="#ffffff"
                shineColor="#fef08a"
                speed={2.5}
              />
            </Badge>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={handleLocateMe}
            disabled={locating}
            className="shadow-lg bg-popover/90 backdrop-blur-md hover:bg-popover border border-border"
          >
            <Crosshair className="size-4" />
            {locating ? "Locating..." : "Locate Me"}
          </Button>
        </div>

        {/* Bottom-Left Map Legend */}
        <div className="absolute bottom-3 left-3 z-10 bg-popover/90 backdrop-blur-md border border-border rounded-xl px-3 py-2 flex items-center gap-3 text-xs shadow-lg text-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
            Charging
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-zinc-500" />
            Offline
          </span>
        </div>

        {/* Slide-Over Station Detail Drawer inside Map */}
        {selectedLocation && (
          <div className="absolute inset-y-3 right-3 z-20 w-[calc(100%-1.5rem)] sm:w-[410px] max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl shadow-xl">
            <StationDetailPanel
              location={selectedLocation}
              onClose={() => onSelectLocation(null)}
              isDark={isDark}
              tariffs={tariffs}
              tokens={tokens}
              selectedTokenUid={selectedTokenUid}
              onSelectTokenUid={onSelectTokenUid}
              activeSessions={activeSessions}
              onSessionChanged={onSessionChanged}
              chargers={chargers}
              vehicleCapacityKwh={vehicleCapacityKwh}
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
