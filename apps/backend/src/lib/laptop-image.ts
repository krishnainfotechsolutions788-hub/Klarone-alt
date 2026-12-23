import { deflateSync } from "node:zlib";

/**
 * Dependency-free illustrative placeholder renderer for Phase 2 seed images.
 * Produces branded laptop illustrations (open + closed-lid view) as PNG buffers
 * so R2 uploads work without adding a native image dependency. These are
 * clearly illustrative placeholders; real product photography replaces them
 * before launch.
 */

type Rgb = [number, number, number];

interface CanvasOptions {
  width: number;
  height: number;
  ss?: number;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBytes = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

function encodePng(width: number, height: number, rgb: Uint8Array): Buffer {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    raw.set(rgb.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function hexToRgb(hex: string): Rgb {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * clamped),
    Math.round(a[1] + (b[1] - a[1]) * clamped),
    Math.round(a[2] + (b[2] - a[2]) * clamped),
  ];
}

class Canvas {
  readonly width: number;
  readonly height: number;
  private readonly data: Uint8Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 3);
  }

  private setPixel(x: number, y: number, color: Rgb): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const index = (y * this.width + x) * 3;
    this.data[index] = color[0];
    this.data[index + 1] = color[1];
    this.data[index + 2] = color[2];
  }

  fill(color: Rgb): void {
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) this.setPixel(x, y, color);
    }
  }

  verticalGradient(top: Rgb, bottom: Rgb, from = 0, to = this.height): void {
    for (let y = Math.max(0, Math.floor(from)); y < Math.min(this.height, Math.ceil(to)); y += 1) {
      const t = (y - from) / Math.max(1, to - from);
      const color = mix(top, bottom, t);
      for (let x = 0; x < this.width; x += 1) this.setPixel(x, y, color);
    }
  }

  /** Soft circle with radial alpha falloff (used for glow backdrops). */
  glow(cx: number, cy: number, radius: number, color: Rgb, opacity: number): void {
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + radius));
    const minY = Math.max(0, Math.floor(cy - radius));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + radius));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dist = Math.hypot(x - cx, y - cy) / radius;
        if (dist >= 1) continue;
        const alpha = opacity * (1 - dist) * (1 - dist);
        const index = (y * this.width + x) * 3;
        const base: Rgb = [this.data[index], this.data[index + 1], this.data[index + 2]];
        const blended = mix(base, color, alpha);
        this.setPixel(x, y, blended);
      }
    }
  }

  /** Filled ellipse with soft edge (anti-aliased by coverage on the rim). */
  ellipse(cx: number, cy: number, rx: number, ry: number, color: Rgb, opacity = 1): void {
    const minX = Math.max(0, Math.floor(cx - rx - 1));
    const maxX = Math.min(this.width - 1, Math.ceil(cx + rx + 1));
    const minY = Math.max(0, Math.floor(cy - ry - 1));
    const maxY = Math.min(this.height - 1, Math.ceil(cy + ry + 1));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const nx = (x + 0.5 - cx) / rx;
        const ny = (y + 0.5 - cy) / ry;
        const dist = Math.sqrt(nx * nx + ny * ny);
        if (dist > 1.05) continue;
        const coverage = dist <= 0.97 ? 1 : 1 - (dist - 0.97) / 0.08;
        const alpha = opacity * Math.max(0, Math.min(1, coverage));
        if (alpha <= 0) continue;
        const index = (y * this.width + x) * 3;
        const base: Rgb = [this.data[index], this.data[index + 1], this.data[index + 2]];
        this.setPixel(x, y, mix(base, color, alpha));
      }
    }
  }

  /** Rounded rectangle with soft 1px anti-aliased corners. */
  roundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    color: Rgb,
    opacity = 1,
    gradientTo?: Rgb
  ): void {
    const r = Math.min(radius, w / 2, h / 2);
    const minX = Math.max(0, Math.floor(x - 1));
    const maxX = Math.min(this.width - 1, Math.ceil(x + w + 1));
    const minY = Math.max(0, Math.floor(y - 1));
    const maxY = Math.min(this.height - 1, Math.ceil(y + h + 1));
    for (let py = minY; py <= maxY; py += 1) {
      for (let px = minX; px <= maxX; px += 1) {
        const cx = px + 0.5;
        const cy = py + 0.5;
        const dx = Math.max(x + r - cx, 0, cx - (x + w - r));
        const dy = Math.max(y + r - cy, 0, cy - (y + h - r));
        const dist = Math.hypot(dx, dy);
        if (dist > r + 0.75) continue;
        const coverage = dist <= r - 0.25 ? 1 : 1 - (dist - (r - 0.25)) / 1;
        const insideOuter = cx >= x - 0.75 && cx <= x + w + 0.75 && cy >= y - 0.75 && cy <= y + h + 0.75;
        if (!insideOuter) continue;
        const alpha = opacity * Math.max(0, Math.min(1, coverage));
        const fill = gradientTo ? mix(color, gradientTo, (cy - y) / h) : color;
        const index = (py * this.width + px) * 3;
        const base: Rgb = [this.data[index], this.data[index + 1], this.data[index + 2]];
        this.setPixel(px, py, mix(base, fill, alpha));
      }
    }
  }

  /** Draws a polygon defined by [x, y] points with 1px coverage AA on edges. */
  polygon(points: [number, number][], color: Rgb, opacity = 1): void {
    let minY = Infinity;
    let maxY = -Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const [x, y] of points) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
    const ss = 2;
    for (let py = Math.max(0, Math.floor(minY)); py < Math.min(this.height, Math.ceil(maxY)); py += 1) {
      for (let px = Math.max(0, Math.floor(minX)); px < Math.min(this.width, Math.ceil(maxX)); px += 1) {
        let inside = 0;
        for (let sy = 0; sy < ss; sy += 1) {
          for (let sx = 0; sx < ss; sx += 1) {
            const tx = px + (sx + 0.5) / ss;
            const ty = py + (sy + 0.5) / ss;
            if (pointInPolygon(tx, ty, points)) inside += 1;
          }
        }
        if (inside === 0) continue;
        const alpha = opacity * (inside / (ss * ss));
        const index = (py * this.width + px) * 3;
        const base: Rgb = [this.data[index], this.data[index + 1], this.data[index + 2]];
        this.setPixel(px, py, mix(base, color, alpha));
      }
    }
  }

  /** Downsample by an integer factor for inexpensive anti-aliasing. */
  downsampled(factor: number): { width: number; height: number; rgb: Uint8Array } {
    if (factor <= 1) return { width: this.width, height: this.height, rgb: this.data };
    const outW = Math.floor(this.width / factor);
    const outH = Math.floor(this.height / factor);
    const out = new Uint8Array(outW * outH * 3);
    const area = factor * factor;
    for (let y = 0; y < outH; y += 1) {
      for (let x = 0; x < outW; x += 1) {
        let r = 0;
        let g = 0;
        let b = 0;
        for (let sy = 0; sy < factor; sy += 1) {
          for (let sx = 0; sx < factor; sx += 1) {
            const idx = ((y * factor + sy) * this.width + (x * factor + sx)) * 3;
            r += this.data[idx];
            g += this.data[idx + 1];
            b += this.data[idx + 2];
          }
        }
        const o = (y * outW + x) * 3;
        out[o] = Math.round(r / area);
        out[o + 1] = Math.round(g / area);
        out[o + 2] = Math.round(b / area);
      }
    }
    return { width: outW, height: outH, rgb: out };
  }
}

