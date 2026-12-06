import {
  clusterAt,
  clusterEnd,
  clusterWidth,
  defaultTheme,
  definePrimitive,
  drawBox,
  Input,
  paint,
  runApp,
  ScrollArea,
  scrollIntoView,
  text,
  truncate,
  widthOf,
  type Frame,
  type Key,
  type Rect,
  type StyleInput,
  type Theme,
} from "tui";

// ── GitHub Dark Slate Palette ────────────────────────────────────────────────

const C = {
  canvas: "#0d1117",
  panel: "#161b22",
  selection: "#1f2630",
  border: "#30363d",
  borderSubtle: "#21262d",
  borderFocus: "#58a6ff",
  text: "#e6edf3",
  codeText: "#c9d1d9",
  muted: "#8b949e",
  dim: "#6e7681",
  faint: "#484f58",

  // Semantic accents
  blue: "#58a6ff",
  blueLight: "#79c0ff",
  branchBg: "#1b2c46",

  green: "#3fb950",
  greenBright: "#56d364",
  greenPillBg: "#132d21",
  greenBtnBg: "#238636",
  greenBtnFg: "#ffffff",

  red: "#f85149",
  redBright: "#ff7b72",
  redPillBg: "#36181d",

  amber: "#d29922",
  amberPillBg: "#2c2312",

  // Diff row surfaces & gutters
  hunkBg: "#112238",
  hunkCyan: "#56d4dd",
  hunkGutterFg: "#5889bf",
  hunkRuleFg: "#2f5a87",

  addBg: "#0f291e",
  addGutterFg: "#3fb950",
  addRuleFg: "#286446",

  delBg: "#32151a",
  delGutterFg: "#f85149",
  delRuleFg: "#783039",

  scrollTrack: "#282e36",

  // Subtle TypeScript syntax tinting for context lines (distinct from diff +/-)
  synKeyword: "#c5a3ff",
  synType: "#79c0ff",
  synString: "#a5d6ff",
  synNumber: "#79c0ff",
  synFunc: "#d2a8ff",
  synComment: "#6e7681",
  synPunct: "#8b949e",
} as const;

const githubDarkTheme: Theme = {
  ...defaultTheme,
  primary: { fg: C.blue, bg: C.canvas, bold: true },
  success: { fg: C.green, bg: C.canvas, bold: true },
  destructive: { fg: C.red, bg: C.canvas, bold: true },
  muted: { fg: C.faint, bg: C.canvas },
  highlight: { fg: C.text, bg: C.selection },
  selected: { fg: C.text, bg: C.selection, bold: true },
  code: { fg: C.blueLight, bg: C.canvas },
  link: { fg: C.blue, bg: C.canvas, underline: true },
  heading: { fg: C.text, bg: C.canvas, bold: true },
  border: { fg: C.border, bg: C.canvas },
  match: { fg: C.canvas, bg: C.amber },
};

// ── Data Model ───────────────────────────────────────────────────────────────

type FileStatus = "M" | "A" | "D";

type DiffLineKind = "hunk" | "add" | "del" | "ctx";

interface DiffLine {
  kind: DiffLineKind;
  oldNum?: number;
  newNum?: number;
  text: string;
  context?: string;
}

interface RepoFile {
  id: string;
  path: string;
  dir: string;
  name: string;
  status: FileStatus;
  staged: boolean;
  added: number;
  removed: number;
  hunks: number;
  language: string;
  diff: DiffLine[];
}

interface CommitEntry {
  hash: string;
  subject: string;
  meta: string;
  unpushed: boolean;
}

// ── Realistic Rate-Limiter Diff Dataset (+148 -39 across 5 files) ────────────

