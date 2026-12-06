import {
  type Color,
  type Frame,
  type Key,
  type Rect,
  createCanvas,
  paint,
  runApp,
  setCell,
  text,
} from "tui";

// =============================================================================
// Palette — OLED black canvas, elevated obsidian surfaces, semantic accents only
// =============================================================================
const C = {
  canvas: "#000000",
  card: "#0c0c0f",
  cardHex: 0x0c0c0f,
  border: "#1c1c22",
  tooltipBg: "#14141c",
  tooltipBorder: "#2e2e3d",
  grid: "#1c1c26",
  track: "#23232e",

  // Typography
  fgHero: "#f7f7fa",
  fgPrimary: "#e4e4ec",
  fgSecondary: "#a1a1b0",
  fgMuted: "#6c6c7c",
  fgDim: "#4d4d5c",

  // Pills
  tabActiveBg: "#ececf2",
  tabActiveFg: "#09090c",
  statusPillBg: "#081912",

  // Semantic accents ONLY
  blue: "#52a8ff",
  blueHex: 0x52a8ff,
  teal: "#0ac7b4",
  tealHex: 0x0ac7b4,
  green: "#3ecf8e",
  amber: "#ffb224",
  coral: "#ff6166",
} as const;

// =============================================================================
// Formatting helpers (zero Intl / toLocaleString for scriptc ARM64 compatibility)
// =============================================================================
function pad2(n: number): string {
  const v = Math.floor(n);
  return v < 10 ? "0" + v : String(v);
}

function fixed1(n: number): string {
  const scaled = Math.round(n * 10);
  const whole = Math.floor(Math.abs(scaled) / 10);
  const frac = Math.abs(scaled) % 10;
  return (scaled < 0 ? "-" : "") + whole + "." + frac;
}

function padLeft(s: string, width: number): string {
  if (s.length >= width) return s.slice(0, width);
  return " ".repeat(width - s.length) + s;
}

function padRight(s: string, width: number): string {
  if (s.length >= width) return s.slice(0, width);
  return s + " ".repeat(width - s.length);
}

function fitText(s: string, width: number): string {
  if (width <= 0) return "";
  if (s.length <= width) return s;
  if (width <= 1) return "…";
  return s.slice(0, width - 1) + "…";
}

function blendHex(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

// =============================================================================
// Sculptural 3-row Unicode block numeral font (4 cols x 6 half-pixels, 1:1 stroke)
// =============================================================================
const BIG_GLYPHS: Record<string, readonly [string, string, string]> = {
  "0": ["█▀▀█", "█  █", "█▄▄█"],
  "1": ["▄█ ", " █ ", "▄█▄"],
  "2": ["▀▀▀█", "█▀▀▀", "█▄▄▄"],
  "3": ["▀▀▀█", " ▀▀█", "▄▄▄█"],
  "4": ["█  █", "▀▀▀█", "   █"],
  "5": ["█▀▀▀", "▀▀▀█", "▄▄▄█"],
  "6": ["█▀▀▀", "█▀▀█", "█▄▄█"],
  "7": ["▀▀▀█", "   █", "   █"],
  "8": ["█▀▀█", "█▀▀█", "█▄▄█"],
  "9": ["█▀▀█", "▀▀▀█", "▄▄▄█"],
  ".": [" ", " ", "▄"],
  " ": ["  ", "  ", "  "],
};

function drawBigNumber(
  frame: Frame,
  x: number,
  y: number,
  value: string,
  unit: string,
  fg: Color,
  unitFg: Color,
  bg: Color,
  clip: Rect,
): number {
  const numStyle = frame.styles.style({ fg, bg });
  const unitStyle = frame.styles.style({ fg: unitFg, bg });
  let cx = x;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i] ?? " ";
    const glyph = BIG_GLYPHS[ch] ?? BIG_GLYPHS[" "]!;
    const w = glyph[0].length;
    text(frame, cx, y, glyph[0], numStyle, clip);
    text(frame, cx, y + 1, glyph[1], numStyle, clip);
    text(frame, cx, y + 2, glyph[2], numStyle, clip);
    cx += w;
    if (i < value.length - 1) {
      cx += 1;
    }
  }
  if (unit) {
    cx += 1;
    text(frame, cx, y + 2, unit, unitStyle, clip);
    cx += unit.length;
  }
  return cx;
}

// =============================================================================
// Elevated Card helper — explicit bg on every cell, subtle #1c1c22 hairline
// =============================================================================
function drawCard(
  frame: Frame,
  rect: Rect,
  bg: Color = C.card,
  borderColor: Color = C.border,
): Rect {
  paint(frame, rect, { fg: C.fgPrimary, bg });
  if (rect.columns < 2 || rect.rows < 2) return rect;

  const bStyle = frame.styles.style({ fg: borderColor, bg });
  const horiz = "─".repeat(rect.columns - 2);
  text(frame, rect.x, rect.y, "╭" + horiz + "╮", bStyle, rect);
  text(frame, rect.x, rect.y + rect.rows - 1, "╰" + horiz + "╯", bStyle, rect);
  for (let r = rect.y + 1; r < rect.y + rect.rows - 1; r++) {
    setCell(frame.cells, rect.x, r, 0x2502, bStyle);
    setCell(frame.cells, rect.x + rect.columns - 1, r, 0x2502, bStyle);
  }
  return {
    x: rect.x + 1,
    y: rect.y + 1,
    columns: rect.columns - 2,
    rows: rect.rows - 2,
  };
}

