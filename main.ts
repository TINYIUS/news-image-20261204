// The World in One Picture — Friday 4 December 2026
// A make.fun news-image entry: draws the day's front page entirely in code and
// writes a deterministic 1024x1024 PNG. Node 22 standard library only, no
// network, no downloaded pictures, no fonts from disk.
//
// How it works: a 1024x1024 RGB canvas lives in a Uint8Array. Text is drawn
// with a small bitmap font defined below, shapes are plotted pixel by pixel,
// and the finished canvas is encoded as a PNG by hand (zlib deflate + CRC32).
// The content is fixed, so every run writes byte-identical output.
//
// The stories are the ones leading the world's front pages on 4 December 2026:
// India's Parliament clearing the women's-reservation and delimitation bills,
// the US Senate clearing a second Epstein-files bill, the UN's warning of the
// strongest El Nino on record, the 5.5 quake in central Turkiye, the UAE
// leaving the Sudan Quad, and Sheikh Hasina putting off her return home.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const PAGE_W = 1024;
const PAGE_H = 1024;

type RGB = [number, number, number];

const PAPER: RGB = [250, 247, 238];
const INK: RGB = [28, 26, 22];
const RED: RGB = [168, 32, 24];
const BLUE: RGB = [36, 68, 110];
const GOLD: RGB = [176, 128, 32];
const SEA: RGB = [208, 222, 233];
const SAND: RGB = [233, 227, 206];
const GREY: RGB = [120, 116, 106];
const FAINT: RGB = [196, 191, 178];

// ---------------------------------------------------------------------------
// Canvas: a flat RGB buffer with rectangle, line, circle and text plotting.
// ---------------------------------------------------------------------------

class Canvas {
  readonly w: number;
  readonly h: number;
  readonly px: Uint8Array;

  constructor(w: number, h: number, bg: RGB) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h * 3);
    this.fillRect(0, 0, w, h, bg);
  }

  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.px[i] = c[0];
    this.px[i + 1] = c[1];
    this.px[i + 2] = c[2];
  }

  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.w, Math.ceil(x + w));
    const y1 = Math.min(this.h, Math.ceil(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        const i = (yy * this.w + xx) * 3;
        this.px[i] = c[0];
        this.px[i + 1] = c[1];
        this.px[i + 2] = c[2];
      }
    }
  }

  // Outline of a rectangle, `t` pixels thick.
  frame(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
    this.fillRect(x, y, w, t, c);
    this.fillRect(x, y + h - t, w, t, c);
    this.fillRect(x, y, t, h, c);
    this.fillRect(x + w - t, y, t, h, c);
  }

  // Bresenham line.
  line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
    let ax = Math.round(x0);
    let ay = Math.round(y0);
    const bx = Math.round(x1);
    const by = Math.round(y1);
    const dx = Math.abs(bx - ax);
    const dy = -Math.abs(by - ay);
    const sx = ax < bx ? 1 : -1;
    const sy = ay < by ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(ax, ay, c);
      if (ax === bx && ay === by) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ax += sx;
      }
      if (e2 <= dx) {
        err += dx;
        ay += sy;
      }
    }
  }

  // Thick line drawn as a row of offset thin lines.
  thickLine(x0: number, y0: number, x1: number, y1: number, c: RGB, t: number): void {
    const half = Math.floor(t / 2);
    for (let o = -half; o <= half; o++) {
      if (Math.abs(x1 - x0) >= Math.abs(y1 - y0)) this.line(x0, y0 + o, x1, y1 + o, c);
      else this.line(x0 + o, y0, x1 + o, y1, c);
    }
  }

  circle(cx: number, cy: number, r: number, c: RGB): void {
    for (let a = 0; a < 360; a += 1) {
      const rad = (a * Math.PI) / 180;
      this.set(Math.round(cx + r * Math.cos(rad)), Math.round(cy + r * Math.sin(rad)), c);
    }
  }

  fillCircle(cx: number, cy: number, r: number, c: RGB): void {
    for (let yy = -r; yy <= r; yy++) {
      const half = Math.floor(Math.sqrt(r * r - yy * yy));
      this.fillRect(cx - half, cy + yy, half * 2 + 1, 1, c);
    }
  }

  // Filled triangle by scanlines.
  fillTriangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    const minY = Math.min(y0, y1, y2);
    const maxY = Math.max(y0, y1, y2);
    for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
      const xs: number[] = [];
      const edges: Array<[number, number, number, number]> = [
        [x0, y0, x1, y1],
        [x1, y1, x2, y2],
        [x2, y2, x0, y0],
      ];
      for (const [ax, ay, bx, by] of edges) {
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
        }
      }
      if (xs.length >= 2) {
        const lo = Math.min(...xs);
        const hi = Math.max(...xs);
        this.fillRect(Math.ceil(lo), y, Math.floor(hi) - Math.ceil(lo) + 1, 1, c);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Bitmap font: every glyph is seven rows of five bits. Uppercase, digits and
// the punctuation the front page needs; anything else draws as a blank.
// ---------------------------------------------------------------------------

const GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
};

