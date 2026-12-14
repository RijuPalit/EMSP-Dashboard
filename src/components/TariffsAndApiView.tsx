import { useEffect, useState } from "react";
import { CheckCircle2, Globe, IndianRupee, Server } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import BlurText from "@/components/BlurText";
import ShinyText from "@/components/ShinyText";
import { api, DEFAULT_OCPP_WS_URL, getApiBaseUrl, setApiBaseUrl } from "../api/client";
import type {
  CsmsHealth,
  OcpiEndpoint,
  OcpiTariff,
  OcpiVersion,
} from "../types/ocpi";
import { getTariffRateLabel } from "../utils/evHelpers";

interface TariffsAndApiViewProps {
  tariffs: OcpiTariff[];
  health: CsmsHealth | null;
  sseConnected: boolean;
  onRefresh: () => void;
}

export function TariffsAndApiView({
  tariffs,
  health,
  sseConnected,
  onRefresh,
}: TariffsAndApiViewProps) {
  const [apiUrl, setApiUrl] = useState(getApiBaseUrl());
  const [savedNotice, setSavedNotice] = useState(false);
  const [versions, setVersions] = useState<OcpiVersion[]>([]);
  const [endpoints, setEndpoints] = useState<OcpiEndpoint[]>([]);

  useEffect(() => {
    api.getOcpiVersions().then((v) => Array.isArray(v) && setVersions(v)).catch(() => {});
    api
      .getOcpi221()
      .then((d) => d?.endpoints && setEndpoints(d.endpoints))
      .catch(() => {});
  }, []);

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setApiBaseUrl(apiUrl);
    setSavedNotice(true);
    onRefresh();
    window.setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div className="space-y-6">
      <div>
        <BlurText
          text="Tariffs & OCPI Connectivity"
          animateBy="words"
          direction="top"
          delay={40}
          className="text-xl font-semibold tracking-tight text-foreground"
        />
        <p className="text-sm text-muted-foreground mt-0.5">
          Energy pricing schedules, OCPI 2.2.1 module endpoints, and CSMS backend configuration
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Tariffs */}
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-primary" />
                Charging Tariffs
              </CardTitle>
              <CardDescription>
                Transparent energy &amp; Time-of-Day rates from OCPI{" "}
                <code className="text-xs">/ocpi/2.2.1/tariffs</code>
              </CardDescription>
            </CardHeader>

            <CardContent>
              {tariffs.length === 0 ? (
                <div className="text-sm text-muted-foreground py-6 text-center">
                  No tariffs published by CSMS yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {tariffs.map((t) => (
                    <div
                      key={t.id}
                      className="p-4 rounded-xl bg-muted/40 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">
                            {t.name || `Tariff ${t.id}`}
                          </span>
                          {t.is_default && <Badge variant="secondary">Default</Badge>}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {t.peak_start_hour != null && t.peak_end_hour != null
                            ? `Peak Hours: ${t.peak_start_hour}:00 – ${t.peak_end_hour}:00 (${t.currency} ${t.peak_rate_per_kwh}/kWh)`
                            : "Flat energy rate"}
                          {t.gst_percent != null ? ` • GST ${t.gst_percent}%` : ""}
                        </div>
                      </div>
                      <div className="text-base font-bold text-primary tabular-nums">
                        {getTariffRateLabel(t)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* OCPI Discovery */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Globe className="w-4 h-4 text-primary" />
                OCPI 2.2.1 Module Discovery
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-3">
              {versions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {versions.map((v) => (
                    <Badge
                      key={v.version}
                      variant="secondary"
                      className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                    >
                      OCPI {v.version}
                    </Badge>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {endpoints.map((ep) => (
                  <div
                    key={`${ep.identifier}-${ep.role ?? ""}`}
                    className="p-2.5 rounded-lg bg-muted/40 border border-border text-xs"
                  >
                    <div className="font-semibold text-foreground uppercase">
                      {ep.identifier} {ep.role ? `(${ep.role})` : ""}
                    </div>
                    <div className="text-muted-foreground truncate mt-0.5">{ep.url}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: CSMS Connection Settings */}
        <div className="lg:col-span-5 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Server className="w-4 h-4 text-primary" />
                CSMS Backend Connection
              </CardTitle>
              <CardDescription>
                Configure your CSMS OCPI base URL and monitor live connectivity
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-muted/40 border border-border">
                  <div className="text-xs text-muted-foreground">Backend Status</div>
                  <div className="text-sm font-semibold mt-1 flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        health?.status === "ok" ? "bg-emerald-500" : "bg-destructive"
                      }`}
                    />
                    {health?.status === "ok" ? "Connected" : "Offline"}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-muted/40 border border-border">
                  <div className="text-xs text-muted-foreground">SSE Live Stream</div>
                  <div className="text-sm font-semibold mt-1">
                    {sseConnected ? (
                      <ShinyText
                        text="Active"
                        color="#10b981"
                        shineColor="#a7f3d0"
                        speed={2.5}
                      />
                    ) : (
                      "Polling Mode"
                    )}
                  </div>
                </div>
              </div>

              {savedNotice && (
                <Alert>
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  <AlertDescription>
                    API endpoint updated and synced.
                  </AlertDescription>
                </Alert>
              )}

              <form onSubmit={handleSaveUrl} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="csms-base-url">CSMS Base URL (OCPI &amp; REST)</Label>
                  <Input
                    id="csms-base-url"
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    placeholder="https://..."
                    required
                  />
                </div>
                <div className="p-3 rounded-xl bg-muted/40 border border-border text-xs">
                  <div className="text-muted-foreground">OCPP WebSocket Endpoint</div>
                  <div className="font-mono text-foreground break-all mt-0.5">
                    {DEFAULT_OCPP_WS_URL}
                  </div>
                </div>
                <Button type="submit" className="w-full">
                  <CheckCircle2 className="w-4 h-4" />
                  Save &amp; Reconnect
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
