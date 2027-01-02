import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  allocateNetTotals,
  amountInWords,
  computeGstLine,
  financialYearFor,
  formatInvoiceNumber,
  formatPaiseExact,
  inrToPaise,
  invoiceDateIst,
  invoicePrefixFor,
  stateCodeForName,
  stateNameForCode,
  type GstLine,
} from "@klarone/shared";
import { CheckoutError } from "./api";
import { retrieveOrderGraph } from "./cart";
import { getPg, rowsOf } from "./pg";
import { putR2Object, presignR2Get } from "./r2";
import { SimplePdf, A4 } from "./pdf";
import { getInvoiceTaxConfig, getSellerSnapshot } from "./invoice-config";
import { sendInvoiceEmail } from "./notifications";

export interface InvoiceRow {
  id: string;
  invoice_number: string;
  order_id: string;
  invoice_date: string;
  place_of_supply_state_code: string;
  seller_legal_name: string;
  seller_gstin: string;
  seller_address: string;
  buyer_name: string;
  buyer_address: string;
  buyer_gstin: string | null;
  line_items: GstLine[] | string;
  taxable_value_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  tax_rate_pct: number | string;
  pdf_object_key: string;
  status: string;
  issued_at: string | Date;
  created_at?: string | Date;
}

export interface InvoiceBuildResult {
  invoice_number: string;
  invoice_date: string;
  place_of_supply_state_code: string;
  seller: ReturnType<typeof getSellerSnapshot>;
  buyer: {
    name: string;
    address: string;
    gstin: string | null;
  };
  lines: GstLine[];
  taxable_value_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  tax_rate_pct: number;
  order_id: string;
  display_id: string | number | null;
  payment_method: string;
  provisional: boolean;
}