// =============================================================================
// Seam-free Half-Block Renderer for createCanvas("blocks") on a card surface
// Uses LOWER (▄) with fg=bottom, bg=top so SF Mono never leaks bg at cell top edge,
// and skips empty cells (-1/-1) so crisp hairline gridlines stay visible behind sky.
// =============================================================================
const LOWER_BLOCK = 0x2584;
const UPPER_BLOCK = 0x2580;
const FULL_BLOCK = 0x2588;

function drawBlocksOnSurface(
  frame: Frame,
  rect: Rect,
  canvas: ReturnType<typeof createCanvas>,
  surfaceHex: number,
): void {
  const pixels = canvas.pixels();
  const width = canvas.width;
  const cols = Math.min(rect.columns, width);
  const rows = Math.min(rect.rows, canvas.height >> 1);
  const styles = frame.styles;

  for (let r = 0; r < rows; r++) {
    const y = rect.y + r;
    const topOffset = r * 2 * width;
    const botOffset = topOffset + width;
    for (let c = 0; c < cols; c++) {
      const top = pixels[topOffset + c] ?? -1;
      const bot = pixels[botOffset + c] ?? -1;
      if (top === -1 && bot === -1) {
        continue;
      }
      const x = rect.x + c;
      if (top === -1) {
        // Bottom half filled, top half card surface -> LOWER with fg=bot, bg=surface
        setCell(frame.cells, x, y, LOWER_BLOCK, styles.colors(bot, surfaceHex));
      } else if (bot === -1) {
        // Top half filled, bottom half card surface -> UPPER with fg=top, bg=surface
        setCell(frame.cells, x, y, UPPER_BLOCK, styles.colors(top, surfaceHex));
      } else if (top === bot) {
        setCell(frame.cells, x, y, FULL_BLOCK, styles.colors(top, top));
      } else {
        // Both halves filled -> LOWER with fg=bot, bg=top avoids top-edge 1px seam in SF Mono
        setCell(frame.cells, x, y, LOWER_BLOCK, styles.colors(bot, top));
      }
    }
  }
}

// =============================================================================
// Realistic Edge Observability Telemetry Dataset (smooth, organic multi-wave)
// =============================================================================
interface TrafficPoint {
  time: string;
  reqK: number; // thousands of req/s
  cacheK: number; // thousands of cache hits/s
  p99Ms: number;
  note?: string;
}

function buildTrafficSeries(count: number): TrafficPoint[] {
  const out: TrafficPoint[] = [];
  // 60-minute window ending at 11:00 UTC (10:00 -> 11:00)
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const totalMinutes = Math.round(t * 60);
    const hh = 10 + Math.floor(totalMinutes / 60);
    const mm = totalMinutes % 60;
    const time = pad2(hh) + ":" + pad2(mm);

    // Smooth organic baseline rising gently across the hour
    const baseline =
      23.5 +
      16.5 * t +
      4.2 * Math.sin(t * Math.PI * 2.4 - 0.6) +
      2.1 * Math.cos(t * Math.PI * 5.0 + 0.3);

    // Earlier morning crest around t = 0.20 (10:12)
    const hill1 = 8.4 * Math.exp(-Math.pow((t - 0.21) / 0.095, 2));

    // Hero surge peak around t = 0.51 (10:31 UTC) — leaves clean open sky on right for tooltip
    const peakDist = (t - 0.515) / 0.088;
    const surge = 25.2 * Math.exp(-peakDist * peakDist);

    // Late recovery climb into 11:00 (~48.2k/s)
    const lateClimb = 8.8 * Math.exp(-Math.pow((t - 0.96) / 0.14, 2));

    const reqK = Math.max(16, Math.min(58.6, baseline + hill1 + surge + lateClimb));

    // Cache hits track smoothly (~85-88% steady, dipping to ~68% during cold-cache surge)
    const coldDip = 0.185 * Math.exp(-peakDist * peakDist * 1.15);
    const hitRatio = Math.max(
      0.66,
      Math.min(0.89, 0.858 - coldDip + 0.015 * Math.sin(t * Math.PI * 2.8 + 0.4)),
    );
    const cacheK = reqK * hitRatio;
    const p99Ms = 34.4 + 19.2 * Math.exp(-peakDist * peakDist) + 3.8 * Math.pow(t, 1.5);

    out.push({ time, reqK, cacheK, p99Ms });
  }
  return out;
}

const SERIES_LEN = 111;
const TRAFFIC = buildTrafficSeries(SERIES_LEN);

// Locate the peak index for default cursor pin
let PEAK_INDEX = 0;
for (let i = 1; i < TRAFFIC.length; i++) {
  if (TRAFFIC[i]!.reqK > TRAFFIC[PEAK_INDEX]!.reqK) {
    PEAK_INDEX = i;
  }
}
TRAFFIC[PEAK_INDEX]!.note = "peak";

// Anchor KPI values directly to the dataset
const LATEST = TRAFFIC[TRAFFIC.length - 1]!;
const AVG_HIT_PCT =
  (TRAFFIC.reduce((acc, p) => acc + p.cacheK, 0) /
    TRAFFIC.reduce((acc, p) => acc + p.reqK, 0)) *
  100;

interface KpiCard {
  label: string;
  value: string;
  unit: string;
  delta: string;
  deltaColor: Color;
  sub: string;
  accent: Color;
}