const GLYPH_W = 5;
const GLYPH_H = 7;

function textWidth(text: string, scale: number): number {
  // Advance per character: 5 glyph columns plus 1 column of tracking.
  return text.length * (GLYPH_W + 1) * scale - scale;
}

function drawText(cv: Canvas, x: number, y: number, text: string, scale: number, color: RGB): void {
  let cx = x;
  for (const ch of text) {
    const glyph = GLYPHS[ch] ?? GLYPHS[" "];
    for (let row = 0; row < GLYPH_H; row++) {
      const bits = glyph[row]!;
      for (let col = 0; col < GLYPH_W; col++) {
        if (bits[col] === "1") cv.fillRect(cx + col * scale, y + row * scale, scale, scale, color);
      }
    }
    cx += (GLYPH_W + 1) * scale;
  }
}

function drawTextCentred(cv: Canvas, cx: number, y: number, text: string, scale: number, color: RGB): void {
  drawText(cv, cx - Math.floor(textWidth(text, scale) / 2), y, text, scale, color);
}

/** Word-wrap `text` to lines no wider than `maxWidth` at `scale`. */
function wrapText(text: string, maxWidth: number, scale: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const trial = cur === "" ? word : `${cur} ${word}`;
    if (textWidth(trial, scale) <= maxWidth || cur === "") {
      cur = trial;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

/** Draw wrapped text; returns the y just below the last line. */
function drawPara(cv: Canvas, x: number, y: number, maxWidth: number, text: string, scale: number, color: RGB, leading: number): number {
  const lines = wrapText(text, maxWidth, scale);
  let yy = y;
  for (const line of lines) {
    drawText(cv, x, yy, line, scale, color);
    yy += leading;
  }
  return yy;
}

// ---------------------------------------------------------------------------
// PNG encoding by hand: signature, IHDR, one IDAT (zlib, filter 0 per row),
// IEND, with CRC32 over each chunk's type + data. Deterministic output.
// ---------------------------------------------------------------------------

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(cv: Canvas): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cv.w, 0);
  ihdr.writeUInt32BE(cv.h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const raw = Buffer.alloc((cv.w * 3 + 1) * cv.h);
  for (let y = 0; y < cv.h; y++) {
    raw[y * (cv.w * 3 + 1)] = 0; // filter: none
    raw.set(cv.px.subarray(y * cv.w * 3, (y + 1) * cv.w * 3), y * (cv.w * 3 + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Small scene icons, drawn from rectangles, triangles and circles.
// ---------------------------------------------------------------------------

// A parliament house: pediment, columns, steps.
function drawParliament(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y + h - 14, w, 14, BLUE); // steps
  cv.fillRect(x + 8, y + h - 26, w - 16, 12, BLUE);
  const colW = Math.floor((w - 40) / 5);
  for (let i = 0; i < 5; i++) {
    cv.fillRect(x + 20 + i * (colW + 4), y + 58, colW, h - 84, INK);
  }
  cv.fillTriangle(x, y + 58, x + w, y + 58, x + w / 2, y + 6, RED); // pediment
  cv.fillCircle(x + w / 2, y + 34, 10, PAPER);
  cv.fillRect(x, y + 54, w, 6, INK); // architrave
}

// A document with a seal: the files bill.
function drawDocument(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x + 14, y, w - 28, h, PAPER);
  cv.frame(x + 14, y, w - 28, h, INK, 3);
  for (let i = 0; i < 5; i++) cv.fillRect(x + 26, y + 18 + i * 20, w - 52 - (i === 4 ? 40 : 0), 5, INK);
  cv.fillCircle(x + w - 34, y + h - 26, 16, RED);
  cv.frame(x + w - 50, y + h - 42, 32, 32, RED, 2);
}

// Sun over waves: the record El Nino.
function drawSunWaves(cv: Canvas, x: number, y: number, w: number, h: number): void {
  const cx = x + w / 2;
  const cy = y + 44;
  for (let a = 0; a < 12; a++) {
    const rad = (a * Math.PI) / 6;
    cv.thickLine(
      Math.round(cx + 34 * Math.cos(rad)),
      Math.round(cy + 34 * Math.sin(rad)),
      Math.round(cx + 48 * Math.cos(rad)),
      Math.round(cy + 48 * Math.sin(rad)),
      GOLD,
      4,
    );
  }
  cv.fillCircle(cx, cy, 28, GOLD);
  for (let i = 0; i < 3; i++) {
    const yy = y + h - 34 + i * 12;
    for (let xx = x; xx < x + w; xx += 4) {
      const wave = Math.round(4 * Math.sin((xx / w) * Math.PI * 2 + i));
      cv.set(xx, yy + wave, BLUE);
      cv.set(xx, yy + wave + 1, BLUE);
    }
  }
}

// Cracked ground under a leaning tower: the quake.
function drawQuake(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x + 18, y + 10, 26, h - 40, INK);
  cv.fillRect(x + 62, y + 26, 26, h - 56, INK);
  for (let i = 0; i < 4; i++) {
    cv.fillRect(x + 22 + i * 5, y + 16 + i * 12, 18, 4, PAPER);
    cv.fillRect(x + 66 + i * 5, y + 32 + i * 12, 18, 4, PAPER);
  }
  // Zig-zag crack across the ground.
  let px = x;
  let py = y + h - 22;
  const pts: Array<[number, number]> = [[px, py]];
  while (px < x + w) {
    px += 18;
    py += py < y + h - 14 ? 8 : -8;
    pts.push([px, py]);
  }
  for (let i = 0; i + 1 < pts.length; i++) cv.thickLine(pts[i]![0], pts[i]![1], pts[i + 1]![0], pts[i + 1]![1], RED, 3);
}

// A broken ring: the Quad losing a member.
function drawBrokenRing(cv: Canvas, x: number, y: number, w: number, h: number): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  for (let a = 40; a < 320; a += 1) {
    const rad = (a * Math.PI) / 180;
    const r = 40;
    cv.fillRect(Math.round(cx + r * Math.cos(rad)) - 2, Math.round(cy + r * Math.sin(rad)) - 2, 5, 5, BLUE);
  }
  // The missing piece, drifting away.
  cv.fillRect(x + w - 26, y + 8, 18, 18, RED);
  cv.fillRect(x + w - 22, y + 12, 10, 10, PAPER);
}

// A plane leaving a crossed-out date: the postponed return.
function drawPlane(cv: Canvas, x: number, y: number, w: number, h: number): void {
  // Calendar card with DEC 16 crossed out.
  cv.fillRect(x + 8, y + h - 52, 84, 44, PAPER);
  cv.frame(x + 8, y + h - 52, 84, 44, INK, 3);
  drawText(cv, x + 18, y + h - 44, "DEC 16", 2, RED);
  cv.thickLine(x + 12, y + h - 48, x + 88, y + h - 12, RED, 3);
  // Simple plane: fuselage, wings, tail.
  const px = x + 30;
  const py = y + 26;
  cv.fillTriangle(px, py, px + 56, py + 12, px, py + 24, BLUE);
  cv.fillTriangle(px + 18, py + 4, px + 34, py + 12, px + 18, py + 20, BLUE);
  cv.fillTriangle(px + 44, py + 12, px + 58, py + 2, px + 58, py + 12, BLUE);
  for (let i = 0; i < 3; i++) cv.set(px + 8 + i * 4, py - 8 - i * 2, GREY);
}

// ---------------------------------------------------------------------------
// Front-page layout.
// ---------------------------------------------------------------------------

const MARGIN = 34;
const INNER_W = PAGE_W - MARGIN * 2;

interface Story {
  kicker: string;
  headline: string;
  deck: string;
  icon: (cv: Canvas, x: number, y: number, w: number, h: number) => void;
}

function drawStory(cv: Canvas, x: number, y: number, w: number, story: Story, headScale: number, deckScale: number, iconH: number): number {
  const iconW = Math.min(150, Math.floor(w * 0.32));
  const textX = x;
  const textW = w - iconW - 16;
  let yy = drawPara(cv, textX, y, textW, story.kicker, 3, RED, 3 * GLYPH_H + 4);
  yy += 8;
  yy = drawPara(cv, textX, yy, textW, story.headline, headScale, INK, headScale * GLYPH_H + 8);
  yy += 4;
  yy = drawPara(cv, textX, yy, textW, story.deck, deckScale, INK, deckScale * GLYPH_H + 7);
  const iconY = y + 6;
  const iconX = x + w - iconW;
  story.icon(cv, iconX, iconY, iconW, iconH);
  return Math.max(yy, iconY + iconH) + 6;
}

function drawPage(): Canvas {
  const cv = new Canvas(PAGE_W, PAGE_H, PAPER);

  // Outer frame.
  cv.frame(14, 14, PAGE_W - 28, PAGE_H - 28, INK, 3);
  cv.frame(22, 22, PAGE_W - 44, PAGE_H - 44, INK, 1);

  let y = 44;

  // Masthead.
  drawTextCentred(cv, PAGE_W / 2, y, "THE WORLD IN ONE PICTURE", 6, INK);
  y += 6 * GLYPH_H + 10;
  cv.fillRect(MARGIN, y, INNER_W, 3, INK);
  y += 10;
  drawTextCentred(cv, PAGE_W / 2, y, "FRIDAY, 4 DECEMBER 2026", 4, RED);
  y += 4 * GLYPH_H + 10;
  cv.fillRect(MARGIN, y, INNER_W, 3, INK);
  y += 12;

  // Lead story: India.
  const lead: Story = {
    kicker: "INDIA  -  PARLIAMENT",
    headline: "PARLIAMENT CLEARS WOMEN'S QUOTA BILLS",
    deck: "RAJYA SABHA VOTES 177-65. THE LOK SABHA WILL GROW TO 850 SEATS, WITH A THIRD RESERVED FOR WOMEN.",
    icon: drawParliament,
  };
  y = drawStory(cv, MARGIN, y, INNER_W, lead, 5, 3, 170);
  cv.fillRect(MARGIN, y, INNER_W, 2, INK);
  y += 12;

  // Second row: USA and climate, side by side.
  const halfW = Math.floor((INNER_W - 24) / 2);
  const usa: Story = {
    kicker: "UNITED STATES",
    headline: "SENATE CLEARS NEW EPSTEIN FILES BILL",
    deck: "UNANIMOUS VOTE SENDS IT TO TRUMP. VICTIMS AND STATES COULD SUE FOR FILES.",
    icon: drawDocument,
  };
  const climate: Story = {
    kicker: "CLIMATE  -  UN",
    headline: "STRONGEST EL NINO ON RECORD",
    deck: "THE UN WARNS IT PEAKS IN DEC-JAN. NOVEMBER TOPPED 2C ABOVE PRE-INDUSTRIAL LEVELS.",
    icon: drawSunWaves,
  };
  const yRow2 = y;
  const endUsa = drawStory(cv, MARGIN, yRow2, halfW, usa, 4, 2, 120);
  const endClimate = drawStory(cv, MARGIN + halfW + 24, yRow2, halfW, climate, 4, 2, 120);
  y = Math.max(endUsa, endClimate);
  cv.fillRect(MARGIN, y, INNER_W, 2, INK);
  y += 12;

  // Third row: three stories across.
  const thirdW = Math.floor((INNER_W - 48) / 3);
  const quake: Story = {
    kicker: "TURKIYE",
    headline: "5.5 QUAKE SHAKES CENTRAL TURKIYE",
    deck: "HITS CORUM, FELT IN ANKARA. NO DEATHS.",
    icon: drawQuake,
  };
  const sudan: Story = {
    kicker: "SUDAN",
    headline: "UAE QUITS SUDAN PEACE GROUP",
    deck: "ABU DHABI LEAVES THE QUAD. NO DEAL ON A CEASEFIRE.",
    icon: drawBrokenRing,
  };
  const bangladesh: Story = {
    kicker: "BANGLADESH",
    headline: "HASINA PUTS OFF RETURN HOME",
    deck: "EX-PM DELAYS DEC 16 RETURN TO DEC 31.",
    icon: drawPlane,
  };
  const yRow3 = y;
  const e1 = drawStory(cv, MARGIN, yRow3, thirdW, quake, 3, 2, 90);
  const e2 = drawStory(cv, MARGIN + thirdW + 24, yRow3, thirdW, sudan, 3, 2, 90);
  const e3 = drawStory(cv, MARGIN + 2 * (thirdW + 24), yRow3, thirdW, bangladesh, 3, 2, 90);
  y = Math.max(e1, e2, e3);
  cv.fillRect(MARGIN, y, INNER_W, 2, INK);
  y += 12;

  // Footer: also today.
  drawText(cv, MARGIN, y, "ALSO TODAY:", 3, RED);
  const alsoX = MARGIN + textWidth("ALSO TODAY: ", 3);
  drawPara(
    cv,
    alsoX,
    y,
    INNER_W - textWidth("ALSO TODAY: ", 3),
    "UN SEEKS $2.8BN TO FIGHT HUNGER IN THE HORN OF AFRICA - NEPAL DECLARES THOUSANDS MISSING IN FLOODS DEAD - NORWAY TO REPLACE NOBEL PEACE PRIZE CHIEF",
    2,
    INK,
    2 * GLYPH_H + 6,
  );

  return cv;
}

// ---------------------------------------------------------------------------
// Run: draw the page and write /output/entry.png (or MAKEFUN_OUTPUT_DIR).
// ---------------------------------------------------------------------------

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
fs.mkdirSync(outDir, { recursive: true });
const png = encodePng(drawPage());
fs.writeFileSync(path.join(outDir, "entry.png"), png);
