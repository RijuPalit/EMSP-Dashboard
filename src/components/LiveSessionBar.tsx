import { useEffect, useState } from "react";
import { Button, Card, Chip, ProgressBar } from "@heroui/react";
import {
  Activity,
  Clock,
  Gauge,
  IndianRupee,
  RefreshCw,
  Square,
  Zap,
} from "lucide-react";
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
}: LiveSessionBarProps) {
  const [, setTick] = useState(0);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const [samples, setSamples] = useState<Record<string, number[]>>({});

  // 1s ticker so elapsed duration updates smoothly
  useEffect(() => {
    if (activeSessions.length === 0) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeSessions.length]);

  // Record MeterValue kWh history for live sparkline
  useEffect(() => {
    if (activeSessions.length === 0) return;
    setSamples((prev) => {
      const next = { ...prev };
      for (const s of activeSessions) {
        const arr = next[s.id] ?? [];
        const val = Number(s.kwh.toFixed(4));
        if (arr[arr.length - 1] !== val) {
          next[s.id] = [...arr.slice(-19), val];
        }
      }
      return next;
    });
  }, [activeSessions]);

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
      {activeSessions.map((session) => {
        const soc =
          session.socPercent ?? Math.min(98, Math.round(25 + session.kwh * 2.2));
        const history = samples[session.id] ?? [session.kwh];
        const minVal = Math.min(...history);
        const maxVal = Math.max(...history, minVal + 0.01);

        return (
          <Card
            key={session.id}
            className="p-4 border border-accent/40 bg-surface shadow-surface"
          >
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
              {/* Left: Session Identity & Poll Controls */}
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-accent text-accent-foreground flex items-center justify-center shrink-0 shadow-sm">
                  <Zap className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-foreground">
                      {session.stationName}
                    </span>
                    <Chip size="sm" color="success" variant="soft">
                      {session.status}
                    </Chip>
                    <Chip size="sm" color="accent" variant="soft">
                      {session.chargePointId}
                    </Chip>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted mt-1.5">
                    <span className="inline-flex items-center gap-1">
                      <Activity className="w-3.5 h-3.5 text-success" />
                      Polling every {pollIntervalMs / 1000}s
                    </span>
                    {sseConnected && (
                      <span className="text-success font-medium">• SSE Live</span>
                    )}
                    <select
                      value={pollIntervalMs}
                      onChange={(e) => onChangePollInterval(Number(e.target.value))}
                      className="bg-field text-field-foreground border border-border rounded-lg px-1.5 py-0.5 text-[11px]"
                      aria-label="MeterValue polling interval"
                    >
                      <option value={2000}>2s</option>
                      <option value={3000}>3s</option>
                      <option value={5000}>5s</option>
                      <option value={10000}>10s</option>
                    </select>
                    <Button
                      size="sm"
                      variant="ghost"
                      isIconOnly
                      aria-label="Poll MeterValues now"
                      onPress={onForcePoll}
                      className="h-6 w-6 min-w-6"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              </div>

              {/* Center: Live MeterValue Telemetry Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1 max-w-2xl">
                <div className="bg-surface-secondary rounded-xl px-3 py-2 border border-border">
                  <div className="text-[11px] text-muted flex items-center gap-1">
                    <Zap className="w-3 h-3 text-accent" /> Energy
                  </div>
                  <div className="text-base font-bold tabular-nums text-foreground">
                    {session.kwh.toFixed(3)} kWh
                  </div>
                </div>

                <div className="bg-surface-secondary rounded-xl px-3 py-2 border border-border">
                  <div className="text-[11px] text-muted flex items-center gap-1">
                    <Gauge className="w-3 h-3 text-accent" /> Power
                  </div>
                  <div className="text-base font-bold tabular-nums text-foreground">
                    {session.powerKw != null
                      ? `${session.powerKw.toFixed(1)} kW`
                      : "Live"}
                  </div>
                </div>

                <div className="bg-surface-secondary rounded-xl px-3 py-2 border border-border">
                  <div className="text-[11px] text-muted flex items-center gap-1">
                    <Clock className="w-3 h-3 text-accent" /> Duration
                  </div>
                  <div className="text-base font-bold tabular-nums text-foreground">
                    {formatDuration(session.startTime, session.endTime)}
                  </div>
                </div>

                <div className="bg-surface-secondary rounded-xl px-3 py-2 border border-border">
                  <div className="text-[11px] text-muted flex items-center gap-1">
                    <IndianRupee className="w-3 h-3 text-accent" /> Est. Cost
                  </div>
                  <div className="text-base font-bold tabular-nums text-foreground">
                    {session.currency} {session.totalCost.toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Right: Live Sparkline + Stop Button */}
              <div className="flex items-center gap-3 shrink-0">
                {history.length > 1 && (
                  <div
                    className="hidden sm:flex items-end gap-0.5 h-9 px-2 py-1 rounded-xl bg-surface-secondary border border-border"
                    title="Live MeterValue kWh trend"
                  >
                    {history.map((v, idx) => {
                      const pct = Math.max(
                        18,
                        Math.round(((v - minVal) / (maxVal - minVal)) * 100)
                      );
                      return (
                        <span
                          key={idx}
                          style={{ height: `${pct}%` }}
                          className="w-1 rounded-full bg-accent/80"
                        />
                      );
                    })}
                  </div>
                )}

                <Button
                  variant="danger"
                  isDisabled={stoppingId === session.id}
                  onPress={() => handleStop(session)}
                >
                  <Square className="w-4 h-4" />
                  {stoppingId === session.id ? "Stopping..." : "Stop Charging"}
                </Button>
              </div>
            </div>

            <div className="mt-3">
              <ProgressBar
                aria-label="Estimated battery state of charge"
                value={soc}
                color="accent"
                size="sm"
              >
                <div className="flex justify-between text-[11px] text-muted mb-1">
                  <span>
                    {session.meterValueWh != null
                      ? `Meter Register: ${session.meterValueWh.toLocaleString()} Wh`
                      : `Token: ${session.idTag}`}
                  </span>
                  <span className="tabular-nums font-medium text-foreground">
                    Est. SoC {soc}%
                  </span>
                </div>
                <ProgressBar.Track>
                  <ProgressBar.Fill />
                </ProgressBar.Track>
              </ProgressBar>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