const KPI_CARDS: readonly KpiCard[] = [
  {
    label: "Requests/s",
    value: fixed1(LATEST.reqK),
    unit: "k/s",
    delta: "▲ +12.4%",
    deltaColor: C.green,
    sub: "vs 1h avg",
    accent: C.blue,
  },
  {
    label: "Cache Hit %",
    value: fixed1(AVG_HIT_PCT),
    unit: "%",
    delta: "▲ +2.1%",
    deltaColor: C.green,
    sub: "vs 1h avg",
    accent: C.teal,
  },
  {
    label: "p99 Latency",
    value: fixed1(LATEST.p99Ms),
    unit: "ms",
    delta: "▼ -4.8ms",
    deltaColor: C.green,
    sub: "vs 1h avg",
    accent: C.green,
  },
  {
    label: "Error Rate",
    value: "0.04",
    unit: "%",
    delta: "▲ +0.01%",
    deltaColor: C.coral,
    sub: "5xx + timeouts",
    accent: C.coral,
  },
];

interface RegionLatency {
  code: string;
  zone: string;
  p95Ms: number;
  color: Color;
}

const REGIONS: readonly RegionLatency[] = [
  { code: "fra1", zone: "EU", p95Ms: 18, color: C.green },
  { code: "iad1", zone: "US", p95Ms: 24, color: C.green },
  { code: "sfo1", zone: "US", p95Ms: 31, color: C.teal },
  { code: "sin1", zone: "AP", p95Ms: 43, color: C.blue },
  { code: "hnd1", zone: "AP", p95Ms: 64, color: C.amber },
];

interface DeployEntry {
  status: "building" | "ready" | "error";
  service: string;
  branch: string;
  sha: string;
  message: string;
  age: string;
}

const DEPLOYS: readonly DeployEntry[] = [
  {
    status: "building",
    service: "edge-router",
    branch: "main",
    sha: "9f3c1a2",
    message: "coalesce origin bursts",
    age: "18s",
  },
  {
    status: "ready",
    service: "cache-proxy",
    branch: "main",
    sha: "4d8e0b1",
    message: "tune l2 cache eviction",
    age: "4m",
  },
  {
    status: "ready",
    service: "auth-worker",
    branch: "fix/ttl",
    sha: "c17a5f9",
    message: "fix jwt clock skew grace",
    age: "27m",
  },
  {
    status: "error",
    service: "api-gateway",
    branch: "main",
    sha: "8b2f4e0",
    message: "strict header validation",
    age: "1h",
  },
  {
    status: "ready",
    service: "waf-engine",
    branch: "feat/rl",
    sha: "e60d9c3",
    message: "add burst token bucket",
    age: "3h",
  },
];

// Secondary tabs data (for interactive tab switching 1–4)
const TRACES = [
  { id: "tr_89f4a2", route: "GET /v2/catalog/feed", region: "fra1", status: "200", cache: "HIT", dur: "14ms", time: "10:59:58" },
  { id: "tr_89f49e", route: "POST /v2/checkout/quote", region: "iad1", status: "200", cache: "BYPASS", dur: "42ms", time: "10:59:57" },
  { id: "tr_89f491", route: "GET /v2/assets/manifest", region: "sfo1", status: "200", cache: "HIT", dur: "11ms", time: "10:59:55" },
  { id: "tr_89f48c", route: "GET /v2/search/suggest", region: "hnd1", status: "200", cache: "MISS", dur: "68ms", time: "10:59:54" },
  { id: "tr_89f480", route: "POST /v2/webhooks/stripe", region: "iad1", status: "502", cache: "BYPASS", dur: "112ms", time: "10:59:52" },
  { id: "tr_89f477", route: "GET /v2/profile/session", region: "sin1", status: "200", cache: "STALE", dur: "29ms", time: "10:59:50" },
  { id: "tr_89f46d", route: "GET /v2/catalog/pricing", region: "fra1", status: "200", cache: "HIT", dur: "16ms", time: "10:59:48" },
  { id: "tr_89f461", route: "POST /v2/tokens/refresh", region: "sfo1", status: "200", cache: "BYPASS", dur: "34ms", time: "10:59:46" },
  { id: "tr_89f459", route: "GET /v2/edge/healthz", region: "hnd1", status: "200", cache: "HIT", dur: "9ms", time: "10:59:44" },
  { id: "tr_89f44f", route: "GET /v2/catalog/product", region: "sin1", status: "200", cache: "HIT", dur: "19ms", time: "10:59:41" },
];

const FIREWALL_RULES = [
  { name: "Rate Limit · /v2/checkout/*", action: "CHALLENGE", hits: "1,420", color: C.amber },
  { name: "Block Known Credential Stuffing", action: "BLOCK", hits: "8,912", color: C.coral },
  { name: "Geo Allowlist · Admin API", action: "ALLOW", hits: "412", color: C.green },
  { name: "Managed OWASP Core Ruleset", action: "BLOCK", hits: "2,104", color: C.coral },
  { name: "Verified Crawler Bypass", action: "ALLOW", hits: "34,880", color: C.teal },
  { name: "TLS 1.3 Strict Cipher Policy", action: "ENFORCE", hits: "100%", color: C.blue },
];

const TABS = ["Overview", "Traces", "Deploys", "Firewall"] as const;

// =============================================================================
// App State
// =============================================================================
let activeTab = 0;
let cursorIdx = PEAK_INDEX;
const chartCanvas = createCanvas("blocks");