function wrapText(text: string, maxChars: number): string[] {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

function formatDateDisplay(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export interface InvoiceOrderContext {
  order: any;
  orderDisplayId: string | number | null;
  orderId: string;
  email: string;
  paymentMethod: string;
  buyerName: string;
  buyerAddress: string;
  buyerGstin: string | null;
  placeOfSupplyStateCode: string;
  lines: GstLine[];
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  taxRatePct: number;
}

/**
 * Assembles invoice line items and tax split from an order snapshot.
 * Displayed prices are GST-inclusive; the net amount is spread across lines so
 * the invoice total always matches the amount paid/payable for the order.
 */
export async function buildInvoiceFromOrder(
  container: MedusaContainer,
  orderId: string
): Promise<InvoiceOrderContext> {
  const pg = getPg(container);
  const order = await retrieveOrderGraph(container, orderId);
  if (!order) {
    throw new Error(`ORDER_NOT_FOUND: ${orderId}`);
  }
  const taxRows = rowsOf<{
    buyer_gstin: string | null;
    legal_business_name: string | null;
    place_of_supply_state_code: string | null;
    invoice_email: string | null;
  }>(
    await pg.raw(
      `select buyer_gstin, legal_business_name, place_of_supply_state_code, invoice_email
         from "order_tax_details" where order_id = ? limit 1`,
      [orderId]
    )
  );
  const taxDetails = taxRows[0] ?? null;
  const opsRows = rowsOf<{ payment_method: string; cod_fee_paise: number }>(
    await pg.raw(
      `select payment_method, cod_fee_paise from "order_operations" where order_id = ? limit 1`,
      [orderId]
    )
  );
  const ops = opsRows[0] ?? null;

  const seller = getSellerSnapshot();
  const taxConfig = getInvoiceTaxConfig();
  if (taxConfig.scheme !== "gst_rate") {
    throw new Error(
      "GST_MARGIN_SCHEME_NOT_CONFIGURED: margin scheme requires purchase-cost data (OD-002)"
    );
  }

  const address = order.shipping_address ?? null;
  const addressName = [address?.first_name, address?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  const buyerName =
    (taxDetails?.legal_business_name && taxDetails.legal_business_name.trim()) ||
    addressName ||
    "Customer";
  const addressParts = [
    address?.address_1,
    address?.address_2,
    [address?.city, address?.province].filter(Boolean).join(", "),
    [address?.postal_code, address?.country_code === "in" ? "India" : address?.country_code]
      .filter(Boolean)
      .join(" "),
  ]
    .map((part) => (part ? String(part).trim() : ""))
    .filter(Boolean);
  const buyerAddress = addressParts.join(", ") || "Address not provided";

  const placeOfSupplyStateCode =
    taxDetails?.place_of_supply_state_code ||
    stateCodeForName(address?.province) ||
    seller.state_code;
  const buyerStateCode = stateCodeForName(address?.province);
  const intraState =
    (buyerStateCode ?? placeOfSupplyStateCode) === seller.state_code;

  const paymentMethod = ops?.payment_method || "prepaid";
  const codFeePaise = Number(ops?.cod_fee_paise ?? 0);
  const rawItems = (Array.isArray(order.items) ? order.items : []).filter(
    (item: any) => item?.metadata?.klarone_line !== "cod_fee"
  );
  const shippingPaise = inrToPaise(order.shipping_total);
  const netTotalPaise = inrToPaise(order.total);

  interface GrossLine {
    description: string;
    variantTitle: string | null;
    hsn: string;
    quantity: number;
    grossPaise: number;
    kind: "item" | "shipping" | "cod_fee";
  }
  const grossLines: GrossLine[] = [];
  for (const item of rawItems) {
    const title = String(item.title ?? item.product_title ?? "Laptop");
    const variantTitle =
      item.variant_title && item.variant_title !== title ? String(item.variant_title) : null;
    const quantity = Math.max(1, Number(item.quantity) || 1);
    const grossPaise = Math.max(0, Math.round(inrToPaise(item.total)));
    grossLines.push({
      description: title,
      variantTitle,
      hsn: taxConfig.hsn,
      quantity,
      grossPaise,
      kind: "item",
    });
  }
  if (shippingPaise > 0) {
    grossLines.push({
      description: "Delivery charges",
      variantTitle: null,
      hsn: taxConfig.shipping_hsn,
      quantity: 1,
      grossPaise: shippingPaise,
      kind: "shipping",
    });
  }
  if (codFeePaise > 0) {
    grossLines.push({
      description: "Cash on Delivery handling fee",
      variantTitle: null,
      hsn: taxConfig.shipping_hsn,
      quantity: 1,
      grossPaise: codFeePaise,
      kind: "cod_fee",
    });
  }
  if (grossLines.length === 0) {
    grossLines.push({
      description: "Order total",
      variantTitle: null,
      hsn: taxConfig.hsn,
      quantity: 1,
      grossPaise: netTotalPaise,
      kind: "item",
    });
  }

  const allocated = allocateNetTotals(
    grossLines.map((line) => line.grossPaise),
    netTotalPaise
  );
  const lines = grossLines.map((line, index) =>
    computeGstLine({
      description: line.description,
      variant_title: line.variantTitle,
      hsn: line.hsn,
      quantity: line.quantity,
      inclusive_total_paise: allocated[index] ?? 0,
      tax_rate_pct: taxConfig.tax_rate_pct,
      intra_state: intraState,
      kind: line.kind,
    })
  );

  const taxableValuePaise = lines.reduce((sum, line) => sum + line.taxable_value_paise, 0);
  const cgstPaise = lines.reduce((sum, line) => sum + line.cgst_paise, 0);
  const sgstPaise = lines.reduce((sum, line) => sum + line.sgst_paise, 0);
  const igstPaise = lines.reduce((sum, line) => sum + line.igst_paise, 0);
  const totalPaise = lines.reduce((sum, line) => sum + line.total_paise, 0);

  return {
    order,
    orderId,
    orderDisplayId: order.display_id ?? null,
    email: String(taxDetails?.invoice_email || order.email || ""),
    paymentMethod,
    buyerName,
    buyerAddress,
    buyerGstin: taxDetails?.buyer_gstin || null,
    placeOfSupplyStateCode,
    lines,
    taxableValuePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalPaise,
    taxRatePct: taxConfig.tax_rate_pct,
  };
}

/** Renders the invoice to a PDF buffer (A4, built-in Helvetica fonts). */
export function renderInvoicePdf(input: {
  invoice_number: string;
  invoice_date: string;
  place_of_supply_state_code: string;
  seller: ReturnType<typeof getSellerSnapshot>;
  buyer: { name: string; address: string; gstin: string | null };
  lines: GstLine[];
  taxable_value_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  tax_rate_pct: number;
  order_id: string;
  display_id: string | number | null;
  payment_method: string;
  provisional?: boolean;
}): Buffer {
  const pdf = new SimplePdf(A4.width, A4.height);
  const M = 36;
  const R = A4.width - M;
  const forest: [number, number, number] = [0.043, 0.165, 0.106];
  const muted: [number, number, number] = [0.35, 0.4, 0.37];
  const danger: [number, number, number] = [0.7, 0.16, 0.12];

  // Header band
  pdf.rect(0, 0, A4.width, 58, forest);
  pdf.text("Klarone", M, 26, { size: 18, bold: true, color: [1, 1, 1] });
  pdf.text("Refurbished laptops, chosen for how you'll use them.", M, 42, {
    size: 8.5,
    color: [0.86, 0.92, 0.87],
  });
  pdf.textRight("TAX INVOICE", R, 34, { size: 16, bold: true, color: [1, 1, 1] });

  let y = 76;
  if (input.provisional) {
    pdf.text(
      "PROVISIONAL CONFIGURATION (OD-002 / OD-004 pending CA confirmation) - not valid for statutory filing",
      M,
      y,
      { size: 7.5, bold: true, color: danger }
    );
    y += 14;
  }

  // Seller + invoice meta side by side
  const leftW = 290;
  pdf.text("Sold by", M, y, { size: 8, bold: true, color: muted });
  pdf.text("Invoice details", M + leftW + 16, y, { size: 8, bold: true, color: muted });
  y += 12;
  let leftY = y;
  pdf.text(input.seller.legal_name, M, leftY, { size: 10, bold: true });
  leftY += 12;
  for (const line of wrapText(input.seller.address, 52)) {
    pdf.text(line, M, leftY, { size: 8.5 });
    leftY += 10.5;
  }
  pdf.text(`GSTIN: ${input.seller.gstin}`, M, leftY, { size: 8.5, bold: true });
  leftY += 11;
  pdf.text(
    `State: ${input.seller.state_name} (${input.seller.state_code})`,
    M,
    leftY,
    { size: 8.5 }
  );
  leftY += 11;

  let rightY = y;
  const metaX = M + leftW + 16;
  const metaRows: Array<[string, string]> = [
    ["Invoice No.", input.invoice_number],
    ["Invoice Date", formatDateDisplay(input.invoice_date)],
    [
      "Place of Supply",
      `${stateNameForCode(input.place_of_supply_state_code) ?? input.place_of_supply_state_code} (${input.place_of_supply_state_code})`,
    ],
    ["Order", `#${input.display_id ?? input.order_id}`],
    ["Order ID", input.order_id],
    ["Payment", input.payment_method === "cod" ? "Cash on Delivery" : "Prepaid (online)"],
  ];
  for (const [label, value] of metaRows) {
    pdf.text(label, metaX, rightY, { size: 7.5, color: muted });
    pdf.text(value, metaX + 74, rightY, { size: 8, bold: label === "Invoice No." });
    rightY += 10.5;
  }

  y = Math.max(leftY, rightY) + 8;
  pdf.line(M, y, R, y, 0.6);
  y += 14;

  // Buyer
  pdf.text("Bill to", M, y, { size: 8, bold: true, color: muted });
  y += 12;
  pdf.text(input.buyer.name, M, y, { size: 10, bold: true });
  y += 12;
  for (const line of wrapText(input.buyer.address, 78)) {
    pdf.text(line, M, y, { size: 8.5 });
    y += 10.5;
  }
  if (input.buyer.gstin) {
    pdf.text(`Buyer GSTIN: ${input.buyer.gstin}`, M, y, { size: 8.5, bold: true });
    y += 11;
  }
  y += 8;

  // Table header
  const COLS = {
    index: M,
    desc: M + 14,
    hsn: 298,
    qty: 318,
    rate: 366,
    taxable: 418,
    gstPct: 444,
    cgst: 476,
    sgst: 510,
    igst: 542,
    total: R + 4,
  };
  const drawTableHeader = (atY: number): number => {
    pdf.rect(M - 4, atY - 10, R - M + 8, 16, [0.93, 0.95, 0.93]);
    pdf.text("#", COLS.index, atY, { size: 7.5, bold: true });
    pdf.text("Description", COLS.desc, atY, { size: 7.5, bold: true });
    pdf.textRight("HSN", COLS.hsn, atY, { size: 7.5, bold: true });
    pdf.textRight("Qty", COLS.qty, atY, { size: 7.5, bold: true });
    pdf.textRight("Unit (incl.)", COLS.rate, atY, { size: 7.5, bold: true });
    pdf.textRight("Taxable", COLS.taxable, atY, { size: 7.5, bold: true });
    pdf.textRight("GST%", COLS.gstPct, atY, { size: 7.5, bold: true });
    pdf.textRight("CGST", COLS.cgst, atY, { size: 7.5, bold: true });
    pdf.textRight("SGST", COLS.sgst, atY, { size: 7.5, bold: true });
    pdf.textRight("IGST", COLS.igst, atY, { size: 7.5, bold: true });
    pdf.textRight("Total", COLS.total + 8, atY, { size: 7.5, bold: true });
    return atY + 12;
  };
  y = drawTableHeader(y);

  const tableTop = y;
  input.lines.forEach((line, index) => {
    const descriptionLines = wrapText(
      line.variant_title ? `${line.description} - ${line.variant_title}` : line.description,
      38
    );
    const rowHeight = Math.max(16, descriptionLines.length * 9.5 + 6);
    if (y + rowHeight > 730) {
      pdf.addPage();
      y = 40;
      y = drawTableHeader(y);
    }
    const baseline = y;
    pdf.text(String(index + 1), COLS.index, baseline, { size: 8 });
    descriptionLines.forEach((textLine, lineIndex) => {
      pdf.text(textLine, COLS.desc, baseline + lineIndex * 9.5, {
        size: 8,
        bold: lineIndex === 0,
      });
    });
    const amountY = baseline;
    pdf.textRight(line.hsn, COLS.hsn, amountY, { size: 7.5 });
    pdf.textRight(String(line.quantity), COLS.qty, amountY, { size: 8 });
    pdf.textRight(formatPaiseExact(line.unit_price_paise).replace("₹", "Rs. "), COLS.rate, amountY, {
      size: 7.5,
    });
    pdf.textRight(
      formatPaiseExact(line.taxable_value_paise).replace("₹", "Rs. "),
      COLS.taxable,
      amountY,
      { size: 7.5 }
    );
    pdf.textRight(`${Number(line.tax_rate_pct).toFixed(0)}%`, COLS.gstPct, amountY, {
      size: 7.5,
    });
    pdf.textRight(formatPaiseExact(line.cgst_paise).replace("₹", ""), COLS.cgst, amountY, {
      size: 7.5,
    });
    pdf.textRight(formatPaiseExact(line.sgst_paise).replace("₹", ""), COLS.sgst, amountY, {
      size: 7.5,
    });
    pdf.textRight(formatPaiseExact(line.igst_paise).replace("₹", ""), COLS.igst, amountY, {
      size: 7.5,
    });
    pdf.textRight(formatPaiseExact(line.total_paise).replace("₹", "Rs. "), COLS.total + 8, amountY, {
      size: 7.5,
      bold: true,
    });
    y += rowHeight;
    pdf.line(M - 4, y - 6, R + 4, y - 6, 0.4, [0.88, 0.9, 0.88]);
  });

  y = Math.max(y + 8, tableTop + 24);
  const totalsX = 360;
  const totalsRows: Array<[string, string, boolean?]> = [
    ["Taxable value", formatPaiseExact(input.taxable_value_paise)],
    ["CGST", formatPaiseExact(input.cgst_paise)],
    ["SGST", formatPaiseExact(input.sgst_paise)],
    ["IGST", formatPaiseExact(input.igst_paise)],
    ["Grand total (incl. GST)", formatPaiseExact(input.total_paise), true],
  ];
  for (const [label, value, bold] of totalsRows) {
    pdf.text(label, totalsX, y, { size: bold ? 9 : 8.5, bold });
    pdf.textRight(value, R, y, { size: bold ? 10 : 8.5, bold });
    if (bold) {
      y += 4;
      pdf.line(totalsX, y, R, y, 0.8, forest);
      y += 11;
      pdf.text("Amount in words", totalsX, y, { size: 7.5, bold: true, color: muted });
      y += 10;
      for (const wordLine of wrapText(amountInWords(input.total_paise), 34)) {
        pdf.text(wordLine, totalsX, y, { size: 7.5 });
        y += 9.5;
      }
      break;
    }
    y += 12;
  }

  // Footer
  const footerY = A4.height - 34;
  pdf.line(M, footerY - 10, R, footerY - 10, 0.5);
  pdf.text(
    `Tax split: ${input.cgst_paise || input.sgst_paise ? "intra-state (CGST + SGST)" : "inter-state (IGST)"} | GST rate ${input.tax_rate_pct}% | HSN 8471`,
    M,
    footerY,
    { size: 7, color: muted }
  );
  pdf.textRight("Computer-generated invoice - Klarone", R, footerY, { size: 7, color: muted });
  return pdf.toBuffer();
}

export async function findInvoiceRowByOrderId(
  container: MedusaContainer,
  orderId: string
): Promise<InvoiceRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<InvoiceRow>(
    await pg.raw(`select * from "invoice" where order_id = ? limit 1`, [orderId])
  );
  return rows[0] ?? null;
}

export async function findInvoiceRowById(
  container: MedusaContainer,
  invoiceId: string
): Promise<InvoiceRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<InvoiceRow>(
    await pg.raw(`select * from "invoice" where id = ? limit 1`, [invoiceId])
  );
  return rows[0] ?? null;
}

/** Marks an issued invoice cancelled (number retained in the sequence). */
export async function cancelInvoiceForOrder(
  container: MedusaContainer,
  orderId: string
): Promise<InvoiceRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<InvoiceRow>(
    await pg.raw(
      `update "invoice"
          set status = 'cancelled'
        where order_id = ? and status = 'issued'
        returning *`,
      [orderId]
    )
  );
  return rows[0] ?? (await findInvoiceRowByOrderId(container, orderId));
}

