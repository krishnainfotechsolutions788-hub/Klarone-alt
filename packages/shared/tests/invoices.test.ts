import { describe, expect, it } from "vitest";
import {
  allocateNetTotals,
  amountInWords,
  computeGstLine,
  financialYearFor,
  formatInvoiceNumber,
  formatPaiseExact,
  invoiceDateIst,
  invoicePrefixFor,
  numberToIndianWords,
  stateCodeForName,
} from "../src/index.js";

describe("GST invoice math (provisional 18% GST-inclusive)", () => {
  it("splits intra-state tax into CGST + SGST with no IGST", () => {
    const line = computeGstLine({
      description: "Dell Latitude 5420",
      hsn: "8471",
      quantity: 1,
      inclusive_total_paise: 118000,
      tax_rate_pct: 18,
      intra_state: true,
    });
    expect(line.taxable_value_paise).toBe(100000);
    expect(line.tax_paise).toBe(18000);
    expect(line.cgst_paise).toBe(9000);
    expect(line.sgst_paise).toBe(9000);
    expect(line.igst_paise).toBe(0);
    expect(line.total_paise).toBe(118000);
  });

  it("uses IGST for inter-state supply and zeroes CGST/SGST", () => {
    const line = computeGstLine({
      description: "Dell Latitude 5420",
      hsn: "8471",
      quantity: 1,
      inclusive_total_paise: 118000,
      tax_rate_pct: 18,
      intra_state: false,
    });
    expect(line.cgst_paise).toBe(0);
    expect(line.sgst_paise).toBe(0);
    expect(line.igst_paise).toBe(18000);
    expect(line.taxable_value_paise + line.igst_paise).toBe(line.total_paise);
  });

  it("allocates the odd paisa to SGST so components add up exactly", () => {
    for (let total = 10000; total <= 10100; total += 1) {
      const line = computeGstLine({
        description: "Test item",
        hsn: "8471",
        quantity: 1,
        inclusive_total_paise: total,
        tax_rate_pct: 18,
        intra_state: true,
      });
      expect(line.taxable_value_paise + line.cgst_paise + line.sgst_paise).toBe(
        line.total_paise
      );
      expect(line.sgst_paise - line.cgst_paise).toBeGreaterThanOrEqual(0);
      expect(line.sgst_paise - line.cgst_paise).toBeLessThanOrEqual(1);
    }
    const oddTotal = Array.from({ length: 101 }, (_, index) => 10000 + index).find(
      (total) => {
        const line = computeGstLine({
          description: "Odd tax",
          hsn: "8471",
          quantity: 1,
          inclusive_total_paise: total,
          tax_rate_pct: 18,
          intra_state: true,
        });
        return line.tax_paise % 2 === 1;
      }
    );
    expect(oddTotal).toBeDefined();
    const odd = computeGstLine({
      description: "Odd tax",
      hsn: "8471",
      quantity: 1,
      inclusive_total_paise: oddTotal!,
      tax_rate_pct: 18,
      intra_state: true,
    });
    expect(odd.tax_paise % 2).toBe(1);
    expect(odd.cgst_paise).toBe(Math.floor(odd.tax_paise / 2));
    expect(odd.sgst_paise).toBe(odd.tax_paise - odd.cgst_paise);
  });

  it("derives Maharashtra as seller state code 27 and another state as inter-state", () => {
    expect(stateCodeForName("Maharashtra")).toBe("27");
    expect(stateCodeForName("Karnataka")).toBe("29");
    const sellerState = "27";
    const buyerState = stateCodeForName("Karnataka");
    const line = computeGstLine({
      description: "Laptop",
      hsn: "8471",
      quantity: 1,
      inclusive_total_paise: 59000,
      tax_rate_pct: 18,
      intra_state: buyerState === sellerState,
    });
    expect(line.cgst_paise).toBe(0);
    expect(line.sgst_paise).toBe(0);
    expect(line.igst_paise).toBeGreaterThan(0);
  });

  it("allocates a discounted net total across lines with exact sum", () => {
    const allocated = allocateNetTotals([333, 333, 334], 1000);
    expect(allocated.reduce((sum, value) => sum + value, 0)).toBe(1000);
    expect(allocated).toHaveLength(3);

    const net = 104999;
    const lines = allocateNetTotals([59999, 45000, 5000], net);
    expect(lines.reduce((sum, value) => sum + value, 0)).toBe(net);
    const taxLines = lines.map((total) =>
      computeGstLine({
        description: "Line",
        hsn: "8471",
        quantity: 1,
        inclusive_total_paise: total,
        tax_rate_pct: 18,
        intra_state: true,
      })
    );
    expect(taxLines.reduce((sum, line) => sum + line.total_paise, 0)).toBe(net);
    expect(taxLines.reduce((sum, line) => sum + line.taxable_value_paise + line.tax_paise, 0)).toBe(
      net
    );
  });
});

