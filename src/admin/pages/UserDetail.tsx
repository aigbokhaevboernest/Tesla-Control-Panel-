import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase as supabaseTyped } from "@/lib/supabaseClient";
const supabase: any = supabaseTyped;
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { StatusBadge } from "../components/StatusBadge";
import { BalanceModal } from "../components/BalanceModal";
import { BillingEmailModal } from "../components/BillingEmailModal";
import { toast } from "sonner";
import {
  Trash2, Ban, CheckCircle2, AlertTriangle, ArrowLeft, KeyRound, ShieldAlert,
  Sparkles, Briefcase, TrendingUp, TrendingDown, BarChart2, DollarSign, Mail, Gauge,
} from "lucide-react";
import { formatMoney } from "@/lib/currency";
import { notifyEmail } from "../lib/notifyEmail";

const ACCOUNT_LEVELS = ["Basic", "Veteran Account", "Master", "Ultimate Account", "Diamond Account"];
const genCode = () => Math.random().toString(36).slice(2, 10).toUpperCase();
type CodeType = "auth" | "cot" | "tax";

const genTradeId = () => Math.floor(10000000 + Math.random() * 90000000).toString();

const minifyHtml = (html: string) => html.replace(/\n\s*/g, "").replace(/>\s+</g, "><");

const codeLabel = (k: CodeType) => (k === "auth" ? "Auth Code" : k === "cot" ? "COT Code" : "Tax Code");

const codeEmailDefaults = (type: CodeType, code: string) => {
  const nameLower = type === "auth" ? "authentication" : type === "cot" ? "COT" : "tax";
  const nameTitle = type === "auth" ? "Authentication" : type === "cot" ? "COT" : "Tax";
  return {
    subject: `Your Withdrawal ${nameTitle} Code`,
    body: `<p style="margin:0 0 16px 0;">Enter ${nameLower} code to complete your withdrawal.</p>
<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:18px;text-align:center;margin:0 0 16px 0;">
  <p style="margin:0;font-size:26px;font-weight:700;letter-spacing:6px;color:#0f172a;font-family:monospace;">${code || "••••••"}</p>
</div>
<p style="margin:0;font-size:13px;color:#64748b;line-height:1.6;">If you did not request this withdrawal, please contact our support team immediately.</p>`,
  };
};

