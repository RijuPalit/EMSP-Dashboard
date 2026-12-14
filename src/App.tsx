import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Chip, Tabs } from "@heroui/react";
import {
  Activity,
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
import { DEFAULT_TOKEN_UID } from "./api/client";
import { EvMapView } from "./components/EvMapView";
import { LiveSessionBar } from "./components/LiveSessionBar";
import { SessionsView } from "./components/SessionsView";
import { TariffsAndApiView } from "./components/TariffsAndApiView";
import { WalletTokensView } from "./components/WalletTokensView";
import { SAMPLE_LOCATIONS, SAMPLE_TARIFFS } from "./data/sampleGrid";
import { useEmspData, type MergedSession } from "./hooks/useEmspData";
import type { OcpiEvse, OcpiLocation } from "./types/ocpi";
import { getStationAvailability, getTariffRateLabel } from "./utils/evHelpers";

export function App() {
  const {
    health,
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
      <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent text-accent-foreground flex items-center justify-center shadow-sm">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight tracking-tight">
                VoltGrid eMSP
              </h1>
              <p className="text-[11px] text-muted">
                OCPI 2.2.1 Driver Charging App
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onPress={() => setActiveTab("wallet")}
              className="hidden sm:inline-flex"
            >
              <CreditCard className="w-3.5 h-3.5 text-accent" />
              <span className="font-mono text-xs">{selectedTokenUid}</span>
            </Button>

            <Chip
              size="sm"
              variant="soft"
              color={health?.status === "ok" ? "success" : "warning"}
            >
              <Activity className="w-3 h-3 mr-1" />
              {health?.status === "ok"
                ? `${health.connectedChargers} Chargers Online`
                : "CSMS Connecting"}
            </Chip>

            <Button
              size="sm"
              variant="ghost"
              isIconOnly
              aria-label="Refresh CSMS data"
              onPress={() => refresh(true)}
            >
              <RefreshCw className="w-4 h-4" />
            </Button>

            <Button
              size="sm"
              variant="ghost"
              isIconOnly
              aria-label="Toggle dark mode"
              onPress={() => setIsDark((d) => !d)}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {error && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{error}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        {/* Driver Quick KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-3 border border-border">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] text-muted">Available EVSEs</div>
                <div className="text-lg font-bold tabular-nums mt-0.5">
                  {gridStats.available}{" "}
                  <span className="text-xs font-normal text-muted">
                    / {gridStats.total}
                  </span>
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-success-soft text-success-soft-foreground flex items-center justify-center">
                <BatteryCharging className="w-4 h-4" />
              </div>
            </div>
          </Card>

          <Card className="p-3 border border-border">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] text-muted">Active Sessions</div>
                <div className="text-lg font-bold tabular-nums mt-0.5">
                  {displayedActiveSessions.length}
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-accent-soft text-accent-soft-foreground flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </div>
            </div>
          </Card>

          <Card className="p-3 border border-border">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] text-muted">Wallet Balance</div>
                <div className="text-lg font-bold tabular-nums mt-0.5">
                  INR {Number(activeDriver?.wallet_balance ?? 0).toFixed(0)}
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-surface-secondary text-foreground flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
          </Card>

          <Card className="p-3 border border-border">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] text-muted">Current Tariff</div>
                <div className="text-sm font-bold tabular-nums mt-1 truncate">
                  {getTariffRateLabel(displayedTariffs[0])}
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-surface-secondary text-foreground flex items-center justify-center">
                <IndianRupee className="w-4 h-4" />
              </div>
            </div>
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
        />

        {/* Primary Driver Tabs */}
        <Tabs
          selectedKey={activeTab}
          onSelectionChange={(key) => setActiveTab(String(key))}
        >
          <Tabs.ListContainer>
            <Tabs.List aria-label="eMSP Driver Navigation">
              <Tabs.Tab id="map">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4" />
                  Charge Map
                </span>
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="sessions">
                <span className="inline-flex items-center gap-1.5">
                  <History className="w-4 h-4" />
                  Sessions &amp; CDRs
                  {displayedActiveSessions.length > 0 && (
                    <Chip size="sm" color="accent" variant="primary">
                      {displayedActiveSessions.length}
                    </Chip>
                  )}
                </span>
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="wallet">
                <span className="inline-flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4" />
                  Tokens &amp; Wallet
                </span>
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="tariffs">
                <span className="inline-flex items-center gap-1.5">
                  <Receipt className="w-4 h-4" />
                  Tariffs &amp; API
                </span>
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>

          <Tabs.Panel id="map" className="pt-3">
            <EvMapView
              locations={displayedLocations}
              selectedLocation={selectedLocation}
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
            />
          </Tabs.Panel>

          <Tabs.Panel id="sessions" className="pt-3">
            <SessionsView
              sessions={displayedAllSessions}
              cdrs={cdrs}
              onRefresh={() => refresh(true)}
            />
          </Tabs.Panel>

          <Tabs.Panel id="wallet" className="pt-3">
            <WalletTokensView
              tokens={tokens}
              users={users}
              selectedTokenUid={selectedTokenUid}
              onSelectTokenUid={setSelectedTokenUid}
              onRefresh={() => refresh(true)}
            />
          </Tabs.Panel>

          <Tabs.Panel id="tariffs" className="pt-3">
            <TariffsAndApiView
              tariffs={displayedTariffs}
              health={health}
              sseConnected={sseConnected}
              onRefresh={() => refresh(false)}
            />
          </Tabs.Panel>
        </Tabs>
      </main>
    </div>
  );
}

export default App;
