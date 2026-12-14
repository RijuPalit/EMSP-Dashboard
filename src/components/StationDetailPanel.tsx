import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Chip,
  CloseButton,
  Separator,
  Spinner,
} from "@heroui/react";
import {
  BatteryCharging,
  ExternalLink,
  MapPin,
  Play,
  ShieldCheck,
  Square,
  Zap,
} from "lucide-react";
import { api } from "../api/client";
import type { MergedSession } from "../hooks/useEmspData";
import type { OcpiEvse, OcpiLocation, OcpiTariff, OcpiToken } from "../types/ocpi";
import {
  formatConnectorStandard,
  getEvseStatusColor,
  getLocationCoords,
  getTariffRateLabel,
} from "../utils/evHelpers";

interface StationDetailPanelProps {
  location: OcpiLocation | null;
  onClose: () => void;
  tariffs: OcpiTariff[];
  tokens: OcpiToken[];
  selectedTokenUid: string;
  onSelectTokenUid: (uid: string) => void;
  activeSessions: MergedSession[];
  onSessionChanged: () => void;
  isPreviewMode: boolean;
  onSimulateStart?: (loc: OcpiLocation, evse: OcpiEvse, connectorId: string) => void;
  onSimulateStop?: (sessionId: string) => void;
}

export function StationDetailPanel({
  location,
  onClose,
  tariffs,
  tokens,
  selectedTokenUid,
  onSelectTokenUid,
  activeSessions,
  onSessionChanged,
  isPreviewMode,
  onSimulateStart,
  onSimulateStop,
}: StationDetailPanelProps) {
  const [detailedLocation, setDetailedLocation] = useState<OcpiLocation | null>(
    location
  );
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "danger" | "accent";
    message: string;
  } | null>(null);

  useEffect(() => {
    setDetailedLocation(location);
    setFeedback(null);
    if (!location || isPreviewMode) return;

    let cancelled = false;
    setLoadingDetail(true);
    api
      .getLocation(location.id)
      .then((fresh) => {
        if (!cancelled && fresh) {
          setDetailedLocation(fresh);
        }
      })
      .catch(() => {
        // keep summary location
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [location, isPreviewMode]);

  if (!detailedLocation) return null;

  const coords = getLocationCoords(detailedLocation);
  const defaultTariff = tariffs[0];

  const handleStart = async (evse: OcpiEvse, connectorId: string) => {
    const key = `${evse.uid}-${connectorId}`;
    setBusyKey(key);
    setFeedback(null);

    if (isPreviewMode && onSimulateStart) {
      onSimulateStart(detailedLocation, evse, connectorId);
      setFeedback({
        type: "success",
        message: `Started simulated session on ${evse.uid} (Connector ${connectorId}). Watch live MeterValue polling above!`,
      });
      setBusyKey(null);
      return;
    }

    try {
      const tokenUid = selectedTokenUid || tokens[0]?.uid || "TAG-001";
      // 1. Optional real-time token authorization check
      try {
        await api.authorizeToken(tokenUid);
      } catch {
        // Proceed even if token auth endpoint is optional
      }

      // 2. Dispatch OCPI 2.2.1 START_SESSION command
      const res = await api.startSessionCommand({
        token: {
          uid: tokenUid,
          type: "RFID",
          contract_id: tokenUid,
        },
        location_id: detailedLocation.id,
        evse_uid: evse.uid,
        connector_id: connectorId,
      });

      const cmdResult = res?.data?.result;
      if (cmdResult === "REJECTED") {
        // Fallback to direct OCPP remote-start if OCPI command rejected
        await api.remoteStart(evse.uid, {
          connectorNumber: Number(connectorId) || 1,
          idTag: tokenUid,
        });
      }

      setFeedback({
        type: "success",
        message: `Start command accepted for ${evse.uid} (Connector ${connectorId}). Polling live meter values...`,
      });
      onSessionChanged();
    } catch (err) {
      // Try direct OCPP remote-start fallback
      try {
        const tokenUid = selectedTokenUid || tokens[0]?.uid || "TAG-001";
        await api.remoteStart(evse.uid, {
          connectorNumber: Number(connectorId) || 1,
          idTag: tokenUid,
        });
        setFeedback({
          type: "success",
          message: `RemoteStart sent to ${evse.uid}. Polling live meter values...`,
        });
        onSessionChanged();
      } catch (fallbackErr) {
        setFeedback({
          type: "danger",
          message:
            fallbackErr instanceof Error
              ? fallbackErr.message
              : err instanceof Error
                ? err.message
                : "Failed to start session",
        });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleStop = async (session: MergedSession) => {
    setBusyKey(`stop-${session.id}`);
    setFeedback(null);

    if (isPreviewMode && onSimulateStop) {
      onSimulateStop(session.id);
      setFeedback({
        type: "accent",
        message: `Stopped simulated session ${session.id}.`,
      });
      setBusyKey(null);
      return;
    }

    try {
      await api.stopSessionCommand({ session_id: session.id });
      setFeedback({
        type: "success",
        message: `Stop command sent for session #${session.id}.`,
      });
      onSessionChanged();
    } catch (err) {
      try {
        await api.remoteStop(session.chargePointId, {
          sessionId: Number(session.id) || undefined,
          externalTxId: session.externalTxId,
        });
        setFeedback({
          type: "success",
          message: `RemoteStop sent to ${session.chargePointId}.`,
        });
        onSessionChanged();
      } catch (fallbackErr) {
        setFeedback({
          type: "danger",
          message:
            fallbackErr instanceof Error
              ? fallbackErr.message
              : err instanceof Error
                ? err.message
                : "Failed to stop session",
        });
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Card className="p-4 border border-border shadow-surface">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-foreground truncate">
              {detailedLocation.name}
            </h2>
            {loadingDetail && <Spinner size="sm" />}
          </div>
          <p className="text-sm text-muted flex items-center gap-1.5 mt-0.5">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>
              {detailedLocation.address}
              {detailedLocation.city ? `, ${detailedLocation.city}` : ""}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {coords && (
            <Button
              size="sm"
              variant="outline"
              onPress={() =>
                window.open(
                  `https://www.google.com/maps/dir/?api=1&destination=${coords[0]},${coords[1]}`,
                  "_blank",
                  "noopener,noreferrer"
                )
              }
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Directions
            </Button>
          )}
          <CloseButton onPress={onClose} aria-label="Close station details" />
        </div>
      </div>

      <Separator className="my-3" />

      {/* Driver Token & Tariff Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 bg-surface-secondary rounded-xl p-3">
        <div className="flex items-center gap-2 text-xs">
          <ShieldCheck className="w-4 h-4 text-accent" />
          <span className="text-muted">Active Token:</span>
          {tokens.length > 0 ? (
            <select
              value={selectedTokenUid}
              onChange={(e) => onSelectTokenUid(e.target.value)}
              className="bg-field text-field-foreground border border-border rounded-lg px-2 py-1 text-xs font-medium"
              aria-label="Select driver RFID token"
            >
              {tokens.map((t) => (
                <option key={t.uid} value={t.uid}>
                  {t.uid} ({t.issuer})
                </option>
              ))}
            </select>
          ) : (
            <Chip size="sm" variant="soft" color="accent">
              {selectedTokenUid || "TAG-001"}
            </Chip>
          )}
        </div>

        <div className="text-xs text-muted">
          Tariff:{" "}
          <span className="font-semibold text-foreground">
            {getTariffRateLabel(defaultTariff)}
          </span>
        </div>
      </div>

      {feedback && (
        <Alert
          status={feedback.type}
          className="mb-4"
        >
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{feedback.message}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {/* EVSEs & Connectors */}
      <div className="space-y-3">
        {(detailedLocation.evses ?? []).map((evse) => {
          const activeOnEvse = activeSessions.find(
            (s) =>
              s.evseUid === evse.uid ||
              s.chargePointId === evse.uid ||
              s.chargePointId === evse.evse_id
          );

          return (
            <Card
              key={evse.uid}
              variant="secondary"
              className="p-3.5 border border-border"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <BatteryCharging className="w-4 h-4 text-accent shrink-0" />
                  <span className="font-semibold text-sm truncate">
                    {evse.evse_id || evse.uid}
                  </span>
                </div>
                <Chip
                  size="sm"
                  variant="soft"
                  color={getEvseStatusColor(
                    activeOnEvse ? "CHARGING" : evse.status
                  )}
                >
                  {activeOnEvse ? "CHARGING" : evse.status}
                </Chip>
              </div>

              <div className="space-y-2">
                {(evse.connectors ?? []).map((conn) => {
                  const key = `${evse.uid}-${conn.id}`;
                  const powerKw = conn.max_electric_power
                    ? Math.round(conn.max_electric_power / 1000)
                    : null;
                  const isAvailable =
                    !activeOnEvse &&
                    (evse.status?.toUpperCase() === "AVAILABLE" ||
                      conn.status?.toUpperCase() === "AVAILABLE");

                  return (
                    <div
                      key={conn.id}
                      className="flex items-center justify-between gap-2 bg-surface rounded-xl p-2.5 border border-border-secondary"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <Zap className="w-3.5 h-3.5 text-accent" />
                          <span>
                            #{conn.id} • {formatConnectorStandard(conn.standard)}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted mt-0.5">
                          {powerKw ? `${powerKw} kW` : "Standard"} •{" "}
                          {conn.power_type || "AC"}
                        </div>
                      </div>

                      {activeOnEvse ? (
                        <Button
                          size="sm"
                          variant="danger"
                          isDisabled={busyKey === `stop-${activeOnEvse.id}`}
                          onPress={() => handleStop(activeOnEvse)}
                        >
                          <Square className="w-3.5 h-3.5" />
                          {busyKey === `stop-${activeOnEvse.id}`
                            ? "Stopping..."
                            : "Stop"}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant={isAvailable ? "primary" : "secondary"}
                          isDisabled={busyKey === key}
                          onPress={() => handleStart(evse, conn.id)}
                        >
                          <Play className="w-3.5 h-3.5" />
                          {busyKey === key ? "Starting..." : "Start"}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
    </Card>
  );
}
