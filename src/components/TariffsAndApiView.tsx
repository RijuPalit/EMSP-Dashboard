import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Chip,
  Input,
  Label,
  TextField,
} from "@heroui/react";
import { CheckCircle2, Globe, IndianRupee, Server } from "lucide-react";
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Tariffs */}
      <div className="lg:col-span-7 space-y-4">
        <Card className="p-4">
          <h2 className="text-base font-semibold flex items-center gap-2 mb-1">
            <IndianRupee className="w-4 h-4 text-accent" />
            Charging Tariffs
          </h2>
          <p className="text-xs text-muted mb-4">
            Transparent energy & Time-of-Day rates from OCPI `/ocpi/2.2.1/tariffs`
          </p>

          {tariffs.length === 0 ? (
            <div className="text-sm text-muted py-6 text-center">
              No tariffs published by CSMS yet.
            </div>
          ) : (
            <div className="space-y-3">
              {tariffs.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl bg-surface-secondary border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">
                        {t.name || `Tariff ${t.id}`}
                      </span>
                      {t.is_default && (
                        <Chip size="sm" color="accent" variant="soft">
                          Default
                        </Chip>
                      )}
                    </div>
                    <div className="text-xs text-muted mt-1">
                      {t.peak_start_hour != null && t.peak_end_hour != null
                        ? `Peak Hours: ${t.peak_start_hour}:00 – ${t.peak_end_hour}:00 (${t.currency} ${t.peak_rate_per_kwh}/kWh)`
                        : "Flat energy rate"}
                      {t.gst_percent != null ? ` • GST ${t.gst_percent}%` : ""}
                    </div>
                  </div>
                  <div className="text-base font-bold text-accent tabular-nums">
                    {getTariffRateLabel(t)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* OCPI Discovery */}
        <Card className="p-4">
          <h2 className="text-base font-semibold flex items-center gap-2 mb-3">
            <Globe className="w-4 h-4 text-accent" />
            OCPI 2.2.1 Module Discovery
          </h2>
          {versions.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {versions.map((v) => (
                <Chip key={v.version} size="sm" variant="soft" color="success">
                  OCPI {v.version}
                </Chip>
              ))}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {endpoints.map((ep) => (
              <div
                key={`${ep.identifier}-${ep.role ?? ""}`}
                className="p-2.5 rounded-lg bg-surface-secondary border border-border text-xs"
              >
                <div className="font-semibold text-foreground uppercase">
                  {ep.identifier} {ep.role ? `(${ep.role})` : ""}
                </div>
                <div className="text-muted truncate mt-0.5">{ep.url}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Right: CSMS Connection Settings */}
      <div className="lg:col-span-5 space-y-4">
        <Card className="p-5">
          <h2 className="text-base font-semibold flex items-center gap-2 mb-1">
            <Server className="w-4 h-4 text-accent" />
            CSMS Backend Connection
          </h2>
          <p className="text-xs text-muted mb-4">
            Configure your CSMS OCPI base URL and monitor live connectivity
          </p>

          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="p-3 rounded-xl bg-surface-secondary border border-border">
              <div className="text-xs text-muted">Backend Status</div>
              <div className="text-sm font-semibold mt-0.5 flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    health?.status === "ok" ? "bg-success" : "bg-danger"
                  }`}
                />
                {health?.status === "ok" ? "Connected" : "Offline"}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-surface-secondary border border-border">
              <div className="text-xs text-muted">SSE Live Stream</div>
              <div className="text-sm font-semibold mt-0.5">
                {sseConnected ? "Active" : "Polling Mode"}
              </div>
            </div>
          </div>

          {savedNotice && (
            <Alert status="success" className="mb-4">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>
                  API endpoint updated and synced.
                </Alert.Description>
              </Alert.Content>
            </Alert>
          )}

          <form onSubmit={handleSaveUrl} className="space-y-4">
            <TextField value={apiUrl} onChange={setApiUrl} isRequired>
              <Label>CSMS Base URL (OCPI &amp; REST)</Label>
              <Input placeholder="https://..." />
            </TextField>
            <div className="p-3 rounded-xl bg-surface-secondary border border-border text-xs">
              <div className="text-muted">OCPP WebSocket Endpoint</div>
              <div className="font-mono text-foreground break-all mt-0.5">
                {DEFAULT_OCPP_WS_URL}
              </div>
            </div>
            <Button type="submit" variant="primary" fullWidth>
              <CheckCircle2 className="w-4 h-4" />
              Save & Reconnect
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