const TRADE_PAIRS: Record<string, string[]> = {
  "Major Forex Pairs": ["EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "USD/CAD", "AUD/USD", "NZD/USD"],
  "Minor Forex Pairs": [
    "EUR/GBP", "EUR/JPY", "EUR/CHF", "EUR/AUD", "EUR/CAD",
    "GBP/JPY", "GBP/CHF", "GBP/AUD", "GBP/CAD",
    "AUD/JPY", "AUD/CHF", "AUD/CAD", "NZD/JPY", "CAD/JPY",
  ],
  "Exotic Forex Pairs": [
    "USD/MXN", "USD/BRL", "USD/ZAR", "USD/TRY", "USD/SGD",
    "USD/HKD", "USD/NOK", "USD/SEK", "USD/DKK", "USD/PLN",
    "USD/HUF", "USD/CZK", "USD/THB", "USD/INR", "USD/CNY",
    "USD/AED", "USD/SAR", "USD/EGP", "USD/NGN", "USD/KES",
    "EUR/TRY", "EUR/NOK", "EUR/SEK", "EUR/PLN", "EUR/HUF",
    "GBP/NOK", "GBP/SEK", "GBP/TRY",
  ],
  "Crypto Pairs": [
    "BTC/USD", "ETH/USD", "BTC/EUR", "ETH/EUR",
    "BNB/USD", "XRP/USD", "SOL/USD", "ADA/USD",
    "DOGE/USD", "AVAX/USD", "DOT/USD", "MATIC/USD",
    "LTC/USD", "LINK/USD", "UNI/USD", "ATOM/USD",
    "BTC/USDT", "ETH/USDT", "BNB/USDT",
  ],
  "Stock Indices": [
    "S&P 500", "NASDAQ 100", "DOW JONES", "FTSE 100",
    "DAX 40", "CAC 40", "NIKKEI 225", "ASX 200",
    "HANG SENG", "EURO STOXX 50", "RUSSELL 2000",
  ],
  "Commodities": [
    "XAU/USD (Gold)", "XAG/USD (Silver)", "WTI Crude Oil",
    "Brent Crude Oil", "Natural Gas", "Copper", "Platinum", "Palladium",
  ],
};

const DURATION_SECONDS: Record<string, number> = {
  "30 seconds": 30, "1 minute": 60, "2 minutes": 120, "5 minutes": 300,
  "10 minutes": 600, "15 minutes": 900, "30 minutes": 1800,
  "1 hour": 3600, "2 hours": 7200, "4 hours": 14400,
  "8 hours": 28800, "12 hours": 43200, "1 day": 86400,
  "3 days": 259200, "1 week": 604800,
};
const TIME_DURATIONS = Object.keys(DURATION_SECONDS);

const fmtTime = (d: Date) =>
  d.toLocaleString("en-US", {
    month: "short", day: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).replace(",", "");

const ALL_CURRENCIES = [
  { code: "AED", name: "UAE Dirham" }, { code: "AFN", name: "Afghan Afghani" },
  { code: "ALL", name: "Albanian Lek" }, { code: "AMD", name: "Armenian Dram" },
  { code: "ANG", name: "Netherlands Antillean Guilder" }, { code: "AOA", name: "Angolan Kwanza" },
  { code: "ARS", name: "Argentine Peso" }, { code: "AUD", name: "Australian Dollar" },
  { code: "AWG", name: "Aruban Florin" }, { code: "AZN", name: "Azerbaijani Manat" },
  { code: "BAM", name: "Bosnia-Herzegovina Convertible Mark" }, { code: "BBD", name: "Barbadian Dollar" },
  { code: "BDT", name: "Bangladeshi Taka" }, { code: "BGN", name: "Bulgarian Lev" },
  { code: "BHD", name: "Bahraini Dinar" }, { code: "BIF", name: "Burundian Franc" },
  { code: "BMD", name: "Bermudan Dollar" }, { code: "BND", name: "Brunei Dollar" },
  { code: "BOB", name: "Bolivian Boliviano" }, { code: "BRL", name: "Brazilian Real" },
  { code: "BSD", name: "Bahamian Dollar" }, { code: "BTN", name: "Bhutanese Ngultrum" },
  { code: "BWP", name: "Botswanan Pula" }, { code: "BYN", name: "Belarusian Ruble" },
  { code: "BZD", name: "Belize Dollar" }, { code: "CAD", name: "Canadian Dollar" },
  { code: "CDF", name: "Congolese Franc" }, { code: "CHF", name: "Swiss Franc" },
  { code: "CLP", name: "Chilean Peso" }, { code: "CNY", name: "Chinese Yuan" },
  { code: "COP", name: "Colombian Peso" }, { code: "CRC", name: "Costa Rican Colón" },
  { code: "CUP", name: "Cuban Peso" }, { code: "CVE", name: "Cape Verdean Escudo" },
  { code: "CZK", name: "Czech Koruna" }, { code: "DJF", name: "Djiboutian Franc" },
  { code: "DKK", name: "Danish Krone" }, { code: "DOP", name: "Dominican Peso" },
  { code: "DZD", name: "Algerian Dinar" }, { code: "EGP", name: "Egyptian Pound" },
  { code: "ERN", name: "Eritrean Nakfa" }, { code: "ETB", name: "Ethiopian Birr" },
  { code: "EUR", name: "Euro" }, { code: "FJD", name: "Fijian Dollar" },
  { code: "FKP", name: "Falkland Islands Pound" }, { code: "GBP", name: "British Pound" },
  { code: "GEL", name: "Georgian Lari" }, { code: "GHS", name: "Ghanaian Cedi" },
  { code: "GIP", name: "Gibraltar Pound" }, { code: "GMD", name: "Gambian Dalasi" },
  { code: "GNF", name: "Guinean Franc" }, { code: "GTQ", name: "Guatemalan Quetzal" },
  { code: "GYD", name: "Guyanaese Dollar" }, { code: "HKD", name: "Hong Kong Dollar" },
  { code: "HNL", name: "Honduran Lempira" }, { code: "HRK", name: "Croatian Kuna" },
  { code: "HTG", name: "Haitian Gourde" }, { code: "HUF", name: "Hungarian Forint" },
  { code: "IDR", name: "Indonesian Rupiah" }, { code: "ILS", name: "Israeli New Shekel" },
  { code: "INR", name: "Indian Rupee" }, { code: "IQD", name: "Iraqi Dinar" },
  { code: "IRR", name: "Iranian Rial" }, { code: "ISK", name: "Icelandic Króna" },
  { code: "JMD", name: "Jamaican Dollar" }, { code: "JOD", name: "Jordanian Dinar" },
  { code: "JPY", name: "Japanese Yen" }, { code: "KES", name: "Kenyan Shilling" },
  { code: "KGS", name: "Kyrgystani Som" }, { code: "KHR", name: "Cambodian Riel" },
  { code: "KMF", name: "Comorian Franc" }, { code: "KPW", name: "North Korean Won" },
  { code: "KRW", name: "South Korean Won" }, { code: "KWD", name: "Kuwaiti Dinar" },
  { code: "KYD", name: "Cayman Islands Dollar" }, { code: "KZT", name: "Kazakhstani Tenge" },
  { code: "LAK", name: "Laotian Kip" }, { code: "LBP", name: "Lebanese Pound" },
  { code: "LKR", name: "Sri Lankan Rupee" }, { code: "LRD", name: "Liberian Dollar" },
  { code: "LSL", name: "Lesotho Loti" }, { code: "LYD", name: "Libyan Dinar" },
  { code: "MAD", name: "Moroccan Dirham" }, { code: "MDL", name: "Moldovan Leu" },
  { code: "MGA", name: "Malagasy Ariary" }, { code: "MKD", name: "Macedonian Denar" },
  { code: "MMK", name: "Myanmar Kyat" }, { code: "MNT", name: "Mongolian Tugrik" },
  { code: "MOP", name: "Macanese Pataca" }, { code: "MRU", name: "Mauritanian Ouguiya" },
  { code: "MUR", name: "Mauritian Rupee" }, { code: "MVR", name: "Maldivian Rufiyaa" },
  { code: "MWK", name: "Malawian Kwacha" }, { code: "MXN", name: "Mexican Peso" },
  { code: "MYR", name: "Malaysian Ringgit" }, { code: "MZN", name: "Mozambican Metical" },
  { code: "NAD", name: "Namibian Dollar" }, { code: "NGN", name: "Nigerian Naira" },
  { code: "NIO", name: "Nicaraguan Córdoba" }, { code: "NOK", name: "Norwegian Krone" },
  { code: "NPR", name: "Nepalese Rupee" }, { code: "NZD", name: "New Zealand Dollar" },
  { code: "OMR", name: "Omani Rial" }, { code: "PAB", name: "Panamanian Balboa" },
  { code: "PEN", name: "Peruvian Sol" }, { code: "PGK", name: "Papua New Guinean Kina" },
  { code: "PHP", name: "Philippine Peso" }, { code: "PKR", name: "Pakistani Rupee" },
  { code: "PLN", name: "Polish Zloty" }, { code: "PYG", name: "Paraguayan Guarani" },
  { code: "QAR", name: "Qatari Rial" }, { code: "RON", name: "Romanian Leu" },
  { code: "RSD", name: "Serbian Dinar" }, { code: "RUB", name: "Russian Ruble" },
  { code: "RWF", name: "Rwandan Franc" }, { code: "SAR", name: "Saudi Riyal" },
  { code: "SBD", name: "Solomon Islands Dollar" }, { code: "SCR", name: "Seychellois Rupee" },
  { code: "SDG", name: "Sudanese Pound" }, { code: "SEK", name: "Swedish Krona" },
  { code: "SGD", name: "Singapore Dollar" }, { code: "SHP", name: "Saint Helena Pound" },
  { code: "SLL", name: "Sierra Leonean Leone" }, { code: "SOS", name: "Somali Shilling" },
  { code: "SRD", name: "Surinamese Dollar" }, { code: "STN", name: "São Tomé & Príncipe Dobra" },
  { code: "SVC", name: "Salvadoran Colón" }, { code: "SYP", name: "Syrian Pound" },
  { code: "SZL", name: "Swazi Lilangeni" }, { code: "THB", name: "Thai Baht" },
  { code: "TJS", name: "Tajikistani Somoni" }, { code: "TMT", name: "Turkmenistani Manat" },
  { code: "TND", name: "Tunisian Dinar" }, { code: "TOP", name: "Tongan Paʻanga" },
  { code: "TRY", name: "Turkish Lira" }, { code: "TTD", name: "Trinidad & Tobago Dollar" },
  { code: "TWD", name: "New Taiwan Dollar" }, { code: "TZS", name: "Tanzanian Shilling" },
  { code: "UAH", name: "Ukrainian Hryvnia" }, { code: "UGX", name: "Ugandan Shilling" },
  { code: "USD", name: "US Dollar" }, { code: "UYU", name: "Uruguayan Peso" },
  { code: "UZS", name: "Uzbekistani Som" }, { code: "VES", name: "Venezuelan Bolívar" },
  { code: "VND", name: "Vietnamese Dong" }, { code: "VUV", name: "Vanuatu Vatu" },
  { code: "WST", name: "Samoan Tala" }, { code: "XAF", name: "Central African CFA Franc" },
  { code: "XCD", name: "East Caribbean Dollar" }, { code: "XOF", name: "West African CFA Franc" },
  { code: "XPF", name: "CFP Franc" }, { code: "YER", name: "Yemeni Rial" },
  { code: "ZAR", name: "South African Rand" }, { code: "ZMW", name: "Zambian Kwacha" },
  { code: "ZWL", name: "Zimbabwean Dollar" },
];

// ─── Generic Confirm + Email modal ────────────────────────────────────────
interface ConfirmEmailModalProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  sendEmail: boolean;
  onSendEmailChange: (v: boolean) => void;
  onConfirm: () => Promise<void>;
  confirmLabel?: string;
}

function ConfirmEmailModal({
  open, onOpenChange, title, description, sendEmail, onSendEmailChange, onConfirm, confirmLabel = "Confirm",
}: ConfirmEmailModalProps) {
  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async () => {
    setSubmitting(true);
    await onConfirm();
    setSubmitting(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
        <label className="flex items-center gap-2 text-sm py-2">
          <Checkbox checked={sendEmail} onCheckedChange={(v) => onSendEmailChange(v === true)} />
          Send email notification to user
        </label>
        <DialogFooter className="flex-row gap-2">
          <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button className="flex-1" onClick={handleConfirm} disabled={submitting}>
            {submitting ? "Saving…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Trade Topup Modal ────────────────────────────────────────────────────────
interface TradeTopupModalProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  user: any;
  onSaved: () => void;
}

function TradeTopupModal({ open, onOpenChange, user, onSaved }: TradeTopupModalProps) {
  // Fixed when the modal opens so the on-screen ID/times match the email.
  const [stamp, setStamp] = useState(() => ({ now: new Date(), tradeId: genTradeId() }));
  useEffect(() => {
    if (open) setStamp({ now: new Date(), tradeId: genTradeId() });
  }, [open]);
  const { now, tradeId } = stamp;

  const [pairGroup, setPairGroup] = useState("Major Forex Pairs");
  const [pair, setPair] = useState("EUR/USD");
  const [method, setMethod] = useState<"profit" | "loss">("profit");
  const [earnings, setEarnings] = useState("");
  const [amount, setAmount] = useState("");
  const [duration, setDuration] = useState("30 seconds");
  const [sendMail, setSendMail] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const execTime = fmtTime(now);
  const closeTime = fmtTime(new Date(now.getTime() + (DURATION_SECONDS[duration] ?? 30) * 1000));

  const currentBalance = Number(user?.total_balance ?? 0);
  const currentProfit = Number(user?.profit ?? 0);
  const earningsNum = parseFloat(earnings) || 0;
  const amountNum = parseFloat(amount) || 0;

  const handleSubmit = async () => {
    if (!earningsNum) return toast.error("Enter earnings/loss amount");
    if (!amountNum) return toast.error("Enter trade amount");
    if (method === "loss" && earningsNum > currentBalance) {
      return toast.error(`Loss cannot exceed current balance (${formatMoney(currentBalance, user?.currency)})`);
    }
    if (amountNum > currentBalance) {
      return toast.error(`Trade amount cannot exceed current balance (${formatMoney(currentBalance, user?.currency)})`);
    }

    setSubmitting(true);

    const profitDelta = method === "profit" ? earningsNum : -earningsNum;
    const newProfit = currentProfit + profitDelta;
    const newBalance = currentBalance + profitDelta;

    const { error: profileErr } = await (supabase as any)
      .from("profiles")
      .update({ total_balance: newBalance, profit: newProfit })
      .eq("user_id", user.user_id);

    if (profileErr) {
      setSubmitting(false);
      return toast.error(profileErr.message);
    }

    await (supabase as any).from("transactions").insert({
      user_id: user.user_id,
      type: "profit",
      method: `Trade · ${pair}`,
      amount: profitDelta,
      amount_usd: profitDelta,
      status: "completed",
      description: `Trade ID ${tradeId} · ${pair} · ${duration}`,
    });

    const isProfit = method === "profit";
    await notifyEmail({
      send: sendMail,
      userId: user.user_id,
      email: user.email,
      intent: "profit_added",
      subject: `Trade Execution Confirmation — ${pair}`,
      body: minifyHtml(`
<p style="margin:0 0 20px 0;">Your trade has been executed successfully on your account. Please review the details below.</p>

<table style="width:100%; border-collapse:collapse; margin-bottom:24px;">
  <tr style="background:#f8fafc;">
    <td style="padding:10px 14px; font-size:13px; color:#64748b; border-bottom:1px solid #e2e8f0; width:45%;">Trade ID</td>
    <td style="padding:10px 14px; font-size:13px; font-weight:600; color:#0f172a; border-bottom:1px solid #e2e8f0;">#${tradeId}</td>
  </tr>
  <tr>
    <td style="padding:10px 14px; font-size:13px; color:#64748b; border-bottom:1px solid #e2e8f0;">Trade Pair</td>
    <td style="padding:10px 14px; font-size:13px; font-weight:600; color:#0f172a; border-bottom:1px solid #e2e8f0;">${pair}</td>
  </tr>
  <tr style="background:#f8fafc;">
    <td style="padding:10px 14px; font-size:13px; color:#64748b; border-bottom:1px solid #e2e8f0;">Execution Time (UTC)</td>
    <td style="padding:10px 14px; font-size:13px; font-weight:600; color:#0f172a; border-bottom:1px solid #e2e8f0;">${execTime}</td>
  </tr>
  <tr>
    <td style="padding:10px 14px; font-size:13px; color:#64748b; border-bottom:1px solid #e2e8f0;">Closing Time (UTC)</td>
    <td style="padding:10px 14px; font-size:13px; font-weight:600; color:#0f172a; border-bottom:1px solid #e2e8f0;">${closeTime}</td>
  </tr>
  <tr style="background:#f8fafc;">
    <td style="padding:10px 14px; font-size:13px; color:#64748b; border-bottom:1px solid #e2e8f0;">Duration</td>
    <td style="padding:10px 14px; font-size:13px; font-weight:600; color:#0f172a; border-bottom:1px solid #e2e8f0;">${duration}</td>
  </tr>
  <tr>
    <td style="padding:10px 14px; font-size:13px; color:#64748b; border-bottom:1px solid #e2e8f0;">Amount Placed</td>
    <td style="padding:10px 14px; font-size:13px; font-weight:600; color:#0f172a; border-bottom:1px solid #e2e8f0;">${formatMoney(amountNum, user?.currency)}</td>
  </tr>
  <tr style="background:#f8fafc;">
    <td style="padding:10px 14px; font-size:13px; color:#64748b; border-bottom:1px solid #e2e8f0;">Result</td>
    <td style="padding:10px 14px; font-size:13px; font-weight:700; border-bottom:1px solid #e2e8f0; color:${isProfit ? "#16a34a" : "#dc2626"};">
      ${isProfit ? "+" : "-"}${formatMoney(earningsNum, user?.currency)} (${isProfit ? "Profit" : "Loss"})
    </td>
  </tr>
  <tr>
    <td style="padding:10px 14px; font-size:13px; color:#64748b;">Updated Balance</td>
    <td style="padding:10px 14px; font-size:13px; font-weight:700; color:#0f172a;">${formatMoney(newBalance, user?.currency)}</td>
  </tr>
</table>

<p style="margin:0 0 16px 0; font-size:13px; color:#64748b; line-height:1.6;">
  Your account balance has been updated to reflect this trade. Log in to your dashboard to view your full portfolio and transaction history.
</p>

<p style="margin:0; font-size:13px; color:#64748b;">
  If you have any questions or did not authorise this trade, please contact our support team immediately.
</p>`),
    });

    setSubmitting(false);
    toast.success(`Trade ${method === "profit" ? "profit" : "loss"} of ${formatMoney(earningsNum, user?.currency)} applied`);
    onOpenChange(false);
    onSaved();

    setEarnings("");
    setAmount("");
    setDuration("30 seconds");
    setSendMail(false);
  };

  const selectCls =
    "mt-1 w-full rounded-lg border border-input bg-[#E5E7EB] text-[#111111] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-24px)] max-w-md max-h-[90vh] p-0 gap-0 flex flex-col overflow-hidden rounded-2xl">
        {/* Fixed header */}
        <div
          className="shrink-0 flex items-center justify-between px-5 py-3 pr-12"
          style={{ background: "linear-gradient(135deg, #1e40af 0%, #3b82f6 100%)" }}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
              <BarChart2 className="w-4 h-4 text-white" />
            </div>
            <div>
              <DialogTitle className="text-white font-semibold text-sm">Trade Topup</DialogTitle>
              <p className="text-white/70 text-[10px]">Simulate a trade execution</p>
            </div>
          </div>
          <p className="text-white/60 text-[10px] font-mono">#{tradeId}</p>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-muted/40 p-2 text-center">
              <p className="text-[9px] text-muted-foreground uppercase tracking-wider mb-0.5">Balance</p>
              <p className="font-semibold text-[12px] text-emerald-600">{formatMoney(currentBalance, user?.currency)}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2 text-center">
              <p className="text-[9px] text-muted-foreground uppercase tracking-wider mb-0.5">Profit</p>
              <p className="font-semibold text-[12px] text-sky-600">{formatMoney(currentProfit, user?.currency)}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-2 text-center">
              <p className="text-[9px] text-muted-foreground uppercase tracking-wider mb-0.5">After</p>
              <p className={`font-semibold text-[12px] ${method === "profit" ? "text-emerald-600" : "text-red-500"}`}>
                {earningsNum
                  ? formatMoney(method === "profit" ? currentBalance + earningsNum : currentBalance - earningsNum, user?.currency)
                  : "—"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[11px]">Pair Group</Label>
              <select
                value={pairGroup}
                onChange={(e) => { setPairGroup(e.target.value); setPair(TRADE_PAIRS[e.target.value][0]); }}
                className={selectCls}
              >
                {Object.keys(TRADE_PAIRS).map((g) => (<option key={g} value={g}>{g}</option>))}
              </select>
            </div>
            <div>
              <Label className="text-[11px]">Trade Pair</Label>
              <select value={pair} onChange={(e) => setPair(e.target.value)} className={selectCls}>
                {TRADE_PAIRS[pairGroup].map((p) => (<option key={p} value={p}>{p}</option>))}
              </select>
            </div>
          </div>

          <div>
            <Label className="text-[11px]">Result</Label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMethod("profit")}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-[12px] font-semibold transition-all ${
                  method === "profit" ? "border-emerald-500 bg-emerald-500/10 text-emerald-600" : "border-border text-muted-foreground hover:border-emerald-400"
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" /> Profit
              </button>
              <button
                type="button"
                onClick={() => setMethod("loss")}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-[12px] font-semibold transition-all ${
                  method === "loss" ? "border-red-500 bg-red-500/10 text-red-600" : "border-border text-muted-foreground hover:border-red-400"
                }`}
              >
                <TrendingDown className="w-3.5 h-3.5" /> Loss
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[11px]">{method === "profit" ? "Profit Earned" : "Loss Amount"}</Label>
              <div className="relative mt-1">
                <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input type="number" min="0" step="0.01" value={earnings} onChange={(e) => setEarnings(e.target.value)} placeholder="0.00" className="pl-8" />
              </div>
              {method === "loss" && earningsNum > currentBalance && (<p className="text-[10px] text-red-500 mt-1">Exceeds balance</p>)}
            </div>
            <div>
              <Label className="text-[11px]">Amount Placed</Label>
              <div className="relative mt-1">
                <DollarSign className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className="pl-8" />
              </div>
              {amountNum > currentBalance && (<p className="text-[10px] text-red-500 mt-1">Exceeds balance</p>)}
            </div>
          </div>

          <div>
            <Label className="text-[11px]">Time Duration</Label>
            <select value={duration} onChange={(e) => setDuration(e.target.value)} className={selectCls}>
              {TIME_DURATIONS.map((d) => (<option key={d} value={d}>{d}</option>))}
            </select>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-muted/30 px-2.5 py-1.5">
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider">Execution</p>
                <p className="text-[10px] font-mono text-foreground">{execTime}</p>
              </div>
              <div className="rounded-lg bg-muted/30 px-2.5 py-1.5">
                <p className="text-[9px] text-muted-foreground uppercase tracking-wider">Closing</p>
                <p className="text-[10px] font-mono text-foreground">{closeTime}</p>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/20 px-3 py-2.5 text-[13px] cursor-pointer">
            <Checkbox checked={sendMail} onCheckedChange={(v) => setSendMail(v === true)} />
            <span>Send trade confirmation email</span>
          </label>
        </div>

        {/* Fixed footer */}
        <div className="shrink-0 flex gap-2 border-t border-border px-5 py-3">
          <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            className="flex-1"
            onClick={handleSubmit}
            disabled={submitting}
            style={{ background: "linear-gradient(135deg, #1e40af 0%, #3b82f6 100%)" }}
          >
            {submitting ? (
              <span className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                Applying…
              </span>
            ) : (`Apply ${method === "profit" ? "Profit" : "Loss"}`)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Withdrawal Code modal ───
interface CodeEmailModalProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  type: CodeType | null;
  code: string;
  userEmail?: string;
  onConfirm: (sendEmail: boolean) => Promise<void>;
}

function CodeEmailModal({ open, onOpenChange, type, code, userEmail, onConfirm }: CodeEmailModalProps) {
  const [sendEmail, setSendEmail] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) setSendEmail(true);
  }, [open, type, code]);

  if (!type) return null;
  const label = codeLabel(type);

  const handleConfirm = async () => {
    setSubmitting(true);
    await onConfirm(sendEmail);
    setSubmitting(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle>Save {label}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-xl bg-muted/40 p-3 text-center">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Code</p>
            <p className="font-mono font-bold text-lg tracking-widest">{code || "—"}</p>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={sendEmail} onCheckedChange={(v) => setSendEmail(v === true)} />
            Email this code to {userEmail || "the user"}
          </label>
        </div>

        <DialogFooter className="flex-row gap-2 pt-2">
          <Button variant="outline" className="flex-1" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button className="flex-1" onClick={handleConfirm} disabled={submitting}>
            {submitting ? "Saving…" : sendEmail ? "Save & Send" : "Save Code"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Custom Email Card ─────────────────────────────────────────────────────
function CustomEmailCard({ userId, userEmail }: { userId: string; userEmail?: string }) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!subject.trim()) return toast.error("Enter a subject");
    if (!body.trim()) return toast.error("Enter a message");
    setSending(true);

    const bodyHtml = body
      .trim()
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => `<p style="margin:0 0 12px 0;">${line}</p>`)
      .join("");

    await notifyEmail({
      send: true,
      userId,
      email: userEmail,
      intent: "custom_email",
      subject: subject.trim(),
      body: minifyHtml(bodyHtml),
    });

    setSending(false);
    toast.success("Email sent");
    setSubject("");
    setBody("");
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="h-4 w-4 text-blue-500" /> Custom Email
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          Send a one-off email to {userEmail || "this user"}.
        </p>
        <div>
          <Label className="text-[12px]">Subject</Label>
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Enter subject" className="mt-1" />
        </div>
        <div>
          <Label className="text-[12px]">Message</Label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={6}
            placeholder="Enter your message"
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <Button onClick={send} disabled={sending}>
          {sending ? (
            <span className="flex items-center gap-2">
              <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              Sending…
            </span>
          ) : ("Send Email")}
        </Button>
      </CardContent>
    </Card>
  );
}

// Turns a limit input string into a number (null = no limit). Returns undefined if invalid.
const parseLimitInput = (v: string): number | null | undefined => {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n === 0 ? null : n;
};

// ─── Main UserDetail ──────────────────────────────────────────────────────────
export default function UserDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [user, setUser] = useState<any>(null);
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [accountLevel, setAccountLevel] = useState<string>("Basic");
  const [selectedCurrency, setSelectedCurrency] = useState<string>("USD");
  const [codes, setCodes] = useState<Record<CodeType, string>>({ auth: "", cot: "", tax: "" });
  const [codeToggles, setCodeToggles] = useState<Record<CodeType, boolean>>({ auth: true, cot: false, tax: false });
  // Withdrawal limits (empty string = no limit)
  const [limits, setLimits] = useState({ min: "", max: "", daily: "" });
  const [savingLimits, setSavingLimits] = useState(false);
  const [traders, setTraders] = useState<any[]>([]);
  // Super Admin = has role "admin" in user_roles. Cannot be blocked or deleted.
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [assignedId, setAssignedId] = useState<string>("");
  const [balanceOpen, setBalanceOpen] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [codeModalState, setCodeModalState] = useState<{ open: boolean; type: CodeType | null; code: string }>({
    open: false, type: null, code: "",
  });

  const [confirmAction, setConfirmAction] = useState<null | "suspend" | "unsuspend" | "block" | "unblock" | "assign_trader" | "account_level">(null);
  const [confirmSendEmail, setConfirmSendEmail] = useState(true);

  const load = async () => {
    if (!id) return;
    const [{ data: u, error }, { data: c }, { data: tr }, { data: roles }] = await Promise.all([
      supabase.from("profiles").select("*").eq("user_id", id).single(),
      supabase.from("account_withdrawal_codes").select("*").eq("user_id", id).maybeSingle(),
      supabase.from("expert_traders").select("id, name, specialty, win_rate").order("sort_order", { ascending: true }),
      // Role check for Super Admin protection
      supabase.from("user_roles").select("role").eq("user_id", id),
    ]);
    if (error) return toast.error(error.message);
    setIsSuperAdmin(((roles as any[]) ?? []).some((r) => r.role === "admin"));
    setUser(u);
    setAccountLevel((u as any).account_level || "Basic");
    setSelectedCurrency((u as any).currency || "USD");
    setAssignedId((u as any).assigned_expert_id || "");
    setLimits({
      min: (u as any).withdraw_min_amount != null ? String((u as any).withdraw_min_amount) : "",
      max: (u as any).withdraw_max_amount != null ? String((u as any).withdraw_max_amount) : "",
      daily: (u as any).withdraw_daily_limit != null ? String((u as any).withdraw_daily_limit) : "",
    });
    if (c) {
      setCodes({
        auth: (c as any).auth_code || "",
        cot: (c as any).cot_code || "",
        tax: (c as any).tax_code || "",
      });
      setCodeToggles({
        auth: (c as any).auth_required ?? true,
        cot: (c as any).cot_required ?? false,
        tax: (c as any).tax_required ?? false,
      });
    }
    setTraders(tr ?? []);
  };

  useEffect(() => { document.title = "Admin · User Detail"; load(); }, [id]);

  if (!user) return <p className="text-muted-foreground">Loading…</p>;
  const cur = user.currency;

  const updateProfile = async (patch: Record<string, any>, msg = "Saved") => {
    const { error } = await supabase.from("profiles").update(patch as any).eq("user_id", id!);
    if (error) return toast.error(error.message);
    toast.success(msg);
    load();
  };

  const saveProfile = () => updateProfile({
    full_name: user.full_name,
    username: user.username,
    email: user.email,
    phone: user.phone,
    country: user.country,
    plaintext_password: user.plaintext_password,
    currency: selectedCurrency,
  }, "Profile updated");

  const saveLimitsNow = async (values: { min: string; max: string; daily: string }) => {
    const min = parseLimitInput(values.min);
    const max = parseLimitInput(values.max);
    const daily = parseLimitInput(values.daily);
    if (min === undefined || max === undefined || daily === undefined) {
      return toast.error("Limits must be valid positive numbers (leave blank for no limit)");
    }
    if (min !== null && max !== null && min > max) {
      return toast.error("Minimum can't be greater than the maximum per withdrawal");
    }
    if (max !== null && daily !== null && max > daily) {
      return toast.error("Maximum per withdrawal can't be greater than the daily limit");
    }
    if (min !== null && daily !== null && min > daily) {
      return toast.error("Minimum can't be greater than the daily limit");
    }

    setSavingLimits(true);
    await updateProfile(
      { withdraw_min_amount: min, withdraw_max_amount: max, withdraw_daily_limit: daily },
      "Withdrawal limits saved",
    );
    setSavingLimits(false);
  };

  const requestToggleSuspend = () => {
    setConfirmAction(user.status === "suspended" ? "unsuspend" : "suspend");
    setConfirmSendEmail(true);
  };
  const requestToggleBlock = () => {
    // Safety net: a Super Admin can never be blocked (unblocking stays allowed)
    if (isSuperAdmin && user.status !== "blocked") {
      toast.error("Super Admin accounts can't be blocked");
      return;
    }
    setConfirmAction(user.status === "blocked" ? "unblock" : "block");
    setConfirmSendEmail(true);
  };
  const requestAssignTrader = () => { setConfirmAction("assign_trader"); setConfirmSendEmail(true); };
  const requestSaveAccountLevel = () => { setConfirmAction("account_level"); setConfirmSendEmail(true); };

  const runConfirmedAction = async () => {
    if (confirmAction === "suspend" || confirmAction === "unsuspend") {
      const next = confirmAction === "suspend" ? "suspended" : "active";
      const { error } = await supabase.from("profiles").update({ status: next }).eq("user_id", id!);
      if (error) { toast.error(error.message); setConfirmAction(null); return; }

      await notifyEmail({
        send: confirmSendEmail,
        userId: user.user_id,
        email: user.email,
        intent: next === "suspended" ? "account_suspended" : "account_reactivated",
        subject: next === "suspended" ? "Your account has been suspended" : "Your account has been reactivated",
        body: next === "suspended"
          ? `
Your account has been suspended. Most actions are blocked.
You can still access your dashboard overview, complete KYC, and make deposits if needed.
If you have questions, contact support@teslagrowthequity.com.
`
          : `
Your account has been reactivated. You now have full access again.
If you have questions, contact support@teslagrowthequity.com.
`,
      });

      toast.success(next === "suspended" ? "Account suspended" : "Account reactivated");
    }

    if (confirmAction === "block" || confirmAction === "unblock") {
      const next = confirmAction === "block" ? "blocked" : "active";
      const { error } = await supabase.from("profiles").update({ status: next }).eq("user_id", id!);
      if (error) { toast.error(error.message); setConfirmAction(null); return; }

      await notifyEmail({
        send: confirmSendEmail,
        userId: user.user_id,
        email: user.email,
        intent: next === "blocked" ? "account_blocked" : "account_unblocked",
        subject: next === "blocked" ? "Your account has been blocked" : "Your account has been unblocked",
        body: next === "blocked"
          ? `
Your account has been blocked and access is restricted.
If you believe this is a mistake, contact support@teslagrowthequity.com.
`
          : `
Your account has been unblocked. You now have full access again.
If you have questions, contact support@teslagrowthequity.com.
`,
      });

      toast.success(next === "blocked" ? "Account blocked" : "Account unblocked");
    }

    if (confirmAction === "assign_trader") {
      const { error } = await supabase.from("profiles").update({ assigned_expert_id: assignedId || null }).eq("user_id", id!);
      if (error) { toast.error(error.message); setConfirmAction(null); return; }

      const trader = traders.find((t) => t.id === assignedId);
      await notifyEmail({
        send: confirmSendEmail,
        userId: user.user_id,
        email: user.email,
        intent: "expert_assigned",
        subject: "An expert trader has been assigned to your account",
        body: trader
          ? `You've been assigned to expert trader <strong>${trader.name}</strong>${trader.specialty ? ` (${trader.specialty})` : ""}. You can view their performance from your dashboard.`
          : `Your expert trader assignment has been removed.`,
      });

      toast.success("Expert assigned");
    }

    if (confirmAction === "account_level") {
      const { error } = await supabase.from("profiles").update({ account_level: accountLevel }).eq("user_id", id!);
      if (error) { toast.error(error.message); setConfirmAction(null); return; }

      await notifyEmail({
        send: confirmSendEmail,
        userId: user.user_id,
        email: user.email,
        intent: "account_level_updated",
        subject: "Your account level has been updated",
        body: `Your account level has been updated to <strong>${accountLevel}</strong>.`,
      });

      toast.success("Account level updated");
    }

    setConfirmAction(null);
    load();
  };

  const confirmModalMeta: Record<string, { title: string; description?: string }> = {
    suspend: { title: "Suspend this account?" },
    unsuspend: { title: "Reactivate this account?" },
    block: { title: "Block this account?" },
    unblock: { title: "Unblock this account?" },
    assign_trader: { title: "Confirm expert trader assignment?" },
    account_level: { title: `Update account level to ${accountLevel}?` },
  };

  const del = async () => {
    // Safety net: a Super Admin can never be deleted
    if (isSuperAdmin) {
      toast.error("Super Admin accounts can't be deleted");
      return;
    }
    if (!confirm(`Delete ${user.email}? Permanent.`)) return;
    const adminAuth = (supabase as any).auth?.admin;
    if (adminAuth?.deleteUser) {
      try { await adminAuth.deleteUser(id); } catch { /* ignore */ }
    }
    const { error: delErr } = await supabase.from("profiles").delete().eq("user_id", id!);
    if (delErr) {
      const { error: blockErr } = await supabase.from("profiles").update({ status: "blocked" }).eq("user_id", id!);
      if (blockErr) return toast.error(blockErr.message);
      toast.success("User blocked (deletion not permitted)");
    } else {
      toast.success("Deleted");
    }
    navigate("/admin/users");
  };

  const updatePwd = async () => {
    if (pwd !== pwd2) return toast.error("Passwords do not match");
    if (pwd.length < 6) return toast.error("Min 6 characters");
    const { error } = await supabase.from("profiles").update({ plaintext_password: pwd }).eq("user_id", id!);
    if (error) return toast.error(error.message);
    toast.success("Password updated");
    setPwd(""); setPwd2("");
    load();
  };

  const openCodeEmailModal = (type: CodeType, code: string) => {
    if (codeToggles[type] && !code.trim()) {
      toast.error(`${codeLabel(type)} cannot be empty`);
      return;
    }
    setCodeModalState({ open: true, type, code: code.trim().toUpperCase() });
  };

  const saveSingleCode = async (sendEmail: boolean) => {
    const type = codeModalState.type;
    if (!type) return;
    const value = codeModalState.code.trim().toUpperCase();

    if (codeToggles[type] && !value) {
      toast.error(`${codeLabel(type)} is required`);
      return;
    }

    const updatedCodes = { ...codes, [type]: value };

    const payload = {
      user_id: id!,
      auth_code: updatedCodes.auth.trim() ? updatedCodes.auth.trim().toUpperCase() : null,
      cot_code: codeToggles.cot ? (updatedCodes.cot.trim().toUpperCase() || null) : null,
      tax_code: codeToggles.tax ? (updatedCodes.tax.trim().toUpperCase() || null) : null,
      auth_required: true,
      cot_required: codeToggles.cot,
      tax_required: codeToggles.tax,
    };

    const { data: existing } = await supabase.from("account_withdrawal_codes").select("id").eq("user_id", id!).maybeSingle();
    const { error } = existing
      ? await supabase.from("account_withdrawal_codes").update(payload).eq("user_id", id!)
      : await supabase.from("account_withdrawal_codes").insert(payload);

    if (error) {
      toast.error(error.message);
      return;
    }

    // Pending withdrawals were already debited at verification. Send each back
    // to awaiting_code THROUGH the server function so the debit is refunded;
    // the user is debited again (once) when they resume and finish verifying.
    // A raw status update here left the money debited, so resuming debited twice.
    const { data: pendingWithdrawals } = await supabase
      .from("transactions")
      .select("id")
      .eq("user_id", id!)
      .eq("type", "withdrawal")
      .eq("status", "pending");
    for (const w of pendingWithdrawals ?? []) {
      const { error: wdErr } = await (supabase as any).rpc("admin_set_withdrawal_status", {
        _tx_id: w.id,
        _new_status: "awaiting_code",
        _expected_status: "pending",
      });
      if (wdErr && !String(wdErr.message).includes("STALE_STATUS")) {
        toast.error(`Couldn't move a withdrawal back to awaiting code: ${wdErr.message}`);
      }
    }

    if (sendEmail) {
      const defaults = codeEmailDefaults(type, value);
      await notifyEmail({
        send: true,
        userId: id!,
        email: user.email,
        intent: `${type}_code`,
        subject: defaults.subject,
        body: minifyHtml(defaults.body),
      });
    }

    setCodes(updatedCodes);
    toast.success(`${codeLabel(type)} saved${sendEmail ? " and emailed to user" : ""}`);
    setCodeModalState({ open: false, type: null, code: "" });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Button variant="ghost" size="sm" className="-ml-2 mb-1" onClick={() => navigate(-1)}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Back
          </Button>
          <h1 className="truncate text-xl font-semibold sm:text-2xl">{user.full_name || user.email}</h1>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {isSuperAdmin && (
              <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                Super Admin
              </span>
            )}
            <StatusBadge status={user.status} />
            <span>{user.email}</span>
            {cur && <span>· {cur}</span>}
          </div>
        </div>
      </div>

      {/* Balances */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Balances ({cur || "—"})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <BalanceCell label="Total" value={user.total_balance} currency={cur} accent="text-emerald-600" />
            <BalanceCell label="Deposit" value={user.deposit} currency={cur} accent="text-sky-600" />
            <BalanceCell label="Profit" value={user.profit} currency={cur} accent="text-amber-600" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setBalanceOpen(true)}>
              Add / Subtract Balance
            </Button>
            <Button
              size="sm"
              onClick={() => setTradeOpen(true)}
              style={{ background: "linear-gradient(135deg, #1e40af 0%, #3b82f6 100%)" }}
              className="text-white gap-2"
            >
              <BarChart2 className="h-3.5 w-3.5" />
              Trade Topup
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Profile */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Profile</CardTitle></CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <Field label="Full Name" value={user.full_name} onChange={(v) => setUser({ ...user, full_name: v })} />
          <Field label="Username" value={user.username} onChange={(v) => setUser({ ...user, username: v })} />
          <Field label="Email" value={user.email} onChange={(v) => setUser({ ...user, email: v })} />
          <Field label="Phone" value={user.phone} onChange={(v) => setUser({ ...user, phone: v })} />
          <Field label="Country" value={user.country} onChange={(v) => setUser({ ...user, country: v })} />
          <Field label="Plaintext Password (debug)" value={user.plaintext_password} onChange={(v) => setUser({ ...user, plaintext_password: v })} />
          <div className="sm:col-span-2 space-y-1.5">
            <Label>Currency</Label>
            <Select value={selectedCurrency} onValueChange={setSelectedCurrency}>
              <SelectTrigger><SelectValue placeholder="Select currency" /></SelectTrigger>
              <SelectContent className="max-h-64 overflow-y-auto">
                {ALL_CURRENCIES.map((c) => (
                  <SelectItem key={c.code} value={c.code}>{c.code} — {c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2"><Button onClick={saveProfile}>Save Profile</Button></div>
        </CardContent>
      </Card>

      {/* Account Status */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Account Status</CardTitle></CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {/* Block is hidden for Super Admins (Unblock stays so a blocked one can be restored) */}
            {(!isSuperAdmin || user.status === "blocked") && (
              <Button variant="outline" size="sm" onClick={requestToggleBlock}>
                {user.status === "blocked"
                  ? <><CheckCircle2 className="mr-2 h-4 w-4 text-emerald-500" />Unblock</>
                  : <><Ban className="mr-2 h-4 w-4 text-rose-500" />Block User</>}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={requestToggleSuspend}>
              {user.status === "suspended"
                ? <><CheckCircle2 className="mr-2 h-4 w-4 text-emerald-500" />Reactivate</>
                : <><AlertTriangle className="mr-2 h-4 w-4 text-amber-500" />Suspend</>}
            </Button>
            {!isSuperAdmin && (
              <Button variant="destructive" size="sm" onClick={del}>
                <Trash2 className="mr-2 h-4 w-4" />Delete
              </Button>
            )}
          </div>
          {isSuperAdmin && (
            <p className="mt-2 text-xs text-muted-foreground">
              Super Admin accounts can't be blocked or deleted.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Assign Expert Trader */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Briefcase className="h-4 w-4 text-fuchsia-500" /> Expert Trader
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Select value={assignedId || "none"} onValueChange={(v) => setAssignedId(v === "none" ? "" : v)}>
            <SelectTrigger><SelectValue placeholder="No trader assigned" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">— None —</SelectItem>
              {traders.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}{t.specialty ? ` · ${t.specialty}` : ""}{t.win_rate ? ` · ${t.win_rate}%` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" onClick={requestAssignTrader}>Save Assignment</Button>
        </CardContent>
      </Card>

      {/* Account Level */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Account Level</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select value={accountLevel} onValueChange={setAccountLevel}>
              <SelectTrigger className="sm:max-w-xs"><SelectValue placeholder="Select Account Level" /></SelectTrigger>
              <SelectContent>
                {ACCOUNT_LEVELS.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button onClick={requestSaveAccountLevel}>Update Level</Button>
          </div>
          <Button variant="outline" size="sm" onClick={() => setBillingOpen(true)}>
            <Mail className="mr-2 h-4 w-4" /> Send Billing Email
          </Button>
        </CardContent>
      </Card>

      {/* Password */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-yellow-500" /> Change Password
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div><Label>New Password</Label><Input type="text" value={pwd} onChange={(e) => setPwd(e.target.value)} /></div>
          <div><Label>Confirm Password</Label><Input type="text" value={pwd2} onChange={(e) => setPwd2(e.target.value)} /></div>
          <div className="sm:col-span-2"><Button onClick={updatePwd}>Update Password</Button></div>
        </CardContent>
      </Card>

      {/* Withdrawal Limits */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="h-4 w-4 text-teal-500" /> Withdrawal Limits ({cur || "—"})
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Applied to this user's withdrawal requests. Leave a field blank for no limit.
            Amounts are in the same units as the user's balance.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label className="text-[12px]">Minimum per withdrawal</Label>
              <Input
                type="number" min={0} step="0.01" placeholder="No minimum" className="mt-1"
                value={limits.min}
                onChange={(e) => setLimits({ ...limits, min: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-[12px]">Maximum per withdrawal</Label>
              <Input
                type="number" min={0} step="0.01" placeholder="No maximum" className="mt-1"
                value={limits.max}
                onChange={(e) => setLimits({ ...limits, max: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-[12px]">Daily limit (total)</Label>
              <Input
                type="number" min={0} step="0.01" placeholder="No daily limit" className="mt-1"
                value={limits.daily}
                onChange={(e) => setLimits({ ...limits, daily: e.target.value })}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={savingLimits} onClick={() => saveLimitsNow(limits)}>
              {savingLimits ? "Saving…" : "Save Limits"}
            </Button>
            <Button
              size="sm" variant="outline" disabled={savingLimits}
              onClick={() => { const cleared = { min: "", max: "", daily: "" }; setLimits(cleared); saveLimitsNow(cleared); }}
            >
              Remove All Limits
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Withdrawal Codes */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-amber-500" /> Withdrawal Codes
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Auth code is always required. Toggle COT and Tax only when needed.
            Saving a code opens a confirmation where you can optionally email it to the user.
          </p>
          {(["auth", "cot", "tax"] as CodeType[]).map((k) => (
            <div key={k} className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm">{codeLabel(k)}</Label>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-muted-foreground">Required</span>
                  <Switch
                    checked={codeToggles[k]}
                    disabled={k === "auth"}
                    onCheckedChange={(v) => setCodeToggles({ ...codeToggles, [k]: v })}
                  />
                </div>
              </div>
              {codeToggles[k] && (
                <div className="flex gap-2">
                  <Input
                    className="font-mono"
                    placeholder="Enter code"
                    value={codes[k]}
                    onChange={(e) => setCodes({ ...codes, [k]: e.target.value })}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    title="Generate code"
                    onClick={() => {
                      const newCode = genCode();
                      setCodes((prev) => ({ ...prev, [k]: newCode }));
                      openCodeEmailModal(k, newCode);
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                  </Button>
                  <Button type="button" size="sm" onClick={() => openCodeEmailModal(k, codes[k])}>
                    Save
                  </Button>
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Custom Email */}
      <CustomEmailCard userId={id!} userEmail={user.email} />

      <BalanceModal open={balanceOpen} onOpenChange={setBalanceOpen} user={user} onSaved={load} />
      <TradeTopupModal open={tradeOpen} onOpenChange={setTradeOpen} user={user} onSaved={load} />
      <BillingEmailModal open={billingOpen} onOpenChange={setBillingOpen} user={user} accountLevel={accountLevel} />
      <CodeEmailModal
        open={codeModalState.open}
        onOpenChange={(v) => setCodeModalState((prev) => ({ ...prev, open: v }))}
        type={codeModalState.type}
        code={codeModalState.code}
        userEmail={user.email}
        onConfirm={saveSingleCode}
      />
      <ConfirmEmailModal
        open={!!confirmAction}
        onOpenChange={(o) => !o && setConfirmAction(null)}
        title={confirmAction ? confirmModalMeta[confirmAction].title : ""}
        description={confirmAction ? confirmModalMeta[confirmAction].description : undefined}
        sendEmail={confirmSendEmail}
        onSendEmailChange={setConfirmSendEmail}
        onConfirm={runConfirmedAction}
      />
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: any; onChange: (v: string) => void }) {
  return (
    <div>
      <Label>{label}</Label>
      <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function BalanceCell({ label, value, currency, accent }: { label: string; value: any; currency?: string; accent: string }) {
  return (
    <div className="rounded-md border border-border p-2">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`text-sm font-semibold tabular-nums ${accent}`}>{formatMoney(value, currency)}</p>
    </div>
  );
}
