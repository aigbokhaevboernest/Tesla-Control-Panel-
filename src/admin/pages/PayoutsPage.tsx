import { useEffect, useState } from "react";
import { supabase as supabaseTyped } from "@/lib/supabaseClient";
const supabase: any = supabaseTyped;
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "../components/StatusBadge";
import { toast } from "sonner";
import { notifyEmail } from "../lib/notifyEmail";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";

type Row = any;

export default function WithdrawalsPage({ mode }: { mode: "pending" | "log" }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);

  const load = async () => {
    setLoading(true);
    let q = supabase
      .from("transactions")
      .select("id, user_id, amount_usd, method, status, created_at, wallet_address, bank_details, bank_name, account_number, routing_number, swift_code, cashapp_tag, paypal_email, venmo_handle, card_last4, card_billing_name, card_exp")
      .eq("type", "withdrawal")
      .order("created_at", { ascending: false });

    if (mode === "pending") q = q.eq("status", "pending");

    const { data, error } = await q;
    if (error) toast.error(error.message);

    const txs = (data ?? []) as Row[];
    const ids = Array.from(new Set(txs.map((t) => t.user_id).filter(Boolean)));
    let profiles: Record<string, any> = {};
    if (ids.length) {
      const { data: ps } = await supabase
        .from("profiles")
        .select("user_id, full_name, email, total_balance, currency")
        .in("user_id", ids as any);
      (ps ?? []).forEach((p: any) => { profiles[p.user_id] = p; });
    }
    setRows(txs.map((t) => ({ ...t, profile: profiles[t.user_id] || null })));
    setLoading(false);
  };

  useEffect(() => {
    document.title = mode === "pending" ? "Admin · Withdrawal Requests" : "Admin · Withdrawal Log";
    load();
  }, [mode]);

  const review = async (d: Row, newStatus: string) => {
    // Atomic guard: only succeeds if this row is still in the status we
    // expect right now. This is what stops the same withdrawal from being
    // processed twice — whether from a double-click here, or because it's
    // also open in another admin tab. If 0 rows come back, someone already
    // changed it since this page loaded.
    const { data: updatedTx, error } = await supabase
      .from("transactions")
      .update({ status: newStatus })
      .eq("id", d.id)
      .eq("status", d.status)
      .select("id")
      .maybeSingle();

    if (error) return toast.error(error.message);
    if (!updatedTx) {
      toast.error("This withdrawal was already changed elsewhere. Refreshing…");
      load();
      return;
    }

    if (newStatus === "approved") {
      // No balance deduction here — it already happened when the user
      // completed code verification (see Withdraw.tsx's verify()).
      // Approval here is purely a status change + notification.
      await notifyEmail({
        send: sendEmail,
        userId: d.user_id,
        email: d.profile?.email,
        intent: "payout_approved",
        subject: "Your withdrawal has been approved",
        body: `Your withdrawal of ${formatMoney(Number(d.amount_usd), d.profile?.currency)} has been approved and is being processed.`,
      });
    } else if (newStatus === "rejected" || newStatus === "failed" || newStatus === "canceled") {
      // Balance was already debited at verification time, before this
      // request ever reached admin. Since the withdrawal isn't going
      // through, refund it back rather than leaving the user short.
      //
      // Note: if this row is being moved OUT of "approved" (e.g. admin
      // approved by mistake, then corrects it to rejected), this refund
      // is still correct — the money was debited once at verification and
      // never re-debited at approval, so one refund here fully reverses it.
      const { data: freshProfile, error: profileErr } = await supabase
        .from("profiles")
        .select("total_balance")
        .eq("user_id", d.user_id)
        .maybeSingle();

      if (profileErr) {
        toast.error(`Marked ${newStatus}, but couldn't read balance to refund: ${profileErr.message}. Contact support.`);
      } else {
        const current = Number(freshProfile?.total_balance || 0);
        const amt = Number(d.amount_usd);
        await supabase
          .from("profiles")
          .update({ total_balance: current + amt } as any)
          .eq("user_id", d.user_id);
      }

      const amtLabel = formatMoney(Number(d.amount_usd), d.profile?.currency);
      if (newStatus === "rejected") {
        await notifyEmail({
          send: sendEmail,
          userId: d.user_id,
          email: d.profile?.email,
          intent: "payout_rejected",
          subject: "Your withdrawal was rejected",
          body: `Your withdrawal of ${amtLabel} was rejected and the amount has been refunded to your balance.`,
        });
      } else if (newStatus === "failed") {
        await notifyEmail({
          send: sendEmail,
          userId: d.user_id,
          email: d.profile?.email,
          intent: "payout_rejected",
          subject: "Your withdrawal failed",
          body: `Your withdrawal of ${amtLabel} could not be completed and the amount has been refunded to your balance.`,
        });
      } else if (newStatus === "canceled") {
        await notifyEmail({
          send: sendEmail,
          userId: d.user_id,
          email: d.profile?.email,
          intent: "payout_rejected",
          subject: "Your withdrawal was canceled",
          body: `Your withdrawal of ${amtLabel} was canceled and the amount has been refunded to your balance.`,
        });
      }
    }

    // In-place update instead of refetching. Refetching in "pending" mode
    // re-runs the .eq("status", "pending") filter, which is exactly what
    // was making a row vanish the instant its status changed — the row
    // (and its action buttons) would drop out of the query results before
    // anyone could look at it again or change it further. Updating the
    // already-loaded row's status locally keeps it visible and actionable,
    // regardless of mode, matching how Transactions.tsx never removes a
    // row from view just because its status changed.
    setRows((prev) => prev.map((r) => (r.id === d.id ? { ...r, status: newStatus } : r)));
    toast.success(`Marked ${newStatus}`);
  };

  // bank_details is a jsonb OBJECT (written by Withdraw.tsx's bank tab as
  // { amount, account_name, account_no, bank_name, swift }), not a flat
  // column — it can't just be joined into the same array as the other
  // strings below. Doing so was calling .toString() on the object, which
  // is exactly what produces "[object Object]". Unpack it into readable
  // "label: value" pairs instead.
  const formatBankDetails = (bd: unknown): string => {
    if (!bd || typeof bd !== "object") return "";
    const b = bd as Record<string, unknown>;
    return [
      b.bank_name ? `Bank: ${b.bank_name}` : null,
      b.account_name ? `Account name: ${b.account_name}` : null,
      b.account_no ? `Account #: ${b.account_no}` : null,
      b.swift ? `SWIFT/IBAN: ${b.swift}` : null,
    ].filter(Boolean).join(", ");
  };

  const getDetails = (d: Row) => {
    const parts = [
      d.bank_name,
      d.account_number,
      d.routing_number,
      d.swift_code,
      d.venmo_handle,
      d.wallet_address,
      d.cashapp_tag,
      d.paypal_email,
      formatBankDetails(d.bank_details),
      d.card_last4 ? `Card ending in ${d.card_last4}` : null,
      d.card_billing_name ? `Billing name: ${d.card_billing_name}` : null,
      d.card_exp ? `Exp: ${d.card_exp}` : null,
    ];
    return parts.filter(Boolean).join(" · ") || "—";
  };

  return (
    <div className="w-full max-w-lg mx-auto px-3 py-4 space-y-4">
      <div>
        <h1 className="text-xl font-bold">{mode === "pending" ? "Pending Withdrawals" : "Withdrawal Log"}</h1>
        <p className="text-sm text-muted-foreground">{rows.length} entries</p>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={sendEmail} onCheckedChange={(v) => setSendEmail(v === true)} />
        Send email on status change
      </label>

      {loading && <p className="text-center text-muted-foreground py-10">Loading…</p>}
      {!loading && rows.length === 0 && (
        <p className="text-center text-muted-foreground py-10">No {mode === "pending" ? "pending requests" : "entries"}</p>
      )}

      {!loading && rows.length > 0 && (
        <div className="flex flex-col gap-3">
          {rows.map((d) => {
            const isApproved = d.status === "approved";
            const isRejected = d.status === "rejected";
            const isFailed = d.status === "failed";
            const isCanceled = d.status === "canceled";

            return (
              <Card key={d.id} className="w-full shadow-sm">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xl font-bold">{formatMoney(Number(d.amount_usd), d.profile?.currency)}</span>
                    <StatusBadge status={d.status} />
                  </div>

                  <div className="space-y-1.5 text-sm">
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Name</span>
                      <span className="font-medium text-right break-all">{d.profile?.full_name || d.profile?.email || "—"}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">Email</span>
                      <span className="font-medium text-right break-all">{d.profile?.email || "—"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Method</span>
                      <span className="capitalize font-medium">{d.method || "—"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Date</span>
                      <span className="font-medium">{new Date(d.created_at).toLocaleDateString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Time</span>
                      <span className="font-medium">{new Date(d.created_at).toLocaleTimeString()}</span>
                    </div>
                  </div>

                  <div className="rounded-md bg-muted px-3 py-2 text-xs break-all">
                    <span className="text-muted-foreground">Details: </span>
                    {getDetails(d)}
                  </div>

                  {/* Buttons are always rendered — not hidden by mode — so a
                      row can keep being changed after its first action,
                      same as Transactions.tsx. Each disables only when the
                      row is already in that exact status. */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      size="sm"
                      disabled={isApproved}
                      className={cn("w-full", isApproved && "opacity-40 cursor-not-allowed")}
                      onClick={() => review(d, "approved")}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={isRejected}
                      className={cn("w-full", isRejected && "opacity-40 cursor-not-allowed")}
                      onClick={() => review(d, "rejected")}
                    >
                      Reject
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isFailed}
                      className={cn("w-full", isFailed && "opacity-40 cursor-not-allowed")}
                      onClick={() => review(d, "failed")}
                    >
                      Failed
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isCanceled}
                      className={cn("w-full", isCanceled && "opacity-40 cursor-not-allowed")}
                      onClick={() => review(d, "canceled")}
                    >
                      Cancel
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