// =============================================================================
// Drawing Functions
// =============================================================================
function drawTopBar(frame: Frame, area: Rect): void {
  paint(frame, area, { fg: C.fgPrimary, bg: C.canvas });
  const y = area.y;

  // Left: app name (▲ edge-prod / production)
  let x = area.x;
  x = text(frame, x, y, "▲", { fg: C.fgHero, bg: C.canvas, bold: true }, area);
  x = text(frame, x, y, " edge-prod", { fg: C.fgHero, bg: C.canvas, bold: true }, area);
  x = text(frame, x, y, " / ", { fg: C.fgDim, bg: C.canvas }, area);
  text(frame, x, y, "production", { fg: C.fgMuted, bg: C.canvas }, area);

  // Center: active pill tabs
  const tabLabels = TABS.map((t) => " " + t + " ");
  const totalTabW = tabLabels.reduce((sum, l) => sum + l.length, 0) + (tabLabels.length - 1) * 2;
  let tx = area.x + Math.floor((area.columns - totalTabW) / 2);
  for (let i = 0; i < TABS.length; i++) {
    const label = tabLabels[i]!;
    const isActive = i === activeTab;
    const style = isActive
      ? { fg: C.tabActiveFg, bg: C.tabActiveBg, bold: true }
      : { fg: C.fgMuted, bg: C.canvas };
    tx = text(frame, tx, y, label, style, area);
    tx += 2;
  }

  // Right: live green status pill
  const statusText = " ● All systems normal ";
  const sx = area.x + area.columns - statusText.length;
  text(frame, sx, y, " ", { fg: C.green, bg: C.statusPillBg }, area);
  text(frame, sx + 1, y, "●", { fg: C.green, bg: C.statusPillBg, bold: true }, area);
  text(frame, sx + 2, y, " All systems normal ", { fg: C.green, bg: C.statusPillBg }, area);
}

function drawKpiRow(frame: Frame, area: Rect): void {
  const gap = 2;
  const cardW = Math.floor((area.columns - gap * 3) / 4);
  const rem = area.columns - (cardW * 4 + gap * 3);

  let cx = area.x;
  for (let i = 0; i < KPI_CARDS.length; i++) {
    const kpi = KPI_CARDS[i]!;
    const w = cardW + (i < rem ? 1 : 0);
    const rect: Rect = { x: cx, y: area.y, columns: w, rows: area.rows };
    const inner = drawCard(frame, rect);
    const padX = inner.x + 2;
    const rightEdge = inner.x + inner.columns - 2;

    // Row 0: clean metric label + semantic accent indicator
    text(frame, padX, inner.y, kpi.label, { fg: C.fgMuted, bg: C.card }, inner);
    text(frame, rightEdge - 1, inner.y, "●", { fg: kpi.accent, bg: C.card }, inner);

    // Rows 1..3: large 3-row block numerals
    drawBigNumber(
      frame,
      padX,
      inner.y + 1,
      kpi.value,
      kpi.unit,
      C.fgHero,
      C.fgMuted,
      C.card,
      inner,
    );

    // Row 5 (after 1 blank breathing row): delta + baseline
    const deltaY = inner.y + inner.rows - 1;
    const afterDelta = text(
      frame,
      padX,
      deltaY,
      kpi.delta,
      { fg: kpi.deltaColor, bg: C.card, bold: true },
      inner,
    );
    text(frame, afterDelta + 1, deltaY, kpi.sub, { fg: C.fgDim, bg: C.card }, inner);

    cx += w + gap;
  }
}