const INITIAL_FILES: RepoFile[] = [
  {
    id: "rate-limit",
    path: "src/middleware/rate-limit.ts",
    dir: "src/middleware/",
    name: "rate-limit.ts",
    status: "M",
    staged: true,
    added: 72,
    removed: 14,
    hunks: 2,
    language: "TypeScript",
    diff: [
      {
        kind: "hunk",
        text: "@@ -1,10 +1,14 @@",
        context: "import type { MiddlewareHandler } from 'astro'",
      },
      { kind: "ctx", oldNum: 1, newNum: 1, text: "import type { MiddlewareHandler } from 'astro'" },
      { kind: "ctx", oldNum: 2, newNum: 2, text: "import { RATE_LIMIT_TIERS } from '../config/limits'" },
      { kind: "del", oldNum: 3, text: "import { memoryThrottle } from '../lib/legacy-throttle'" },
      { kind: "add", newNum: 3, text: "import { SlidingWindowStore } from '../lib/sliding-window'" },
      { kind: "add", newNum: 4, text: "import type { RateLimitDecision, Tier } from '../config/limits'" },
      { kind: "ctx", oldNum: 4, newNum: 5, text: "" },
      { kind: "del", oldNum: 5, text: "const MAX_REQUESTS_PER_MINUTE = 60" },
      { kind: "del", oldNum: 6, text: "const WINDOW_MS = 60_000" },
      { kind: "add", newNum: 6, text: "const HEADER_LIMIT = 'X-RateLimit-Limit'" },
      { kind: "add", newNum: 7, text: "const HEADER_REMAINING = 'X-RateLimit-Remaining'" },
      { kind: "add", newNum: 8, text: "const HEADER_RESET = 'X-RateLimit-Reset'" },
      { kind: "ctx", oldNum: 7, newNum: 9, text: "" },
      { kind: "ctx", oldNum: 8, newNum: 10, text: "export function resolveClientKey(request: Request): string {" },
      { kind: "del", oldNum: 9, text: "  return request.headers.get('x-forwarded-for') ?? 'anonymous'" },
      { kind: "add", newNum: 11, text: "  const cfIp = request.headers.get('cf-connecting-ip')" },
      { kind: "add", newNum: 12, text: "  const forwarded = request.headers.get('x-forwarded-for')" },
      { kind: "add", newNum: 13, text: "  return (cfIp ?? forwarded?.split(',')[0] ?? 'unknown').trim()" },
      { kind: "ctx", oldNum: 10, newNum: 14, text: "}" },
      {
        kind: "hunk",
        text: "@@ -15,10 +19,21 @@",
        context: "export const rateLimit: MiddlewareHandler",
      },
      { kind: "ctx", oldNum: 15, newNum: 19, text: "export const rateLimit: MiddlewareHandler = async (ctx, next) => {" },
      { kind: "ctx", oldNum: 16, newNum: 20, text: "  const { pathname } = ctx.url" },
      { kind: "del", oldNum: 17, text: "  if (!pathname.startsWith('/api/')) return next()" },
      { kind: "del", oldNum: 18, text: "  const ok = memoryThrottle(resolveClientKey(ctx.request), 60)" },
      { kind: "add", newNum: 21, text: "  const tier = matchTier(pathname)" },
      { kind: "add", newNum: 22, text: "  if (!tier) return next()" },
      { kind: "add", newNum: 23, text: "  const kv = ctx.locals.runtime.env.RATE_LIMIT_KV" },
      { kind: "add", newNum: 24, text: "  const store = new SlidingWindowStore(kv)" },
      { kind: "add", newNum: 25, text: "  const key = `${tier.prefix}:${resolveClientKey(ctx.request)}`" },
      { kind: "add", newNum: 26, text: "  const decision = await store.consume(key, tier)" },
      { kind: "ctx", oldNum: 19, newNum: 27, text: "" },
      { kind: "del", oldNum: 20, text: "  if (!ok) {" },
      { kind: "del", oldNum: 21, text: "    return new Response('Too many requests', { status: 429 })" },
      { kind: "add", newNum: 28, text: "  if (!decision.allowed) {" },
      { kind: "add", newNum: 29, text: "    const headers = buildLimitHeaders(decision, tier)" },
      { kind: "add", newNum: 30, text: "    headers.set('Retry-After', String(decision.retryAfterSec))" },
      { kind: "add", newNum: 31, text: "    return Response.json({ error: 'rate_limited' }, {" },
      { kind: "add", newNum: 32, text: "      status: 429," },
      { kind: "add", newNum: 33, text: "      headers," },
      { kind: "add", newNum: 34, text: "    })" },
      { kind: "ctx", oldNum: 22, newNum: 35, text: "  }" },
      { kind: "ctx", oldNum: 23, newNum: 36, text: "" },
      { kind: "add", newNum: 37, text: "  const response = await next()" },
      { kind: "add", newNum: 38, text: "  return attachLimitHeaders(response, decision, tier)" },
      { kind: "ctx", oldNum: 24, newNum: 39, text: "}" },
    ],
  },
  {
    id: "sliding-window",
    path: "src/lib/sliding-window.ts",
    dir: "src/lib/",
    name: "sliding-window.ts",
    status: "A",
    staged: true,
    added: 48,
    removed: 0,
    hunks: 1,
    language: "TypeScript",
    diff: [
      { kind: "hunk", text: "@@ -0,0 +1,43 @@", context: "new file · SlidingWindowStore" },
      { kind: "add", newNum: 1, text: "import type { RateLimitDecision, Tier } from '../config/limits'" },
      { kind: "add", newNum: 2, text: "" },
      { kind: "add", newNum: 3, text: "export class SlidingWindowStore {" },
      { kind: "add", newNum: 4, text: "  constructor(private readonly kv: KVNamespace) {}" },
      { kind: "add", newNum: 5, text: "" },
      { kind: "add", newNum: 6, text: "  async consume(key: string, tier: Tier): Promise<RateLimitDecision> {" },
      { kind: "add", newNum: 7, text: "    const nowMs = Date.now()" },
      { kind: "add", newNum: 8, text: "    const windowMs = tier.windowSec * 1000" },
      { kind: "add", newNum: 9, text: "    const bucket = Math.floor(nowMs / windowMs)" },
      { kind: "add", newNum: 10, text: "    const elapsed = (nowMs % windowMs) / windowMs" },
      { kind: "add", newNum: 11, text: "" },
      { kind: "add", newNum: 12, text: "    const currKey = `rl:${key}:${bucket}`" },
      { kind: "add", newNum: 13, text: "    const prevKey = `rl:${key}:${bucket - 1}`" },
      { kind: "add", newNum: 14, text: "    const [currRaw, prevRaw] = await Promise.all([" },
      { kind: "add", newNum: 15, text: "      this.kv.get(currKey)," },
      { kind: "add", newNum: 16, text: "      this.kv.get(prevKey)," },
      { kind: "add", newNum: 17, text: "    ])" },
      { kind: "add", newNum: 18, text: "" },
      { kind: "add", newNum: 19, text: "    const curr = currRaw ? Number(currRaw) : 0" },
      { kind: "add", newNum: 20, text: "    const prev = prevRaw ? Number(prevRaw) : 0" },
      { kind: "add", newNum: 21, text: "    const weighted = Math.floor(prev * (1 - elapsed)) + curr" },
      { kind: "add", newNum: 22, text: "    const resetAt = (bucket + 1) * tier.windowSec" },
      { kind: "add", newNum: 23, text: "" },
      { kind: "add", newNum: 24, text: "    if (weighted >= tier.maxRequests) {" },
      { kind: "add", newNum: 25, text: "      return {" },
      { kind: "add", newNum: 26, text: "        allowed: false," },
      { kind: "add", newNum: 27, text: "        remaining: 0," },
      { kind: "add", newNum: 28, text: "        resetAt," },
      { kind: "add", newNum: 29, text: "        retryAfterSec: Math.max(1, resetAt - Math.floor(nowMs / 1000))," },
      { kind: "add", newNum: 30, text: "      }" },
      { kind: "add", newNum: 31, text: "    }" },
      { kind: "add", newNum: 32, text: "" },
      { kind: "add", newNum: 33, text: "    await this.kv.put(currKey, String(curr + 1), {" },
      { kind: "add", newNum: 34, text: "      expirationTtl: tier.windowSec * 2," },
      { kind: "add", newNum: 35, text: "    })" },
      { kind: "add", newNum: 36, text: "    return {" },
      { kind: "add", newNum: 37, text: "      allowed: true," },
      { kind: "add", newNum: 38, text: "      remaining: Math.max(0, tier.maxRequests - weighted - 1)," },
      { kind: "add", newNum: 39, text: "      resetAt," },
      { kind: "add", newNum: 40, text: "      retryAfterSec: 0," },
      { kind: "add", newNum: 41, text: "    }" },
      { kind: "add", newNum: 42, text: "  }" },
      { kind: "add", newNum: 43, text: "}" },
    ],
  },
  {
    id: "limits",
    path: "src/config/limits.ts",
    dir: "src/config/",
    name: "limits.ts",
    status: "A",
    staged: true,
    added: 19,
    removed: 0,
    hunks: 1,
    language: "TypeScript",
    diff: [
      { kind: "hunk", text: "@@ -0,0 +1,19 @@", context: "new file · RATE_LIMIT_TIERS" },
      { kind: "add", newNum: 1, text: "export interface Tier {" },
      { kind: "add", newNum: 2, text: "  prefix: string" },
      { kind: "add", newNum: 3, text: "  maxRequests: number" },
      { kind: "add", newNum: 4, text: "  windowSec: number" },
      { kind: "add", newNum: 5, text: "}" },
      { kind: "add", newNum: 6, text: "" },
      { kind: "add", newNum: 7, text: "export interface RateLimitDecision {" },
      { kind: "add", newNum: 8, text: "  allowed: boolean" },
      { kind: "add", newNum: 9, text: "  remaining: number" },
      { kind: "add", newNum: 10, text: "  resetAt: number" },
      { kind: "add", newNum: 11, text: "  retryAfterSec: number" },
      { kind: "add", newNum: 12, text: "}" },
      { kind: "add", newNum: 13, text: "" },
      { kind: "add", newNum: 14, text: "export const RATE_LIMIT_TIERS: readonly Tier[] = [" },
      { kind: "add", newNum: 15, text: "  { prefix: '/api/subscribe', maxRequests: 8, windowSec: 60 }," },
      { kind: "add", newNum: 16, text: "  { prefix: '/api/contact', maxRequests: 5, windowSec: 300 }," },
      { kind: "add", newNum: 17, text: "  { prefix: '/api/search', maxRequests: 45, windowSec: 60 }," },
      { kind: "add", newNum: 18, text: "  { prefix: '/api/', maxRequests: 60, windowSec: 60 }," },
      { kind: "add", newNum: 19, text: "]" },
    ],
  },
  {
    id: "subscribe",
    path: "src/pages/api/subscribe.ts",
    dir: "src/pages/api/",
    name: "subscribe.ts",
    status: "M",
    staged: false,
    added: 9,
    removed: 7,
    hunks: 1,
    language: "TypeScript",
    diff: [
      { kind: "hunk", text: "@@ -12,11 +12,13 @@", context: "export const POST: APIRoute" },
      { kind: "ctx", oldNum: 12, newNum: 12, text: "export const POST: APIRoute = async ({ request, locals }) => {" },
      { kind: "ctx", oldNum: 13, newNum: 13, text: "  const body = await request.json()" },
      { kind: "del", oldNum: 14, text: "  if (!body?.email) {" },
      { kind: "del", oldNum: 15, text: "    return new Response('Missing email', { status: 400 })" },
      { kind: "del", oldNum: 16, text: "  }" },
      { kind: "add", newNum: 14, text: "  const email = typeof body?.email === 'string' ? body.email.trim() : ''" },
      { kind: "add", newNum: 15, text: "  if (!email || !email.includes('@')) {" },
      { kind: "add", newNum: 16, text: "    return Response.json({ error: 'invalid_email' }, { status: 400 })" },
      { kind: "add", newNum: 17, text: "  }" },
      { kind: "ctx", oldNum: 17, newNum: 18, text: "" },
      { kind: "del", oldNum: 18, text: "  // Legacy manual IP throttle removed in favor of edge middleware" },
      { kind: "del", oldNum: 19, text: "  if (isThrottled(request)) {" },
      { kind: "del", oldNum: 20, text: "    return new Response('Slow down', { status: 429 })" },
      { kind: "del", oldNum: 21, text: "  }" },
      { kind: "add", newNum: 19, text: "  const result = await enrollSubscriber(email, locals.runtime.env)" },
      { kind: "add", newNum: 20, text: "  if (!result.ok) {" },
      { kind: "add", newNum: 21, text: "    return Response.json({ error: result.reason }, { status: 502 })" },
      { kind: "add", newNum: 22, text: "  }" },
      { kind: "add", newNum: 23, text: "  return Response.json({ subscribed: true }, { status: 201 })" },
      { kind: "ctx", oldNum: 22, newNum: 24, text: "}" },
    ],
  },
  {
    id: "legacy-throttle",
    path: "src/lib/legacy-throttle.ts",
    dir: "src/lib/",
    name: "legacy-throttle.ts",
    status: "D",
    staged: false,
    added: 0,
    removed: 18,
    hunks: 1,
    language: "TypeScript",
    diff: [
      { kind: "hunk", text: "@@ -1,18 +0,0 @@", context: "deleted file · memoryThrottle" },
      { kind: "del", oldNum: 1, text: "interface Bucket { count: number; expiresAt: number }" },
      { kind: "del", oldNum: 2, text: "" },
      { kind: "del", oldNum: 3, text: "// Per-isolate memory map does not persist across edge workers" },
      { kind: "del", oldNum: 4, text: "const buckets = new Map<string, Bucket>()" },
      { kind: "del", oldNum: 5, text: "" },
      { kind: "del", oldNum: 6, text: "export function memoryThrottle(ip: string, limit: number): boolean {" },
      { kind: "del", oldNum: 7, text: "  const now = Date.now()" },
      { kind: "del", oldNum: 8, text: "  const current = buckets.get(ip)" },
      { kind: "del", oldNum: 9, text: "  if (!current || current.expiresAt < now) {" },
      { kind: "del", oldNum: 10, text: "    buckets.set(ip, { count: 1, expiresAt: now + 60_000 })" },
      { kind: "del", oldNum: 11, text: "    return true" },
      { kind: "del", oldNum: 12, text: "  }" },
      { kind: "del", oldNum: 13, text: "  if (current.count >= limit) {" },
      { kind: "del", oldNum: 14, text: "    return false" },
      { kind: "del", oldNum: 15, text: "  }" },
      { kind: "del", oldNum: 16, text: "  current.count += 1" },
      { kind: "del", oldNum: 17, text: "  return true" },
      { kind: "del", oldNum: 18, text: "}" },
    ],
  },
];

