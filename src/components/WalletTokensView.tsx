import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Chip,
  Input,
  Label,
  TextField,
} from "@heroui/react";
import { CreditCard, Plus, ShieldCheck, User, Wallet } from "lucide-react";
import { api } from "../api/client";
import type { CsmsUser, OcpiToken } from "../types/ocpi";

interface WalletTokensViewProps {
  tokens: OcpiToken[];
  users: CsmsUser[];
  selectedTokenUid: string;
  onSelectTokenUid: (uid: string) => void;
  onRefresh: () => void;
}

export function WalletTokensView({
  tokens,
  users,
  selectedTokenUid,
  onSelectTokenUid,
  onRefresh,
}: WalletTokensViewProps) {
  const [newTag, setNewTag] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [creating, setCreating] = useState(false);
  const [authStatus, setAuthStatus] = useState<{
    type: "success" | "danger";
    message: string;
  } | null>(null);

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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Tokens & Drivers */}
      <div className="lg:col-span-7 space-y-6">
        {authStatus && (
          <Alert status={authStatus.type}>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{authStatus.message}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}

        <Card className="p-4">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-accent" />
                OCPI RFID & eMSP Tokens
              </h2>
              <p className="text-xs text-muted">
                Select your active token for remote Start/Stop commands
              </p>
            </div>
          </div>

          {tokens.length === 0 ? (
            <div className="text-sm text-muted py-6 text-center">
              No OCPI tokens found. Register one on the right to get started.
            </div>
          ) : (
            <div className="space-y-2.5">
              {tokens.map((t) => {
                const isSelected = t.uid === selectedTokenUid;
                return (
                  <div
                    key={`${t.country_code}-${t.party_id}-${t.uid}`}
                    className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border ${
                      isSelected
                        ? "border-accent bg-accent-soft/15"
                        : "border-border bg-surface-secondary"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm">{t.uid}</span>
                        <Chip
                          size="sm"
                          variant="soft"
                          color={t.valid ? "success" : "danger"}
                        >
                          {t.valid ? "Valid" : "Blocked"}
                        </Chip>
                        {isSelected && (
                          <Chip size="sm" variant="primary" color="accent">
                            Active
                          </Chip>
                        )}
                      </div>
                      <div className="text-xs text-muted mt-0.5">
                        {t.issuer} • {t.country_code}/{t.party_id} • {t.type}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onPress={() => handleAuthorizeCheck(t.uid)}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verify
                      </Button>
                      <Button
                        size="sm"
                        variant={isSelected ? "secondary" : "primary"}
                        onPress={() => onSelectTokenUid(t.uid)}
                      >
                        {isSelected ? "Selected" : "Use Token"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="text-base font-semibold flex items-center gap-2 mb-3">
            <User className="w-4 h-4 text-accent" />
            Driver Accounts & Wallet Balances
          </h2>
          {users.length === 0 ? (
            <div className="text-sm text-muted py-4 text-center">
              No driver profiles registered yet.
            </div>
          ) : (
            <div className="space-y-2">
              {users.map((u) => (
                <div
                  key={u.id_tag}
                  className="flex items-center justify-between p-3 rounded-xl bg-surface-secondary border border-border"
                >
                  <div>
                    <div className="font-semibold text-sm">{u.name}</div>
                    <div className="text-xs text-muted">
                      Tag: {u.id_tag} {u.email ? `• ${u.email}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 font-bold text-sm tabular-nums text-success">
                    <Wallet className="w-4 h-4" />
                    INR {Number(u.wallet_balance ?? 0).toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Right: Virtual RFID Card + Register New Driver / Token */}
      <div className="lg:col-span-5 space-y-4">
        <Card className="p-5 bg-accent text-accent-foreground border border-accent shadow-surface">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider opacity-80 font-semibold">
              VoltGrid eMSP Pass
            </span>
            <ShieldCheck className="w-5 h-5 opacity-90" />
          </div>
          <div className="mt-5 font-mono text-xl font-bold tracking-wider">
            {selectedTokenUid || "TAG-001"}
          </div>
          <div className="mt-4 flex items-center justify-between text-xs opacity-90">
            <span>
              {users.find((u) => u.id_tag === selectedTokenUid)?.name || "Active Driver"}
            </span>
            <span className="font-semibold tabular-nums">
              INR{" "}
              {Number(
                users.find((u) => u.id_tag === selectedTokenUid)?.wallet_balance ?? 0
              ).toFixed(2)}
            </span>
          </div>
        </Card>

        <Card className="p-5 border border-border">
          <h2 className="text-base font-semibold mb-1">Register Driver & Token</h2>
          <p className="text-xs text-muted mb-4">
            Creates a driver profile (`/api/users`) and provisions an OCPI 2.2.1 token
          </p>

          <form onSubmit={handleCreateDriverAndToken} className="space-y-4">
            <TextField
              value={newTag}
              onChange={setNewTag}
              isRequired
            >
              <Label>RFID / Token UID</Label>
              <Input placeholder="e.g. TAG-EV-101" />
            </TextField>

            <TextField
              value={newName}
              onChange={setNewName}
              isRequired
            >
              <Label>Driver Name</Label>
              <Input placeholder="e.g. Arjun Sen" />
            </TextField>

            <TextField
              value={newEmail}
              onChange={setNewEmail}
              type="email"
            >
              <Label>Email (optional)</Label>
              <Input placeholder="driver@example.com" />
            </TextField>

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isDisabled={creating || !newTag.trim() || !newName.trim()}
            >
              <Plus className="w-4 h-4" />
              {creating ? "Registering..." : "Register Driver & Token"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