function drawTrafficChartCard(frame: Frame, area: Rect): void {
  const inner = drawCard(frame, area);
  const padX = inner.x + 2;
  const endX = inner.x + inner.columns - 2;

  // Header row (inner.y)
  const hx = text(
    frame,
    padX,
    inner.y,
    "Edge Traffic & Cache",
    { fg: C.fgPrimary, bg: C.card, bold: true },
    inner,
  );
  text(frame, hx + 2, inner.y, "60m rolling · UTC", { fg: C.fgDim, bg: C.card }, inner);

  // Legend on the right of header
  const legReq = "▪ Requests";
  const legCache = "▪ Cache Hits";
  const legTotal = legReq.length + 3 + legCache.length;
  let lx = endX - legTotal;
  lx = text(frame, lx, inner.y, "▪", { fg: C.blue, bg: C.card }, inner);
  lx = text(frame, lx, inner.y, " Requests", { fg: C.fgSecondary, bg: C.card }, inner);
  lx += 3;
  lx = text(frame, lx, inner.y, "▪", { fg: C.teal, bg: C.card }, inner);
  text(frame, lx, inner.y, " Cache Hits", { fg: C.fgSecondary, bg: C.card }, inner);

  // Plot geometry: 1 blank breathing row below header (inner.y + 1)
  const plotY = inner.y + 2;
  const plotRows = Math.max(4, inner.rows - 3);
  const yAxisW = 5;
  const plotX = padX + yAxisW;
  const plotCols = Math.max(10, endX - plotX);
  const plotRect: Rect = { x: plotX, y: plotY, columns: plotCols, rows: plotRows };

  const maxK = 60;
  const gridStyle = frame.styles.style({ fg: C.grid, bg: C.card });
  const axisStyle = frame.styles.style({ fg: C.fgDim, bg: C.card });

  // Draw Y-axis labels & faint horizontal hairline gridlines (60k, 45k, 30k, 15k, 0)
  const tickCount = 4;
  const tickRows = new Set<number>();
  for (let t = 0; t <= tickCount; t++) {
    const r = Math.round((t * (plotRows - 1)) / tickCount);
    tickRows.add(r);
    const val = Math.round(maxK * (1 - t / tickCount));
    const label = val === 0 ? "  0" : padLeft(val + "k", 3);
    text(frame, padX, plotY + r, label, axisStyle, inner);
  }

  for (let r = 0; r < plotRows; r++) {
    if (!tickRows.has(r)) continue;
    const ch = r === plotRows - 1 ? 0x2500 : 0x2504; // ─ baseline, ┄ faint upper gridlines
    for (let c = 0; c < plotCols; c++) {
      setCell(frame.cells, plotX + c, plotY + r, ch, gridStyle);
    }
  }

  // Populate half-block pixel canvas for Requests (blue) and Cache Hits (teal)
  chartCanvas.resize(plotCols, plotRows);
  const pxH = chartCanvas.height;
  const reqYs = new Int32Array(plotCols);
  const cacheYs = new Int32Array(plotCols);

  const clampedCursor = Math.max(
    0,
    Math.min(plotCols - 1, Math.round((cursorIdx / (SERIES_LEN - 1)) * (plotCols - 1))),
  );

  for (let col = 0; col < plotCols; col++) {
    const srcPos = (col / Math.max(1, plotCols - 1)) * (TRAFFIC.length - 1);
    const i0 = Math.floor(srcPos);
    const i1 = Math.min(TRAFFIC.length - 1, i0 + 1);
    const frac = srcPos - i0;
    const p0 = TRAFFIC[i0]!;
    const p1 = TRAFFIC[i1]!;
    const reqVal = p0.reqK + (p1.reqK - p0.reqK) * frac;
    const cacheVal = p0.cacheK + (p1.cacheK - p0.cacheK) * frac;

    const reqY = Math.max(0, Math.min(pxH - 1, Math.round((1 - reqVal / maxK) * (pxH - 1))));
    const cacheY = Math.max(reqY + 1, Math.min(pxH - 1, Math.round((1 - cacheVal / maxK) * (pxH - 1))));
    reqYs[col] = reqY;
    cacheYs[col] = cacheY;

    const isCursor = col === clampedCursor;

    for (let py = reqY; py < pxH; py++) {
      let color: number;
      if (py === reqY) {
        color = isCursor ? 0xffffff : C.blueHex;
      } else if (py < cacheY) {
        const span = Math.max(1, cacheY - reqY);
        const tFill = (py - reqY) / span;
        color = blendHex(0x285a90, 0x132b47, tFill);
        if (isCursor) color = blendHex(color, 0x6cb8ff, 0.22);
      } else if (py === cacheY) {
        color = isCursor ? 0xd8fff9 : C.tealHex;
      } else {
        const depth = (py - cacheY) / Math.max(1, pxH - 1 - cacheY);
        color = blendHex(0x0c4c47, 0x0a1618, Math.pow(depth, 0.85));
        if (isCursor) color = blendHex(color, 0x35d8c5, 0.16);
      }
      chartCanvas.set(col, py, color);
    }
  }

  // Render half-blocks cleanly onto card surface with zero top-edge bleed
  drawBlocksOnSurface(frame, plotRect, chartCanvas, C.cardHex);

  // Subtle vertical guide above the curve at cursor column
  const cursorTopRow = Math.floor(reqYs[clampedCursor]! / 2);
  const cursorLineStyle = frame.styles.style({ fg: "#3a3a4a", bg: C.card });
  for (let r = 0; r < cursorTopRow; r++) {
    setCell(frame.cells, plotX + clampedCursor, plotY + r, 0x2506, cursorLineStyle); // ┆
  }

  // X-axis time labels (skip any label colliding with active cursor pill)
  const xAxisY = inner.y + inner.rows - 1;
  const pt = TRAFFIC[cursorIdx]!;
  const curLabel = " " + pt.time + " ";
  const curTickX = Math.max(
    plotX,
    Math.min(plotX + plotCols - curLabel.length, plotX + clampedCursor - Math.floor(curLabel.length / 2)),
  );
  const curTickEnd = curTickX + curLabel.length;

  const xLabels = ["10:00", "10:12", "10:24", "10:36", "10:48", "11:00"];
  for (let i = 0; i < xLabels.length; i++) {
    const lbl = xLabels[i]!;
    const frac = i / (xLabels.length - 1);
    let lxPos = plotX + Math.round(frac * (plotCols - 1));
    if (i === xLabels.length - 1) {
      lxPos = plotX + plotCols - lbl.length;
    } else if (i > 0) {
      lxPos -= Math.floor(lbl.length / 2);
    }
    const lxEnd = lxPos + lbl.length;
    if (lxEnd + 2 > curTickX && lxPos < curTickEnd + 2) {
      continue;
    }
    text(frame, lxPos, xAxisY, lbl, axisStyle, inner);
  }

  // Active cursor timestamp badge on X-axis
  text(frame, curTickX, xAxisY, curLabel, { fg: C.fgHero, bg: "#1c1c26", bold: true }, inner);

  // Dark elevated floating cursor tooltip box pinned cleanly beside the peak
  const tipW = 26;
  const tipH = 5;
  let tipX = plotX + clampedCursor + 3;
  if (tipX + tipW > plotX + plotCols) {
    tipX = plotX + clampedCursor - tipW - 3;
  }
  tipX = Math.max(plotX + 1, Math.min(plotX + plotCols - tipW, tipX));
  const tipY = plotY;

  const tipRect: Rect = { x: tipX, y: tipY, columns: tipW, rows: tipH };
  const tipInner = drawCard(frame, tipRect, C.tooltipBg, C.tooltipBorder);
  const hitPct = (pt.cacheK / Math.max(0.001, pt.reqK)) * 100;
  const tpX = tipInner.x + 1;
  const tpRight = tipInner.x + tipInner.columns - 1;

  // Tooltip Row 0: timestamp + peak badge / hit %
  text(frame, tpX, tipInner.y, pt.time + " UTC", { fg: C.fgHero, bg: C.tooltipBg, bold: true }, tipInner);
  const badge = pt.note ? "peak" : fixed1(hitPct) + "% hit";
  const badgeFg = pt.note ? C.blue : C.teal;
  text(frame, tpRight - badge.length, tipInner.y, badge, { fg: badgeFg, bg: C.tooltipBg }, tipInner);

  // Tooltip Row 1: Requests
  text(frame, tpX, tipInner.y + 1, "▪", { fg: C.blue, bg: C.tooltipBg }, tipInner);
  text(frame, tpX + 2, tipInner.y + 1, "Requests", { fg: C.fgSecondary, bg: C.tooltipBg }, tipInner);
  const reqStr = fixed1(pt.reqK) + "k/s";
  text(frame, tpRight - reqStr.length, tipInner.y + 1, reqStr, { fg: C.fgHero, bg: C.tooltipBg, bold: true }, tipInner);

  // Tooltip Row 2: Cache Hits + hit rate
  text(frame, tpX, tipInner.y + 2, "▪", { fg: C.teal, bg: C.tooltipBg }, tipInner);
  text(frame, tpX + 2, tipInner.y + 2, "Cache", { fg: C.fgSecondary, bg: C.tooltipBg }, tipInner);
  const cacheValStr = fixed1(pt.cacheK) + "k";
  const pctStr = " " + Math.round(hitPct) + "%";
  const combinedLen = cacheValStr.length + pctStr.length;
  text(
    frame,
    tpRight - combinedLen,
    tipInner.y + 2,
    cacheValStr,
    { fg: C.fgHero, bg: C.tooltipBg, bold: true },
    tipInner,
  );
  text(frame, tpRight - pctStr.length, tipInner.y + 2, pctStr, { fg: C.teal, bg: C.tooltipBg }, tipInner);
}

