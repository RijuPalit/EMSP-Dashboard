import { useEffect, useState } from "react";
import {
  AlertCircle,
  BatteryCharging,
  CheckCircle2,
  ExternalLink,
  Info,
  KeyRound,
  Loader2,
  MapPin,
  Phone,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
  X,
  Zap,
} from "lucide-react";
import BlurText from "@/components/BlurText";
import CrystalizedBall from "@/components/CrystalizedBall";
import ShinyText from "@/components/ShinyText";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { api } from "../api/client";
import type { MergedSession } from "../hooks/useEmspData";
import type {
  OcpiEvse,
  OcpiLocation,
  OcpiTariff,
  OcpiToken,
} from "../types/ocpi";
import {
  calculateSessionChargePercentage,
  formatConnectorStandard,
  getEvseStatusColor,
  getLocationCoords,
  getTariffRateLabel,
} from "../utils/evHelpers";

interface StationDetailPanelProps {
  location: OcpiLocation | null;
  onClose: () => void;
  isDark?: boolean;
  tariffs: OcpiTariff[];
  tokens: OcpiToken[];
  selectedTokenUid: string;
  onSelectTokenUid: (uid: string) => void;
  activeSessions: MergedSession[];
  onSessionChanged: () => void;
  vehicleCapacityKwh?: number | null;
  isPreviewMode: boolean;
  onSimulateStart?: (
    loc: OcpiLocation,
    evse: OcpiEvse,
    connectorId: string
  ) => void;
  onSimulateStop?: (sessionId: string) => void;
}

const STATIC_DEMO_OTP = "123456";

function generateRandomUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getEvseBadgeClasses(
  color: "success" | "accent" | "warning" | "danger" | "default"
) {
  switch (color) {
    case "success":
      return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25";
    case "accent":
      return "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/25";
    case "warning":
      return "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25";
    case "danger":
      return "bg-destructive/15 text-destructive border-destructive/25";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

export function StationDetailPanel({
  location,
  onClose,
  isDark = false,
  tariffs,
  tokens,
  selectedTokenUid,
  onSelectTokenUid,
  activeSessions,
  onSessionChanged,
  vehicleCapacityKwh = null,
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

  const [pendingStart, setPendingStart] = useState<{
    evse: OcpiEvse;
    connectorId: string;
  } | null>(null);
  const [authStep, setAuthStep] = useState<"mobile" | "otp">("mobile");
  const [mobileNumber, setMobileNumber] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [otpVerified, setOtpVerified] = useState(false);
  const [generatedUuid, setGeneratedUuid] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);

  const resetStartModal = () => {
    setPendingStart(null);
    setAuthStep("mobile");
    setMobileNumber("");
    setOtpInput("");
    setOtpVerified(false);
    setGeneratedUuid("");
    setModalError(null);
  };

  const openStartModal = (evse: OcpiEvse, connectorId: string) => {
    setAuthStep("mobile");
    setMobileNumber("");
    setOtpInput("");
    setOtpVerified(false);
    setGeneratedUuid("");
    setModalError(null);
    setPendingStart({ evse, connectorId });
  };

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

  const handleSendOtp = () => {
    const digits = mobileNumber.replace(/\D/g, "");
    if (digits.length < 10) {
      setModalError("Please enter a valid 10-digit mobile number.");
      return;
    }
    setModalError(null);
    setOtpInput("");
    setOtpVerified(false);
    setGeneratedUuid("");
    setAuthStep("otp");
  };

  const handleOtpChange = (value: string) => {
    const cleaned = value.replace(/\D/g, "").slice(0, 6);
    setOtpInput(cleaned);
    if (cleaned === STATIC_DEMO_OTP) {
      setOtpVerified(true);
      setGeneratedUuid((prev) => prev || generateRandomUuid());
      setModalError(null);
    } else {
      setOtpVerified(false);
      setGeneratedUuid("");
      if (modalError) setModalError(null);
    }
  };

  const handleVerifyOtp = () => {
    if (otpInput !== STATIC_DEMO_OTP) {
      setOtpVerified(false);
      setGeneratedUuid("");
      setModalError("Invalid OTP. Please enter 123456.");
      return;
    }
    setOtpVerified(true);
    setGeneratedUuid((prev) => prev || generateRandomUuid());
    setModalError(null);
  };

  const handleStart = async (
    evse: OcpiEvse,
    connectorId: string,
    sessionUuid: string
  ) => {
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
      resetStartModal();
      return;
    }

    try {
      const tokenUid = sessionUuid || selectedTokenUid || tokens[0]?.uid || "TAG-001";
      // 1. Optional real-time token authorization check
      try {
        await api.authorizeToken(tokenUid);
      } catch {
        // Proceed even if token auth endpoint is optional
      }

      // 2. Dispatch OCPI 2.2.1 START_SESSION command
      const res = await api.startSessionCommand({
        authorization_reference: tokenUid,
        token: {
          uid: tokenUid,
          type: "APP_USER",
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
      resetStartModal();
    } catch (err) {
      // Try direct OCPP remote-start fallback
      try {
        const tokenUid = sessionUuid || selectedTokenUid || tokens[0]?.uid || "TAG-001";
        await api.remoteStart(evse.uid, {
          connectorNumber: Number(connectorId) || 1,
          idTag: tokenUid,
        });
        setFeedback({
          type: "success",
          message: `RemoteStart sent to ${evse.uid}. Polling live meter values...`,
        });
        onSessionChanged();
        resetStartModal();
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
        resetStartModal();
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
    <Card className="p-4 gap-0 border border-border bg-card/95 backdrop-blur-md shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BlurText
              key={detailedLocation.id}
              text={detailedLocation.name}
              animateBy="words"
              stepDuration={0.25}
              trigger="load"
              className="text-lg font-semibold text-foreground truncate"
            />
            {loadingDetail && (
              <Loader2 className="size-4 animate-spin text-muted-foreground shrink-0" />
            )}
          </div>
          <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-0.5">
            <MapPin className="size-3.5 shrink-0" />
            <span>
              {detailedLocation.address}
              {detailedLocation.city ? `, ${detailedLocation.city}` : ""}
              {detailedLocation.postal_code
                ? ` ${detailedLocation.postal_code}`
                : ""}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            {coords ? (
              <Badge
                variant="outline"
                className="text-[11px] font-mono tabular-nums text-muted-foreground"
              >
                {coords[0].toFixed(6)}, {coords[1].toFixed(6)}
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="text-[11px] text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10"
              >
                Location coordinates unavailable
              </Badge>
            )}
            {detailedLocation.operator?.name && (
              <Badge variant="secondary" className="text-[11px]">
                {detailedLocation.operator.name}
              </Badge>
            )}
            {detailedLocation.time_zone && (
              <Badge
                variant="outline"
                className="text-[11px] text-muted-foreground"
              >
                {detailedLocation.time_zone}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {coords && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    window.open(
                      `https://www.google.com/maps/dir/?api=1&destination=${coords[0]},${coords[1]}`,
                      "_blank",
                      "noopener,noreferrer"
                    )
                  }
                >
                  <ExternalLink className="size-3.5" />
                  Directions
                </Button>
              </TooltipTrigger>
              <TooltipContent>Open in Google Maps</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={onClose}
                aria-label="Close station details"
              >
                <X className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Close panel</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <Separator className="my-3" />

      {/* Driver Token & Tariff Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 bg-muted/60 rounded-xl p-3 border border-border/60">
        <div className="flex items-center gap-2 text-xs">
          <ShieldCheck className="size-4 text-primary shrink-0" />
          <span className="text-muted-foreground">Active Token:</span>
          {tokens.length > 0 ? (
            <Select
              value={selectedTokenUid}
              onValueChange={onSelectTokenUid}
            >
              <SelectTrigger
                size="sm"
                aria-label="Select driver RFID token"
                className="h-7 text-xs font-medium bg-background"
              >
                <SelectValue placeholder="Select token" />
              </SelectTrigger>
              <SelectContent>
                {tokens.map((t) => (
                  <SelectItem key={t.uid} value={t.uid} className="text-xs">
                    {t.uid} ({t.issuer})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Badge
              variant="secondary"
              className="bg-primary/10 text-primary border-primary/20"
            >
              {selectedTokenUid || "TAG-001"}
            </Badge>
          )}
        </div>

        <div className="text-xs text-muted-foreground">
          Tariff:{" "}
          <span className="font-semibold text-foreground">
            {getTariffRateLabel(defaultTariff)}
          </span>
        </div>
      </div>

      {feedback && (
        <Alert
          variant={feedback.type === "danger" ? "destructive" : "default"}
          className={cn(
            "mb-4",
            feedback.type === "success" &&
            "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
            feedback.type === "accent" &&
            "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
          )}
        >
          {feedback.type === "danger" ? (
            <AlertCircle className="size-4" />
          ) : feedback.type === "success" ? (
            <CheckCircle2 className="size-4" />
          ) : (
            <Info className="size-4" />
          )}
          <AlertDescription className="text-xs text-current">
            {feedback.message}
          </AlertDescription>
        </Alert>
      )}

      {/* EVSEs & Connectors */}
      <div className="space-y-3">
        {(detailedLocation.evses ?? []).length === 0 ? (
          <Card className="p-6 text-center gap-0 bg-muted/40 border border-border shadow-none">
            <p className="text-sm font-medium text-foreground">
              No EVSEs registered at this location yet.
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Connect an OCPP charger to this station in your CSMS to publish connectors.
            </p>
          </Card>
        ) : (
          (detailedLocation.evses ?? []).map((evse) => {
            const activeOnEvse = activeSessions.find(
              (s) =>
                s.evseUid === evse.uid ||
                s.chargePointId === evse.uid ||
                s.chargePointId === evse.evse_id
            );

            const evseStatusLabel = activeOnEvse ? "CHARGING" : evse.status;
            const evseColor = getEvseStatusColor(evseStatusLabel);
            const chargeInfo = activeOnEvse
              ? calculateSessionChargePercentage(activeOnEvse, vehicleCapacityKwh)
              : { percent: null, source: "none" as const };

            return (
              <Card
                key={evse.uid}
                className={cn(
                  "p-3.5 gap-0 border shadow-none transition-colors",
                  activeOnEvse
                    ? "bg-emerald-500/5 border-emerald-500/30"
                    : "bg-muted/40 border-border"
                )}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <BatteryCharging
                      className={cn(
                        "size-4 shrink-0",
                        activeOnEvse ? "text-emerald-500" : "text-primary"
                      )}
                    />
                    <span className="font-semibold text-sm truncate">
                      {evse.evse_id || evse.uid}
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn("shrink-0", getEvseBadgeClasses(evseColor))}
                  >
                    {activeOnEvse ? (
                      <ShinyText
                        text="CHARGING"
                        color="#0284c7"
                        shineColor="#7dd3fc"
                        speed={2.2}
                      />
                    ) : (
                      evseStatusLabel
                    )}
                  </Badge>
                </div>

                {activeOnEvse && (
                  <div className="mb-3 flex items-center gap-3 rounded-xl border border-emerald-500/20 bg-card/80 p-2.5">
                    <div className="relative size-14 shrink-0">
                      <CrystalizedBall
                        preset="aurora"
                        color="#10b981"
                        theme={isDark ? "dark" : "light"}
                        size={0.85}
                        particleCount={3500}
                        fill={
                          chargeInfo.percent !== null
                            ? Math.max(0.12, Math.min(0.98, chargeInfo.percent / 100))
                            : 0.35
                        }
                        interactive
                      />
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[10px] font-bold tabular-nums text-foreground drop-shadow-sm">
                        {chargeInfo.percent !== null
                          ? `${chargeInfo.percent}%`
                          : `${activeOnEvse.kwh.toFixed(1)}`}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-muted-foreground">
                          Live Session
                        </span>
                        <span className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {activeOnEvse.kwh.toFixed(2)} kWh
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                        <span>
                          Power:{" "}
                          <strong className="text-foreground">
                            {activeOnEvse.powerKw != null
                              ? `${activeOnEvse.powerKw.toFixed(1)} kW`
                              : "Active"}
                          </strong>
                        </span>
                        <span>
                          {chargeInfo.percent !== null ? (
                            <>
                              {chargeInfo.source === "calculated"
                                ? "Charged:"
                                : "SoC:"}{" "}
                              <strong className="text-foreground">
                                {chargeInfo.percent}%
                              </strong>
                            </>
                          ) : (
                            "SoC: N/A (set EV capacity)"
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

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
                    const connTariff =
                      tariffs.find((t) => conn.tariff_ids?.includes(t.id)) ??
                      defaultTariff;

                    return (
                      <div
                        key={conn.id}
                        className="flex items-center justify-between gap-2 bg-card rounded-xl p-2.5 border border-border"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <Zap className="size-3.5 text-emerald-500 shrink-0" />
                            <span>
                              #{conn.id} •{" "}
                              {formatConnectorStandard(conn.standard)}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {powerKw ? `${powerKw} kW` : "Standard"} •{" "}
                            {conn.power_type || "AC"} •{" "}
                            {getTariffRateLabel(connTariff)}
                          </div>
                        </div>

                        {activeOnEvse ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={busyKey === `stop-${activeOnEvse.id}`}
                            onClick={() => handleStop(activeOnEvse)}
                          >
                            <Square className="size-3.5" />
                            {busyKey === `stop-${activeOnEvse.id}`
                              ? "Stopping..."
                              : "Stop"}
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant={isAvailable ? "default" : "secondary"}
                            disabled={busyKey === key}
                            onClick={() => openStartModal(evse, conn.id)}
                          >
                            <Play className="size-3.5" />
                            {busyKey === key ? "Starting..." : "Start"}
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })
        )}
      </div>

      {/* Start Charging Verification Modal (Mobile -> Static OTP -> Auto UUID) */}
      <Dialog
        open={pendingStart !== null}
        onOpenChange={(open) => {
          if (!open) resetStartModal();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" />
              Start Charging Verification
            </DialogTitle>
            <DialogDescription>
              {pendingStart
                ? `Verify your mobile number to start ${
                    pendingStart.evse.evse_id || pendingStart.evse.uid
                  } (Connector #${pendingStart.connectorId}).`
                : "Verify your mobile number to start charging."}
            </DialogDescription>
          </DialogHeader>

          {modalError && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription className="text-xs">
                {modalError}
              </AlertDescription>
            </Alert>
          )}

          {authStep === "mobile" ? (
            <div className="space-y-4 py-1">
              <div className="space-y-2">
                <Label htmlFor="driver-mobile-input">Mobile Number</Label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  <Input
                    id="driver-mobile-input"
                    type="tel"
                    inputMode="tel"
                    placeholder="+91 98765 43210"
                    value={mobileNumber}
                    onChange={(e) => {
                      setMobileNumber(e.target.value);
                      if (modalError) setModalError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSendOtp();
                      }
                    }}
                    className="pl-9"
                    autoFocus
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Enter your 10-digit mobile number to receive a one-time passcode.
                </p>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={resetStartModal}>
                  Cancel
                </Button>
                <Button onClick={handleSendOtp}>Send OTP</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4 py-1">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="text-muted-foreground">Mobile: </span>
                  <strong className="text-foreground">{mobileNumber}</strong>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setAuthStep("mobile");
                      setOtpInput("");
                      setOtpVerified(false);
                      setGeneratedUuid("");
                      setModalError(null);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setOtpInput("");
                      setOtpVerified(false);
                      setGeneratedUuid("");
                      setModalError(null);
                    }}
                  >
                    Resend OTP
                  </Button>
                </div>
              </div>

              <Alert className="border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300">
                <Info className="size-4" />
                <AlertDescription className="text-xs text-current">
                  Demo OTP: <strong className="font-mono">123456</strong>
                </AlertDescription>
              </Alert>

              <div className="space-y-2">
                <Label htmlFor="driver-otp-input">Enter 6-digit OTP</Label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <Input
                      id="driver-otp-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="123456"
                      value={otpInput}
                      onChange={(e) => handleOtpChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleVerifyOtp();
                        }
                      }}
                      className="pl-9 font-mono tracking-widest"
                      autoFocus
                    />
                  </div>
                  <Button
                    type="button"
                    variant={otpVerified ? "secondary" : "outline"}
                    onClick={handleVerifyOtp}
                  >
                    {otpVerified ? (
                      <>
                        <CheckCircle2 className="size-4 text-emerald-500" />
                        Verified
                      </>
                    ) : (
                      "Verify OTP"
                    )}
                  </Button>
                </div>
              </div>

              {otpVerified && generatedUuid && (
                <div className="space-y-2">
                  <Label htmlFor="session-uuid-input">
                    Session / Token UUID (Auto-generated)
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="session-uuid-input"
                      readOnly
                      value={generatedUuid}
                      className="font-mono text-xs bg-muted/50"
                    />
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          aria-label="Regenerate UUID"
                          onClick={() => setGeneratedUuid(generateRandomUuid())}
                        >
                          <RefreshCw className="size-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Regenerate UUID</TooltipContent>
                    </Tooltip>
                  </div>
                </div>
              )}

              <DialogFooter>
                <Button variant="outline" onClick={resetStartModal}>
                  Cancel
                </Button>
                <Button
                  disabled={!otpVerified || !generatedUuid || busyKey !== null}
                  onClick={() => {
                    if (pendingStart) {
                      handleStart(
                        pendingStart.evse,
                        pendingStart.connectorId,
                        generatedUuid
                      );
                    }
                  }}
                >
                  {busyKey !== null ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Starting...
                    </>
                  ) : (
                    <>
                      <Play className="size-4" />
                      Start Charging
                    </>
                  )}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
