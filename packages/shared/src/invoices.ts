/**
 * GST invoice math and numbering helpers (`PAYMENT_SPEC.md` §9,
 * `DATABASE_SCHEMA.md` §5.5). Pure functions shared by the backend issuer and
 * unit tests so tax splits and financial-year numbering stay verifiable.
 *
 * Provisional defaults until the CA confirms OD-002 (GST rate / margin scheme)
 * and OD-004 (legal entity): GST-inclusive prices at 18% (gst_rate scheme),
 * HSN 8471, seller state Maharashtra (27).
 */
export type GstScheme = "gst_rate" | "margin";

export interface GstLineInput {
  description: string;
  variant_title?: string | null;
  hsn: string;
  quantity: number;
  /** GST-inclusive line total in paise (after discount allocation). */
  inclusive_total_paise: number;
  tax_rate_pct: number;
  intra_state: boolean;
  kind?: "item" | "shipping" | "cod_fee";
}

export interface GstLine {
  description: string;
  variant_title: string | null;
  hsn: string;
  quantity: number;
  kind: "item" | "shipping" | "cod_fee";
  unit_price_paise: number;
  inclusive_total_paise: number;
  taxable_value_paise: number;
  tax_rate_pct: number;
  tax_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
}

/**
 * Splits a GST-inclusive line total into taxable value + CGST/SGST or IGST.
 * Intra-state tax is divided with the odd paisa allocated to SGST so the
 * components always add back to the inclusive total.
 */
export function computeGstLine(input: GstLineInput): GstLine {
  const total = Math.max(0, Math.round(input.inclusive_total_paise));
  const rate = Math.max(0, input.tax_rate_pct);
  const taxable = rate === 0 ? total : Math.round((total * 100) / (100 + rate));
  const tax = total - taxable;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (input.intra_state) {
    cgst = Math.floor(tax / 2);
    sgst = tax - cgst;
  } else {
    igst = tax;
  }
  const quantity = Math.max(1, Math.round(input.quantity));
  return {
    description: input.description,
    variant_title: input.variant_title ?? null,
    hsn: input.hsn,
    quantity,
    kind: input.kind ?? "item",
    unit_price_paise: Math.round(total / quantity),
    inclusive_total_paise: total,
    taxable_value_paise: taxable,
    tax_rate_pct: rate,
    tax_paise: tax,
    cgst_paise: cgst,
    sgst_paise: sgst,
    igst_paise: igst,
    total_paise: total,
  };
}

/**
 * Allocates a post-discount net total proportionally across gross line totals.
 * The last line absorbs rounding so the sum matches `netTotalPaise` exactly.
 */
export function allocateNetTotals(
  grossTotalsPaise: number[],
  netTotalPaise: number
): number[] {
  const grossSum = grossTotalsPaise.reduce((sum, value) => sum + value, 0);
  if (grossTotalsPaise.length === 0) return [];
  if (grossSum <= 0) return grossTotalsPaise.map(() => 0);
  const target = Math.max(0, Math.round(netTotalPaise));
  let allocated = 0;
  return grossTotalsPaise.map((gross, index) => {
    if (index === grossTotalsPaise.length - 1) {
      return Math.max(0, target - allocated);
    }
    const share = Math.round((gross * target) / grossSum);
    allocated += share;
    return share;
  });
}

/**
 * Indian financial year (April 1 – March 31, IST) for a date. Uses the IST
 * calendar date so invoices raised just after midnight on April 1 don't get
 * the previous year's series.
 */
export function financialYearFor(date: Date): {
  financial_year: string;
  short: string;
} {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth(); // 0 = January, 3 = April
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  const short = `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
  return { financial_year: `${startYear}-${endYear}`, short };
}

export function invoicePrefixFor(date: Date, basePrefix = "KLRN"): string {
  const { short } = financialYearFor(date);
  return `${basePrefix}/${short}/`;
}

export function formatInvoiceNumber(prefix: string, sequence: number): string {
  return `${prefix}${String(sequence).padStart(4, "0")}`;
}

/** Invoice date in IST (Asia/Kolkata, UTC+5:30) as YYYY-MM-DD. */
export function invoiceDateIst(now = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

/** Indian numbering system words (crore / lakh / thousand). */
const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigits(value: number): string {
  if (value < 20) return ONES[value] ?? "";
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  return `${TENS[tens]}${ones ? ` ${ONES[ones]}` : ""}`;
}

function threeDigits(value: number): string {
  const hundred = Math.floor(value / 100);
  const rest = value % 100;
  if (hundred === 0) return twoDigits(rest);
  return `${ONES[hundred]} Hundred${rest ? ` ${twoDigits(rest)}` : ""}`;
}

export function numberToIndianWords(value: number): string {
  let n = Math.max(0, Math.floor(value));
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore > 0) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n > 0) parts.push(threeDigits(n));
  return parts.join(" ");
}

export function amountInWords(paise: number): string {
  const rupees = Math.floor(Math.max(0, paise) / 100);
  const remainder = Math.max(0, Math.round(paise)) % 100;
  const rupeeWords = numberToIndianWords(rupees);
  if (remainder === 0) return `Indian Rupees ${rupeeWords} Only`;
  return `Indian Rupees ${rupeeWords} and ${twoDigits(remainder)} Paise Only`;
}

const exactInrGrouping = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

/**
 * Formats integer paise as exact INR with two decimal places (for GST
 * invoices, where rounded display amounts would not add up to the total).
 */
export function formatPaiseExact(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${sign}₹${exactInrGrouping.format(rupees)}.${fraction}`;
}