function drawRegionalLatencyCard(frame: Frame, area: Rect): void {
  const inner = drawCard(frame, area);
  const padX = inner.x + 2;
  const endX = inner.x + inner.columns - 2;

  // Header
  text(frame, padX, inner.y, "Regional Latency", { fg: C.fgPrimary, bg: C.card, bold: true }, inner);
  const hdrRight = "p95 · ms";
  text(frame, endX - hdrRight.length, inner.y, hdrRight, { fg: C.fgDim, bg: C.card }, inner);

  // Sleek horizontal bars
  const maxMs = 72;
  const labelW = 9; // "fra1  EU "
  const valW = 7; // "  64 ms"
  const barX = padX + labelW;
  const barW = Math.max(8, endX - barX - valW);

  const trackStyle = frame.styles.style({ fg: C.track, bg: C.card });

  for (let i = 0; i < REGIONS.length; i++) {
    const rowY = inner.y + 2 + i;
    if (rowY >= inner.y + inner.rows) break;
    const reg = REGIONS[i]!;

    text(frame, padX, rowY, reg.code, { fg: C.fgPrimary, bg: C.card, bold: true }, inner);
    text(frame, padX + 5, rowY, reg.zone, { fg: C.fgDim, bg: C.card }, inner);

    const exact = Math.max(0, Math.min(1, reg.p95Ms / maxMs)) * barW;
    const fullCells = Math.floor(exact);
    const hasHalf = exact - fullCells >= 0.4;
    const fillStyle = frame.styles.style({ fg: reg.color, bg: C.card });

    for (let c = 0; c < barW; c++) {
      if (c < fullCells) {
        setCell(frame.cells, barX + c, rowY, 0x2501, fillStyle); // ━
      } else if (c === fullCells && hasHalf) {
        setCell(frame.cells, barX + c, rowY, 0x2578, fillStyle); // ╸
      } else {
        setCell(frame.cells, barX + c, rowY, 0x2500, trackStyle); // ─
      }
    }

    const numStr = padLeft(String(reg.p95Ms), 3);
    const numFg = reg.p95Ms >= 55 ? C.amber : C.fgPrimary;
    const valStart = endX - 6;
    text(frame, valStart, rowY, numStr, { fg: numFg, bg: C.card, bold: reg.p95Ms >= 55 }, inner);
    text(frame, valStart + 3, rowY, " ms", { fg: C.fgDim, bg: C.card }, inner);
  }
}

function drawRecentDeploysCard(frame: Frame, area: Rect): void {
  const inner = drawCard(frame, area);
  const padX = inner.x + 2;
  const endX = inner.x + inner.columns - 2;
  const usableW = endX - padX;

  // Header
  text(frame, padX, inner.y, "Recent Deploys", { fg: C.fgPrimary, bg: C.card, bold: true }, inner);
  const hdrRight = "production · 5 latest";
  text(frame, endX - hdrRight.length, inner.y, hdrRight, { fg: C.fgDim, bg: C.card }, inner);

  // Column widths: dot(2) + service(12) + gap(1) + branch(8) + gap(1) + sha(7) + gap(2) + msg(flex) + gap(1) + age(4)
  const ageW = 4;
  const fixedW = 2 + 12 + 1 + 8 + 1 + 7 + 2 + 1 + ageW;
  const msgW = Math.max(8, usableW - fixedW);

  for (let i = 0; i < DEPLOYS.length; i++) {
    const rowY = inner.y + 2 + i;
    if (rowY >= inner.y + inner.rows) break;
    const d = DEPLOYS[i]!;

    const dotColor = d.status === "ready" ? C.green : d.status === "building" ? C.amber : C.coral;
    const ageColor = d.status === "building" ? C.amber : d.status === "error" ? C.coral : C.fgDim;
    let x = padX;
    text(frame, x, rowY, "●", { fg: dotColor, bg: C.card }, inner);
    x += 2;
    text(frame, x, rowY, padRight(d.service, 12), { fg: C.fgPrimary, bg: C.card, bold: i === 0 }, inner);
    x += 13;
    text(frame, x, rowY, padRight(d.branch, 8), { fg: C.fgMuted, bg: C.card }, inner);
    x += 9;
    text(frame, x, rowY, d.sha, { fg: C.fgDim, bg: C.card }, inner);
    x += 9;
    text(frame, x, rowY, fitText(d.message, msgW), { fg: C.fgSecondary, bg: C.card }, inner);
    const ageStr = padLeft(d.age, ageW);
    text(frame, endX - ageW, rowY, ageStr, { fg: ageColor, bg: C.card }, inner);
  }
}

