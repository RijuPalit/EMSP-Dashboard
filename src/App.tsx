import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  BatteryCharging,
  CreditCard,
  History,
  IndianRupee,
  MapPin,
  Moon,
  Receipt,
  RefreshCw,
  Sun,
  Wallet,
  Zap,
} from "lucide-react";
import BlurText from "@/components/BlurText";
import CountUp from "@/components/CountUp";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DEFAULT_TOKEN_UID } from "./api/client";
import { EvMapView } from "./components/EvMapView";
import { LiveSessionBar } from "./components/LiveSessionBar";
import { SessionsView } from "./components/SessionsView";
import { TariffsAndApiView } from "./components/TariffsAndApiView";
import { WalletTokensView } from "./components/WalletTokensView";
import { SAMPLE_LOCATIONS, SAMPLE_TARIFFS } from "./data/sampleGrid";
import { useEmspData, type MergedSession } from "./hooks/useEmspData";
import type { OcpiEvse, OcpiLocation } from "./types/ocpi";
import {
  getStationAvailability,
  getStoredVehicleCapacityKwh,
  getTariffRateLabel,
  setStoredVehicleCapacityKwh,
} from "./utils/evHelpers";

export function App() {
  const {
    health,
    chargers,
    effectiveLocations,
    mergedSessions,
    activeSessions,
    cdrs,
    tariffs,
    tokens,
    users,
    error,
    sseConnected,
    pollIntervalMs,
    setPollIntervalMs,
    refresh,
    pollMeterValues,
  } = useEmspData();

  const [activeTab, setActiveTab] = useState<string>("map");
  const [selectedLocation, setSelectedLocation] = useState<OcpiLocation | null>(
    null
  );
  const [selectedTokenUid, setSelectedTokenUid] =
    useState<string>(DEFAULT_TOKEN_UID);
  const [isDark, setIsDark] = useState<boolean>(false);

  // Sample Grid Preview state (only used when CSMS DB has 0 locations and user opts in)
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(false);
  const [simSessions, setSimSessions] = useState<MergedSession[]>([]);
  const [vehicleCapacityKwh, setVehicleCapacityKwh] = useState<number | null>(
    () => getStoredVehicleCapacityKwh()
  );

  const handleUpdateVehicleCapacity = (kwh: number | null) => {
    const valid = kwh != null && Number.isFinite(kwh) && kwh > 0 ? kwh : null;
    setStoredVehicleCapacityKwh(valid);
    setVehicleCapacityKwh(valid);
  };

  useEffect(() => {
    if (tokens.length > 0 && !tokens.some((t) => t.uid === selectedTokenUid)) {
      setSelectedTokenUid(tokens[0].uid);
    }
  }, [tokens, selectedTokenUid]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.remove("light");
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
      root.classList.add("light");
    }
  }, [isDark]);

  // Simulate metervalue polling in preview mode
  useEffect(() => {
    if (!isPreviewMode || simSessions.length === 0) return;
    const id = window.setInterval(() => {
      setSimSessions((prev) =>
        prev.map((s) => {
          if (s.status !== "ACTIVE") return s;
          const deltaKwh = (s.powerKw ?? 45) * (pollIntervalMs / 3600000);
          const nextKwh = s.kwh + deltaKwh;
          return {
            ...s,
            kwh: nextKwh,
            meterValueWh: Math.round(nextKwh * 1000),
            totalCost: nextKwh * 16,
          };
        })
      );
    }, pollIntervalMs);
    return () => window.clearInterval(id);
  }, [isPreviewMode, simSessions.length, pollIntervalMs]);

  const displayedLocations = useMemo(() => {
    if (effectiveLocations.length > 0) return effectiveLocations;
    return isPreviewMode ? SAMPLE_LOCATIONS : [];
  }, [effectiveLocations, isPreviewMode]);

  const syncedSelectedLocation = useMemo(() => {
    if (!selectedLocation) return null;
    return (
      displayedLocations.find((l) => l.id === selectedLocation.id) ??
      selectedLocation
    );
  }, [displayedLocations, selectedLocation]);

  const displayedTariffs = useMemo(() => {
    if (tariffs.length > 0) return tariffs;
    return isPreviewMode ? SAMPLE_TARIFFS : [];
  }, [tariffs, isPreviewMode]);

  const displayedActiveSessions = useMemo(() => {
    if (!isPreviewMode) return activeSessions;
    return [
      ...activeSessions,
      ...simSessions.filter((s) => s.status === "ACTIVE"),
    ];
  }, [activeSessions, isPreviewMode, simSessions]);

  const displayedAllSessions = useMemo(() => {
    if (!isPreviewMode) return mergedSessions;
    return [...simSessions, ...mergedSessions];
  }, [mergedSessions, isPreviewMode, simSessions]);

  const gridStats = useMemo(() => {
    let available = 0;
    let total = 0;
    for (const loc of displayedLocations) {
      const a = getStationAvailability(loc);
      available += a.availableEvses;
      total += a.totalEvses;
    }
    return { available, total };
  }, [displayedLocations]);

  const activeDriver = useMemo(
    () => users.find((u) => u.id_tag === selectedTokenUid) ?? users[0] ?? null,
    [users, selectedTokenUid]
  );

  const handleSimulateStart = (
    loc: OcpiLocation,
    evse: OcpiEvse,
    connectorId: string
  ) => {
    const conn = evse.connectors.find((c) => c.id === connectorId);
    const powerKw = conn?.max_electric_power
      ? Math.round(conn.max_electric_power / 1000)
      : 22;
    const newSim: MergedSession = {
      id: `SIM-${Date.now().toString().slice(-4)}`,
      chargePointId: evse.uid,
      stationName: loc.name,
      locationId: loc.id,
      evseUid: evse.uid,
      connectorId,
      idTag: selectedTokenUid || DEFAULT_TOKEN_UID,
      status: "ACTIVE",
      startTime: new Date().toISOString(),
      kwh: 0.05,
      powerKw,
      meterValueWh: 50,
      totalCost: 0.8,
      currency: "INR",
      source: "ocpi",
    };
    setSimSessions((prev) => [newSim, ...prev]);
  };

  const handleSimulateStop = (sessionId: string) => {
    setSimSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? { ...s, status: "COMPLETED", endTime: new Date().toISOString() }
          : s
      )
    );
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shadow-xs">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <BlurText
                text="BharatGrid"
                trigger="load"
                animateBy="words"
                delay={60}
                stepDuration={0.25}
                blur={6}
                distance={12}
                className="text-base font-bold leading-tight tracking-tight text-foreground"
              />
              <p className="text-[11px] text-muted-foreground">
                OCPI 2.2.1 Driver Charging App
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveTab("wallet")}
              className="hidden sm:inline-flex gap-1.5"
            >
              <CreditCard className="w-3.5 h-3.5 text-primary" />
              <span className="font-mono text-xs">{selectedTokenUid}</span>
            </Button>

            <Badge
              variant="outline"
              className={
                health?.status === "ok"
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                  : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25"
              }
            >
              <Activity className="w-3 h-3" />
              {health?.status === "ok"
                ? `${health.connectedChargers} Chargers Online`
                : "CSMS Connecting"}
            </Badge>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Refresh CSMS data"
                  onClick={() => refresh(true)}
                >
                  <RefreshCw className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Refresh CSMS data</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Toggle dark mode"
                  onClick={() => setIsDark((d) => !d)}
                >
                  {isDark ? (
                    <Sun className="w-4 h-4" />
                  ) : (
                    <Moon className="w-4 h-4" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {isDark ? "Switch to light mode" : "Switch to dark mode"}
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Driver Quick KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="py-3 gap-0">
            <CardContent className="px-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-muted-foreground">
                  Available EVSEs
                </div>
                <div className="text-lg font-bold tabular-nums mt-0.5">
                  <CountUp
                    to={gridStats.available}
                    duration={0.8}
                    trigger="load"
                  />{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    / {gridStats.total}
                  </span>
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <BatteryCharging className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>

          <Card className="py-3 gap-0">
            <CardContent className="px-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-muted-foreground">
                  Active Sessions
                </div>
                <div className="text-lg font-bold tabular-nums mt-0.5">
                  <CountUp
                    to={displayedActiveSessions.length}
                    duration={0.6}
                    trigger="load"
                  />
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>

          <Card className="py-3 gap-0">
            <CardContent className="px-3.5 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-muted-foreground">
                  Wallet Balance
                </div>
                <div className="text-lg font-bold tabular-nums mt-0.5">
                  INR{" "}
                  <CountUp
                    to={Math.round(Number(activeDriver?.wallet_balance ?? 0))}
                    duration={0.8}
                    separator=","
                    trigger="load"
                  />
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-muted text-foreground flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>

          <Card className="py-3 gap-0">
            <CardContent className="px-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-muted-foreground">
                  Current Tariff
                </div>
                <div className="text-sm font-bold tabular-nums mt-1 truncate">
                  {getTariffRateLabel(displayedTariffs[0])}
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-muted text-foreground flex items-center justify-center shrink-0">
                <IndianRupee className="w-4 h-4" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Persistent Live Charging & MeterValue Polling Banner */}
        <LiveSessionBar
          activeSessions={displayedActiveSessions}
          pollIntervalMs={pollIntervalMs}
          onChangePollInterval={setPollIntervalMs}
          sseConnected={sseConnected}
          onSessionStopped={() => refresh(true)}
          onForcePoll={pollMeterValues}
          isPreviewMode={isPreviewMode}
          onSimulateStop={handleSimulateStop}
          isDark={isDark}
          vehicleCapacityKwh={vehicleCapacityKwh}
          onUpdateVehicleCapacity={handleUpdateVehicleCapacity}
        />

        {/* Primary Driver Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList
            aria-label="eMSP Driver Navigation"
            className="w-full grid grid-cols-2 sm:grid-cols-4 group-data-[orientation=horizontal]/tabs:h-auto p-1 gap-1"
          >
            <TabsTrigger value="map" className="py-2 px-3">
              <MapPin className="w-4 h-4" />
              Charge Map
            </TabsTrigger>
            <TabsTrigger value="sessions" className="py-2 px-3">
              <History className="w-4 h-4" />
              Sessions &amp; CDRs
              {displayedActiveSessions.length > 0 && (
                <Badge
                  variant="default"
                  className="ml-1 h-4.5 px-1.5 text-[10px]"
                >
                  {displayedActiveSessions.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="wallet" className="py-2 px-3">
              <CreditCard className="w-4 h-4" />
              Tokens &amp; Wallet
            </TabsTrigger>
            <TabsTrigger value="tariffs" className="py-2 px-3">
              <Receipt className="w-4 h-4" />
              Tariffs &amp; API
            </TabsTrigger>
          </TabsList>

          <TabsContent value="map" className="pt-2">
            <EvMapView
              locations={displayedLocations}
              selectedLocation={syncedSelectedLocation}
              onSelectLocation={setSelectedLocation}
              onRefresh={() => refresh(false)}
              isDark={isDark}
              isPreviewMode={isPreviewMode}
              onTogglePreviewMode={() => {
                setIsPreviewMode((p) => !p);
                setSelectedLocation(null);
              }}
              hasLiveLocations={effectiveLocations.length > 0}
              tariffs={displayedTariffs}
              tokens={tokens}
              selectedTokenUid={selectedTokenUid}
              onSelectTokenUid={setSelectedTokenUid}
              activeSessions={displayedActiveSessions}
              onSessionChanged={() => refresh(true)}
              onSimulateStart={handleSimulateStart}
              onSimulateStop={handleSimulateStop}
              vehicleCapacityKwh={vehicleCapacityKwh}
              chargers={chargers}
            />
          </TabsContent>

          <TabsContent value="sessions" className="pt-2">
            <SessionsView
              sessions={displayedAllSessions}
              cdrs={cdrs}
              onRefresh={() => refresh(true)}
            />
          </TabsContent>

          <TabsContent value="wallet" className="pt-2">
            <WalletTokensView
              tokens={tokens}
              users={users}
              selectedTokenUid={selectedTokenUid}
              onSelectTokenUid={setSelectedTokenUid}
              onRefresh={() => refresh(true)}
              vehicleCapacityKwh={vehicleCapacityKwh}
              onUpdateVehicleCapacity={handleUpdateVehicleCapacity}
            />
          </TabsContent>

          <TabsContent value="tariffs" className="pt-2">
            <TariffsAndApiView
              tariffs={displayedTariffs}
              health={health}
              sseConnected={sseConnected}
              onRefresh={() => refresh(false)}
            />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

export default App;