describe("Invoice numbering (provisional KLRN prefix, IST financial year)", () => {
  it("uses the Indian financial year with an April 1 IST boundary", () => {
    expect(financialYearFor(new Date("2026-03-31T18:29:59Z"))).toEqual({
      financial_year: "2025-2026",
      short: "25-26",
    });
    expect(financialYearFor(new Date("2026-03-31T18:30:00Z"))).toEqual({
      financial_year: "2026-2027",
      short: "26-27",
    });
    expect(financialYearFor(new Date("2026-04-01T00:00:00Z")).short).toBe("26-27");
    expect(financialYearFor(new Date("2026-12-30T12:00:00Z")).short).toBe("26-27");
    expect(financialYearFor(new Date("2027-03-31T18:29:59Z")).short).toBe("26-27");
  });

  it("formats the date in IST and pads the sequence to four digits", () => {
    expect(invoiceDateIst(new Date("2026-03-31T18:29:59Z"))).toBe("2026-03-31");
    expect(invoiceDateIst(new Date("2026-03-31T18:30:00Z"))).toBe("2026-04-01");
    const april = new Date("2026-04-01T12:00:00Z");
    expect(invoicePrefixFor(april)).toBe("KLRN/26-27/");
    expect(formatInvoiceNumber("KLRN/26-27/", 1)).toBe("KLRN/26-27/0001");
    expect(formatInvoiceNumber("KLRN/26-27/", 42)).toBe("KLRN/26-27/0042");
    expect(formatInvoiceNumber("KLRN/26-27/", 12345)).toBe("KLRN/26-27/12345");
    expect(invoicePrefixFor(new Date("2027-03-31T12:00:00Z"), "TEST")).toBe(
      "TEST/26-27/"
    );
  });
});

describe("Amount in words (Indian numbering)", () => {
  it("handles zero, hundreds, thousands and lakh/crore grouping", () => {
    expect(numberToIndianWords(0)).toBe("Zero");
    expect(numberToIndianWords(1180)).toBe("One Thousand One Hundred Eighty");
    expect(numberToIndianWords(1234567)).toBe(
      "Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven"
    );
    expect(numberToIndianWords(12345678)).toBe(
      "One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight"
    );
    expect(numberToIndianWords(100000)).toBe("One Lakh");
    expect(numberToIndianWords(10000000)).toBe("One Crore");
  });

  it("formats rupees and paise for invoices", () => {
    expect(amountInWords(0)).toBe("Indian Rupees Zero Only");
    expect(amountInWords(118000)).toBe(
      "Indian Rupees One Thousand One Hundred Eighty Only"
    );
    expect(amountInWords(12345)).toBe(
      "Indian Rupees One Hundred Twenty Three and Forty Five Paise Only"
    );
    expect(amountInWords(10050)).toBe(
      "Indian Rupees One Hundred and Fifty Paise Only"
    );
  });

  it("formats exact two-decimal INR amounts for tax invoices", () => {
    expect(formatPaiseExact(0)).toBe("₹0.00");
    expect(formatPaiseExact(5)).toBe("₹0.05");
    expect(formatPaiseExact(118000)).toBe("₹1,180.00");
    expect(formatPaiseExact(3499900)).toBe("₹34,999.00");
    expect(formatPaiseExact(123456789)).toBe("₹12,34,567.89");
  });
});
