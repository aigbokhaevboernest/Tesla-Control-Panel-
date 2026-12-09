import { useEffect, useMemo, useState } from "react";
import { supabase as supabaseTyped } from "@/lib/supabaseClient";
const supabase: any = supabaseTyped;
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "../components/StatusBadge";
import { toast } from "sonner";
import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { formatMoney } from "@/lib/currency";
import { notifyEmail } from "../lib/notifyEmail";

type Tx = {
  id: string;
  user_id: string;
  amount_usd: number;
  status: string;
  method?: string;
  type: "deposit" | "withdrawal";
  auth_code_verified?: boolean;
  created_at: string;
  profiles?: { full_name?: string; email?: string; currency?: string };
};

type PendingAction = {
  tx: Tx;
  newStatus: "approved" | "rejected";
};

export default function TransactionsPage() {
  const [rows, setRows] = useState<Tx[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("all");
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data: txData, error } = await supabase
      .from("transactions")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }

    const userIds = [...new Set((txData ?? []).map((t: any) => t.user_id))];
    let profileMap: Record<string, { full_name: string; email: string; currency: string }> = {};

    if (userIds.length) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, full_name, email, currency")
        .in("user_id", userIds);

      (profiles ?? []).forEach((p: any) => {
        profileMap[p.user_id] = {
          full_name: p.full_name,
          email: p.email,
          currency: p.currency,
        };
      });
    }

    const merged = (txData ?? []).map((t: any) => ({
      ...t,
      profiles: profileMap[t.user_id] ?? null,
    }));

    setRows(merged as Tx[]);
    setLoading(false);
  };

  useEffect(() => {
    document.title = "Admin · Transactions";
    load();
  }, []);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (status !== "all" && r.status !== status) return false;
      if (type !== "all" && r.type !== type) return false;
      return true;
    });
  }, [rows, status, type]);

  const openConfirm = (tx: Tx, newStatus: "approved" | "rejected") => {
    setSendEmail(true);
    setPending({ tx, newStatus });
  };

  const closeConfirm = () => {
    if (busy) return;
    setPending(null);
  };

  const confirmReview = async () => {
    if (!pending || busy) return;
    const { tx, newStatus } = pending;
    setBusy(true);

    try {
      // Atomic guard: only matches if still pending
      const { data: updatedTx, error } = await supabase
        .from("transactions")
        .update({ status: newStatus })
        .eq("id", tx.id)
        .eq("status", "pending")
        .select("id, auth_code_verified")
        .maybeSingle();

      if (error) {
        toast.error(error.message);
        return;
      }
      if (!updatedTx) {
        toast.error("This transaction was already processed elsewhere.");
        setPending(null);
        load();
        return;
      }

      const amt = Number(tx.amount_usd);

      if (tx.type === "deposit" && newStatus === "approved") {
        // Deposits credit balance on approve
        const { data: p, error: profileErr } = await supabase
          .from("profiles")
          .select("total_balance, deposit")
          .eq("user_id", tx.user_id)
          .maybeSingle();

        if (profileErr || !p) {
          toast.error("Approved, but couldn't load profile to update balance. Contact support.");
        } else {
          await supabase
            .from("profiles")
            .update({
              total_balance: Number((p as any).total_balance || 0) + amt,
              deposit: Number((p as any).deposit || 0) + amt,
            })
            .eq("user_id", tx.user_id);
        }
      }

      // Withdrawals: balance is debited ONLY when the user finishes the code gate
      // (auth_code_verified) and the tx enters pending. Approve must NOT debit again.
      // Reject/cancel of a verified withdrawal refunds the held amount.
      if (tx.type === "withdrawal" && newStatus === "rejected") {
        const wasVerified = !!(updatedTx as any).auth_code_verified || !!tx.auth_code_verified;
        if (wasVerified) {
          const { data: p, error: profileErr } = await supabase
            .from("profiles")
            .select("total_balance")
            .eq("user_id", tx.user_id)
            .maybeSingle();

          if (profileErr || !p) {
            toast.error("Rejected, but couldn't refund balance. Contact support.");
          } else {
            await supabase
              .from("profiles")
              .update({
                total_balance: Number((p as any).total_balance || 0) + amt,
              })
              .eq("user_id", tx.user_id);
          }
        }
      }

      // Status-change email (only when the checkbox is on)
      const amtLabel = formatMoney(amt, tx.profiles?.currency);
      const isDeposit = tx.type === "deposit";

      if (newStatus === "approved") {
        await notifyEmail({
          send: sendEmail,
          userId: tx.user_id,
          email: tx.profiles?.email,
          intent: isDeposit ? "deposit_approved" : "payout_approved",
          subject: isDeposit
            ? "Your deposit has been approved"
            : "Your withdrawal has been approved",
          body: isDeposit
            ? `Your deposit of ${amtLabel} has been approved and credited to your account.`
            : `Your withdrawal of ${amtLabel} has been approved and is being processed.`,
        });
      } else {
        await notifyEmail({
          send: sendEmail,
          userId: tx.user_id,
          email: tx.profiles?.email,
          intent: isDeposit ? "deposit_rejected" : "payout_rejected",
          subject: isDeposit
            ? "Your deposit was rejected"
            : "Your withdrawal was rejected",
          body: isDeposit
            ? `Your deposit of ${amtLabel} was rejected.`
            : `Your withdrawal of ${amtLabel} was rejected and any held amount has been returned to your balance.`,
        });
      }

      toast.success(`Marked ${newStatus}`);
      setPending(null);
      load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-semibold">Transactions</h1>
        <p className="text-sm text-muted-foreground">{filtered.length} entries</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Select value={type} onValueChange={setType}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="deposit">Deposit</SelectItem>
            <SelectItem value="withdrawal">Withdrawal</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <p className="text-center text-muted-foreground py-10">Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="text-center text-muted-foreground py-10">No transactions</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((tx) => (
            <Card key={tx.id}>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {tx.profiles?.full_name || "—"}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {tx.profiles?.email || "—"}
                    </p>
                  </div>
                  <p className="text-sm font-bold shrink-0">
                    {tx.profiles?.currency} {Number(tx.amount_usd).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                  <span className="inline-flex items-center gap-1 capitalize font-medium text-foreground">
                    {tx.type === "deposit"
                      ? <ArrowDownToLine className="h-3.5 w-3.5 text-emerald-500" />
                      : <ArrowUpFromLine className="h-3.5 w-3.5 text-yellow-500" />}
                    {tx.type}
                  </span>
                  {tx.method && <span>· {tx.method}</span>}
                  <span>· {new Date(tx.created_at).toLocaleString()}</span>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <StatusBadge status={tx.status} />
                  {tx.status === "pending" && (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => openConfirm(tx, "approved")}>
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => openConfirm(tx, "rejected")}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!pending} onOpenChange={(open) => !open && closeConfirm()}>
        <DialogContent className="max-w-sm rounded-2xl sm:rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {pending?.newStatus === "approved" ? "Approve" : "Reject"} this{" "}
              {pending?.tx.type === "deposit" ? "deposit" : "withdrawal"}?
            </DialogTitle>
            <DialogDescription>
              {pending && (
                <>
                  {formatMoney(Number(pending.tx.amount_usd), pending.tx.profiles?.currency)}
                  {" · "}
                  {pending.tx.profiles?.full_name || pending.tx.profiles?.email || "User"}
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={sendEmail}
              onCheckedChange={(v) => setSendEmail(v === true)}
            />
            Send email notification
            {pending?.tx.profiles?.email ? ` to ${pending.tx.profiles.email}` : ""}
          </label>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={closeConfirm} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant={pending?.newStatus === "rejected" ? "destructive" : "default"}
              onClick={() => void confirmReview()}
              disabled={busy}
            >
              {busy
                ? "Working…"
                : pending?.newStatus === "approved"
                ? "Confirm approve"
                : "Confirm reject"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
