import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  amountInWords,
  financialYearFor,
  formatInvoiceNumber,
  formatPaiseExact,
  invoiceDateIst,
  invoicePrefixFor,
} from "@klarone/shared";
import { CheckoutError } from "./api";
import { getPg, rowsOf } from "./pg";
import { putR2Object, presignR2Get } from "./r2";
import { SimplePdf, A4 } from "./pdf";
import { findInvoiceRowByOrderId, type InvoiceRow } from "./invoice";
import { getSellerSnapshot } from "./invoice-config";
import { sendCreditNoteEmail } from "./notifications";

export interface CreditNoteLine {
  description: string;
  hsn: string;
  quantity: number;
  taxable_value_paise: number;
  tax_rate_pct: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
}

export interface CreditNoteRow {
  id: string;
  credit_note_number: string;
  invoice_id: string;
  order_id: string;
  refund_id: string;
  reason: string;
  line_items: CreditNoteLine[] | string;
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

function parseLines(raw: unknown): CreditNoteLine[] {
  if (Array.isArray(raw)) return raw as CreditNoteLine[];
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as CreditNoteLine[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function serializeCreditNote(row: CreditNoteRow) {
  return {
    id: row.id,
    credit_note_number: row.credit_note_number,
    invoice_id: row.invoice_id,
    order_id: row.order_id,
    refund_id: row.refund_id,
    reason: row.reason,
    line_items: parseLines(row.line_items),
    taxable_value_paise: Number(row.taxable_value_paise),
    cgst_paise: Number(row.cgst_paise),
    sgst_paise: Number(row.sgst_paise),
    igst_paise: Number(row.igst_paise),
    total_paise: Number(row.total_paise),
    tax_rate_pct: Number(row.tax_rate_pct),
    status: row.status,
    issued_at: new Date(row.issued_at).toISOString(),
    created_at: row.created_at ? new Date(row.created_at).toISOString() : undefined,
  };
}

/** Splits a refund amount into taxable + CGST/SGST/IGST mirroring the invoice. */
export function allocateCreditTax(
  invoice: InvoiceRow,
  amountPaise: number
): {
  taxable_value_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
} {
  const invoiceTotal = Number(invoice.total_paise) || 0;
  if (invoiceTotal <= 0) {
    return {
      taxable_value_paise: amountPaise,
      cgst_paise: 0,
      sgst_paise: 0,
      igst_paise: 0,
      total_paise: amountPaise,
    };
  }
  const ratio = amountPaise / invoiceTotal;
  const taxable = Math.min(amountPaise, Math.round(Number(invoice.taxable_value_paise) * ratio));
  let tax = amountPaise - taxable;
  const invCgst = Number(invoice.cgst_paise) || 0;
  const invSgst = Number(invoice.sgst_paise) || 0;
  const invIgst = Number(invoice.igst_paise) || 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (invIgst > 0 && invCgst === 0 && invSgst === 0) {
    igst = tax;
  } else if (invCgst > 0 || invSgst > 0) {
    cgst = Math.floor(tax / 2);
    sgst = tax - cgst;
  } else {
    igst = tax;
  }
  tax = cgst + sgst + igst;
  return {
    taxable_value_paise: amountPaise - tax,
    cgst_paise: cgst,
    sgst_paise: sgst,
    igst_paise: igst,
    total_paise: amountPaise,
  };
}

export function renderCreditNotePdf(input: {
  credit_note_number: string;
  credit_note_date: string;
  invoice_number: string;
  invoice_date: string | Date;
  seller: ReturnType<typeof getSellerSnapshot>;
  buyer: { name: string; address: string; gstin: string | null };
  reason: string;
  line: CreditNoteLine;
  taxable_value_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  tax_rate_pct: number;
  order_id: string;
  display_id: string | number | null;
  provisional?: boolean;
}): Buffer {
  const pdf = new SimplePdf(A4.width, A4.height);
  const M = 36;
  const R = A4.width - M;
  const forest: [number, number, number] = [0.043, 0.165, 0.106];
  const muted: [number, number, number] = [0.35, 0.4, 0.37];
  const danger: [number, number, number] = [0.7, 0.16, 0.12];

  pdf.rect(0, 0, A4.width, 58, forest);
  pdf.text("Klarone", M, 26, { size: 18, bold: true, color: [1, 1, 1] });
  pdf.text("Refurbished laptops, chosen for how you'll use them.", M, 42, {
    size: 8.5,
    color: [0.86, 0.92, 0.87],
  });
  pdf.textRight("CREDIT NOTE", R, 34, { size: 16, bold: true, color: [1, 1, 1] });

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

  const leftW = 290;
  pdf.text("Issued by", M, y, { size: 8, bold: true, color: muted });
  pdf.text("Credit note details", M + leftW + 16, y, { size: 8, bold: true, color: muted });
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
  pdf.text(`State: ${input.seller.state_name} (${input.seller.state_code})`, M, leftY, {
    size: 8.5,
  });
  leftY += 11;

  let rightY = y;
  const metaX = M + leftW + 16;
  const metaRows: Array<[string, string]> = [
    ["Credit Note No.", input.credit_note_number],
    ["Credit Note Date", formatDateDisplay(input.credit_note_date)],
    ["Original Invoice", input.invoice_number],
    ["Invoice Date", formatDateDisplay(input.invoice_date)],
    ["Order", `#${input.display_id ?? input.order_id}`],
    ["Order ID", input.order_id],
  ];
  for (const [label, value] of metaRows) {
    pdf.text(label, metaX, rightY, { size: 7.5, color: muted });
    pdf.text(value, metaX + 74, rightY, { size: 8, bold: label === "Credit Note No." });
    rightY += 10.5;
  }

  y = Math.max(leftY, rightY) + 8;
  pdf.line(M, y, R, y, 0.6);
  y += 14;

  pdf.text("Credit to", M, y, { size: 8, bold: true, color: muted });
  y += 12;
  pdf.text(input.buyer.name, M, y, { size: 9.5, bold: true });
  y += 12;
  for (const line of wrapText(input.buyer.address, 90)) {
    pdf.text(line, M, y, { size: 8.5 });
    y += 10.5;
  }
  if (input.buyer.gstin) {
    pdf.text(`GSTIN: ${input.buyer.gstin}`, M, y, { size: 8.5, bold: true });
    y += 11;
  }
  y += 6;
  const reasonLines = wrapText(`Reason: ${input.reason}`, 100);
  for (const line of reasonLines) {
    pdf.text(line, M, y, { size: 8.5 });
    y += 10.5;
  }
  y += 10;

  // Table header
  pdf.rect(M, y - 9, R - M, 18, [0.94, 0.96, 0.94]);
  pdf.text("Description", M + 4, y + 2, { size: 7.5, bold: true });
  pdf.text("HSN", M + 270, y + 2, { size: 7.5, bold: true });
  pdf.text("Qty", M + 315, y + 2, { size: 7.5, bold: true });
  pdf.text("Taxable", M + 350, y + 2, { size: 7.5, bold: true });
  pdf.textRight("Total", R - 4, y + 2, { size: 7.5, bold: true });
  y += 22;

  const descLines = wrapText(input.line.description, 52);
  const firstDesc = descLines[0] ?? "Refund credit";
  pdf.text(firstDesc, M + 4, y, { size: 8.5 });
  pdf.text(input.line.hsn, M + 270, y, { size: 8.5 });
  pdf.text(String(input.line.quantity), M + 315, y, { size: 8.5 });
  pdf.text(formatPaiseExact(input.taxable_value_paise), M + 350, y, { size: 8.5 });
  pdf.textRight(formatPaiseExact(input.total_paise), R - 4, y, { size: 8.5 });
  y += 12;
  for (const extra of descLines.slice(1)) {
    pdf.text(extra, M + 4, y, { size: 8.5 });
    y += 10;
  }
  y += 8;
  pdf.line(M, y, R, y, 0.5);
  y += 16;

  const totalsX = M + 300;
  const totalRows: Array<[string, string, boolean?]> = [
    ["Taxable value", formatPaiseExact(input.taxable_value_paise)],
  ];
  if (input.igst_paise > 0) {
    totalRows.push([
      `IGST (${Number(input.tax_rate_pct)}%)`,
      formatPaiseExact(input.igst_paise),
    ]);
  } else {
    totalRows.push([
      `CGST (${Number(input.tax_rate_pct) / 2}%)`,
      formatPaiseExact(input.cgst_paise),
    ]);
    totalRows.push([
      `SGST (${Number(input.tax_rate_pct) / 2}%)`,
      formatPaiseExact(input.sgst_paise),
    ]);
  }
  totalRows.push(["Total credited", formatPaiseExact(input.total_paise), true]);
  for (const [label, value, bold] of totalRows) {
    pdf.text(label, totalsX, y, { size: 8.5, bold: Boolean(bold) });
    pdf.textRight(value, R, y, { size: 8.5, bold: Boolean(bold) });
    y += 13;
  }
  y += 8;
  pdf.text(`Amount in words: ${amountInWords(input.total_paise)}`, M, y, { size: 8 });
  y += 24;
  pdf.text(
    "This credit note reverses GST charged on the original invoice to the extent of the amount credited.",
    M,
    y,
    { size: 7.5, color: muted }
  );
  const footerY = A4.height - 30;
  pdf.text("Computer-generated credit note - Klarone", M, footerY, { size: 7, color: muted });
  pdf.textRight("Page 1 of 1", R, footerY, { size: 7, color: muted });
  return pdf.toBuffer();
}

export async function listCreditNotes(
  container: MedusaContainer,
  filters: { orderId?: string; invoiceId?: string; limit?: number } = {}
): Promise<CreditNoteRow[]> {
  const pg = getPg(container);
  const clauses: string[] = [];
  const bindings: unknown[] = [];
  if (filters.orderId) {
    clauses.push(`order_id = ?`);
    bindings.push(filters.orderId);
  }
  if (filters.invoiceId) {
    clauses.push(`invoice_id = ?`);
    bindings.push(filters.invoiceId);
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const limit = Math.min(200, Math.max(1, Math.floor(filters.limit ?? 100)));
  bindings.push(limit);
  return rowsOf<CreditNoteRow>(
    await pg.raw(
      `select * from "credit_note" ${where} order by issued_at desc limit ?`,
      bindings
    )
  );
}

export async function getCreditNoteById(
  container: MedusaContainer,
  id: string
): Promise<CreditNoteRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<CreditNoteRow>(
    await pg.raw(`select * from "credit_note" where id = ? limit 1`, [id])
  );
  return rows[0] ?? null;
}

export async function getCreditNoteSignedUrlById(
  container: MedusaContainer,
  id: string,
  expiresSeconds = 900
): Promise<{ credit_note: CreditNoteRow; url: string; expires_at: string } | null> {
  const note = await getCreditNoteById(container, id);
  if (!note) return null;
  if (note.status !== "issued") {
    throw new CheckoutError("CONFLICT", "Credit note is not in an issued state.", {
      reason: "credit_note_not_issued",
      status: note.status,
    });
  }
  const signed = presignR2Get(note.pdf_object_key, expiresSeconds);
  return { credit_note: note, url: signed.url, expires_at: signed.expiresAt };
}

export interface IssueCreditNoteInput {
  orderId: string;
  refundId?: string | null;
  reason: string;
  amountPaise?: number | null;
  actorUserId: string | null;
  now?: Date;
}

export async function issueCreditNoteForOrder(
  container: MedusaContainer,
  input: IssueCreditNoteInput
): Promise<CreditNoteRow> {
  const pg = getPg(container);
  const orderId = String(input.orderId ?? "").trim();
  const reason = String(input.reason ?? "").trim();
  if (!orderId) throw new CheckoutError("VALIDATION_ERROR", "order_id is required.");
  if (!reason) throw new CheckoutError("VALIDATION_ERROR", "reason is required.", { field: "reason" });

  const invoice = await findInvoiceRowByOrderId(container, orderId);
  if (!invoice) {
    throw new CheckoutError("CONFLICT", "An invoice is required before issuing a credit note.", {
      reason: "invoice_missing",
    });
  }
  if (invoice.status !== "issued") {
    throw new CheckoutError("CONFLICT", "Credit notes can only be issued against an active invoice.", {
      reason: "invoice_not_issued",
      status: invoice.status,
    });
  }

  let refundId = input.refundId ? String(input.refundId).trim() : "";
  let refundAmount: number | null = null;
  if (refundId) {
    const refunds = rowsOf<{ id: string; order_id: string; amount_paise: number; status: string }>(
      await pg.raw(`select id, order_id, amount_paise, status from "refund_detail" where id = ? limit 1`, [
        refundId,
      ])
    );
    const refund = refunds[0];
    if (!refund) throw new CheckoutError("NOT_FOUND", "Refund not found.", { reason: "refund_not_found" });
    if (refund.order_id !== orderId) {
      throw new CheckoutError("VALIDATION_ERROR", "Refund does not belong to this order.");
    }
    refundAmount = Number(refund.amount_paise);
  } else {
    const latest = rowsOf<{ id: string; amount_paise: number }>(
      await pg.raw(
        `select id, amount_paise from "refund_detail"
          where order_id = ? and status = 'processed'
          order by processed_at desc nulls last, created_at desc limit 1`,
        [orderId]
      )
    );
    if (latest[0]) {
      refundId = latest[0].id;
      refundAmount = Number(latest[0].amount_paise);
    } else {
      throw new CheckoutError("VALIDATION_ERROR", "refund_id is required.", { field: "refund_id" });
    }
  }

  const amountRaw = input.amountPaise ?? refundAmount ?? Number(invoice.total_paise);
  const amountPaise = Math.round(Number(amountRaw));
  if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
    throw new CheckoutError("VALIDATION_ERROR", "amount_paise must be a positive integer.", {
      field: "amount_paise",
    });
  }

  const existingCredits = rowsOf<{ total: string | number }>(
    await pg.raw(
      `select coalesce(sum(total_paise), 0) as total from "credit_note"
        where order_id = ? and status = 'issued'`,
      [orderId]
    )
  );
  const credited = Number(existingCredits[0]?.total ?? 0);
  const remaining = Number(invoice.total_paise) - credited;
  if (amountPaise > remaining) {
    throw new CheckoutError(
      "UNPROCESSABLE",
      "Credit note amount exceeds the remaining invoiced amount.",
      { reason: "credit_exceeds_invoice", remaining_paise: Math.max(0, remaining) }
    );
  }

  const now = input.now ?? new Date();
  const issuedDate = invoiceDateIst(now);
  const { financial_year } = financialYearFor(now);
  const prefix = invoicePrefixFor(now, "KLRN/CN");
  const seller = getSellerSnapshot();
  const split = allocateCreditTax(invoice, amountPaise);
  const taxRatePct = Number(invoice.tax_rate_pct);
  const line: CreditNoteLine = {
    description: `Refund credit against invoice ${invoice.invoice_number}`,
    hsn: "8471",
    quantity: 1,
    taxable_value_paise: split.taxable_value_paise,
    tax_rate_pct: taxRatePct,
    cgst_paise: split.cgst_paise,
    sgst_paise: split.sgst_paise,
    igst_paise: split.igst_paise,
    total_paise: split.total_paise,
  };

  const orderRows = rowsOf<{ id: string; display_id: number | null; email: string | null }>(
    await pg.raw(`select id, display_id, email from "order" where id = ? limit 1`, [orderId])
  );
  const order = orderRows[0] ?? null;
  const displayId = order?.display_id ?? null;

  const result = await pg.transaction(async (trx: any) => {
    await trx.raw(`select pg_advisory_xact_lock(hashtext(?))`, [
      `klarone:credit-note:${orderId}`,
    ]);
    await trx.raw(
      `insert into "document_sequence" (doc_type, financial_year, prefix, next_number, updated_at)
       values ('credit_note', ?, ?, 1, now())
       on conflict (doc_type, financial_year) do nothing`,
      [financial_year, prefix]
    );
    const seqRows = rowsOf<{ prefix: string; next_number: number }>(
      await trx.raw(
        `select prefix, next_number from "document_sequence"
          where doc_type = 'credit_note' and financial_year = ?
          for update`,
        [financial_year]
      )
    );
    const seq = seqRows[0];
    if (!seq) throw new Error("CREDIT_NOTE_SEQUENCE_MISSING");
    const sequence = Number(seq.next_number);
    const creditNoteNumber = formatInvoiceNumber(seq.prefix || prefix, sequence);
    await trx.raw(
      `update "document_sequence" set next_number = ?, updated_at = now()
        where doc_type = 'credit_note' and financial_year = ?`,
      [sequence + 1, financial_year]
    );

    const pdf = renderCreditNotePdf({
      credit_note_number: creditNoteNumber,
      credit_note_date: issuedDate,
      invoice_number: invoice.invoice_number,
      invoice_date: invoice.invoice_date,
      seller,
      buyer: {
        name: invoice.buyer_name,
        address: invoice.buyer_address,
        gstin: invoice.buyer_gstin,
      },
      reason,
      line,
      taxable_value_paise: split.taxable_value_paise,
      cgst_paise: split.cgst_paise,
      sgst_paise: split.sgst_paise,
      igst_paise: split.igst_paise,
      total_paise: split.total_paise,
      tax_rate_pct: taxRatePct,
      order_id: orderId,
      display_id: displayId,
    });
    const safeNumber = creditNoteNumber.replace(/[^A-Za-z0-9-]+/g, "-");
    const key = `credit-notes/${financial_year}/${safeNumber}.pdf`;
    await putR2Object(key, pdf, "application/pdf");

    const id = `cn_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
    const inserted = rowsOf<CreditNoteRow>(
      await trx.raw(
        `insert into "credit_note" (
           id, credit_note_number, invoice_id, order_id, refund_id, reason, line_items,
           taxable_value_paise, cgst_paise, sgst_paise, igst_paise, total_paise,
           tax_rate_pct, pdf_object_key, status, issued_at, created_at
         ) values (?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?, ?, ?, ?, 'issued', ?, now())
         returning *`,
        [
          id,
          creditNoteNumber,
          invoice.id,
          orderId,
          refundId,
          reason,
          JSON.stringify([line]),
          split.taxable_value_paise,
          split.cgst_paise,
          split.sgst_paise,
          split.igst_paise,
          split.total_paise,
          taxRatePct,
          key,
          now,
        ]
      )
    );
    const row = inserted[0];
    if (!row) throw new Error("CREDIT_NOTE_INSERT_FAILED");
    return row;
  });

  if (order?.email) {
    try {
      const signed = presignR2Get(result.pdf_object_key, 7 * 24 * 3600);
      await sendCreditNoteEmail(container, {
        orderId,
        displayId,
        email: order.email,
        creditNoteNumber: result.credit_note_number,
        creditNoteId: result.id,
        amountPaise: Number(result.total_paise),
        reason,
        pdfUrl: signed.url,
      });
    } catch (error) {
      console.error(`[credit-note] email failed order=${orderId}`, error);
    }
  }
  return result;
}