const INITIAL_COMMITS: CommitEntry[] = [
  { hash: "a4f9c21", subject: "feat: window store", meta: "2h ago · HEAD", unpushed: true },
  { hash: "7d1b8e0", subject: "chore: kv bindings", meta: "5h ago", unpushed: true },
  { hash: "3c82a19", subject: "fix: form headers", meta: "origin/master", unpushed: false },
];

// ── Syntax Tokenizer for Context Lines ───────────────────────────────────────

const TS_KEYWORDS = new Set([
  "import",
  "export",
  "from",
  "type",
  "interface",
  "const",
  "let",
  "var",
  "function",
  "async",
  "await",
  "return",
  "if",
  "else",
  "for",
  "of",
  "in",
  "new",
  "try",
  "catch",
  "throw",
  "class",
  "private",
  "readonly",
  "public",
  "as",
  "typeof",
  "null",
  "undefined",
  "true",
  "false",
]);

const TS_TYPES = new Set([
  "string",
  "number",
  "boolean",
  "void",
  "unknown",
  "never",
  "Request",
  "Response",
  "Headers",
  "Promise",
  "Map",
  "Math",
  "Date",
  "MiddlewareHandler",
  "APIRoute",
  "RateLimitDecision",
  "Tier",
  "SlidingWindowStore",
  "KVNamespace",
]);

interface Token {
  text: string;
  fg: `#${string}`;
  italic?: boolean;
}

function isIdentStart(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
}

function isIdentPart(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return isIdentStart(ch) || (c >= 48 && c <= 57);
}

function isDigit(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57;
}

