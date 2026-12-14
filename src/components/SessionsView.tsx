import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Chip,
  CloseButton,
  SearchField,
  Separator,
  Spinner,
} from "@heroui/react";
import { FileText, Receipt, Square, Zap } from "lucide-react";
import { api } from "../api/client";
import type { MergedSession } from "../hooks/useEmspData";
import type { CsmsInvoice, OcpiCdr } from "../types/ocpi";
import { formatDuration } from "../utils/evHelpers";

interface SessionsViewProps {
  sessions: MergedSession[];
  cdrs: OcpiCdr[];
  onRefresh: () => void;
}

export function SessionsView({ sessions, cdrs, onRefresh }: SessionsViewProps) {
  const [invoice, setInvoice] = useState<CsmsInvoice | null>(null);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "completed">("all");
  const [query, setQuery] = useState("");

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      const isActive = ["ACTIVE", "CHARGING", "STARTED", "IN_PROGRESS"].includes(s.status);
      if (statusFilter === "active" && !isActive) return false;
      if (statusFilter === "completed" && isActive) return false;
      const q = query.trim().toLowerCase();
      if (q) {
        const hay = `${s.stationName} ${s.chargePointId} ${s.idTag} ${s.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sessions, statusFilter, query]);

  const handleViewInvoice = async (sessionId: string) => {
    setInvoiceLoading(true);
    setInvoiceError(null);
    try {
      const data = await api.getSessionInvoice(sessionId);
      setInvoice(data);
    } catch (err) {
      setInvoiceError(
        err instanceof Error ? err.message : "Invoice not available for this session"
      );
    } finally {
      setInvoiceLoading(false);
    }
  };

  const handleStop = async (s: MergedSession) => {
    setStoppingId(s.id);
    try {
      await api.stopSessionCommand({ session_id: s.id });
    } catch {
      await api.remoteStop(s.chargePointId, {
        sessionId: Number(s.id) || undefined,
        externalTxId: s.externalTxId,
      });
    } finally {
      setStoppingId(null);
      onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      {invoiceError && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{invoiceError}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {/* GST Invoice Modal/Card */}
      {invoice && (
        <Card className="p-5 border border-accent/40 shadow-surface">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-base font-semibold flex items-center gap-2">
                <Receipt className="w-4 h-4 text-accent" />
                GST Tax Invoice {invoice.invoice_number ? `#${invoice.invoice_number}` : ""}
              </h3>
              <p className="text-xs text-muted mt-0.5">
                Session #{invoice.session_id} • {invoice.station_name || invoice.charge_point_id}
              </p>
            </div>
            <CloseButton onPress={() => setInvoice(null)} aria-label="Close invoice" />
          </div>
          <Separator className="my-3" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div>
              <div className="text-xs text-muted">Energy</div>
              <div className="font-semibold tabular-nums">
                {Number(invoice.energy_kwh ?? 0).toFixed(3)} kWh
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Base Amount</div>
              <div className="font-semibold tabular-nums">
                {invoice.currency || "INR"} {Number(invoice.base_amount ?? 0).toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">CGST (9%) + SGST (9%)</div>
              <div className="font-semibold tabular-nums">
                {invoice.currency || "INR"}{" "}
                {Number(
                  invoice.total_gst ??
                    Number(invoice.cgst_9 ?? 0) + Number(invoice.sgst_9 ?? 0)
                ).toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted">Total Payable</div>
              <div className="font-bold text-accent tabular-nums">
                {invoice.currency || "INR"} {Number(invoice.total_amount ?? 0).toFixed(2)}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Charging Sessions */}
      <Card className="p-4 border border-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold">Charging Sessions</h2>
            <p className="text-xs text-muted">
              Active and historical sessions synced from OCPI &amp; CSMS
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "active", "completed"] as const).map((f) => (
              <Button
                key={f}
                size="sm"
                variant={statusFilter === f ? "primary" : "tertiary"}
                onPress={() => setStatusFilter(f)}
                className="capitalize h-7 px-2.5 text-xs"
              >
                {f}
              </Button>
            ))}
            {invoiceLoading && <Spinner size="sm" />}
          </div>
        </div>

        <SearchField
          value={query}
          onChange={setQuery}
          aria-label="Filter sessions"
          className="mb-3"
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Filter by station, charger ID, or RFID tag..." />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>

        {filteredSessions.length === 0 ? (
          <div className="text-center py-10 text-sm text-muted">
            No charging sessions match your filter.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredSessions.map((s) => {
              const isActive = ["ACTIVE", "CHARGING", "STARTED", "IN_PROGRESS"].includes(
                s.status
              );
              return (
                <div
                  key={s.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-secondary border border-border"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Zap className="w-4 h-4 text-accent" />
                      <span className="font-semibold text-sm">{s.stationName}</span>
                      <Chip
                        size="sm"
                        variant="soft"
                        color={isActive ? "success" : "default"}
                      >
                        {s.status}
                      </Chip>
                    </div>
                    <div className="text-xs text-muted">
                      Charger: <span className="font-medium text-foreground">{s.chargePointId}</span> •
                      Token: <span className="font-medium text-foreground">{s.idTag}</span> •
                      Duration: <span className="tabular-nums">{formatDuration(s.startTime, s.endTime)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-sm font-bold tabular-nums">
                        {s.kwh.toFixed(3)} kWh
                      </div>
                      <div className="text-xs text-muted tabular-nums">
                        {s.currency} {s.totalCost.toFixed(2)}
                      </div>
                    </div>

                    {isActive ? (
                      <Button
                        size="sm"
                        variant="danger"
                        isDisabled={stoppingId === s.id}
                        onPress={() => handleStop(s)}
                      >
                        <Square className="w-3.5 h-3.5" />
                        Stop
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onPress={() => handleViewInvoice(s.id)}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        GST Invoice
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* OCPI CDRs */}
      <Card className="p-4">
        <div className="mb-4">
          <h2 className="text-base font-semibold">Charge Detail Records (OCPI CDRs)</h2>
          <p className="text-xs text-muted">
            Finalized billing records from `/ocpi/2.2.1/cdrs`
          </p>
        </div>

        {cdrs.length === 0 ? (
          <div className="text-center py-8 text-sm text-muted">
            No finalized CDRs yet. Completed sessions generate CDRs automatically.
          </div>
        ) : (
          <div className="space-y-2.5">
            {cdrs.map((cdr) => (
              <div
                key={cdr.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-surface-secondary border border-border"
              >
                <div>
                  <div className="font-semibold text-sm">
                    {cdr.cdr_location?.name || `CDR #${cdr.id}`}
                  </div>
                  <div className="text-xs text-muted">
                    {new Date(cdr.start_date_time).toLocaleString()} • Token:{" "}
                    {cdr.cdr_token?.uid || "—"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold tabular-nums">
                    {Number(cdr.total_energy).toFixed(3)} kWh
                  </div>
                  <div className="text-xs text-accent font-semibold tabular-nums">
                    {cdr.currency} {Number(cdr.total_cost?.incl_vat ?? cdr.total_cost?.excl_vat ?? 0).toFixed(2)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
