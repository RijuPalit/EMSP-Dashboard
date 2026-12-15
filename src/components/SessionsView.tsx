import { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  FileText,
  Loader2,
  Receipt,
  Search,
  Square,
  X,
  Zap,
} from "lucide-react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import BlurText from "@/components/BlurText";
import CountUp from "@/components/CountUp";
import ShinyText from "@/components/ShinyText";
import { api } from "../api/client";
import type { MergedSession } from "../hooks/useEmspData";
import type { CsmsInvoice, OcpiCdr } from "../types/ocpi";
import { formatDuration } from "../utils/evHelpers";

interface SessionsViewProps {
  sessions: MergedSession[];
  cdrs: OcpiCdr[];
  onRefresh: () => void;
}

const ACTIVE_STATUSES = ["ACTIVE", "CHARGING", "STARTED", "IN_PROGRESS"];

export function SessionsView({ sessions, cdrs, onRefresh }: SessionsViewProps) {
  const [invoice, setInvoice] = useState<CsmsInvoice | null>(null);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "completed">("all");
  const [query, setQuery] = useState("");

  const stats = useMemo(() => {
    const activeCount = sessions.filter((s) => ACTIVE_STATUSES.includes(s.status)).length;
    const totalKwh = sessions.reduce((acc, s) => acc + (Number(s.kwh) || 0), 0);
    const totalCost = sessions.reduce((acc, s) => acc + (Number(s.totalCost) || 0), 0);
    const currency = sessions[0]?.currency || cdrs[0]?.currency || "INR";
    return {
      total: sessions.length,
      activeCount,
      totalKwh,
      totalCost,
      currency,
    };
  }, [sessions, cdrs]);

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      const isActive = ACTIVE_STATUSES.includes(s.status);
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
      {/* Header & KPI Summary */}
      <div className="flex flex-col gap-4">
        <div>
          <BlurText
            text="Sessions & Billing History"
            animateBy="words"
            direction="top"
            delay={40}
            className="text-xl font-semibold tracking-tight text-foreground"
          />
          <p className="text-sm text-muted-foreground mt-0.5">
            Live charging telemetry, remote session control, and finalized OCPI CDRs
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="py-4">
            <CardContent className="px-4">
              <div className="text-xs text-muted-foreground">Total Sessions</div>
              <div className="text-2xl font-bold tabular-nums mt-1">
                <CountUp to={stats.total} duration={0.8} />
              </div>
            </CardContent>
          </Card>

          <Card className="py-4">
            <CardContent className="px-4">
              <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-500" />
                Active Now
              </div>
              <div className="text-2xl font-bold tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
                <CountUp to={stats.activeCount} duration={0.8} />
              </div>
            </CardContent>
          </Card>

          <Card className="py-4">
            <CardContent className="px-4">
              <div className="text-xs text-muted-foreground">Energy Delivered</div>
              <div className="text-2xl font-bold tabular-nums mt-1">
                <CountUp to={stats.totalKwh} decimals={2} suffix=" kWh" duration={0.9} />
              </div>
            </CardContent>
          </Card>

          <Card className="py-4">
            <CardContent className="px-4">
              <div className="text-xs text-muted-foreground">Total Volume</div>
              <div className="text-2xl font-bold tabular-nums mt-1">
                <CountUp
                  to={stats.totalCost}
                  decimals={2}
                  prefix={`${stats.currency} `}
                  duration={0.9}
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {invoiceError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{invoiceError}</AlertDescription>
        </Alert>
      )}

      {/* GST Invoice Dialog */}
      <Dialog open={!!invoice} onOpenChange={(open) => !open && setInvoice(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-primary" />
              GST Tax Invoice {invoice?.invoice_number ? `#${invoice.invoice_number}` : ""}
            </DialogTitle>
            <DialogDescription>
              Session #{invoice?.session_id} •{" "}
              {invoice?.station_name || invoice?.charge_point_id}
            </DialogDescription>
          </DialogHeader>
          <Separator />
          {invoice && (() => {
            const currency = invoice.currency || "INR";
            const baseAmount = Number(invoice.energy_charges ?? invoice.base_amount ?? 0);
            const cgstPct = invoice.cgst_percent ?? 9;
            const sgstPct = invoice.sgst_percent ?? 9;
            const cgstAmt = Number(invoice.cgst_amount ?? invoice.cgst_9 ?? 0);
            const sgstAmt = Number(invoice.sgst_amount ?? invoice.sgst_9 ?? 0);
            const totalGst = Number(invoice.total_gst ?? cgstAmt + sgstAmt);
            const totalPayable = Number(invoice.total_paid ?? invoice.total_amount ?? 0);
            const startTime = invoice.started_at || invoice.start_time;
            const endTime = invoice.ended_at ?? invoice.end_time;

            return (
              <div className="space-y-4 py-2 text-sm">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-muted-foreground">Operator</div>
                    <div className="font-medium mt-0.5">
                      {invoice.cpo_name || "Connected OCPP Network"}
                      {invoice.cpo_gstin ? (
                        <span className="text-xs text-muted-foreground ml-1">
                          (GSTIN: {invoice.cpo_gstin})
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Driver / Token</div>
                    <div className="font-medium mt-0.5">
                      {invoice.user_name || "EV Driver"}
                      {invoice.id_tag ? (
                        <span className="font-mono text-xs text-muted-foreground ml-1.5">
                          ({invoice.id_tag})
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Tariff / Rate</div>
                    <div className="font-medium mt-0.5 tabular-nums">
                      {invoice.applied_rate_per_kwh != null
                        ? `${invoice.tariff_name || "Tariff"} • ${currency} ${invoice.applied_rate_per_kwh}/kWh`
                        : invoice.tariff_name || "—"}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Duration</div>
                    <div className="font-medium tabular-nums mt-0.5">
                      {startTime ? formatDuration(startTime, endTime) : "—"}
                    </div>
                  </div>
                </div>

                <Separator />

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-muted-foreground">Energy</div>
                    <div className="font-semibold tabular-nums mt-0.5">
                      {Number(invoice.energy_kwh ?? 0).toFixed(3)} kWh
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Base Amount</div>
                    <div className="font-semibold tabular-nums mt-0.5">
                      {currency} {baseAmount.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">
                      CGST ({cgstPct}%) + SGST ({sgstPct}%)
                    </div>
                    <div className="font-semibold tabular-nums mt-0.5">
                      {currency} {totalGst.toFixed(2)}
                      {(cgstAmt > 0 || sgstAmt > 0) && (
                        <span className="text-xs font-normal text-muted-foreground ml-1.5">
                          ({cgstAmt.toFixed(2)} + {sgstAmt.toFixed(2)})
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Total Payable</div>
                    <div className="font-bold text-primary tabular-nums mt-0.5">
                      {currency} {totalPayable.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Charging Sessions */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Charging Sessions</CardTitle>
              <CardDescription>
                Active and historical sessions synced from OCPI &amp; CSMS
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {invoiceLoading && (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              )}
              <Tabs
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as "all" | "active" | "completed")}
              >
                <TabsList>
                  <TabsTrigger value="all">All</TabsTrigger>
                  <TabsTrigger value="active">Active</TabsTrigger>
                  <TabsTrigger value="completed">Completed</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by station, charger ID, or RFID tag..."
              aria-label="Filter sessions"
              className="pl-9 pr-9"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {filteredSessions.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              No charging sessions match your filter.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Station &amp; Charger</TableHead>
                  <TableHead>Token</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead className="text-right">Energy</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSessions.map((s) => {
                  const isActive = ACTIVE_STATUSES.includes(s.status);
                  return (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Zap
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? "text-emerald-500" : "text-muted-foreground"
                            }`}
                          />
                          <div>
                            <div className="font-medium text-sm">{s.stationName}</div>
                            <div className="text-xs text-muted-foreground">
                              {s.chargePointId}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{s.idTag}</TableCell>
                      <TableCell>
                        {isActive ? (
                          <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30">
                            <ShinyText text={s.status} speed={2.5} />
                          </Badge>
                        ) : (
                          <Badge variant="secondary">{s.status}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums text-xs text-muted-foreground">
                        {formatDuration(s.startTime, s.endTime)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {s.kwh.toFixed(3)} kWh
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {s.currency} {s.totalCost.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-right">
                        {isActive ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={stoppingId === s.id}
                            onClick={() => handleStop(s)}
                          >
                            <Square className="w-3.5 h-3.5" />
                            Stop
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleViewInvoice(s.id)}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            GST Invoice
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* OCPI CDRs */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Charge Detail Records (OCPI CDRs)</CardTitle>
          <CardDescription>
            Finalized billing records from <code className="text-xs">/ocpi/2.2.1/cdrs</code>
          </CardDescription>
        </CardHeader>

        <CardContent>
          {cdrs.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">
              No finalized CDRs yet. Completed sessions generate CDRs automatically.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Location</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Token</TableHead>
                  <TableHead className="text-right">Energy</TableHead>
                  <TableHead className="text-right">Total Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cdrs.map((cdr) => (
                  <TableRow key={cdr.id}>
                    <TableCell className="font-medium">
                      {cdr.cdr_location?.name || `CDR #${cdr.id}`}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums">
                      {new Date(cdr.start_date_time).toLocaleString()}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {cdr.cdr_token?.uid || "—"}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {Number(cdr.total_energy).toFixed(3)} kWh
                    </TableCell>
                    <TableCell className="text-right font-semibold text-primary tabular-nums">
                      {cdr.currency}{" "}
                      {Number(
                        cdr.total_cost?.incl_vat ?? cdr.total_cost?.excl_vat ?? 0
                      ).toFixed(2)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