function tokenizeTsLine(line: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = line.length;

  while (i < n) {
    const ch = line[i];

    // Whitespace
    if (ch === " " || ch === "\t") {
      const start = i;
      while (i < n && (line[i] === " " || line[i] === "\t")) i++;
      tokens.push({ text: line.slice(start, i), fg: C.codeText });
      continue;
    }

    // Line comment
    if (ch === "/" && i + 1 < n && line[i + 1] === "/") {
      tokens.push({ text: line.slice(i), fg: C.synComment, italic: true });
      break;
    }

    // Strings
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      const start = i;
      i++;
      while (i < n) {
        if (line[i] === "\\" && i + 1 < n) {
          i += 2;
          continue;
        }
        if (line[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      tokens.push({ text: line.slice(start, i), fg: C.synString });
      continue;
    }

    // Numbers
    if (isDigit(ch)) {
      const start = i;
      while (i < n && (isDigit(line[i]) || line[i] === "_" || line[i] === ".")) i++;
      tokens.push({ text: line.slice(start, i), fg: C.synNumber });
      continue;
    }

    // Identifiers / keywords / types / function calls
    if (isIdentStart(ch)) {
      const start = i;
      while (i < n && isIdentPart(line[i])) i++;
      const word = line.slice(start, i);
      if (TS_KEYWORDS.has(word)) {
        tokens.push({ text: word, fg: C.synKeyword });
      } else if (TS_TYPES.has(word)) {
        tokens.push({ text: word, fg: C.synType });
      } else if (i < n && line[i] === "(") {
        tokens.push({ text: word, fg: C.synFunc });
      } else {
        tokens.push({ text: word, fg: C.codeText });
      }
      continue;
    }

    // Punctuation / operators
    const start = i;
    while (
      i < n &&
      line[i] !== " " &&
      line[i] !== "\t" &&
      line[i] !== "'" &&
      line[i] !== '"' &&
      line[i] !== "`" &&
      !(line[i] === "/" && i + 1 < n && line[i + 1] === "/") &&
      !isIdentStart(line[i]) &&
      !isDigit(line[i])
    ) {
      i++;
    }
    tokens.push({ text: line.slice(start, i), fg: C.synPunct });
  }

  return tokens;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function padLeft(value: string, width: number): string {
  if (value.length >= width) return value;
  return " ".repeat(width - value.length) + value;
}

function visibleSlice(value: string, startCol: number, maxCols: number): string {
  let col = 0;
  let index = 0;
  let from = -1;
  let to = value.length;
  while (index < value.length) {
    const packed = clusterAt(value, index);
    const width = clusterWidth(packed);
    if (from < 0 && col >= startCol) {
      from = index;
    }
    if (from >= 0 && col + width > startCol + maxCols) {
      to = index;
      break;
    }
    col += width;
    index = clusterEnd(packed);
  }
  return from < 0 ? "" : value.slice(from, to);
}

function statusColor(status: FileStatus): `#${string}` {
  if (status === "A") return C.green;
  if (status === "D") return C.red;
  return C.amber;
}

function statusPillBg(status: FileStatus): `#${string}` {
  if (status === "A") return C.greenPillBg;
  if (status === "D") return C.redPillBg;
  return C.amberPillBg;
}

// ── Application State ────────────────────────────────────────────────────────

const files: RepoFile[] = INITIAL_FILES.map((f) => ({ ...f }));
const commits: CommitEntry[] = INITIAL_COMMITS.map((c) => ({ ...c }));
let activeFileId = "rate-limit";
let diffOffset = 0;
let aheadCount = 2;
const behindCount = 0;
let commitMessage = "feat(api): add sliding-window rate limiter";
let commitCounter = 0;
let statusNotice = "";

// Track painted row ranges for sidebar mouse clicks
interface SidebarRowHit {
  yStart: number;
  yEnd: number;
  fileId: string;
}
let sidebarHits: SidebarRowHit[] = [];

function orderedFiles(): RepoFile[] {
  const staged = files.filter((f) => f.staged);
  const unstaged = files.filter((f) => !f.staged);
  return [...staged, ...unstaged];
}

function activeFile(): RepoFile {
  return files.find((f) => f.id === activeFileId) ?? files[0];
}

function moveActive(delta: number): boolean {
  const list = orderedFiles();
  if (list.length === 0) return false;
  const idx = Math.max(0, list.findIndex((f) => f.id === activeFileId));
  const nextIdx = (idx + delta + list.length) % list.length;
  const nextFile = list[nextIdx];
  if (!nextFile || nextFile.id === activeFileId) return false;
  activeFileId = nextFile.id;
  diffOffset = 0;
  statusNotice = "";
  return true;
}

function toggleStageActive(): boolean {
  const current = activeFile();
  if (!current) return false;
  current.staged = !current.staged;
  statusNotice = "";
  return true;
}

function fakeCommitHash(n: number): string {
  const hashes = ["e9c41a2", "b38d50f", "61fa9c4", "902e7b1", "4dc83a6"];
  return hashes[n % hashes.length];
}

function performCommit(frame: Frame): boolean {
  const staged = files.filter((f) => f.staged);
  const trimmed = commitMessage.trim();
  if (staged.length === 0) {
    statusNotice = "Stage at least one file first";
    return true;
  }
  if (trimmed.length === 0) {
    statusNotice = "Enter a commit message";
    return true;
  }
  const hash = fakeCommitHash(commitCounter++);
  aheadCount += 1;
  commits.unshift({
    hash,
    subject: truncate(trimmed, 19),
    meta: "just now · HEAD",
    unpushed: true,
  });
  if (commits.length > 3) {
    commits.pop();
  }
  // Update previous HEAD label
  if (commits.length > 1 && commits[1].meta.endsWith("· HEAD")) {
    commits[1].meta = commits[1].meta.replace(" · HEAD", "");
  }
  statusNotice = `Committed ${staged.length} file${staged.length === 1 ? "" : "s"} (${hash})`;
  commitMessage = "";
  frame.focused = "files/list";
  return true;
}

// ── Custom Focusable File Sidebar Primitive ──────────────────────────────────

const FileSidebar = definePrimitive({
  name: "files",
  state: () => ({}),
  api: () => ({}),
  slots: (slot, Root) => {
    const List = slot("list", {
      focusable: true,
      keys: (key: Key, part) => {
        if (key.name === "down" || (key.name === "char" && key.text === "j" && !key.ctrl && !key.alt)) {
          return moveActive(1);
        }
        if (key.name === "up" || (key.name === "char" && key.text === "k" && !key.ctrl && !key.alt)) {
          return moveActive(-1);
        }
        if (key.name === "home") {
          const list = orderedFiles();
          if (list.length > 0 && list[0].id !== activeFileId) {
            activeFileId = list[0].id;
            diffOffset = 0;
            return true;
          }
          return false;
        }
        if (key.name === "end") {
          const list = orderedFiles();
          if (list.length > 0 && list[list.length - 1].id !== activeFileId) {
            activeFileId = list[list.length - 1].id;
            diffOffset = 0;
            return true;
          }
          return false;
        }
        if (key.name === "char" && key.text === " " && !key.ctrl && !key.alt) {
          return toggleStageActive();
        }
        if (key.name === "enter" && !key.ctrl && !key.alt) {
          part.frame.focused = "diff/viewport";
          return true;
        }
        return false;
      },
      mouse: (key: Key) => {
        const mouse = key.mouse;
        if (!mouse || mouse.action !== "press" || mouse.button !== "left") {
          return false;
        }
        for (const hit of sidebarHits) {
          if (mouse.y >= hit.yStart && mouse.y <= hit.yEnd) {
            if (activeFileId !== hit.fileId) {
              activeFileId = hit.fileId;
              diffOffset = 0;
            }
            return true;
          }
        }
        return false;
      },
      draw: (part) => {
        drawSidebarContent(part.frame, part.rect, part.focused);
      },
    });
    return { Root, List };
  },
});

// ── Rendering Helpers ────────────────────────────────────────────────────────

function drawTopHeader(frame: Frame, rect: Rect): void {
  paint(frame, rect, { bg: C.panel, fg: C.text });

  const totalAdded = files.reduce((acc, f) => acc + f.added, 0);
  const totalRemoved = files.reduce((acc, f) => acc + f.removed, 0);

  let x = rect.x + 2;
  const y = rect.y;

  // Brand mark + repo name
  x = text(frame, x, y, "◆", { fg: C.blue, bg: C.panel, bold: true }, rect);
  x = text(frame, x + 1, y, "flaviocopes.com", { fg: C.text, bg: C.panel, bold: true }, rect);

  // Branch pill (blue/slate)
  x += 2;
  x = text(frame, x, y, " ● ", { fg: C.blue, bg: C.branchBg, bold: true }, rect);
  x = text(frame, x, y, "feat/rate-limiter ", { fg: C.blueLight, bg: C.branchBg, bold: true }, rect);

  // Ahead/behind indicator
  x += 2;
  x = text(frame, x, y, `↑${aheadCount}`, { fg: C.greenBright, bg: C.panel, bold: true }, rect);
  x = text(frame, x + 1, y, `↓${behindCount}`, { fg: C.muted, bg: C.panel }, rect);

  // Right-aligned diff summary + 5-block GitHub diffstat meter
  const addStr = `+${totalAdded}`;
  const delStr = `-${totalRemoved}`;
  const acrossStr = `across ${files.length} files`;
  const totalLines = Math.max(1, totalAdded + totalRemoved);
  const greenBlocks = Math.max(1, Math.min(4, Math.round((totalAdded / totalLines) * 5)));
  const redBlocks = 5 - greenBlocks;

  const summaryWidth =
    addStr.length + 1 + delStr.length + 1 + acrossStr.length + 2 + 5;
  let rx = rect.x + rect.columns - summaryWidth - 2;

  if (rx > x + 2) {
    rx = text(frame, rx, y, addStr, { fg: C.greenBright, bg: C.panel, bold: true }, rect);
    rx = text(frame, rx + 1, y, delStr, { fg: C.redBright, bg: C.panel, bold: true }, rect);
    rx = text(frame, rx + 1, y, acrossStr, { fg: C.muted, bg: C.panel }, rect);
    rx += 2;
    rx = text(frame, rx, y, "■".repeat(greenBlocks), { fg: C.green, bg: C.panel }, rect);
    text(frame, rx, y, "■".repeat(redBlocks), { fg: C.red, bg: C.panel }, rect);
  }
}

function drawFileRow(
  frame: Frame,
  rect: Rect,
  y: number,
  file: RepoFile,
  isActive: boolean,
  sidebarFocused: boolean,
): void {
  const rowBg: `#${string}` = isActive ? C.selection : C.panel;
  const rowRect: Rect = { x: rect.x, y, columns: rect.columns, rows: 2 };
  paint(frame, rowRect, { bg: rowBg, fg: C.text });

  // Active left accent bar
  if (isActive) {
    const barFg = sidebarFocused ? C.blue : C.muted;
    text(frame, rect.x, y, "▎", { fg: barFg, bg: rowBg, bold: true }, rect);
    text(frame, rect.x, y + 1, "▎", { fg: barFg, bg: rowBg, bold: true }, rect);
  }

  // Row 1: status badge + filename + right-aligned +added -removed
  const badgeX = rect.x + 2;
  text(frame, badgeX, y, file.status, {
    fg: statusColor(file.status),
    bg: rowBg,
    bold: true,
  }, rect);

  // Build right-aligned diffstat parts
  const addText = file.added > 0 ? `+${file.added}` : "";
  const delText = file.removed > 0 ? `-${file.removed}` : "";
  const statLen =
    addText.length + (addText && delText ? 1 : 0) + delText.length;
  const statStart = rect.x + rect.columns - statLen - 1;

  const nameX = badgeX + 2;
  const maxNameCols = Math.max(4, statStart - nameX - 1);
  const displayName = truncate(file.name, maxNameCols);
  text(frame, nameX, y, displayName, {
    fg: isActive ? C.text : C.codeText,
    bg: rowBg,
    bold: isActive,
  }, rect);

  let sx = statStart;
  if (addText) {
    sx = text(frame, sx, y, addText, { fg: C.greenBright, bg: rowBg, bold: isActive }, rect);
    if (delText) sx += 1;
  }
  if (delText) {
    text(frame, sx, y, delText, { fg: C.redBright, bg: rowBg, bold: isActive }, rect);
  }

  // Row 2: muted directory path + hunk hint on active file
  const dirX = nameX;
  const hunkHint = isActive ? `${file.hunks} hunk${file.hunks === 1 ? "" : "s"}` : "";
  const maxDirCols = Math.max(4, rect.columns - 5 - (hunkHint ? hunkHint.length + 1 : 0));
  text(frame, dirX, y + 1, truncate(file.dir, maxDirCols), {
    fg: isActive ? C.muted : C.dim,
    bg: rowBg,
  }, rect);

  if (hunkHint) {
    const hx = rect.x + rect.columns - hunkHint.length - 1;
    text(frame, hx, y + 1, hunkHint, { fg: C.dim, bg: rowBg }, rect);
  }
}

function drawSidebarContent(frame: Frame, rect: Rect, focused: boolean): void {
  paint(frame, rect, { bg: C.panel, fg: C.text });
  sidebarHits = [];

  const staged = files.filter((f) => f.staged);
  const unstaged = files.filter((f) => !f.staged);

  let y = rect.y;
  const bottom = rect.y + rect.rows;

  // ── Section 1: STAGED CHANGES
  if (y < bottom) {
    text(frame, rect.x + 1, y, "▾ STAGED CHANGES", { fg: C.muted, bg: C.panel, bold: true }, rect);
    const pill = ` ${staged.length} `;
    text(frame, rect.x + rect.columns - pill.length - 1, y, pill, {
      fg: C.green,
      bg: C.greenPillBg,
      bold: true,
    }, rect);
    y += 1;
  }

  if (staged.length === 0) {
    if (y < bottom) {
      text(frame, rect.x + 3, y, "No staged files", { fg: C.dim, bg: C.panel, italic: true }, rect);
      y += 1;
    }
  } else {
    for (const file of staged) {
      if (y + 1 >= bottom) break;
      drawFileRow(frame, rect, y, file, file.id === activeFileId, focused);
      sidebarHits.push({ yStart: y, yEnd: y + 1, fileId: file.id });
      y += 2;
    }
  }

  // Breathing spacer
  y += 1;

  // ── Section 2: UNSTAGED CHANGES
  if (y < bottom) {
    text(frame, rect.x + 1, y, "▾ UNSTAGED CHANGES", { fg: C.muted, bg: C.panel, bold: true }, rect);
    const pill = ` ${unstaged.length} `;
    text(frame, rect.x + rect.columns - pill.length - 1, y, pill, {
      fg: C.amber,
      bg: C.amberPillBg,
      bold: true,
    }, rect);
    y += 1;
  }

  if (unstaged.length === 0) {
    if (y < bottom) {
      text(frame, rect.x + 3, y, "All changes staged", { fg: C.dim, bg: C.panel, italic: true }, rect);
      y += 1;
    }
  } else {
    for (const file of unstaged) {
      if (y + 1 >= bottom) break;
      drawFileRow(frame, rect, y, file, file.id === activeFileId, focused);
      sidebarHits.push({ yStart: y, yEnd: y + 1, fileId: file.id });
      y += 2;
    }
  }

  // ── Lower Sidebar: Staging Breakdown + Recent Commits (anchored cleanly below)
  const lowerStart = Math.max(y + 1, rect.y + 14);
  if (lowerStart + 12 <= bottom) {
    let ly = lowerStart;

    // Subtle divider
    text(frame, rect.x + 1, ly, "─".repeat(Math.max(0, rect.columns - 2)), {
      fg: C.borderSubtle,
      bg: C.panel,
    }, rect);
    ly += 1;

    // Staging Breakdown header
    const stagedAdd = staged.reduce((a, f) => a + f.added, 0);
    const stagedDel = staged.reduce((a, f) => a + f.removed, 0);
    const unstagedAdd = unstaged.reduce((a, f) => a + f.added, 0);
    const unstagedDel = unstaged.reduce((a, f) => a + f.removed, 0);

    text(frame, rect.x + 1, ly, "STAGING SUMMARY", { fg: C.muted, bg: C.panel, bold: true }, rect);
    const frac = `${staged.length}/${files.length}`;
    text(frame, rect.x + rect.columns - frac.length - 1, ly, frac, {
      fg: C.blueLight,
      bg: C.panel,
      bold: true,
    }, rect);
    ly += 1;

    // Visual staged vs unstaged meter bar
    const barWidth = Math.max(4, rect.columns - 2);
    const stagedVol = stagedAdd + stagedDel;
    const totalVol = Math.max(1, stagedVol + unstagedAdd + unstagedDel);
    const stagedCols = stagedVol > 0 ? Math.max(1, Math.round((stagedVol / totalVol) * barWidth)) : 0;
    const unstagedCols = Math.max(0, barWidth - stagedCols);

    let bx = rect.x + 1;
    if (stagedCols > 0) {
      bx = text(frame, bx, ly, "━".repeat(stagedCols), { fg: C.green, bg: C.panel }, rect);
    }
    if (unstagedCols > 0) {
      text(frame, bx, ly, "━".repeat(unstagedCols), { fg: C.border, bg: C.panel }, rect);
    }
    ly += 1;

    // Staged & Unstaged numeric breakdown
    const sAdd = `+${stagedAdd}`;
    const sDel = `-${stagedDel}`;
    text(frame, rect.x + 1, ly, "●", { fg: C.green, bg: C.panel }, rect);
    text(frame, rect.x + 3, ly, "Staged", { fg: C.codeText, bg: C.panel }, rect);
    const sRight = rect.x + rect.columns - (sAdd.length + 1 + sDel.length) - 1;
    text(frame, sRight, ly, sAdd, { fg: C.greenBright, bg: C.panel }, rect);
    text(frame, sRight + sAdd.length + 1, ly, sDel, { fg: C.redBright, bg: C.panel }, rect);
    ly += 1;

    const uAdd = `+${unstagedAdd}`;
    const uDel = `-${unstagedDel}`;
    text(frame, rect.x + 1, ly, "○", { fg: C.amber, bg: C.panel }, rect);
    text(frame, rect.x + 3, ly, "Unstaged", { fg: C.muted, bg: C.panel }, rect);
    const uRight = rect.x + rect.columns - (uAdd.length + 1 + uDel.length) - 1;
    text(frame, uRight, ly, uAdd, { fg: C.greenBright, bg: C.panel }, rect);
    text(frame, uRight + uAdd.length + 1, ly, uDel, { fg: C.redBright, bg: C.panel }, rect);
    ly += 1;

    // Subtle divider before recent commits
    text(frame, rect.x + 1, ly, "─".repeat(Math.max(0, rect.columns - 2)), {
      fg: C.borderSubtle,
      bg: C.panel,
    }, rect);
    ly += 1;

    // Recent Commits header
    text(frame, rect.x + 1, ly, "RECENT COMMITS", { fg: C.muted, bg: C.panel, bold: true }, rect);
    const aheadBadge = `↑${aheadCount} ahead`;
    text(frame, rect.x + rect.columns - aheadBadge.length - 1, ly, aheadBadge, {
      fg: C.greenBright,
      bg: C.panel,
    }, rect);
    ly += 1;

    for (let i = 0; i < commits.length && ly + 1 < bottom; i++) {
      const commit = commits[i];
      const dot = commit.unpushed ? "●" : "○";
      const dotColor = commit.unpushed ? C.blue : C.dim;
      const hashColor = commit.unpushed ? C.blueLight : C.muted;
      const subjColor = commit.unpushed ? C.codeText : C.muted;

      text(frame, rect.x + 1, ly, dot, { fg: dotColor, bg: C.panel }, rect);
      text(frame, rect.x + 3, ly, commit.hash, { fg: hashColor, bg: C.panel, bold: commit.unpushed }, rect);
      const subjX = rect.x + 11;
      const maxSubj = Math.max(4, rect.x + rect.columns - subjX - 1);
      text(frame, subjX, ly, truncate(commit.subject, maxSubj), { fg: subjColor, bg: C.panel }, rect);

      const rail = i < commits.length - 1 ? "│" : " ";
      text(frame, rect.x + 1, ly + 1, rail, { fg: C.border, bg: C.panel }, rect);
      text(frame, rect.x + 3, ly + 1, commit.meta, { fg: C.dim, bg: C.panel }, rect);
      ly += 2;
    }
  }
}

function drawDiffFileHeader(frame: Frame, rect: Rect, file: RepoFile): void {
  paint(frame, rect, { bg: C.panel, fg: C.text });

  const y = rect.y;
  let x = rect.x + 1;

  // Status badge pill
  const statusPill = ` ${file.status} `;
  x = text(frame, x, y, statusPill, {
    fg: statusColor(file.status),
    bg: statusPillBg(file.status),
    bold: true,
  }, rect);

  // Full file path (dir muted, basename bright bold)
  x += 1;
  x = text(frame, x, y, file.dir, { fg: C.muted, bg: C.panel }, rect);
  x = text(frame, x, y, file.name, { fg: C.text, bg: C.panel, bold: true }, rect);

  // Staged/Unstaged pill
  x += 2;
  if (file.staged) {
    text(frame, x, y, " ● STAGED ", { fg: C.green, bg: C.greenPillBg, bold: true }, rect);
  } else {
    text(frame, x, y, " ○ UNSTAGED ", { fg: C.amber, bg: C.amberPillBg, bold: true }, rect);
  }

  // Right-aligned metadata: hunks · +added -removed · TypeScript
  const hunkStr = `${file.hunks} hunk${file.hunks === 1 ? "" : "s"}`;
  const addStr = file.added > 0 ? `+${file.added}` : "";
  const delStr = file.removed > 0 ? `-${file.removed}` : "";
  const statStr = [addStr, delStr].filter(Boolean).join(" ");
  const langStr = file.language;

  const rightWidth = hunkStr.length + 3 + statStr.length + 3 + langStr.length;
  let rx = rect.x + rect.columns - rightWidth - 1;

  rx = text(frame, rx, y, hunkStr, { fg: C.muted, bg: C.panel }, rect);
  rx = text(frame, rx, y, " · ", { fg: C.faint, bg: C.panel }, rect);
  if (addStr) {
    rx = text(frame, rx, y, addStr, { fg: C.greenBright, bg: C.panel, bold: true }, rect);
    if (delStr) rx += 1;
  }
  if (delStr) {
    rx = text(frame, rx, y, delStr, { fg: C.redBright, bg: C.panel, bold: true }, rect);
  }
  rx = text(frame, rx, y, " · ", { fg: C.faint, bg: C.panel }, rect);
  text(frame, rx, y, langStr, { fg: C.dim, bg: C.panel }, rect);
}

function drawDiffRow(frame: Frame, rowRect: Rect, line: DiffLine): void {
  const { x, y, columns } = rowRect;

  if (line.kind === "hunk") {
    paint(frame, rowRect, { bg: C.hunkBg, fg: C.hunkCyan });
    text(frame, x + 1, y, "···", { fg: C.hunkGutterFg, bg: C.hunkBg }, rowRect);
    text(frame, x + 6, y, "···", { fg: C.hunkGutterFg, bg: C.hunkBg }, rowRect);
    text(frame, x + 10, y, "│", { fg: C.hunkRuleFg, bg: C.hunkBg }, rowRect);

    let cx = text(frame, x + 12, y, line.text, {
      fg: C.hunkCyan,
      bg: C.hunkBg,
      bold: true,
    }, rowRect);
    if (line.context) {
      const rem = x + columns - (cx + 2);
      if (rem > 4) {
        text(frame, cx + 2, y, truncate(line.context, rem), {
          fg: C.muted,
          bg: C.hunkBg,
        }, rowRect);
      }
    }
    return;
  }

  if (line.kind === "add") {
    paint(frame, rowRect, { bg: C.addBg, fg: C.greenBright });
    const newNum = line.newNum !== undefined ? padLeft(String(line.newNum), 4) : "    ";
    text(frame, x + 5, y, newNum, { fg: C.addGutterFg, bg: C.addBg }, rowRect);
    text(frame, x + 10, y, "│", { fg: C.addRuleFg, bg: C.addBg }, rowRect);
    text(frame, x + 12, y, "+", { fg: C.greenBright, bg: C.addBg, bold: true }, rowRect);
    const maxCode = Math.max(0, columns - 14);
    text(frame, x + 14, y, truncate(line.text, maxCode), {
      fg: C.greenBright,
      bg: C.addBg,
    }, rowRect);
    return;
  }

  if (line.kind === "del") {
    paint(frame, rowRect, { bg: C.delBg, fg: C.redBright });
    const oldNum = line.oldNum !== undefined ? padLeft(String(line.oldNum), 4) : "    ";
    text(frame, x, y, oldNum, { fg: C.delGutterFg, bg: C.delBg }, rowRect);
    text(frame, x + 10, y, "│", { fg: C.delRuleFg, bg: C.delBg }, rowRect);
    text(frame, x + 12, y, "-", { fg: C.redBright, bg: C.delBg, bold: true }, rowRect);
    const maxCode = Math.max(0, columns - 14);
    text(frame, x + 14, y, truncate(line.text, maxCode), {
      fg: C.redBright,
      bg: C.delBg,
    }, rowRect);
    return;
  }

  // Context line with subtle syntax tinting
  paint(frame, rowRect, { bg: C.canvas, fg: C.codeText });
  const oldNum = line.oldNum !== undefined ? padLeft(String(line.oldNum), 4) : "    ";
  const newNum = line.newNum !== undefined ? padLeft(String(line.newNum), 4) : "    ";
  text(frame, x, y, oldNum, { fg: C.faint, bg: C.canvas }, rowRect);
  text(frame, x + 5, y, newNum, { fg: C.faint, bg: C.canvas }, rowRect);
  text(frame, x + 10, y, "│", { fg: C.border, bg: C.canvas }, rowRect);

  const codeClip: Rect = {
    x: x + 14,
    y,
    columns: Math.max(0, columns - 14),
    rows: 1,
  };
  let cx = codeClip.x;
  const maxRight = codeClip.x + codeClip.columns;
  const tokens = tokenizeTsLine(line.text);
  for (const tok of tokens) {
    if (cx >= maxRight) break;
    const style: StyleInput = {
      fg: tok.fg,
      bg: C.canvas,
      italic: tok.italic,
    };
    cx = text(frame, cx, y, tok.text, style, codeClip);
  }
}

function drawCustomScrollbar(
  frame: Frame,
  x: number,
  y: number,
  rows: number,
  offset: number,
  total: number,
  focused: boolean,
): void {
  if (total <= rows || rows <= 0) return;
  const most = total - rows;
  const thumb = Math.max(1, Math.round((rows * rows) / total));
  const top = Math.round(((rows - thumb) * offset) / most);
  const clip: Rect = { x, y, columns: 1, rows };
  for (let row = 0; row < rows; row++) {
    const inThumb = row >= top && row < top + thumb;
    text(
      frame,
      x,
      y + row,
      inThumb ? "┃" : "│",
      {
        fg: inThumb ? (focused ? C.blue : C.dim) : C.scrollTrack,
        bg: C.canvas,
      },
      clip,
    );
  }
}

function drawCommitPanel(frame: Frame, boxRect: Rect): void {
  const commitFocused = frame.focused === "commit/field";
  const staged = files.filter((f) => f.staged);
  const stagedAdd = staged.reduce((a, f) => a + f.added, 0);
  const stagedDel = staged.reduce((a, f) => a + f.removed, 0);
  const canCommit = staged.length > 0 && commitMessage.trim().length > 0;

  // Fill elevated panel interior cleanly
  const innerFill: Rect = {
    x: boxRect.x + 1,
    y: boxRect.y + 1,
    columns: Math.max(0, boxRect.columns - 2),
    rows: Math.max(0, boxRect.rows - 2),
  };
  paint(frame, boxRect, { bg: C.canvas, fg: C.text });
  paint(frame, innerFill, { bg: C.panel, fg: C.text });

  const borderFg = commitFocused ? C.borderFocus : C.border;
  const inner = drawBox(frame.cells, boxRect, {
    border: "rounded",
    style: frame.styles.style({ fg: borderFg, bg: C.canvas }),
    title: "Commit Message",
    titleStyle: frame.styles.style({
      fg: commitFocused ? C.blueLight : C.muted,
      bg: C.canvas,
      bold: commitFocused,
    }),
  });

  // Right-aligned live summary or commit confirmation in top border
  const topClip: Rect = { x: boxRect.x + 18, y: boxRect.y, columns: Math.max(0, boxRect.columns - 20), rows: 1 };
  if (statusNotice) {
    const label = ` ✓ ${statusNotice} `;
    const lx = boxRect.x + boxRect.columns - widthOf(label) - 2;
    text(frame, lx, boxRect.y, label, { fg: C.greenBright, bg: C.canvas, bold: true }, topClip);
  } else {
    const stagedLabel = ` ${staged.length} staged · `;
    const addLabel = `+${stagedAdd}`;
    const delLabel = `-${stagedDel}`;
    const totalW = stagedLabel.length + addLabel.length + 1 + delLabel.length + 1;
    let lx = boxRect.x + boxRect.columns - totalW - 2;
    lx = text(frame, lx, boxRect.y, stagedLabel, { fg: C.muted, bg: C.canvas }, topClip);
    lx = text(frame, lx, boxRect.y, addLabel, { fg: C.greenBright, bg: C.canvas, bold: true }, topClip);
    lx = text(frame, lx + 1, boxRect.y, delLabel, { fg: C.redBright, bg: C.canvas, bold: true }, topClip);
    text(frame, lx, boxRect.y, " ", { fg: C.muted, bg: C.canvas }, topClip);
  }

  // Interior row: prompt chevron + Input.Field + Commit button pill
  const rowY = inner.y;
  text(frame, inner.x + 1, rowY, "▸", {
    fg: commitFocused ? C.blue : C.muted,
    bg: C.panel,
    bold: true,
  }, inner);

  const btnLabel = " ↵ Commit ";
  const btnX = inner.x + inner.columns - btnLabel.length - 1;
  const fieldRect: Rect = {
    x: inner.x + 3,
    y: rowY,
    columns: Math.max(10, btnX - (inner.x + 3) - 2),
    rows: 1,
  };

  Input.Root(
    frame,
    {
      id: "commit",
      label: "Commit Message",
      value: commitMessage,
      placeholder: "feat(api): add sliding-window rate limiter",
      onValueChange: (next) => {
        commitMessage = next;
        statusNotice = "";
      },
      onSubmit: () => {
        performCommit(frame);
      },
    },
    (root) => {
      Input.Field(root, fieldRect, (field) => {
        paint(field.frame, field.rect, { bg: C.panel, fg: C.text });
        const value = field.state.value.get();
        const cursor = Math.max(0, Math.min(value.length, field.state.cursor));
        field.state.cursor = cursor;
        const placeholder = field.props.placeholder ?? "";

        if (!value && placeholder) {
          text(field.frame, field.rect.x, field.rect.y, truncate(placeholder, field.rect.columns), {
            fg: C.dim,
            bg: C.panel,
          }, field.rect);
        } else {
          const cursorCol = widthOf(value.slice(0, cursor));
          const offset = scrollIntoView(
            field.state.offset,
            cursorCol,
            field.rect.columns,
            widthOf(value) + 1,
          );
          field.state.offset = offset;
          const visible = visibleSlice(value, offset, field.rect.columns);
          text(field.frame, field.rect.x, field.rect.y, visible, {
            fg: C.text,
            bg: C.panel,
          }, field.rect);
          if (field.focused) {
            field.frame.cursor = { x: field.rect.x + cursorCol - offset, y: field.rect.y };
          }
          return;
        }
        if (field.focused) {
          field.frame.cursor = { x: field.rect.x, y: field.rect.y };
        }
      });
    },
  );

  // Commit button pill
  text(frame, btnX, rowY, btnLabel, {
    fg: canCommit ? C.greenBtnFg : C.dim,
    bg: canCommit ? C.greenBtnBg : C.borderSubtle,
    bold: canCommit,
  }, inner);
}

function drawFooter(frame: Frame, rect: Rect): void {
  paint(frame, rect, { bg: C.canvas, fg: C.muted });

  const hints: readonly [string, string][] = [
    ["↑/↓", "files"],
    ["Space", "stage"],
    ["Tab", "focus"],
    ["c", "commit"],
    ["q", "quit"],
  ];

  let x = rect.x + 2;
  const y = rect.y;
  for (let i = 0; i < hints.length; i++) {
    const [keyLabel, desc] = hints[i];
    if (i > 0) {
      x = text(frame, x, y, " · ", { fg: C.faint, bg: C.canvas }, rect);
    }
    x = text(frame, x, y, keyLabel, { fg: C.codeText, bg: C.canvas, bold: true }, rect);
    x = text(frame, x + 1, y, desc, { fg: C.muted, bg: C.canvas }, rect);
  }

  // Right-aligned active focus indicator
  const focusName =
    frame.focused === "diff/viewport"
      ? "Diff"
      : frame.focused === "commit/field"
        ? "Commit"
        : "Files";
  const rightMeta = `● ${focusName}  ·  UTF-8`;
  const rx = rect.x + rect.columns - widthOf(rightMeta) - 2;
  if (rx > x + 2) {
    let cx = text(frame, rx, y, "● ", { fg: C.blue, bg: C.canvas }, rect);
    cx = text(frame, cx, y, focusName, { fg: C.muted, bg: C.canvas }, rect);
    text(frame, cx, y, "  ·  UTF-8", { fg: C.dim, bg: C.canvas }, rect);
  }
}

// ── Main View & App Loop ─────────────────────────────────────────────────────

const app = runApp({
  theme: githubDarkTheme,
  mouse: true,
  view: (frame) => {
    const { columns, rows } = frame.rect;

    // 1. Explicitly paint the entire dark slate canvas
    paint(frame, frame.rect, { bg: C.canvas, fg: C.text });

    if (columns < 60 || rows < 18) {
      text(frame, 2, 1, "Terminal too small — resize to at least 60x18", {
        fg: C.amber,
        bg: C.canvas,
        bold: true,
      });
      return;
    }

    // 2. Top Header Bar (Row 0) + Hairline Divider (Row 1)
    drawTopHeader(frame, { x: 0, y: 0, columns, rows: 1 });
    text(frame, 0, 1, "─".repeat(columns), { fg: C.border, bg: C.canvas }, frame.rect);

    // 3. Main Workspace Split (Rows 2 .. rows - 5)
    const commitHeight = 3;
    const footerHeight = 1;
    const mainY = 2;
    const mainRows = Math.max(10, rows - mainY - commitHeight - footerHeight);

    const sidebarWidth = 34;
    const sidebarBoxRect: Rect = {
      x: 1,
      y: mainY,
      columns: sidebarWidth,
      rows: mainRows,
    };

    const diffBoxX = 1 + sidebarWidth + 1;
    const diffBoxRect: Rect = {
      x: diffBoxX,
      y: mainY,
      columns: Math.max(20, columns - diffBoxX - 1),
      rows: mainRows,
    };

    // ── Left Sidebar Box (34 columns)
    const sidebarFocused = frame.focused === "files/list" || frame.focused === "";
    const sidebarBorderFg = sidebarFocused ? C.borderFocus : C.border;
    const sidebarInner = drawBox(frame.cells, sidebarBoxRect, {
      border: "rounded",
      style: frame.styles.style({ fg: sidebarBorderFg, bg: C.canvas }),
      title: "Changes",
      titleStyle: frame.styles.style({
        fg: sidebarFocused ? C.blueLight : C.muted,
        bg: C.canvas,
        bold: sidebarFocused,
      }),
    });

    // Right-aligned file count in sidebar top border
    const fileBadge = ` ${files.length} files `;
    text(
      frame,
      sidebarBoxRect.x + sidebarBoxRect.columns - fileBadge.length - 2,
      sidebarBoxRect.y,
      fileBadge,
      { fg: C.dim, bg: C.canvas },
      { x: sidebarBoxRect.x + 10, y: sidebarBoxRect.y, columns: sidebarBoxRect.columns - 12, rows: 1 },
    );

    FileSidebar.Root(frame, { id: "files", label: "Changed Files" }, (root) => {
      FileSidebar.List(root, sidebarInner);
    });

    // ── Right Diff Workbench Box
    const current = activeFile();
    const diffFocused = frame.focused === "diff/viewport";
    const diffBorderFg = diffFocused ? C.borderFocus : C.border;

    const diffInner = drawBox(frame.cells, diffBoxRect, {
      border: "rounded",
      style: frame.styles.style({ fg: diffBorderFg, bg: C.canvas }),
      title: "Unified Diff",
      titleStyle: frame.styles.style({
        fg: diffFocused ? C.blueLight : C.muted,
        bg: C.canvas,
        bold: diffFocused,
      }),
    });

    // File-header strip (Row 0 inside diff box)
    const fileHeaderRect: Rect = {
      x: diffInner.x,
      y: diffInner.y,
      columns: diffInner.columns,
      rows: 1,
    };
    drawDiffFileHeader(frame, fileHeaderRect, current);

    // Connecting horizontal separator under file-header strip (with gutter tee)
    const sepY = diffInner.y + 1;
    const sepStyle = { fg: diffBorderFg, bg: C.canvas };
    text(frame, diffBoxRect.x, sepY, "├", sepStyle, frame.rect);
    text(frame, diffInner.x, sepY, "─".repeat(diffInner.columns), { fg: C.border, bg: C.canvas }, frame.rect);
    text(frame, diffInner.x + 10, sepY, "┬", { fg: C.border, bg: C.canvas }, frame.rect);
    text(frame, diffBoxRect.x + diffBoxRect.columns - 1, sepY, "┤", sepStyle, frame.rect);
    // Matching gutter tee on bottom border of diff box
    text(frame, diffInner.x + 10, diffBoxRect.y + diffBoxRect.rows - 1, "┴", sepStyle, frame.rect);

    // Scrollable Unified Diff (ScrollArea)
    const diffBodyRect: Rect = {
      x: diffInner.x,
      y: diffInner.y + 2,
      columns: diffInner.columns,
      rows: Math.max(1, diffInner.rows - 2),
    };

    const totalDiffRows = current.diff.length;
    const clampedOffset = Math.max(0, Math.min(diffOffset, Math.max(0, totalDiffRows - diffBodyRect.rows)));
    diffOffset = clampedOffset;

    // Right-aligned scroll range in diff top border
    const visibleEnd = Math.min(totalDiffRows, clampedOffset + diffBodyRect.rows);
    const rangeLabel = ` ${clampedOffset + 1}-${visibleEnd} / ${totalDiffRows} `;
    text(
      frame,
      diffBoxRect.x + diffBoxRect.columns - rangeLabel.length - 2,
      diffBoxRect.y,
      rangeLabel,
      { fg: C.dim, bg: C.canvas },
      { x: diffBoxRect.x + 16, y: diffBoxRect.y, columns: diffBoxRect.columns - 18, rows: 1 },
    );

    ScrollArea.Root(
      frame,
      {
        id: "diff",
        label: "Unified Diff",
        total: totalDiffRows,
        offset: diffOffset,
        onOffsetChange: (next) => {
          diffOffset = next;
        },
      },
      (root) => {
        ScrollArea.Viewport(root, diffBodyRect, (viewport) => {
          const offset = viewport.api.offset();
          const { x, y, columns: viewCols, rows: viewRows } = viewport.rect;
          for (let r = 0; r < viewRows; r++) {
            const idx = offset + r;
            const rowRect: Rect = { x, y: y + r, columns: viewCols, rows: 1 };
            if (idx < current.diff.length) {
              drawDiffRow(viewport.frame, rowRect, current.diff[idx]);
            } else {
              paint(viewport.frame, rowRect, { bg: C.canvas, fg: C.faint });
              text(viewport.frame, x + 10, y + r, "│", { fg: C.border, bg: C.canvas }, rowRect);
            }
          }
          // Explicitly style the ScrollArea scrollbar column with #0d1117 bg
          if (totalDiffRows > viewRows) {
            drawCustomScrollbar(
              viewport.frame,
              x + viewCols,
              y,
              viewRows,
              offset,
              totalDiffRows,
              viewport.focused,
            );
          }
        });
      },
    );

    // 4. Bottom Commit Message Elevated Panel (Rows rows-4 .. rows-2)
    const commitBoxRect: Rect = {
      x: 1,
      y: mainY + mainRows,
      columns: columns - 2,
      rows: commitHeight,
    };
    drawCommitPanel(frame, commitBoxRect);

    // 5. Muted Keybinding Footer (Row rows-1)
    const footerRect: Rect = {
      x: 0,
      y: rows - 1,
      columns,
      rows: 1,
    };
    drawFooter(frame, footerRect);
  },
  keys: (key, frame) => {
    if (key.name === "escape" && frame.focused === "commit/field") {
      frame.focused = "files/list";
      return true;
    }
    if (key.name === "char" && key.text === "c" && !key.ctrl && !key.alt && key.alone) {
      frame.focused = "commit/field";
      return true;
    }
    if (key.name === "char" && key.text === "q" && !key.ctrl && !key.alt && key.alone) {
      app.stop();
      return true;
    }
    return false;
  },
});

await app.done();
