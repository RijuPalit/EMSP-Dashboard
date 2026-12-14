import { type CSSProperties, useEffect, useState } from "react";
import {
  Activity,
  Clock,
  Gauge,
  IndianRupee,
  RefreshCw,
  Square,
  Zap,
} from "lucide-react";
import CountUp from "@/components/CountUp";
import CrystalizedBall from "@/components/CrystalizedBall";
import ElectricBorder from "@/components/ElectricBorder";
import ShinyText from "@/components/ShinyText";
import SpotlightCard from "@/components/SpotlightCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { api } from "../api/client";
import type { MergedSession } from "../hooks/useEmspData";
import { formatDuration } from "../utils/evHelpers";

interface LiveSessionBarProps {
  activeSessions: MergedSession[];
  pollIntervalMs: number;
  onChangePollInterval: (ms: number) => void;
  sseConnected: boolean;
  onSessionStopped: () => void;
  onForcePoll: () => void;
  isPreviewMode: boolean;
  onSimulateStop?: (sessionId: string) => void;
  isDark?: boolean;
}

interface ChargingSessionCardProps {
  session: MergedSession;
  pollIntervalMs: number;
  onChangePollInterval: (ms: number) => void;
  sseConnected: boolean;
  onForcePoll: () => void;
  isStopping: boolean;
  onStop: (session: MergedSession) => void;
  isDark: boolean;
}

