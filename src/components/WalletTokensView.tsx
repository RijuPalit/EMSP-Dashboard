import { useEffect, useState } from "react";
import {
  AlertCircle,
  BatteryCharging,
  CheckCircle2,
  CreditCard,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  Wallet,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import BlurText from "@/components/BlurText";
import CountUp from "@/components/CountUp";
import SpotlightCard from "@/components/SpotlightCard";
import { api } from "../api/client";
import type { CsmsUser, OcpiToken } from "../types/ocpi";

interface WalletTokensViewProps {
  tokens: OcpiToken[];
  users: CsmsUser[];
  selectedTokenUid: string;
  onSelectTokenUid: (uid: string) => void;
  onRefresh: () => void;
  vehicleCapacityKwh?: number | null;
  onUpdateVehicleCapacity?: (kwh: number | null) => void;
}

const EV_CAPACITY_PRESETS = [30, 40.5, 50.3, 60.5, 72.6] as const;

export function WalletTokensView({
  tokens,
  users,
  selectedTokenUid,
  onSelectTokenUid,
  onRefresh,
  vehicleCapacityKwh = null,
  onUpdateVehicleCapacity,
}: WalletTokensViewProps) {
  const [newTag, setNewTag] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [creating, setCreating] = useState(false);
  const [capacityInput, setCapacityInput] = useState(
    vehicleCapacityKwh != null && vehicleCapacityKwh > 0 ? String(vehicleCapacityKwh) : ""
  );
  const [authStatus, setAuthStatus] = useState<{
    type: "success" | "danger";
    message: string;
  } | null>(null);

  useEffect(() => {
    setCapacityInput(
      vehicleCapacityKwh != null && vehicleCapacityKwh > 0 ? String(vehicleCapacityKwh) : ""
    );
  }, [vehicleCapacityKwh]);

  const parsedCapacity = Number(capacityInput);
  const isCapacityValid = Number.isFinite(parsedCapacity) && parsedCapacity > 0;

  const handleSaveCapacity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCapacityValid) return;
    onUpdateVehicleCapacity?.(Math.round(parsedCapacity * 10) / 10);
  };

  const handleClearCapacity = () => {
    setCapacityInput("");
    onUpdateVehicleCapacity?.(null);
  };

  const selectedDriver = users.find((u) => u.id_tag === selectedTokenUid);
  const selectedBalance = Number(selectedDriver?.wallet_balance ?? 0);

  const handleCreateDriverAndToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTag.trim() || !newName.trim()) return;
    setCreating(true);
    setAuthStatus(null);
    try {
      await Promise.allSettled([
        api.createUser({
          id_tag: newTag.trim(),
          name: newName.trim(),
          email: newEmail.trim() || undefined,
          wallet_balance: 1000,
        }),
        api.putOcpiToken("IN", "WBS", newTag.trim(), {
          uid: newTag.trim(),
          valid: true,
          issuer: "WBSEDCL eMSP",
        }),
      ]);
      onSelectTokenUid(newTag.trim());
      setNewTag("");
      setNewName("");
      setNewEmail("");
      setAuthStatus({
        type: "success",
        message: `Registered driver & OCPI token ${newTag.trim()}.`,
      });
      onRefresh();
    } catch (err) {
      setAuthStatus({
        type: "danger",
        message: err instanceof Error ? err.message : "Failed to register token",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleAuthorizeCheck = async (uid: string) => {
    setAuthStatus(null);
    try {
      const res = await api.authorizeToken(uid);
      setAuthStatus({
        type: "success",
        message: `Token ${uid} authorized: ${res?.status_message || "ALLOWED"}`,
      });
    } catch (err) {
      setAuthStatus({
        type: "danger",
        message: err instanceof Error ? err.message : `Authorization failed for ${uid}`,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <BlurText
          text="Wallet & RFID Tokens"
          animateBy="words"
          direction="top"
          delay={40}
          className="text-xl font-semibold tracking-tight text-foreground"
        />
        <p className="text-sm text-muted-foreground mt-0.5">
          Manage OCPI 2.2.1 RFID credentials, driver profiles, and prepaid wallet balances
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Tokens & Drivers */}
        <div className="lg:col-span-7 space-y-6">
          {authStatus && (
            <Alert variant={authStatus.type === "danger" ? "destructive" : "default"}>
              {authStatus.type === "danger" ? (
                <AlertCircle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              )}
              <AlertDescription>{authStatus.message}</AlertDescription>
            </Alert>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-primary" />
                OCPI RFID &amp; eMSP Tokens
              </CardTitle>
              <CardDescription>
                Select your active token for remote Start/Stop commands
              </CardDescription>
            </CardHeader>

            <CardContent>
              {tokens.length === 0 ? (
                <div className="text-sm text-muted-foreground py-6 text-center">
                  No OCPI tokens found. Register one on the right to get started.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {tokens.map((t) => {
                    const isSelected = t.uid === selectedTokenUid;
                    return (
                      <div
                        key={`${t.country_code}-${t.party_id}-${t.uid}`}
                        className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border transition-colors ${
                          isSelected
                            ? "border-primary bg-primary/5"
                            : "border-border bg-muted/40"
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm font-mono">{t.uid}</span>
                            <Badge
                              variant={t.valid ? "secondary" : "destructive"}
                              className={
                                t.valid
                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                                  : undefined
                              }
                            >
                              {t.valid ? "Valid" : "Blocked"}
                            </Badge>
                            {isSelected && <Badge>Active</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground mt-1">
                            {t.issuer} • {t.country_code}/{t.party_id} • {t.type}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleAuthorizeCheck(t.uid)}
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Verify
                          </Button>
                          <Button
                            size="sm"
                            variant={isSelected ? "secondary" : "default"}
                            onClick={() => onSelectTokenUid(t.uid)}
                          >
                            {isSelected ? "Selected" : "Use Token"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <User className="w-4 h-4 text-primary" />
                Driver Accounts &amp; Wallet Balances
              </CardTitle>
            </CardHeader>
            <CardContent>
              {users.length === 0 ? (
                <div className="text-sm text-muted-foreground py-4 text-center">
                  No driver profiles registered yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {users.map((u) => (
                    <div
                      key={u.id_tag}
                      className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border"
                    >
                      <div>
                        <div className="font-semibold text-sm">{u.name}</div>
                        <div className="text-xs text-muted-foreground">
                          Tag: <span className="font-mono">{u.id_tag}</span>{" "}
                          {u.email ? `• ${u.email}` : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 font-bold text-sm tabular-nums text-emerald-600 dark:text-emerald-400">
                        <Wallet className="w-4 h-4" />
                        INR {Number(u.wallet_balance ?? 0).toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Virtual RFID Card + Register New Driver / Token */}
        <div className="lg:col-span-5 space-y-4">
          <SpotlightCard
            theme="dark"
            spotlightColor="rgba(16, 185, 129, 0.35)"
            intensity={0.9}
            className="rounded-xl p-5 text-white"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-wider text-zinc-400 font-semibold">
                BharatGrid Pass
              </span>
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="mt-5 font-mono text-xl font-bold tracking-wider">
              {selectedTokenUid || "TAG-001"}
            </div>
            <div className="mt-4 flex items-center justify-between text-xs text-zinc-300">
              <span>{selectedDriver?.name || "Active Driver"}</span>
              <span className="font-semibold tabular-nums text-emerald-400 text-sm">
                <CountUp
                  to={selectedBalance}
                  decimals={2}
                  prefix="INR "
                  duration={0.8}
                />
              </span>
            </div>
          </SpotlightCard>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <BatteryCharging className="w-4 h-4 text-primary" />
                  EV Vehicle Battery Capacity
                </CardTitle>
                <Badge
                  variant={vehicleCapacityKwh ? "secondary" : "outline"}
                  className={
                    vehicleCapacityKwh
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 tabular-nums"
                      : undefined
                  }
                >
                  {vehicleCapacityKwh ? `${vehicleCapacityKwh} kWh` : "Not configured"}
                </Badge>
              </div>
              <CardDescription>
                Stored locally in your browser. Used to calculate charge % from kWh consumed
                when the charger does not report BMS SoC.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {EV_CAPACITY_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={vehicleCapacityKwh === preset ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs tabular-nums"
                    onClick={() => {
                      setCapacityInput(String(preset));
                      onUpdateVehicleCapacity?.(preset);
                    }}
                  >
                    {preset} kWh
                  </Button>
                ))}
              </div>

              <form onSubmit={handleSaveCapacity} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ev-battery-capacity">Battery Capacity (kWh)</Label>
                  <Input
                    id="ev-battery-capacity"
                    type="number"
                    step="0.1"
                    min="1"
                    value={capacityInput}
                    onChange={(e) => setCapacityInput(e.target.value)}
                    placeholder="e.g. 40.5"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="submit"
                    className="flex-1"
                    disabled={!isCapacityValid}
                  >
                    Save Capacity
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleClearCapacity}
                    disabled={!vehicleCapacityKwh && !capacityInput}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Register Driver &amp; Token</CardTitle>
              <CardDescription>
                Creates a driver profile (<code className="text-xs">/api/users</code>) and
                provisions an OCPI 2.2.1 token
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleCreateDriverAndToken} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="new-token-uid">RFID / Token UID</Label>
                  <Input
                    id="new-token-uid"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="e.g. TAG-EV-101"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-driver-name">Driver Name</Label>
                  <Input
                    id="new-driver-name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Arjun Sen"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-driver-email">Email (optional)</Label>
                  <Input
                    id="new-driver-email"
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="driver@example.com"
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full"
                  disabled={creating || !newTag.trim() || !newName.trim()}
                >
                  <Plus className="w-4 h-4" />
                  {creating ? "Registering..." : "Register Driver & Token"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