function drawOverview(frame: Frame, body: Rect): void {
  const kpiH = 8;
  const bottomH = 9;
  const gapY = 1;
  const chartH = Math.max(10, body.rows - kpiH - bottomH - gapY * 2);

  const kpiRect: Rect = { x: body.x, y: body.y, columns: body.columns, rows: kpiH };
  const chartRect: Rect = { x: body.x, y: body.y + kpiH + gapY, columns: body.columns, rows: chartH };
  const bottomY = chartRect.y + chartH + gapY;
  const leftW = 50;
  const gapX = 2;
  const rightW = body.columns - leftW - gapX;

  const leftRect: Rect = { x: body.x, y: bottomY, columns: leftW, rows: bottomH };
  const rightRect: Rect = { x: body.x + leftW + gapX, y: bottomY, columns: rightW, rows: bottomH };

  drawKpiRow(frame, kpiRect);
  drawTrafficChartCard(frame, chartRect);
  drawRegionalLatencyCard(frame, leftRect);
  drawRecentDeploysCard(frame, rightRect);
}

function drawTracesTab(frame: Frame, body: Rect): void {
  const inner = drawCard(frame, body);
  const padX = inner.x + 2;
  const endX = inner.x + inner.columns - 2;

  text(frame, padX, inner.y, "Live Edge Traces", { fg: C.fgPrimary, bg: C.card, bold: true }, inner);
  text(frame, endX - 21, inner.y, "sampling 100% · edge", { fg: C.fgDim, bg: C.card }, inner);

  const hdrY = inner.y + 2;
  text(frame, padX, hdrY, "TRACE ID", { fg: C.fgDim, bg: C.card }, inner);
  text(frame, padX + 12, hdrY, "ENDPOINT", { fg: C.fgDim, bg: C.card }, inner);
  text(frame, padX + 44, hdrY, "REGION", { fg: C.fgDim, bg: C.card }, inner);
  text(frame, padX + 54, hdrY, "STATUS", { fg: C.fgDim, bg: C.card }, inner);
  text(frame, padX + 64, hdrY, "CACHE", { fg: C.fgDim, bg: C.card }, inner);
  text(frame, padX + 76, hdrY, "LATENCY", { fg: C.fgDim, bg: C.card }, inner);
  text(frame, endX - 8, hdrY, "TIME UTC", { fg: C.fgDim, bg: C.card }, inner);

  const ruleStyle = frame.styles.style({ fg: C.border, bg: C.card });
  for (let c = padX; c < endX; c++) {
    setCell(frame.cells, c, hdrY + 1, 0x2500, ruleStyle);
  }

  for (let i = 0; i < TRACES.length; i++) {
    const r = hdrY + 2 + i * 2;
    if (r >= inner.y + inner.rows - 1) break;
    const t = TRACES[i]!;
    const statusColor = t.status.startsWith("5") ? C.coral : C.green;
    const cacheColor = t.cache === "HIT" ? C.teal : t.cache === "STALE" ? C.amber : C.fgMuted;

    text(frame, padX, r, t.id, { fg: C.fgMuted, bg: C.card }, inner);
    text(frame, padX + 12, r, t.route, { fg: C.fgPrimary, bg: C.card }, inner);
    text(frame, padX + 44, r, t.region, { fg: C.fgSecondary, bg: C.card }, inner);
    text(frame, padX + 54, r, t.status, { fg: statusColor, bg: C.card, bold: true }, inner);
    text(frame, padX + 64, r, t.cache, { fg: cacheColor, bg: C.card }, inner);
    text(frame, padX + 76, r, t.dur, { fg: C.fgPrimary, bg: C.card }, inner);
    text(frame, endX - t.time.length, r, t.time, { fg: C.fgDim, bg: C.card }, inner);
  }
}

function drawDeploysTab(frame: Frame, body: Rect): void {
  const inner = drawCard(frame, body);
  const padX = inner.x + 2;
  const endX = inner.x + inner.columns - 2;

  text(frame, padX, inner.y, "Deployment History", { fg: C.fgPrimary, bg: C.card, bold: true }, inner);
  text(frame, endX - 16, inner.y, "edge-prod · main", { fg: C.fgDim, bg: C.card }, inner);

  for (let i = 0; i < DEPLOYS.length; i++) {
    const r = inner.y + 3 + i * 3;
    if (r + 1 >= inner.y + inner.rows) break;
    const d = DEPLOYS[i]!;
    const dotColor = d.status === "ready" ? C.green : d.status === "building" ? C.amber : C.coral;
    const stateLabel = d.status === "ready" ? "READY" : d.status === "building" ? "BUILDING" : "ROLLED BACK";

    text(frame, padX, r, "●", { fg: dotColor, bg: C.card }, inner);
    text(frame, padX + 2, r, d.service, { fg: C.fgHero, bg: C.card, bold: true }, inner);
    text(frame, padX + 18, r, d.message, { fg: C.fgSecondary, bg: C.card }, inner);
    text(frame, endX - stateLabel.length, r, stateLabel, { fg: dotColor, bg: C.card, bold: true }, inner);

    text(
      frame,
      padX + 2,
      r + 1,
      d.branch + " · " + d.sha + " · " + d.age + " ago",
      { fg: C.fgDim, bg: C.card },
      inner,
    );
  }
}