function ChargingSessionCard({
  session,
  pollIntervalMs,
  onChangePollInterval,
  sseConnected,
  onForcePoll,
  isStopping,
  onStop,
  isDark,
}: ChargingSessionCardProps) {
  const [borderActive, setBorderActive] = useState(true);

  useEffect(() => {
    const id = window.setTimeout(() => setBorderActive(false), 1200);
    return () => window.clearTimeout(id);
  }, []);

  const soc =
    session.socPercent ?? Math.min(98, Math.round(25 + session.kwh * 2.2));
  const fill = Math.max(0.12, Math.min(0.98, soc / 100));
  const powerKw = session.powerKw ?? 22;
  const isFastDc = powerKw >= 50;
  const orbColor = soc >= 80 || isFastDc ? "#06b6d4" : "#10b981";
  const powerFactor = Math.min(1, Math.max(0, powerKw / 150));
  const crackle = Number((0.45 + powerFactor * 0.45).toFixed(2));
  const speed = Number((0.9 + powerFactor * 0.7).toFixed(2));
  const dustSpeed = Number((0.85 + powerFactor * 0.85).toFixed(2));

  return (
    <ElectricBorder
      color={orbColor}
      theme={isDark ? "dark" : "light"}
      intro
      active={borderActive}
      speed={speed}
      chaos={0.45}
      spread={0.55}
      strands={3}
      thickness={1.5}
      glow={0.65}
      intensity={0.85}
      arcs={borderActive ? 1 : 0}
      interactive
      borderRadius={12}
    >
      <SpotlightCard
        theme={isDark ? "dark" : "light"}
        spotlightColor={
          isFastDc ? "rgba(6, 182, 212, 0.22)" : "rgba(16, 185, 129, 0.22)"
        }
        intensity={0.18}
        borderGlow={0.5}
        spotlightSize={280}
        className={`rounded-xl p-4 sm:p-5 border transition-colors duration-500 text-card-foreground shadow-sm ${
          borderActive ? "border-border/40" : "border-emerald-500/30"
        }`}
        style={
          {
            "--spotlight-card-surface": "var(--card)",
            "--spotlight-card-border": "var(--border)",
          } as CSSProperties
        }
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-4 sm:gap-5">
          {/* Energy Core Orb */}
          <div className="relative w-28 h-28 sm:w-32 sm:h-32 shrink-0 self-start lg:self-center">
            <CrystalizedBall
              preset="aurora"
              color={orbColor}
              theme={isDark ? "dark" : "light"}
              size={0.86}
              fill={fill}
              crackle={crackle}
              speed={speed}
              dustSpeed={dustSpeed}
              particleCount={6500}
              interactive
              hoverStrength={0.7}
            />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-xl sm:text-2xl font-bold tabular-nums tracking-tight text-foreground drop-shadow-xs">
                <CountUp to={soc} duration={0.6} trigger="load" suffix="%" />
              </span>
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                SoC
              </span>
            </div>
          </div>

          {/* Right Bento Content */}
          <div className="flex-1 min-w-0 space-y-3.5">
            {/* Header Row: Identity, Poll Controls, Sparkline & Stop Action */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-base text-foreground truncate">
                    {session.stationName}
                  </span>
                  <Badge
                    variant="outline"
                    className="bg-emerald-500/10 border-emerald-500/25"
                  >
                    <ShinyText
                      text={session.status}
                      color="#10b981"
                      shineColor="#a7f3d0"
                      speed={2.5}
                      className="font-semibold"
                    />
                  </Badge>
                  <Badge variant="secondary" className="font-mono">
                    {session.chargePointId}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mt-1.5">
                  <span className="inline-flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5 text-emerald-500" />
                    Polling every {pollIntervalMs / 1000}s
                  </span>
                  {sseConnected && (
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      • SSE Live
                    </span>
                  )}
                  <Select
                    value={String(pollIntervalMs)}
                    onValueChange={(val) => onChangePollInterval(Number(val))}
                  >
                    <SelectTrigger
                      size="sm"
                      className="h-6 w-[68px] text-[11px] px-2"
                      aria-label="MeterValue polling interval"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2000">2s</SelectItem>
                      <SelectItem value="3000">3s</SelectItem>
                      <SelectItem value="5000">5s</SelectItem>
                      <SelectItem value="10000">10s</SelectItem>
                    </SelectContent>
                  </Select>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label="Poll MeterValues now"
                        onClick={onForcePoll}
                      >
                        <RefreshCw className="w-3 h-3" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Poll MeterValues now</TooltipContent>
                  </Tooltip>
                </div>
              </div>

              {/* Stop Button */}
              <div className="flex items-center gap-2.5 shrink-0">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isStopping}
                  onClick={() => onStop(session)}
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  {isStopping ? "Stopping..." : "Stop Charging"}
                </Button>
              </div>
            </div>

            {/* 4-Tile Live MeterValue Telemetry Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-muted/50 rounded-xl px-3 py-2 border border-border">
                <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <Zap className="w-3 h-3 text-primary" /> Energy
                </div>
                <div className="text-base font-bold tabular-nums text-foreground">
                  {session.kwh.toFixed(3)} kWh
                </div>
              </div>

              <div className="bg-muted/50 rounded-xl px-3 py-2 border border-border">
                <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <Gauge className="w-3 h-3 text-primary" /> Power
                </div>
                <div className="text-base font-bold tabular-nums text-foreground">
                  {session.powerKw != null
                    ? `${session.powerKw.toFixed(1)} kW`
                    : "Live"}
                </div>
              </div>

              <div className="bg-muted/50 rounded-xl px-3 py-2 border border-border">
                <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <Clock className="w-3 h-3 text-primary" /> Duration
                </div>
                <div className="text-base font-bold tabular-nums text-foreground">
                  {formatDuration(session.startTime, session.endTime)}
                </div>
              </div>

              <div className="bg-muted/50 rounded-xl px-3 py-2 border border-border">
                <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <IndianRupee className="w-3 h-3 text-primary" /> Est. Cost
                </div>
                <div className="text-base font-bold tabular-nums text-foreground">
                  {session.currency} {session.totalCost.toFixed(2)}
                </div>
              </div>
            </div>

            {/* SoC Progress Footer */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>
                  {session.meterValueWh != null
                    ? `Meter Register: ${session.meterValueWh.toLocaleString()} Wh`
                    : `Token: ${session.idTag}`}
                </span>
                <span className="tabular-nums font-medium text-foreground">
                  Est. SoC {soc}%
                </span>
              </div>
              <Progress
                aria-label="Estimated battery state of charge"
                value={soc}
                className="h-1.5"
              />
            </div>
          </div>
        </div>
      </SpotlightCard>
    </ElectricBorder>
  );
}

export function LiveSessionBar({
  activeSessions,
  pollIntervalMs,
  onChangePollInterval,
  sseConnected,
  onSessionStopped,
  onForcePoll,
  isPreviewMode,
  onSimulateStop,
  isDark = false,
}: LiveSessionBarProps) {
  const [, setTick] = useState(0);
  const [stoppingId, setStoppingId] = useState<string | null>(null);

  // 1s ticker so elapsed duration updates smoothly
  useEffect(() => {
    if (activeSessions.length === 0) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeSessions.length]);

  if (activeSessions.length === 0) return null;

  const handleStop = async (session: MergedSession) => {
    setStoppingId(session.id);
    if (isPreviewMode && onSimulateStop) {
      onSimulateStop(session.id);
      setStoppingId(null);
      return;
    }

    try {
      await api.stopSessionCommand({ session_id: session.id });
    } catch {
      await api.remoteStop(session.chargePointId, {
        sessionId: Number(session.id) || undefined,
        externalTxId: session.externalTxId,
      });
    } finally {
      setStoppingId(null);
      onSessionStopped();
    }
  };

  return (
    <div className="space-y-3">
      {activeSessions.map((session) => (
        <ChargingSessionCard
          key={session.id}
          session={session}
          pollIntervalMs={pollIntervalMs}
          onChangePollInterval={onChangePollInterval}
          sseConnected={sseConnected}
          onForcePoll={onForcePoll}
          isStopping={stoppingId === session.id}
          onStop={handleStop}
          isDark={isDark}
        />
      ))}
    </div>
  );
}