export interface IssueInvoiceResult {
  status: "issued" | "existing";
  invoice: InvoiceRow;
}

/**
 * Issues the GST invoice for an order exactly once.
 *
 * Numbering runs inside a transaction under a row lock on
 * `document_sequence(doc_type='invoice', financial_year)`, so concurrent orders
 * produce unique, gap-free numbers. The PDF upload happens before commit; any
 * failure rolls back the sequence increment (no gaps).
 */
export async function issueInvoiceForOrder(
  container: MedusaContainer,
  orderId: string,
  options: { trigger?: string; now?: Date } = {}
): Promise<IssueInvoiceResult> {
  const pg = getPg(container);
  const now = options.now ?? new Date();
  const invoiceDate = invoiceDateIst(now);
  const { financial_year } = financialYearFor(now);
  const prefix = invoicePrefixFor(now);
  const seller = getSellerSnapshot();
  const taxConfig = getInvoiceTaxConfig();
  if (taxConfig.scheme !== "gst_rate") {
    throw new Error(
      "GST_MARGIN_SCHEME_NOT_CONFIGURED: margin scheme requires purchase-cost data (OD-002)"
    );
  }
  const context = await buildInvoiceFromOrder(container, orderId);
  if (!context.email) {
    console.warn(`[invoice] order ${orderId} has no email; invoice still issued`);
  }

  const result = await pg.transaction(async (trx: any) => {
    // Serialize attempts for the same order and for the sequence row.
    await trx.raw(`select pg_advisory_xact_lock(hashtext(?))`, [
      `klarone:invoice-order:${orderId}`,
    ]);
    const existingRows = rowsOf<InvoiceRow>(
      await trx.raw(`select * from "invoice" where order_id = ? limit 1`, [orderId])
    );
    if (existingRows[0]) {
      return { status: "existing" as const, invoice: existingRows[0] };
    }

    await trx.raw(
      `insert into "document_sequence" (doc_type, financial_year, prefix, next_number, updated_at)
       values ('invoice', ?, ?, 1, now())
       on conflict (doc_type, financial_year) do nothing`,
      [financial_year, prefix]
    );
    const seqRows = rowsOf<{ prefix: string; next_number: number }>(
      await trx.raw(
        `select prefix, next_number from "document_sequence"
          where doc_type = 'invoice' and financial_year = ?
          for update`,
        [financial_year]
      )
    );
    const seq = seqRows[0];
    if (!seq) throw new Error("INVOICE_SEQUENCE_MISSING");
    const sequence = Number(seq.next_number);
    const invoiceNumber = formatInvoiceNumber(seq.prefix || prefix, sequence);
    await trx.raw(
      `update "document_sequence" set next_number = ?, updated_at = now()
        where doc_type = 'invoice' and financial_year = ?`,
      [sequence + 1, financial_year]
    );

    const pdfBuffer = renderInvoicePdf({
      invoice_number: invoiceNumber,
      invoice_date: invoiceDate,
      place_of_supply_state_code: context.placeOfSupplyStateCode,
      seller,
      buyer: {
        name: context.buyerName,
        address: context.buyerAddress,
        gstin: context.buyerGstin,
      },
      lines: context.lines,
      taxable_value_paise: context.taxableValuePaise,
      cgst_paise: context.cgstPaise,
      sgst_paise: context.sgstPaise,
      igst_paise: context.igstPaise,
      total_paise: context.totalPaise,
      tax_rate_pct: context.taxRatePct,
      order_id: context.orderId,
      display_id: context.orderDisplayId,
      payment_method: context.paymentMethod,
      provisional: seller.provisional || taxConfig.provisional,
    });

    const safeNumber = invoiceNumber.replace(/[^A-Za-z0-9-]+/g, "-");
    const pdfObjectKey = `invoices/${financial_year}/${safeNumber}.pdf`;
    await putR2Object(pdfObjectKey, pdfBuffer, "application/pdf");

    const id = `inv_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
    const inserted = rowsOf<InvoiceRow>(
      await trx.raw(
        `insert into "invoice" (
           id, invoice_number, order_id, invoice_date, place_of_supply_state_code,
           seller_legal_name, seller_gstin, seller_address,
           buyer_name, buyer_address, buyer_gstin,
           line_items, taxable_value_paise, cgst_paise, sgst_paise, igst_paise,
           total_paise, tax_rate_pct, pdf_object_key, status, issued_at, created_at
         ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?)
         returning *`,
        [
          id,
          invoiceNumber,
          orderId,
          invoiceDate,
          context.placeOfSupplyStateCode,
          seller.legal_name,
          seller.gstin,
          seller.address,
          context.buyerName,
          context.buyerAddress,
          context.buyerGstin,
          JSON.stringify(context.lines),
          context.taxableValuePaise,
          context.cgstPaise,
          context.sgstPaise,
          context.igstPaise,
          context.totalPaise,
          context.taxRatePct,
          pdfObjectKey,
          now,
          now,
        ]
      )
    );
    const row = inserted[0];
    if (!row) throw new Error("INVOICE_INSERT_FAILED");
    return { status: "issued" as const, invoice: row };
  });

  if (result.status === "issued" && context.email) {
    try {
      const signed = presignR2Get(result.invoice.pdf_object_key, 7 * 24 * 3600);
      await sendInvoiceEmail(container, {
        orderId,
        displayId: context.orderDisplayId,
        email: context.email,
        invoiceNumber: result.invoice.invoice_number,
        invoiceDate: result.invoice.invoice_date,
        totalPaise: Number(result.invoice.total_paise),
        url: signed.url,
        expiresAt: signed.expiresAt,
      });
    } catch (error) {
      console.error(`[invoice] email link failed order=${orderId}`, error);
    }
    console.log(
      `[invoice] issued order=${orderId} number=${result.invoice.invoice_number} trigger=${options.trigger ?? "manual"} provisional=${seller.provisional || taxConfig.provisional}`
    );
  }
  return result;
}

export interface SignedInvoiceLink {
  invoice_number: string;
  issued_at: string;
  url: string;
  expires_at: string;
}

/** Short-lived signed URL for the order's issued invoice PDF. */
export async function getInvoiceSignedUrl(
  container: MedusaContainer,
  orderId: string,
  expiresSeconds = 900
): Promise<SignedInvoiceLink | null> {
  const invoice = await findInvoiceRowByOrderId(container, orderId);
  if (!invoice || invoice.status !== "issued") return null;
  const signed = presignR2Get(invoice.pdf_object_key, expiresSeconds);
  return {
    invoice_number: invoice.invoice_number,
    issued_at: new Date(invoice.issued_at).toISOString(),
    url: signed.url,
    expires_at: signed.expiresAt,
  };
}

/** Short-lived signed PDF link for an invoice lookup by invoice id (admin). */
export async function getInvoiceSignedUrlById(
  container: MedusaContainer,
  invoiceId: string,
  expiresSeconds = 900
): Promise<{ invoice: InvoiceRow; url: string; expires_at: string } | null> {
  const invoice = await findInvoiceRowById(container, invoiceId);
  if (!invoice) return null;
  if (invoice.status !== "issued") {
    throw new CheckoutError("CONFLICT", "This invoice is not in an issued state.", {
      reason: "invoice_not_issued",
      status: invoice.status,
    });
  }
  const signed = presignR2Get(invoice.pdf_object_key, expiresSeconds);
  return { invoice, url: signed.url, expires_at: signed.expiresAt };
}

export async function listInvoices(
  container: MedusaContainer,
  filters: { status?: string; orderId?: string; limit?: number; offset?: number } = {}
): Promise<{ invoices: InvoiceRow[]; count: number }> {
  const pg = getPg(container);
  const clauses: string[] = [];
  const bindings: unknown[] = [];
  if (filters.status) {
    clauses.push(`status = ?`);
    bindings.push(filters.status);
  }
  if (filters.orderId) {
    clauses.push(`order_id = ?`);
    bindings.push(filters.orderId);
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const limit = Math.min(200, Math.max(1, Math.floor(Number(filters.limit) || 100)));
  const offset = Math.max(0, Math.floor(Number(filters.offset) || 0));
  const invoices = rowsOf<InvoiceRow>(
    await pg.raw(
      `select * from "invoice" ${where} order by issued_at desc limit ? offset ?`,
      [...bindings, limit, offset]
    )
  );
  const countRows = rowsOf<{ count: number }>(
    await pg.raw(`select count(*)::int as count from "invoice" ${where}`, bindings)
  );
  return { invoices, count: Number(countRows[0]?.count ?? 0) };
}

/** Cancels an issued invoice by id; number stays consumed in the sequence. */
export async function cancelInvoiceById(
  container: MedusaContainer,
  invoiceId: string
): Promise<{ invoice: InvoiceRow; changed: boolean }> {
  const pg = getPg(container);
  const existing = await findInvoiceRowById(container, invoiceId);
  if (!existing) throw new CheckoutError("NOT_FOUND", "Invoice not found.");
  if (existing.status === "cancelled") {
    return { invoice: existing, changed: false };
  }
  const updated = rowsOf<InvoiceRow>(
    await pg.raw(
      `update "invoice" set status = 'cancelled' where id = ? and status = 'issued' returning *`,
      [invoiceId]
    )
  );
  return { invoice: updated[0] ?? existing, changed: Boolean(updated[0]) };
}

/**
 * Marks a COD order confirmed and issues its invoice (`PAYMENT_SPEC.md` §9.2).
 * Admin confirmation UI/RBAC lands in Phase 7; this is the shared operation.
 */
export async function confirmCodOrder(
  container: MedusaContainer,
  input: { orderId: string; confirmedBy?: string | null }
): Promise<{ invoice: InvoiceRow | null; status: "confirmed" | "already_confirmed" }> {
  const pg = getPg(container);
  const rows = rowsOf<{ order_id: string; payment_method: string; cod_status: string }>(
    await pg.raw(`select order_id, payment_method, cod_status from "order_operations" where order_id = ? limit 1`, [
      input.orderId,
    ])
  );
  const ops = rows[0];
  if (!ops) {
    throw new Error("ORDER_OPERATIONS_NOT_FOUND");
  }
  if (ops.payment_method !== "cod") {
    throw new Error("NOT_A_COD_ORDER");
  }
  if (ops.cod_status === "confirmed") {
    const existing = await findInvoiceRowByOrderId(container, input.orderId);
    if (!existing) await issueInvoiceForOrder(container, input.orderId, { trigger: "cod_confirmed" });
    return {
      invoice: existing ?? (await findInvoiceRowByOrderId(container, input.orderId)),
      status: "already_confirmed",
    };
  }
  if (!["pending_confirmation"].includes(ops.cod_status)) {
    throw new Error(`COD_NOT_CONFIRMABLE: ${ops.cod_status}`);
  }
  await pg.raw(
    `update "order_operations"
        set cod_status = 'confirmed', confirmed_by = ?, confirmed_at = now(), updated_at = now()
      where order_id = ?`,
    [input.confirmedBy ?? "system", input.orderId]
  );
  await issueInvoiceForOrder(container, input.orderId, { trigger: "cod_confirmed" });
  const invoice = await findInvoiceRowByOrderId(container, input.orderId);
  return { invoice, status: "confirmed" };
}