function pointInPolygon(x: number, y: number, points: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const BRAND_ACCENTS: Record<string, string> = {
  Dell: "#2F6FD6",
  HP: "#00A4E4",
  Lenovo: "#E0242B",
  Acer: "#7DB717",
  ASUS: "#2C3E6B",
  Apple: "#8A94A3",
};

const USE_CASE_BACKDROPS: Record<
  string,
  { top: string; bottom: string; accent: string; screenFrom: string; screenTo: string }
> = {
  gaming: {
    top: "#0B2A1B",
    bottom: "#123A26",
    accent: "#C6F16D",
    screenFrom: "#1B4630",
    screenTo: "#0B2A1B",
  },
  student: {
    top: "#F7F5EF",
    bottom: "#E9EED8",
    accent: "#E3F6A4",
    screenFrom: "#FDFBF5",
    screenTo: "#DDEBC9",
  },
  business: {
    top: "#EEF4EA",
    bottom: "#DCE7D9",
    accent: "#0B2A1B",
    screenFrom: "#F7F5EF",
    screenTo: "#CFE0CC",
  },
  creator: {
    top: "#F5EFE4",
    bottom: "#E8E1D2",
    accent: "#E3F6A4",
    screenFrom: "#FBF6EA",
    screenTo: "#E7DCC6",
  },
  lightweight: {
    top: "#ECF3EE",
    bottom: "#D6E7DC",
    accent: "#0B2A1B",
    screenFrom: "#F7F5EF",
    screenTo: "#D4ECDC",
  },
};

export interface LaptopImageInput {
  brand: string;
  model: string;
  useCase: string;
  grade: string;
  seed: string;
  variant?: "open" | "lid";
}

const BASE_WIDTH = 1200;
const BASE_HEIGHT = 900;

export function renderLaptopImagePng(input: LaptopImageInput): Buffer {
  const scale = 2;
  const canvas = new Canvas(BASE_WIDTH * scale, BASE_HEIGHT * scale);
  const backdrop =
    USE_CASE_BACKDROPS[input.useCase] ?? USE_CASE_BACKDROPS.business;
  const accentHex = BRAND_ACCENTS[input.brand] ?? "#2F6FD6";
  const accent = hexToRgb(accentHex);
  const dark = hexToRgb("#0B2A1B");
  const forest = hexToRgb("#123A26");
  const lime = hexToRgb("#C6F16D");
  const cream = hexToRgb("#F7F5EF");
  const seed = hashString(input.seed);
  const hueShift = ((seed % 21) - 10) / 100; // -0.10..0.10 tint variation

  const s = (value: number) => value * scale;

  // Backdrop + ambient glow
  canvas.verticalGradient(hexToRgb(backdrop.top), hexToRgb(backdrop.bottom));
  const glowX = s(900 + (seed % 90) - 45);
  const glowY = s(250 + ((seed >> 3) % 80) - 40);
  canvas.glow(glowX, glowY, s(460), mix(accent, cream, 0.35), 0.35);
  canvas.glow(s(260), s(700), s(380), mix(hexToRgb(backdrop.accent), accent, hueShift + 0.1), 0.22);

  if (input.variant === "lid") {
    drawLidView(canvas, s, {
      accent,
      lime,
      dark,
      forest,
      cream,
      useCase: input.useCase,
    });
  } else {
    drawOpenView(canvas, s, {
      accent,
      lime,
      dark,
      forest,
      cream,
      screenFrom: hexToRgb(backdrop.screenFrom),
      screenTo: hexToRgb(backdrop.screenTo),
      useCase: input.useCase,
    });
  }

  const { width, height, rgb } = canvas.downsampled(scale);
  return encodePng(width, height, rgb);
}

interface DrawColors {
  accent: Rgb;
  lime: Rgb;
  dark: Rgb;
  forest: Rgb;
  cream: Rgb;
}

function drawOpenView(
  canvas: Canvas,
  s: (value: number) => number,
  options: DrawColors & { screenFrom: Rgb; screenTo: Rgb; useCase: string }
): void {
  const { accent, lime, dark, forest, cream, screenFrom, screenTo, useCase } = options;

  // Floor shadow
  canvas.ellipse(s(600), s(742), s(460), s(52), dark, 0.22);
  canvas.ellipse(s(600), s(736), s(330), s(28), dark, 0.25);

  // Lid (screen housing)
  canvas.roundRect(s(278), s(128), s(644), s(436), s(26), mix(dark, forest, 0.35));
  canvas.roundRect(s(278), s(128), s(644), s(436), s(26), mix(forest, dark, 0.2), 1, dark);
  // Display
  canvas.roundRect(s(304), s(154), s(592), s(372), s(10), screenFrom, 1, screenTo);

  // Abstract UI inside the screen
  canvas.roundRect(s(332), s(178), s(536), s(34), s(17), dark, 0.82);
  canvas.ellipse(s(354), s(195), s(6), s(6), lime, 0.95);
  canvas.roundRect(s(376), s(189), s(120), s(12), s(6), cream, 0.55);

  if (useCase === "gaming") {
    // Performance dashboard tiles
    canvas.roundRect(s(332), s(232), s(256), s(166), s(16), dark, 0.65);
    canvas.polygon(
      [
        [s(348), s(376)],
        [s(392), s(318)],
        [s(430), s(346)],
        [s(472), s(274)],
        [s(514), s(304)],
        [s(560), s(250)],
        [s(560), s(380)],
        [s(348), s(380)],
      ],
      lime,
      0.9
    );
    canvas.roundRect(s(608), s(232), s(260), s(76), s(16), cream, 0.22);
    canvas.roundRect(s(608), s(322), s(124), s(76), s(16), lime, 0.75);
    canvas.roundRect(s(744), s(322), s(124), s(76), s(16), accent, 0.7);
    canvas.roundRect(s(332), s(414), s(536), s(88), s(16), cream, 0.14);
  } else if (useCase === "creator") {
    // Timeline / color swatches
    canvas.roundRect(s(332), s(232), s(330), s(178), s(16), dark, 0.72);
    canvas.polygon(
      [
        [s(350), s(360)],
        [s(410), s(300)],
        [s(462), s(330)],
        [s(520), s(264)],
        [s(592), s(318)],
        [s(642), s(272)],
        [s(642), s(392)],
        [s(350), s(392)],
      ],
      accent,
      0.8
    );
    for (let i = 0; i < 4; i += 1) {
      canvas.roundRect(s(682), s(232 + i * 47), s(186), s(36), s(12), i === 0 ? lime : cream, i === 0 ? 0.9 : 0.2);
    }
    canvas.roundRect(s(332), s(426), s(536), s(76), s(16), cream, 0.16);
  } else {
    // Student/business/lightweight: document + cards
    canvas.roundRect(s(332), s(232), s(344), s(178), s(16), cream, 0.78);
    canvas.roundRect(s(356), s(256), s(180), s(16), s(8), dark, 0.7);
    for (let i = 0; i < 4; i += 1) {
      canvas.roundRect(s(356), s(292 + i * 24), s(i === 3 ? 168 : 268 - i * 22), s(11), s(6), dark, 0.28);
    }
    canvas.roundRect(s(692), s(232), s(176), s(84), s(16), lime, 0.9);
    canvas.roundRect(s(692), s(328), s(176), s(82), s(16), accent, 0.45);
    canvas.roundRect(s(332), s(426), s(536), s(76), s(16), accent, 0.2);
    canvas.roundRect(s(356), s(448), s(120), s(32), s(16), accent, 0.85);
  }

  // Hinge
  canvas.roundRect(s(292), s(558), s(616), s(18), s(9), mix(dark, forest, 0.2));

  // Base / keyboard deck (trapezoid)
  canvas.polygon(
    [
      [s(298), s(574)],
      [s(902), s(574)],
      [s(1010), s(708)],
      [s(190), s(708)],
    ],
    mix(cream, [180, 190, 184], 0.22),
    1
  );
  canvas.polygon(
    [
      [s(298), s(574)],
      [s(902), s(574)],
      [s(922), s(600)],
      [s(278), s(600)],
    ],
    mix(cream, accent, 0.12),
    0.9
  );
  // Keyboard rows
  for (let row = 0; row < 4; row += 1) {
    const y = 606 + row * 19;
    const widthShrink = (708 - 606) * 0 + row * 0;
    for (let col = 0; col < 12; col += 1) {
      const x = 332 + col * 46 + widthShrink;
      canvas.roundRect(s(x), s(y), s(38), s(14), s(4), dark, 0.72);
    }
  }
  // Trackpad
  canvas.roundRect(s(508), s(680), s(184), s(18), s(8), dark, 0.35);
  // Front lip highlight
  canvas.roundRect(s(196), s(704), s(808), s(10), s(5), dark, 0.55);
  canvas.roundRect(s(336), s(704), s(528), s(4), s(2), cream, 0.35);

  // Small grade indicator dots on the cover corner (illustrative)
  const gradeDots = options.useCase === "gaming" ? 3 : 2;
  for (let i = 0; i < gradeDots; i += 1) {
    canvas.ellipse(s(318), s(150), s(5), s(5), accent, 0.9 - i * 0.2);
  }
}

function drawLidView(
  canvas: Canvas,
  s: (value: number) => number,
  colors: DrawColors & { useCase: string }
): void {
  const { accent, lime, dark, forest, cream } = colors;

  // Floor shadow
  canvas.ellipse(s(610), s(700), s(430), s(56), dark, 0.22);

  // Closed lid top-down view with slight offset
  canvas.roundRect(s(240), s(160), s(720), s(500), s(40), mix(dark, forest, 0.4));
  canvas.roundRect(s(240), s(160), s(720), s(500), s(40), mix(accent, [210, 215, 210], 0.55), 1, mix(accent, cream, 0.35));
  canvas.roundRect(s(268), s(188), s(664), s(444), s(28), cream, 0.1);
  // Hinge strip
  canvas.roundRect(s(268), s(600), s(664), s(26), s(13), dark, 0.55);
  // Centered brand emblem circle
  canvas.ellipse(s(600), s(410), s(108), s(108), dark, 0.9);
  canvas.ellipse(s(600), s(410), s(100), s(100), accent, 0.95);
  canvas.ellipse(s(600), s(410), s(76), s(76), cream, 0.16);
  canvas.roundRect(s(560), s(392), s(80), s(36), s(18), cream, 0.85);
  // Subtle highlight line along the top edge
  canvas.roundRect(s(300), s(178), s(600), s(6), s(3), cream, 0.4);
  // Small luminous corner badge (lime)
  canvas.roundRect(s(850), s(196), s(66), s(24), s(12), lime, 0.9);
}