function drawFirewallTab(frame: Frame, body: Rect): void {
  const inner = drawCard(frame, body);
  const padX = inner.x + 2;
  const endX = inner.x + inner.columns - 2;

  text(frame, padX, inner.y, "Edge Firewall & WAF", { fg: C.fgPrimary, bg: C.card, bold: true }, inner);
  text(frame, endX - 18, inner.y, "6 active rulesets", { fg: C.green, bg: C.card }, inner);

  for (let i = 0; i < FIREWALL_RULES.length; i++) {
    const r = inner.y + 3 + i * 3;
    if (r >= inner.y + inner.rows - 1) break;
    const rule = FIREWALL_RULES[i]!;
    text(frame, padX, r, "●", { fg: rule.color, bg: C.card }, inner);
    text(frame, padX + 2, r, rule.name, { fg: C.fgPrimary, bg: C.card, bold: true }, inner);
    text(frame, padX + 46, r, rule.action, { fg: rule.color, bg: C.card, bold: true }, inner);
    const hitStr = rule.hits + " reqs / 24h";
    text(frame, endX - hitStr.length, r, hitStr, { fg: C.fgMuted, bg: C.card }, inner);
  }
}

function drawFooter(frame: Frame, area: Rect): void {
  paint(frame, area, { fg: C.fgDim, bg: C.canvas });
  const y = area.y;
  let x = area.x;

  const hints: readonly [string, string][] = [
    ["←/→", " inspect chart"],
    ["1-4", " tabs"],
    ["q", " quit"],
  ];

  for (let i = 0; i < hints.length; i++) {
    const [k, desc] = hints[i]!;
    x = text(frame, x, y, k, { fg: C.fgSecondary, bg: C.canvas }, area);
    x = text(frame, x, y, desc, { fg: C.fgDim, bg: C.canvas }, area);
    if (i < hints.length - 1) {
      x = text(frame, x, y, " · ", { fg: "#32323e", bg: C.canvas }, area);
    }
  }

  const rightMeta = "edge-prod · 5 pops · 11:00 UTC";
  text(frame, area.x + area.columns - rightMeta.length, y, rightMeta, { fg: "#444452", bg: C.canvas }, area);
}

// =============================================================================
// App Entry
// =============================================================================
const app = runApp({
  view(frame) {
    // Paint full #000000 OLED black canvas
    paint(frame, frame.rect, { fg: C.fgPrimary, bg: C.canvas });

    const marginX = frame.rect.columns >= 80 ? 1 : 0;
    const contentW = frame.rect.columns - marginX * 2;
    const contentX = frame.rect.x + marginX;

    const topBar: Rect = { x: contentX, y: frame.rect.y, columns: contentW, rows: 1 };
    const footer: Rect = {
      x: contentX,
      y: frame.rect.y + frame.rect.rows - 1,
      columns: contentW,
      rows: 1,
    };
    const body: Rect = {
      x: contentX,
      y: frame.rect.y + 2,
      columns: contentW,
      rows: Math.max(12, frame.rect.rows - 3),
    };

    drawTopBar(frame, topBar);

    if (activeTab === 0) {
      drawOverview(frame, body);
    } else if (activeTab === 1) {
      drawTracesTab(frame, body);
    } else if (activeTab === 2) {
      drawDeploysTab(frame, body);
    } else {
      drawFirewallTab(frame, body);
    }

    drawFooter(frame, footer);
  },

  keys(key: Key): boolean {
    if (key.name === "char" && (key.text === "q" || key.text === "Q")) {
      app.stop();
      return true;
    }
    if (key.name === "escape") {
      app.stop();
      return true;
    }
    if (key.name === "char") {
      if (key.text === "1") {
        activeTab = 0;
        return true;
      }
      if (key.text === "2") {
        activeTab = 1;
        return true;
      }
      if (key.text === "3") {
        activeTab = 2;
        return true;
      }
      if (key.text === "4") {
        activeTab = 3;
        return true;
      }
      if (key.text === "h" && activeTab === 0) {
        cursorIdx = Math.max(0, cursorIdx - 2);
        return true;
      }
      if (key.text === "l" && activeTab === 0) {
        cursorIdx = Math.min(SERIES_LEN - 1, cursorIdx + 2);
        return true;
      }
    }
    if (key.name === "tab") {
      activeTab = (activeTab + (key.shift ? TABS.length - 1 : 1)) % TABS.length;
      return true;
    }
    if (key.name === "left" && activeTab === 0) {
      const step = key.shift ? 5 : 1;
      cursorIdx = Math.max(0, cursorIdx - step);
      return true;
    }
    if (key.name === "right" && activeTab === 0) {
      const step = key.shift ? 5 : 1;
      cursorIdx = Math.min(SERIES_LEN - 1, cursorIdx + step);
      return true;
    }
    return false;
  },
});

await app.done();
