/**
 * Tiny dependency-free PDF writer (PDF 1.4, Helvetica/Helvetica-Bold) used for
 * GST invoices and credit notes (OD-X04 provisional: built-in renderer, no
 * headless browser or native canvas dependency).
 *
 * Coordinates are expressed in PDF points from the top-left corner and
 * converted internally to PDF's bottom-left origin.
 */
export const A4 = { width: 595.28, height: 841.89 };

type Color = [number, number, number];

export interface PdfTextOptions {
  size?: number;
  bold?: boolean;
  color?: Color;
}

const BLACK: Color = [0.06, 0.09, 0.08];

function toWinAnsi(value: string): string {
  const replacements: Record<string, string> = {
    "\u20B9": "Rs.",
    "\u2013": "-",
    "\u2014": "-",
    "\u2212": "-",
    "\u2018": "'",
    "\u2019": "'",
    "\u201C": '"',
    "\u201D": '"',
    "\u2022": "-",
    "\u00A0": " ",
    "\u202F": " ",
    "\u2009": " ",
  };
  let out = "";
  for (const char of value) {
    if (replacements[char]) {
      out += replacements[char];
      continue;
    }
    const code = char.codePointAt(0) ?? 63;
    if (code >= 32 && code <= 126) {
      out += char;
    } else if (code >= 160 && code <= 255) {
      out += char;
    } else {
      out += "?";
    }
  }
  return out;
}

function escapePdfText(value: string): string {
  return toWinAnsi(value)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/** Approximate Helvetica text width used for right/center alignment. */
export function estimatePdfTextWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (const char of toWinAnsi(text)) {
    if (/[0-9]/.test(char)) units += 556;
    else if (/[A-Z]/.test(char)) units += bold ? 722 : 667;
    else if (/[a-z]/.test(char)) units += bold ? 556 : 500;
    else if (char === " ") units += 278;
    else if (/[.,:;'|!]/.test(char)) units += 278;
    else if (/[()\-/]/.test(char)) units += 333;
    else if (char === "%") units += 889;
    else if (char === "R" || char === "s") units += bold ? 611 : 500;
    else units += 556;
  }
  return (units * size) / 1000;
}

function num(value: number): string {
  return Number(value.toFixed(2)).toString();
}

function colorCmd(color: Color, stroke: boolean): string {
  return `${num(color[0])} ${num(color[1])} ${num(color[2])} ${stroke ? "RG" : "rg"}`;
}

export class SimplePdf {
  readonly width: number;
  readonly height: number;
  private pages: string[][] = [[]];

  constructor(width = A4.width, height = A4.height) {
    this.width = width;
    this.height = height;
  }

  addPage(): void {
    this.pages.push([]);
  }

  private get ops(): string[] {
    return this.pages[this.pages.length - 1];
  }

  text(text: string, x: number, yFromTop: number, options: PdfTextOptions = {}): void {
    const size = options.size ?? 10;
    const bold = options.bold ?? false;
    const color = options.color ?? BLACK;
    const y = this.height - yFromTop;
    this.ops.push(
      `${colorCmd(color, false)} BT /${bold ? "F2" : "F1"} ${num(size)} Tf 1 0 0 1 ${num(x)} ${num(y)} Tm (${escapePdfText(text)}) Tj ET`
    );
  }

  textRight(
    text: string,
    rightX: number,
    yFromTop: number,
    options: PdfTextOptions = {}
  ): void {
    const size = options.size ?? 10;
    const width = estimatePdfTextWidth(text, size, options.bold ?? false);
    this.text(text, rightX - width, yFromTop, options);
  }

  textCenter(
    text: string,
    centerX: number,
    yFromTop: number,
    options: PdfTextOptions = {}
  ): void {
    const size = options.size ?? 10;
    const width = estimatePdfTextWidth(text, size, options.bold ?? false);
    this.text(text, centerX - width / 2, yFromTop, options);
  }

  line(x1: number, y1FromTop: number, x2: number, y2FromTop: number, width = 0.6, color: Color = [0.78, 0.82, 0.78]): void {
    this.ops.push(
      `${colorCmd(color, true)} ${num(width)} w ${num(x1)} ${num(this.height - y1FromTop)} m ${num(x2)} ${num(this.height - y2FromTop)} l S`
    );
  }

  rect(x: number, yFromTop: number, width: number, height: number, color: Color): void {
    this.ops.push(
      `${colorCmd(color, false)} ${num(x)} ${num(this.height - yFromTop - height)} ${num(width)} ${num(height)} re f`
    );
  }

  /** Builds the PDF file bytes. */
  toBuffer(): Buffer {
    const objects: string[] = [];
    const addObject = (body: string | Buffer): number => {
      objects.push(""); // placeholder to compute numbering
      const id = objects.length;
      objects[id - 1] = body as string;
      return id;
    };

    // IDs are reserved: 1 Catalog, 2 Pages, 3 F1, 4 F2.
    objects.push("", "", "", "");
    objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
    objects[2] =
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objects[3] =
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";

    const pageIds: number[] = [];
    for (const ops of this.pages) {
      const content = `${ops.join("\n")}\n`;
      const contentId = addObject(
        `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}endstream`
      );
      const pageId = addObject(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(this.width)} ${num(this.height)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }
    objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

    // Serialize.
    const chunks: Buffer[] = [];
    const push = (text: string) => chunks.push(Buffer.from(text, "latin1"));
    push("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");
    const offsets: number[] = new Array(objects.length + 1).fill(0);
    let offset = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    objects.forEach((body, index) => {
      const id = index + 1;
      offsets[id] = offset;
      const serialized = `${id} 0 obj\n${body}\nendobj\n`;
      const buf = Buffer.from(serialized, "latin1");
      chunks.push(buf);
      offset += buf.length;
    });
    const xrefStart = offset;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let id = 1; id <= objects.length; id += 1) {
      xref += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    }
    const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    push(xref);
    push(trailer);
    return Buffer.concat(chunks);
  }
}
