import {
  type Color,
  type Frame,
  type Key,
  type Rect,
  type StyleInput,
  paint,
  runApp,
  scrollIntoView,
  setCell,
  text,
  truncate,
  widthOf,
} from "tui";

// ---------------------------------------------------------------------------
// Palette — deep midnight navy canvas, cool ice & cyan healthy spans,
// bright coral exclusively for slow/hot spans
// ---------------------------------------------------------------------------
const PALETTE = {
  canvas: "#071124" as Color,
  card: "#0d1c38" as Color,
  codeWell: "#081429" as Color,
  activeRow: "#13274a" as Color,
  border: "#1b3460" as Color,
  innerRule: "#162d54" as Color,
  gridline: "#112342" as Color,
  gridlineActive: "#1e3a6b" as Color,
  chipBg: "#112548" as Color,
  sqlBadgeBg: "#13294d" as Color,

  // Text hierarchy (cool midnight-harmonious slate/ice)
  iceBright: "#eaf6ff" as Color,
  iceSoft: "#9fdcf5" as Color,
  cyanVivid: "#5cc8ec" as Color,
  cyanAzure: "#2fb4e0" as Color,
  cyanOcean: "#3b8fc4" as Color,
  textPrimary: "#d8edff" as Color,
  textSecondary: "#82a4cc" as Color,
  textMuted: "#54749e" as Color,
  textDim: "#365480" as Color,
  treeGuide: "#2f4e7c" as Color,
  treeGuideActive: "#486ea8" as Color,

  // Status & Hot accents
  emeraldFg: "#3ce3a0" as Color,
  emeraldBg: "#0d322b" as Color,
  coral: "#ff6b5a" as Color,
  coralSoft: "#ffaaa0" as Color,
  coralBg: "#2d1524" as Color,
  coralActiveBg: "#341a2c" as Color,
};

type ServiceName =
  | "edge"
  | "auth"
  | "cart"
  | "pricing"
  | "stripe-api"
  | "postgres"
  | "email-queue";

type PreviewKind = "SQL" | "HTTP" | "RPC" | "CACHE" | "QUEUE";

interface TagItem {
  key: string;
  value: string;
  hot?: boolean;
}

interface TraceSpan {
  id: string;
  index: number;
  depth: number;
  treePrefix: string;
  service: ServiceName;
  operation: string;
  parentOp: string;
  startMs: number;
  durationMs: number;
  selfMs: number;
  hasChildren: boolean;
  hot: boolean;
  hotBadge: string;
  nPlusOneRank: string;
  tags: TagItem[];
  previewKind: PreviewKind;
  previewCode: string;
  previewNote: string;
  diagnostic: string;
}

const TRACE_ID = "trace_9f2a8c1e";
const TOTAL_MS = 1420;
const HOT_TOTAL_MS = 680;
const HOT_COUNT = 3;

const RULER_TICKS: readonly number[] = [0, 350, 700, 1050, 1420];

const SPANS: readonly TraceSpan[] = [
  {
    id: "1a0f8c2d",
    index: 1,
    depth: 0,
    treePrefix: "",
    service: "edge",
    operation: "POST /api/checkout",
    parentOp: "ingress.cloudflare-edge",
    startMs: 0,
    durationMs: 1420,
    selfMs: 20,
    hasChildren: true,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "http.method", value: "POST" },
      { key: "http.status", value: "200" },
      { key: "http.route", value: "/api/checkout" },
      { key: "region", value: "us-east-1" },
      { key: "span.id", value: "1a0f8c2d" },
    ],
    previewKind: "HTTP",
    previewCode: "POST /api/checkout HTTP/2  content-type=application/json  bytes_in=1,842",
    previewNote: "tls 1.3 · keep-alive",
    diagnostic: "Root gateway span covering 6 downstream services · self time 20 ms (1.4%)",
  },
  {
    id: "2b4d91a0",
    index: 2,
    depth: 1,
    treePrefix: "├─ ",
    service: "auth",
    operation: "verify_jwt_session",
    parentOp: "edge.POST /api/checkout",
    startMs: 18,
    durationMs: 48,
    selfMs: 8,
    hasChildren: true,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "auth.scheme", value: "bearer-jwt" },
      { key: "auth.alg", value: "RS256" },
      { key: "user.tier", value: "pro" },
      { key: "span.id", value: "2b4d91a0" },
    ],
    previewKind: "RPC",
    previewCode: "auth.verifySession({ issuer: \"auth.acme.io\", alg: \"RS256\", kid: \"k_2026_11\" })",
    previewNote: "verified · 0 retries",
    diagnostic: "Token signature and session revocation verified cleanly within 48 ms budget",
  },
  {
    id: "2b4d91b4",
    index: 3,
    depth: 2,
    treePrefix: "│ ├─ ",
    service: "auth",
    operation: "jwks_cache.get",
    parentOp: "auth.verify_jwt_session",
    startMs: 22,
    durationMs: 16,
    selfMs: 16,
    hasChildren: false,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "cache.system", value: "redis" },
      { key: "cache.hit", value: "true" },
      { key: "ttl", value: "3412s" },
      { key: "span.id", value: "2b4d91b4" },
    ],
    previewKind: "CACHE",
    previewCode: "GET jwks:rs256:k_2026_11  -> HIT (418 bytes, ttl 3,412s)",
    previewNote: "redis-auth-01",
    diagnostic: "In-region Redis key hit · zero remote JWKS fetch required",
  },
  {
    id: "2b4d91c9",
    index: 4,
    depth: 2,
    treePrefix: "│ └─ ",
    service: "postgres",
    operation: "SELECT sessions",
    parentOp: "auth.verify_jwt_session",
    startMs: 40,
    durationMs: 24,
    selfMs: 24,
    hasChildren: false,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "db.system", value: "postgresql" },
      { key: "pool.wait", value: "1ms" },
      { key: "rows", value: "1" },
      { key: "index", value: "sessions_pkey" },
      { key: "span.id", value: "2b4d91c9" },
    ],
    previewKind: "SQL",
    previewCode: "SELECT user_id, role, expires_at FROM sessions WHERE id = $1 LIMIT 1",
    previewNote: "index scan · 0.3ms plan",
    diagnostic: "Primary-key lookup on sessions_pkey · healthy latency (24 ms)",
  },
  {
    id: "3c71e201",
    index: 5,
    depth: 1,
    treePrefix: "├─ ",
    service: "cart",
    operation: "load_checkout_cart",
    parentOp: "edge.POST /api/checkout",
    startMs: 72,
    durationMs: 884,
    selfMs: 16,
    hasChildren: true,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "cart.id", value: "crt_8841a" },
      { key: "cart.items", value: "3" },
      { key: "currency", value: "USD" },
      { key: "span.id", value: "3c71e201" },
    ],
    previewKind: "RPC",
    previewCode: "cart.loadCheckoutCart({ cartId: \"crt_8841a\", currency: \"USD\", lockStock: true })",
    previewNote: "62.3% of total trace",
    diagnostic: "680 ms of this 884 ms span is spent inside 3 sequential child N+1 DB queries",
  },
  {
    id: "3c71e218",
    index: 6,
    depth: 2,
    treePrefix: "│ ├─ ",
    service: "postgres",
    operation: "SELECT carts",
    parentOp: "cart.load_checkout_cart",
    startMs: 78,
    durationMs: 28,
    selfMs: 28,
    hasChildren: false,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "db.system", value: "postgresql" },
      { key: "pool.wait", value: "2ms" },
      { key: "rows", value: "1" },
      { key: "index", value: "carts_pkey" },
      { key: "span.id", value: "3c71e218" },
    ],
    previewKind: "SQL",
    previewCode: "SELECT id, customer_id, coupon_code FROM carts WHERE id = $1 LIMIT 1",
    previewNote: "index scan · 0.4ms plan",
    diagnostic: "Single-row primary-key fetch on carts_pkey · healthy latency (32 ms)",
  },
  {
    id: "3c71e240",
    index: 7,
    depth: 2,
    treePrefix: "│ ├─ ",
    service: "cart",
    operation: "hydrate_line_items",
    parentOp: "cart.load_checkout_cart",
    startMs: 108,
    durationMs: 744,
    selfMs: 64,
    hasChildren: true,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "loop.iterations", value: "3" },
      { key: "db.calls", value: "3" },
      { key: "batch.enabled", value: "false" },
      { key: "span.id", value: "3c71e240" },
    ],
    previewKind: "RPC",
    previewCode: "for (const id of cart.itemIds) await db.query(SQL_LINE_ITEMS, [id])",
    previewNote: "sequential loop · N+1",
    diagnostic: "Iterates itemIds with sequential awaits instead of one batched ANY($1) query",
  },
  {
    id: "4e9c1b19",
    index: 8,
    depth: 3,
    treePrefix: "│ │ ├─ ",
    service: "postgres",
    operation: "SELECT line_items",
    parentOp: "cart.hydrate_line_items",
    startMs: 116,
    durationMs: 214,
    selfMs: 214,
    hasChildren: false,
    hot: true,
    hotBadge: "N+1",
    nPlusOneRank: "1 OF 3",
    tags: [
      { key: "db.system", value: "postgresql" },
      { key: "pool.wait", value: "3ms" },
      { key: "rows", value: "1" },
      { key: "db.instance", value: "pg-primary-02" },
      { key: "span.id", value: "4e9c1b19" },
      { key: "pattern", value: "N+1 (1/3)", hot: true },
    ],
    previewKind: "SQL",
    previewCode: "SELECT * FROM line_items WHERE cart_id = $1 ORDER BY idx",
    previewNote: "seq scan · 3× in loop",
    diagnostic: "3 sequential queries in cart.hydrate_line_items (680 ms, 47.9%) · batch with WHERE cart_id = ANY($1)",
  },
  {
    id: "4e9c1b2a",
    index: 9,
    depth: 3,
    treePrefix: "│ │ ├─ ",
    service: "postgres",
    operation: "SELECT line_items",
    parentOp: "cart.hydrate_line_items",
    startMs: 342,
    durationMs: 248,
    selfMs: 248,
    hasChildren: false,
    hot: true,
    hotBadge: "N+1",
    nPlusOneRank: "2 OF 3",
    tags: [
      { key: "db.system", value: "postgresql" },
      { key: "pool.wait", value: "4ms" },
      { key: "rows", value: "1" },
      { key: "db.instance", value: "pg-primary-02" },
      { key: "span.id", value: "4e9c1b2a" },
      { key: "pattern", value: "N+1 (2/3)", hot: true },
    ],
    previewKind: "SQL",
    previewCode: "SELECT * FROM line_items WHERE cart_id = $1 ORDER BY idx",
    previewNote: "seq scan · 3× in loop",
    diagnostic: "3 sequential queries in cart.hydrate_line_items (680 ms, 47.9%) · batch with WHERE cart_id = ANY($1)",
  },
  {
    id: "4e9c1b3f",
    index: 10,
    depth: 3,
    treePrefix: "│ │ └─ ",
    service: "postgres",
    operation: "SELECT line_items",
    parentOp: "cart.hydrate_line_items",
    startMs: 602,
    durationMs: 218,
    selfMs: 218,
    hasChildren: false,
    hot: true,
    hotBadge: "N+1",
    nPlusOneRank: "3 OF 3",
    tags: [
      { key: "db.system", value: "postgresql" },
      { key: "pool.wait", value: "5ms" },
      { key: "rows", value: "1" },
      { key: "db.instance", value: "pg-primary-02" },
      { key: "span.id", value: "4e9c1b3f" },
      { key: "pattern", value: "N+1 (3/3)", hot: true },
    ],
    previewKind: "SQL",
    previewCode: "SELECT * FROM line_items WHERE cart_id = $1 ORDER BY idx",
    previewNote: "seq scan · 3× in loop",
    diagnostic: "3 sequential queries in cart.hydrate_line_items (680 ms, 47.9%) · batch with WHERE cart_id = ANY($1)",
  },
  {
    id: "3c71e295",
    index: 11,
    depth: 2,
    treePrefix: "│ └─ ",
    service: "cart",
    operation: "check_stock_locks",
    parentOp: "cart.load_checkout_cart",
    startMs: 858,
    durationMs: 92,
    selfMs: 92,
    hasChildren: false,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "inventory.skus", value: "3" },
      { key: "warehouse", value: "us-east-1a" },
      { key: "locks.acquired", value: "3" },
      { key: "span.id", value: "3c71e295" },
    ],
    previewKind: "RPC",
    previewCode: "inventory.reserveBatch({ warehouse: \"us-east-1a\", skus: [\"SKU-14\", \"SKU-22\", \"SKU-88\"] })",
    previewNote: "batched · 1 roundtrip",
    diagnostic: "Single batched stock reservation across 3 SKUs · healthy latency (92 ms)",
  },
  {
    id: "5a80f402",
    index: 12,
    depth: 1,
    treePrefix: "├─ ",
    service: "pricing",
    operation: "calculate_totals",
    parentOp: "edge.POST /api/checkout",
    startMs: 962,
    durationMs: 132,
    selfMs: 14,
    hasChildren: true,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "subtotal_cents", value: "18900" },
      { key: "discount_cents", value: "3780" },
      { key: "tax_cents", value: "1342" },
      { key: "total_cents", value: "16462" },
      { key: "span.id", value: "5a80f402" },
    ],
    previewKind: "RPC",
    previewCode: "pricing.calculateTotals({ subtotal: 18900, coupon: \"WINTER20\", region: \"US-NY\" })",
    previewNote: "9.3% of total trace",
    diagnostic: "Evaluated promotions and regional VAT/sales tax cleanly in 132 ms",
  },
  {
    id: "5a80f419",
    index: 13,
    depth: 2,
    treePrefix: "│ ├─ ",
    service: "pricing",
    operation: "apply_promo_rules",
    parentOp: "pricing.calculate_totals",
    startMs: 968,
    durationMs: 56,
    selfMs: 56,
    hasChildren: false,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "promo.code", value: "WINTER20" },
      { key: "promo.percent", value: "20%" },
      { key: "promo.valid", value: "true" },
      { key: "span.id", value: "5a80f419" },
    ],
    previewKind: "RPC",
    previewCode: "promo.evaluate({ code: \"WINTER20\", discountCents: 3780, stackable: false })",
    previewNote: "rule engine v3",
    diagnostic: "Coupon WINTER20 matched 1 active campaign rule · 56 ms",
  },
  {
    id: "5a80f430",
    index: 14,
    depth: 2,
    treePrefix: "│ └─ ",
    service: "pricing",
    operation: "compute_vat_tax",
    parentOp: "pricing.calculate_totals",
    startMs: 1028,
    durationMs: 62,
    selfMs: 62,
    hasChildren: false,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "tax.jurisdiction", value: "US-NY" },
      { key: "tax.rate", value: "8.875%" },
      { key: "tax.cents", value: "1342" },
      { key: "span.id", value: "5a80f430" },
    ],
    previewKind: "RPC",
    previewCode: "tax.compute({ country: \"US\", state: \"NY\", taxable: 15120, rate: 0.08875 })",
    previewNote: "cached nexus table",
    diagnostic: "Resolved local NY sales tax table from edge cache · 62 ms",
  },
  {
    id: "6d21a904",
    index: 15,
    depth: 1,
    treePrefix: "├─ ",
    service: "stripe-api",
    operation: "POST /v1/charges",
    parentOp: "edge.POST /api/checkout",
    startMs: 1100,
    durationMs: 186,
    selfMs: 144,
    hasChildren: true,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "http.status", value: "200" },
      { key: "stripe.amount", value: "16462" },
      { key: "stripe.currency", value: "usd" },
      { key: "stripe.charge", value: "ch_3Q9a8e" },
      { key: "span.id", value: "6d21a904" },
    ],
    previewKind: "HTTP",
    previewCode: "POST https://api.stripe.com/v1/charges  amount=16462  currency=usd  capture=true",
    previewNote: "external API · p50 175ms",
    diagnostic: "External Stripe charge capture succeeded on first attempt within p50 SLA",
  },
  {
    id: "6d21a91b",
    index: 16,
    depth: 2,
    treePrefix: "│ └─ ",
    service: "stripe-api",
    operation: "idempotency_key",
    parentOp: "stripe-api.POST /v1/charges",
    startMs: 1108,
    durationMs: 42,
    selfMs: 42,
    hasChildren: false,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "cache.system", value: "redis" },
      { key: "idem.key", value: "chk_9f2a8c1e" },
      { key: "idem.status", value: "acquired" },
      { key: "span.id", value: "6d21a91b" },
    ],
    previewKind: "CACHE",
    previewCode: "SET stripe:idem:chk_9f2a8c1e \"in_flight\" NX EX 86400  -> OK",
    previewNote: "duplicate-charge guard",
    diagnostic: "Idempotency lock recorded before upstream payment submission · 42 ms",
  },
  {
    id: "7f08c412",
    index: 17,
    depth: 1,
    treePrefix: "├─ ",
    service: "postgres",
    operation: "INSERT orders",
    parentOp: "edge.POST /api/checkout",
    startMs: 1294,
    durationMs: 64,
    selfMs: 64,
    hasChildren: false,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "db.system", value: "postgresql" },
      { key: "pool.wait", value: "2ms" },
      { key: "rows", value: "1" },
      { key: "tx.isolation", value: "read_committed" },
      { key: "span.id", value: "7f08c412" },
    ],
    previewKind: "SQL",
    previewCode: "INSERT INTO orders (id, cart_id, charge_id, total_cents) VALUES ($1, $2, $3, $4)",
    previewNote: "commit · wal flush 1.8ms",
    diagnostic: "Order persisted and committed cleanly to pg-primary-02 · 64 ms",
  },
  {
    id: "8a19d501",
    index: 18,
    depth: 1,
    treePrefix: "└─ ",
    service: "email-queue",
    operation: "enqueue receipt",
    parentOp: "edge.POST /api/checkout",
    startMs: 1364,
    durationMs: 48,
    selfMs: 48,
    hasChildren: false,
    hot: false,
    hotBadge: "",
    nPlusOneRank: "",
    tags: [
      { key: "queue.topic", value: "receipts.checkout" },
      { key: "queue.msg_id", value: "q_7a1c9e" },
      { key: "template", value: "order_receipt_v4" },
      { key: "span.id", value: "8a19d501" },
    ],
    previewKind: "QUEUE",
    previewCode: "ENQUEUE receipts.checkout  msg_id=q_7a1c9e  template=order_receipt_v4",
    previewNote: "async worker handoff",
    diagnostic: "Receipt email job queued asynchronously · response returned at +1,420 ms",
  },
];

// ---------------------------------------------------------------------------
// Formatting helpers (pure ASCII/integer math — no Intl / toLocaleString)
// ---------------------------------------------------------------------------
function formatInt(n: number): string {
  const neg = n < 0;
  const s = String(Math.abs(Math.round(n)));
  let out = "";
  const len = s.length;
  for (let i = 0; i < len; i++) {
    if (i > 0 && (len - i) % 3 === 0) {
      out += ",";
    }
    out += s[i];
  }
  return neg ? "-" + out : out;
}

function formatMs(ms: number): string {
  return formatInt(ms) + "ms";
}

function formatMsSpaced(ms: number): string {
  return formatInt(ms) + " ms";
}

function formatPct(part: number, total: number): string {
  const tenths = Math.round((part * 1000) / total);
  const whole = Math.floor(tenths / 10);
  const frac = tenths % 10;
  return String(whole) + "." + String(frac) + "%";
}

function serviceColor(service: ServiceName, hot: boolean): Color {
  if (hot) {
    return PALETTE.coral;
  }
  switch (service) {
    case "edge":
      return PALETTE.cyanOcean;
    case "auth":
      return PALETTE.iceBright;
    case "cart":
      return PALETTE.cyanVivid;
    case "pricing":
      return PALETTE.cyanAzure;
    case "stripe-api":
      return PALETTE.cyanOcean;
    case "postgres":
      return PALETTE.iceSoft;
    case "email-queue":
      return PALETTE.iceSoft;
  }
}

function serviceBadgeBg(service: ServiceName, hot: boolean): Color {
  if (hot) {
    return PALETTE.coral;
  }
  switch (service) {
    case "edge":
      return "#122a4d";
    case "auth":
      return "#173259";
    case "cart":
      return "#102f52";
    case "pricing":
      return "#0e2d50";
    case "stripe-api":
      return "#122a4d";
    case "postgres":
      return "#132e52";
    case "email-queue":
      return "#132e52";
  }
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------
function drawRoundedCard(
  frame: Frame,
  rect: Rect,
  bg: Color,
  borderFg: Color,
): void {
  if (rect.columns < 2 || rect.rows < 2) {
    return;
  }
  paint(frame, rect, { bg, fg: PALETTE.textPrimary });
  const borderStyle = frame.styles.style({ fg: borderFg, bg });
  const innerW = rect.columns - 2;
  const horiz = "─".repeat(innerW);
  const rightX = rect.x + rect.columns - 1;
  const bottomY = rect.y + rect.rows - 1;

  text(frame, rect.x, rect.y, "╭" + horiz + "╮", borderStyle, rect);
  text(frame, rect.x, bottomY, "╰" + horiz + "╯", borderStyle, rect);
  for (let y = rect.y + 1; y < bottomY; y++) {
    setCell(frame.cells, rect.x, y, 0x2502, borderStyle); // │
    setCell(frame.cells, rightX, y, 0x2502, borderStyle); // │
  }
}

function isSqlKeyword(word: string): boolean {
  switch (word) {
    case "SELECT":
    case "FROM":
    case "WHERE":
    case "ORDER":
    case "BY":
    case "LIMIT":
    case "INSERT":
    case "INTO":
    case "VALUES":
    case "AND":
    case "OR":
    case "AS":
    case "ON":
    case "JOIN":
    case "UPDATE":
    case "SET":
    case "ANY":
    case "RETURNING":
      return true;
    default:
      return false;
  }
}

function isHttpOrCacheKeyword(word: string): boolean {
  switch (word) {
    case "POST":
    case "GET":
    case "SET":
    case "ENQUEUE":
    case "HTTP/2":
    case "HIT":
    case "OK":
    case "NX":
    case "EX":
    case "for":
    case "const":
    case "of":
    case "await":
      return true;
    default:
      return false;
  }
}

function isIdentChar(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 95 || // _
    code === 47 || // /
    code === 45 // -
  );
}

function drawHighlightedPreview(
  frame: Frame,
  x: number,
  y: number,
  maxRight: number,
  kind: PreviewKind,
  code: string,
  bg: Color,
): number {
  const clip: Rect = { x, y, columns: Math.max(0, maxRight - x), rows: 1 };
  const kwStyle = frame.styles.style({ fg: PALETTE.cyanVivid, bg, bold: true });
  const paramStyle = frame.styles.style({ fg: PALETTE.iceSoft, bg, bold: true });
  const opStyle = frame.styles.style({ fg: PALETTE.cyanOcean, bg });
  const strStyle = frame.styles.style({ fg: PALETTE.iceSoft, bg });
  const identStyle = frame.styles.style({ fg: PALETTE.iceBright, bg });
  const punctStyle = frame.styles.style({ fg: PALETTE.textSecondary, bg });

  let cx = x;
  let i = 0;
  const len = code.length;

  while (i < len && cx < maxRight) {
    const ch = code[i];
    const cc = code.charCodeAt(i);

    // Whitespace run
    if (ch === " ") {
      let j = i + 1;
      while (j < len && code[j] === " ") j++;
      cx = text(frame, cx, y, code.slice(i, j), identStyle, clip);
      i = j;
      continue;
    }

    // Quoted string
    if (ch === "\"" || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len && code[j] !== quote) j++;
      if (j < len) j++;
      cx = text(frame, cx, y, code.slice(i, j), strStyle, clip);
      i = j;
      continue;
    }

    // SQL bind parameter ($1, $2, ...)
    if (ch === "$" && i + 1 < len && code.charCodeAt(i + 1) >= 48 && code.charCodeAt(i + 1) <= 57) {
      let j = i + 1;
      while (j < len && code.charCodeAt(j) >= 48 && code.charCodeAt(j) <= 57) j++;
      cx = text(frame, cx, y, code.slice(i, j), paramStyle, clip);
      i = j;
      continue;
    }

    // Operators / wildcard
    if (ch === "*" || ch === "=" || (ch === "-" && i + 1 < len && code[i + 1] === ">")) {
      const tok = ch === "-" ? "->" : ch;
      cx = text(frame, cx, y, tok, opStyle, clip);
      i += tok.length;
      continue;
    }

    // Word / identifier
    if (isIdentChar(cc)) {
      let j = i + 1;
      while (j < len && isIdentChar(code.charCodeAt(j))) j++;
      const word = code.slice(i, j);
      let st = identStyle;
      if (kind === "SQL" && isSqlKeyword(word)) {
        st = kwStyle;
      } else if (kind !== "SQL" && isHttpOrCacheKeyword(word)) {
        st = kwStyle;
      }
      cx = text(frame, cx, y, word, st, clip);
      i = j;
      continue;
    }

    // Punctuation
    cx = text(frame, cx, y, ch, punctStyle, clip);
    i++;
  }

  return cx;
}

// ---------------------------------------------------------------------------
// Application state
// ---------------------------------------------------------------------------
let hotOnly = false;
let selectedId = "4e9c1b2a"; // Start on hot coral postgres N+1 span #2 (248 ms)!
let scrollOffset = 0;

function getVisibleSpans(): TraceSpan[] {
  if (!hotOnly) {
    return SPANS.slice();
  }
  const out: TraceSpan[] = [];
  for (let i = 0; i < SPANS.length; i++) {
    if (SPANS[i].hot) {
      out.push(SPANS[i]);
    }
  }
  return out;
}

function getSelectedIndex(visible: TraceSpan[]): number {
  for (let i = 0; i < visible.length; i++) {
    if (visible[i].id === selectedId) {
      return i;
    }
  }
  return 0;
}

function jumpToSlowest(): void {
  const visible = getVisibleSpans();
  if (visible.length === 0) {
    return;
  }
  // Collect leaf spans (preferring hot spans) sorted by duration descending
  const ranked: TraceSpan[] = [];
  for (let i = 0; i < visible.length; i++) {
    if (visible[i].hot) {
      ranked.push(visible[i]);
    }
  }
  if (ranked.length === 0) {
    for (let i = 0; i < visible.length; i++) {
      if (!visible[i].hasChildren) {
        ranked.push(visible[i]);
      }
    }
  }
  ranked.sort((a, b) => b.durationMs - a.durationMs);
  if (ranked.length === 0) {
    selectedId = visible[0].id;
    return;
  }
  // Jump to #1 slowest; if already on it, cycle through top hot bottlenecks
  let curRank = -1;
  for (let i = 0; i < ranked.length; i++) {
    if (ranked[i].id === selectedId) {
      curRank = i;
      break;
    }
  }
  if (curRank === -1) {
    selectedId = ranked[0].id;
  } else {
    selectedId = ranked[(curRank + 1) % ranked.length].id;
  }
}

// ---------------------------------------------------------------------------
// Section Renderers
// ---------------------------------------------------------------------------
function drawTopSummaryCard(frame: Frame, rect: Rect): void {
  drawRoundedCard(frame, rect, PALETTE.card, PALETTE.border);
  if (rect.rows < 3 || rect.columns < 20) {
    return;
  }

  const inner: Rect = {
    x: rect.x + 2,
    y: rect.y + 1,
    columns: Math.max(0, rect.columns - 4),
    rows: rect.rows - 2,
  };
  const y1 = inner.y;
  const bg = PALETTE.card;

  // Row 1 left: POST /api/checkout  [200 OK]  ·  1,420 ms total  ·  18 spans
  let cx = inner.x;
  cx = text(frame, cx, y1, "POST", { fg: PALETTE.cyanVivid, bg, bold: true }, inner);
  cx = text(frame, cx, y1, " /api/checkout", { fg: PALETTE.iceBright, bg, bold: true }, inner);
  cx += 2;
  cx = text(frame, cx, y1, " 200 OK ", { fg: PALETTE.emeraldFg, bg: PALETTE.emeraldBg, bold: true }, inner);
  cx = text(frame, cx, y1, "  ·  ", { fg: PALETTE.textDim, bg }, inner);
  cx = text(frame, cx, y1, formatMsSpaced(TOTAL_MS), { fg: PALETTE.iceBright, bg, bold: true }, inner);
  cx = text(frame, cx, y1, " total", { fg: PALETTE.textSecondary, bg }, inner);
  cx = text(frame, cx, y1, "  ·  ", { fg: PALETTE.textDim, bg }, inner);
  cx = text(frame, cx, y1, String(SPANS.length), { fg: PALETTE.iceSoft, bg, bold: true }, inner);
  cx = text(frame, cx, y1, " spans", { fg: PALETTE.textSecondary, bg }, inner);

  // Row 1 right: coral warning pill
  const warnText = " ⚠ " + String(HOT_COUNT) + " N+1 DB queries (" + formatMsSpaced(HOT_TOTAL_MS) + ") ";
  const warnW = widthOf(warnText);
  const warnX = inner.x + inner.columns - warnW;
  if (warnX > cx + 2) {
    text(frame, warnX, y1, warnText, { fg: PALETTE.coral, bg: PALETTE.coralBg, bold: true }, inner);
  }

  // Row 2: trace metadata on left + crisp service color legend on right
  if (inner.rows >= 2) {
    const y2 = inner.y + 1;
    let mx = inner.x;
    mx = text(frame, mx, y2, TRACE_ID, { fg: PALETTE.cyanVivid, bg }, inner);
    mx = text(frame, mx, y2, " · ", { fg: PALETTE.textDim, bg }, inner);
    mx = text(frame, mx, y2, "us-east-1", { fg: PALETTE.textMuted, bg }, inner);
    if (hotOnly) {
      mx += 2;
      mx = text(frame, mx, y2, " HOT ONLY ", { fg: PALETTE.coral, bg: PALETTE.coralBg, bold: true }, inner);
    }

    // Build service legend right-aligned
    const legendItems: { label: string; color: Color }[] = [
      { label: "edge", color: PALETTE.cyanOcean },
      { label: "auth", color: PALETTE.iceBright },
      { label: "cart", color: PALETTE.cyanVivid },
      { label: "pricing", color: PALETTE.cyanAzure },
      { label: "stripe-api", color: PALETTE.cyanOcean },
      { label: "postgres", color: PALETTE.iceSoft },
      { label: "email-queue", color: PALETTE.iceSoft },
      { label: "hot/N+1", color: PALETTE.coral },
    ];
    let legendW = 0;
    for (let i = 0; i < legendItems.length; i++) {
      legendW += 2 + legendItems[i].label.length + (i > 0 ? 2 : 0);
    }
    let lx = inner.x + inner.columns - legendW;
    if (lx > mx + 2) {
      for (let i = 0; i < legendItems.length; i++) {
        const item = legendItems[i];
        if (i > 0) {
          lx += 2;
        }
        lx = text(frame, lx, y2, "●", { fg: item.color, bg }, inner);
        lx = text(
          frame,
          lx,
          y2,
          " " + item.label,
          { fg: item.label === "hot/N+1" ? PALETTE.coralSoft : PALETTE.textMuted, bg },
          inner,
        );
      }
    }
  }
}

function drawWaterfallPanel(
  frame: Frame,
  rect: Rect,
  visible: TraceSpan[],
  selectedIdx: number,
): void {
  if (rect.rows < 5 || rect.columns < 50) {
    return;
  }

  // Left service/operation column is 36 columns wide (clamped gracefully on narrow screens)
  const leftColW = Math.min(36, Math.max(24, rect.columns - 30));
  const sepX = rect.x + 1 + leftColW;
  const paneX = sepX + 1;
  const paneW = rect.x + rect.columns - 1 - paneX;
  const rightBorderX = rect.x + rect.columns - 1;
  const bottomY = rect.y + rect.rows - 1;

  // Timeline coordinate system:
  // 2 cols left padding inside timeline pane, 10 cols right gutter for duration labels
  const trackLeftPad = 2;
  const labelGutter = Math.min(10, Math.max(7, Math.floor(paneW * 0.12)));
  const trackX = paneX + trackLeftPad;
  const trackW = Math.max(20, paneW - trackLeftPad - labelGutter);
  const trackSpan = trackW - 1; // 0ms -> trackX, 1420ms -> trackX + trackSpan

  const tickCols: number[] = [];
  for (let i = 0; i < RULER_TICKS.length; i++) {
    tickCols.push(trackX + Math.round((RULER_TICKS[i] / TOTAL_MS) * trackSpan));
  }

  // Paint canvas & header row background
  paint(frame, rect, { bg: PALETTE.canvas, fg: PALETTE.textPrimary });
  const headerY = rect.y + 1;
  const ruleY = rect.y + 2;
  paint(frame, { x: rect.x + 1, y: headerY, columns: rect.columns - 2, rows: 1 }, { bg: PALETTE.card });

  const borderCanvas = frame.styles.style({ fg: PALETTE.border, bg: PALETTE.canvas });
  const borderHeader = frame.styles.style({ fg: PALETTE.border, bg: PALETTE.card });

  // Top border: ╭───...───┬───...───╮
  const topLeftSeg = "─".repeat(leftColW);
  const topRightSeg = "─".repeat(paneW);
  text(frame, rect.x, rect.y, "╭" + topLeftSeg + "┬" + topRightSeg + "╮", borderCanvas, rect);

  // Header row side borders & column divider
  setCell(frame.cells, rect.x, headerY, 0x2502, borderCanvas);
  setCell(frame.cells, sepX, headerY, 0x2502, borderHeader);
  setCell(frame.cells, rightBorderX, headerY, 0x2502, borderCanvas);

  // Left header title
  const leftClip: Rect = { x: rect.x + 1, y: headerY, columns: leftColW, rows: 1 };
  text(
    frame,
    rect.x + 2,
    headerY,
    "SERVICE / OPERATION",
    { fg: PALETTE.textMuted, bg: PALETTE.card, bold: true },
    leftClip,
  );
  const countBadge = String(visible.length) + " spans";
  text(
    frame,
    rect.x + 1 + leftColW - countBadge.length - 1,
    headerY,
    countBadge,
    { fg: PALETTE.textDim, bg: PALETTE.card },
    leftClip,
  );

  // Right time ruler labels aligned directly over their vertical gridlines
  const paneHeaderClip: Rect = { x: paneX, y: headerY, columns: paneW, rows: 1 };
  for (let i = 0; i < RULER_TICKS.length; i++) {
    const tickLabel = String(RULER_TICKS[i]) + "ms";
    const tx = tickCols[i];
    const isEndpoint = i === 0 || i === RULER_TICKS.length - 1;
    text(
      frame,
      tx,
      headerY,
      tickLabel,
      { fg: isEndpoint ? PALETTE.iceSoft : PALETTE.textSecondary, bg: PALETTE.card, bold: isEndpoint },
      paneHeaderClip,
    );
  }

  // Header divider row with crisp tick marks ┬ aligned to the 5 ruler gridlines
  text(frame, rect.x, ruleY, "├" + topLeftSeg + "┼" + topRightSeg + "┤", borderCanvas, rect);
  const tickStyle = frame.styles.style({ fg: "#2a4a7d", bg: PALETTE.canvas });
  for (let i = 0; i < tickCols.length; i++) {
    setCell(frame.cells, tickCols[i], ruleY, 0x252c, tickStyle); // ┬
  }

  // Visible span rows area
  const rowsStartY = rect.y + 3;
  const visibleRowCount = Math.max(1, bottomY - rowsStartY);
  scrollOffset = scrollIntoView(scrollOffset, selectedIdx, visibleRowCount, visible.length);

  for (let r = 0; r < visibleRowCount; r++) {
    const y = rowsStartY + r;
    const spanIdx = scrollOffset + r;
    const hasSpan = spanIdx < visible.length;
    const isSelected = hasSpan && spanIdx === selectedIdx;
    const rowBg = isSelected ? PALETTE.activeRow : PALETTE.canvas;

    // Fill entire row interior with rowBg
    paint(frame, { x: rect.x + 1, y, columns: rect.columns - 2, rows: 1 }, { bg: rowBg });

    // Outer borders and column splitter
    setCell(frame.cells, rect.x, y, 0x2502, borderCanvas);
    setCell(frame.cells, rightBorderX, y, 0x2502, borderCanvas);
    setCell(
      frame.cells,
      sepX,
      y,
      0x2502,
      frame.styles.style({ fg: isSelected ? "#2a4e87" : PALETTE.border, bg: rowBg }),
    );

    // Draw faint vertical gridlines at the 5 tick columns across the timeline pane
    const gridStyle = frame.styles.style({
      fg: isSelected ? PALETTE.gridlineActive : PALETTE.gridline,
      bg: rowBg,
    });
    for (let t = 0; t < tickCols.length; t++) {
      setCell(frame.cells, tickCols[t], y, 0x2502, gridStyle); // │
    }

    if (!hasSpan) {
      continue;
    }

    const span = visible[spanIdx];
    const barColor = serviceColor(span.service, span.hot);

    // -----------------------------------------------------------------------
    // Left column (36 cols): [1-col marker] [treePrefix] [service] [operation]
    // -----------------------------------------------------------------------
    const rowLeftClip: Rect = { x: rect.x + 1, y, columns: leftColW - 1, rows: 1 };
    const markerX = rect.x + 1;
    if (isSelected) {
      text(
        frame,
        markerX,
        y,
        "▸",
        { fg: span.hot ? PALETTE.coral : PALETTE.cyanVivid, bg: rowBg, bold: true },
        rowLeftClip,
      );
    } else if (span.hot) {
      text(frame, markerX, y, "●", { fg: PALETTE.coral, bg: rowBg }, rowLeftClip);
    }

    let lx = rect.x + 2;
    const prefix = hotOnly ? "" : span.treePrefix;
    if (prefix.length > 0) {
      lx = text(
        frame,
        lx,
        y,
        prefix,
        { fg: isSelected ? PALETTE.treeGuideActive : PALETTE.treeGuide, bg: rowBg },
        rowLeftClip,
      );
    }

    // Service name colored by service palette (coral bold for hot)
    lx = text(
      frame,
      lx,
      y,
      span.service,
      { fg: barColor, bg: rowBg, bold: span.hot || isSelected || span.depth === 0 },
      rowLeftClip,
    );

    // Space + operation name (truncated cleanly only if viewport is shrunk)
    const remaining = rect.x + 1 + leftColW - 1 - lx - 1;
    if (remaining > 0) {
      const opText = truncate(span.operation, remaining);
      const opFg = span.hot
        ? isSelected
          ? PALETTE.iceBright
          : PALETTE.coralSoft
        : isSelected
          ? PALETTE.iceBright
          : span.hasChildren
            ? PALETTE.textPrimary
            : PALETTE.textSecondary;
      text(
        frame,
        lx + 1,
        y,
        opText,
        { fg: opFg, bg: rowBg, bold: isSelected || (span.hot && false) },
        rowLeftClip,
      );
    }

    // -----------------------------------------------------------------------
    // Right timeline pane: proportional horizontal duration bar + label
    // -----------------------------------------------------------------------
    const paneRowClip: Rect = { x: paneX, y, columns: paneW, rows: 1 };
    const totalHalfUnits = trackSpan * 2;
    const startHalf = Math.max(
      0,
      Math.min(totalHalfUnits - 1, Math.round((span.startMs / TOTAL_MS) * totalHalfUnits)),
    );
    let endHalf = Math.max(
      startHalf + 1,
      Math.min(totalHalfUnits, Math.round(((span.startMs + span.durationMs) / TOTAL_MS) * totalHalfUnits)),
    );
    // For full-trace root span, align cleanly to the 1420ms tick column
    if (span.startMs + span.durationMs >= TOTAL_MS) {
      endHalf = totalHalfUnits + 1;
    }

    const barStyle = frame.styles.style({ fg: barColor, bg: rowBg });
    let barEndCol = trackX;

    if (span.hasChildren) {
      // Parent/container span envelope: sleek heavy Gantt bracket ┏━━━┓ pointing down to children
      const startCol = trackX + Math.floor(startHalf / 2);
      const endCol = Math.min(
        trackX + trackSpan,
        Math.max(startCol, trackX + Math.floor((endHalf - 1) / 2)),
      );
      if (endCol === startCol) {
        setCell(frame.cells, startCol, y, 0x2501, barStyle); // ━
      } else {
        setCell(frame.cells, startCol, y, 0x250f, barStyle); // ┏
        for (let c = startCol + 1; c < endCol; c++) {
          setCell(frame.cells, c, y, 0x2501, barStyle); // ━
        }
        setCell(frame.cells, endCol, y, 0x2513, barStyle); // ┓
      }
      barEndCol = endCol + 1;
    } else {
      // Leaf work span: smooth sub-cell solid/half-block bar (▐, █, ▌)
      const firstCell = Math.floor(startHalf / 2);
      const lastCell = Math.floor((endHalf - 1) / 2);
      for (let cell = firstCell; cell <= lastCell; cell++) {
        const leftCovered = startHalf <= cell * 2;
        const rightCovered = endHalf >= cell * 2 + 2;
        let cp = 0x2588; // █
        if (leftCovered && rightCovered) {
          cp = 0x2588; // █ full block
        } else if (leftCovered) {
          cp = 0x258c; // ▌ left half block
        } else if (rightCovered) {
          cp = 0x2590; // ▐ right half block
        } else {
          cp = 0x258c; // ▌ fallback for tiny span
        }
        setCell(frame.cells, trackX + cell, y, cp, barStyle);
      }
      barEndCol = trackX + lastCell + 1;
    }

    // Duration label cleanly next to each bar (+ crisp N+1 badge for hot coral spans)
    const durStr = formatMs(span.durationMs);
    const labelX = barEndCol + 1;
    const durFg = span.hot
      ? PALETTE.coral
      : isSelected
        ? PALETTE.iceBright
        : span.hasChildren
          ? PALETTE.textSecondary
          : PALETTE.iceSoft;
    const afterDur = text(
      frame,
      labelX,
      y,
      durStr,
      { fg: durFg, bg: rowBg, bold: span.hot || isSelected },
      paneRowClip,
    );

    if (span.hot && span.hotBadge.length > 0 && afterDur + 6 < paneX + paneW) {
      text(
        frame,
        afterDur + 1,
        y,
        " " + span.hotBadge + " ",
        {
          fg: PALETTE.coral,
          bg: isSelected ? PALETTE.coralActiveBg : PALETTE.coralBg,
          bold: true,
        },
        paneRowClip,
      );
    }
  }

  // Bottom border: ╰───...───┴───...───╯
  text(frame, rect.x, bottomY, "╰" + topLeftSeg + "┴" + topRightSeg + "╯", borderCanvas, rect);
}

function drawInspectorCard(frame: Frame, rect: Rect, span: TraceSpan): void {
  drawRoundedCard(frame, rect, PALETTE.card, PALETTE.border);
  if (rect.rows < 5 || rect.columns < 40) {
    return;
  }

  const bg = PALETTE.card;
  const topY = rect.y;
  const innerX = rect.x + 2;
  const innerW = rect.columns - 4;
  const innerRight = innerX + innerW;
  const topClip: Rect = { x: rect.x + 1, y: topY, columns: rect.columns - 2, rows: 1 };

  // Embedded title in top border
  let tx = rect.x + 2;
  tx = text(frame, tx, topY, " SPAN INSPECTOR ", { fg: PALETTE.cyanVivid, bg, bold: true }, topClip);
  tx = text(
    frame,
    tx,
    topY,
    "· span " + String(span.index) + "/" + String(SPANS.length) + " ",
    { fg: PALETTE.textMuted, bg },
    topClip,
  );

  // Embedded status badge in top-right border
  const statusTag = span.hot
    ? " ⚠ HOT BOTTLENECK · N+1 (" + span.nPlusOneRank + ") "
    : " ● HEALTHY SPAN ";
  const statusTagW = widthOf(statusTag);
  const statusTagX = rect.x + rect.columns - 2 - statusTagW;
  if (statusTagX > tx + 2) {
    text(
      frame,
      statusTagX,
      topY,
      statusTag,
      { fg: span.hot ? PALETTE.coral : PALETTE.cyanVivid, bg, bold: span.hot },
      topClip,
    );
  }

  // Interior row 1: Service badge + operation name + parent breadcrumb | right-aligned offset & duration
  const row1Y = rect.y + 1;
  const row1Clip: Rect = { x: innerX, y: row1Y, columns: innerW, rows: 1 };
  let r1x = innerX;

  const badgeText = " " + span.service + " ";
  const badgeStyle: StyleInput = span.hot
    ? { fg: PALETTE.canvas, bg: PALETTE.coral, bold: true }
    : { fg: serviceColor(span.service, false), bg: serviceBadgeBg(span.service, false), bold: true };
  r1x = text(frame, r1x, row1Y, badgeText, badgeStyle, row1Clip);
  r1x += 1;
  r1x = text(frame, r1x, row1Y, span.operation, { fg: PALETTE.iceBright, bg, bold: true }, row1Clip);
  r1x = text(frame, r1x, row1Y, "  ← " + span.parentOp, { fg: PALETTE.textMuted, bg }, row1Clip);

  // Right-aligned offset & duration summary
  const pctStr = formatPct(span.durationMs, TOTAL_MS);
  const offsetVal = "+" + formatMsSpaced(span.startMs);
  const durVal = formatMsSpaced(span.durationMs);
  const timingTotalW =
    "offset ".length +
    offsetVal.length +
    "  ·  duration ".length +
    durVal.length +
    "  ·  ".length +
    pctStr.length +
    " of trace".length;
  let rx = innerRight - timingTotalW;
  if (rx > r1x + 2) {
    rx = text(frame, rx, row1Y, "offset ", { fg: PALETTE.textMuted, bg }, row1Clip);
    rx = text(frame, rx, row1Y, offsetVal, { fg: PALETTE.iceSoft, bg, bold: true }, row1Clip);
    rx = text(frame, rx, row1Y, "  ·  ", { fg: PALETTE.textDim, bg }, row1Clip);
    rx = text(frame, rx, row1Y, "duration ", { fg: PALETTE.textMuted, bg }, row1Clip);
    rx = text(
      frame,
      rx,
      row1Y,
      durVal,
      { fg: span.hot ? PALETTE.coral : PALETTE.iceBright, bg, bold: true },
      row1Clip,
    );
    rx = text(frame, rx, row1Y, "  ·  ", { fg: PALETTE.textDim, bg }, row1Clip);
    text(
      frame,
      rx,
      row1Y,
      pctStr + " of trace",
      { fg: span.hot ? PALETTE.coralSoft : PALETTE.textSecondary, bg },
      row1Clip,
    );
  }

  // Interior row 2: subtle horizontal hairline divider
  const row2Y = rect.y + 2;
  if (row2Y < rect.y + rect.rows - 1) {
    text(
      frame,
      innerX,
      row2Y,
      "─".repeat(innerW),
      { fg: PALETTE.innerRule, bg },
      { x: innerX, y: row2Y, columns: innerW, rows: 1 },
    );
  }

  // Interior row 3: Key-value tags chips (aligned to content rail at innerX + 7)
  const contentX = innerX + 7;
  const row3Y = rect.y + 3;
  if (row3Y < rect.y + rect.rows - 1) {
    const row3Clip: Rect = { x: innerX, y: row3Y, columns: innerW, rows: 1 };
    text(frame, innerX, row3Y, " TAGS", { fg: PALETTE.textMuted, bg, bold: true }, row3Clip);
    let kx = contentX - 1;
    for (let i = 0; i < span.tags.length; i++) {
      const tag = span.tags[i];
      const chipW = tag.key.length + 1 + tag.value.length + 2;
      if (kx + chipW > innerRight) {
        break;
      }
      const cBg = tag.hot ? PALETTE.coralBg : PALETTE.chipBg;
      kx = text(frame, kx, row3Y, " " + tag.key, { fg: PALETTE.textSecondary, bg: cBg }, row3Clip);
      kx = text(frame, kx, row3Y, "=", { fg: PALETTE.textDim, bg: cBg }, row3Clip);
      kx = text(
        frame,
        kx,
        row3Y,
        tag.value + " ",
        { fg: tag.hot ? PALETTE.coral : PALETTE.iceBright, bg: cBg, bold: tag.hot === true },
        row3Clip,
      );
      kx += 1;
    }
  }

  // Interior row 4: Recessed code well with syntax-highlighted SQL / RPC / HTTP preview
  const row4Y = rect.y + 4;
  if (row4Y < rect.y + rect.rows - 1) {
    const wellRect: Rect = { x: innerX, y: row4Y, columns: innerW, rows: 1 };
    paint(frame, wellRect, { bg: PALETTE.codeWell });
    const kindBadge =
      span.previewKind === "SQL"
        ? " SQL "
        : span.previewKind === "RPC"
          ? " RPC "
          : " " + span.previewKind + " ";
    text(
      frame,
      innerX,
      row4Y,
      kindBadge,
      { fg: PALETTE.cyanVivid, bg: PALETTE.sqlBadgeBg, bold: true },
      wellRect,
    );
    const sx = Math.max(contentX, innerX + kindBadge.length + 1);

    const noteW = span.previewNote.length;
    const noteX = innerRight - noteW - 1;
    const codeMaxRight = noteX > sx + 20 ? noteX - 2 : innerRight - 1;
    drawHighlightedPreview(frame, sx, row4Y, codeMaxRight, span.previewKind, span.previewCode, PALETTE.codeWell);

    if (noteX > sx + 20) {
      text(
        frame,
        noteX,
        row4Y,
        span.previewNote,
        { fg: span.hot ? PALETTE.coralSoft : PALETTE.textMuted, bg: PALETTE.codeWell },
        wellRect,
      );
    }
  }

  // Interior row 5: Diagnostic insight / self-time breakdown (aligned to content rail)
  const row5Y = rect.y + 5;
  if (row5Y < rect.y + rect.rows - 1) {
    const row5Clip: Rect = { x: innerX, y: row5Y, columns: innerW, rows: 1 };
    if (span.hot) {
      text(
        frame,
        innerX,
        row5Y,
        " N+1 ",
        { fg: PALETTE.coral, bg: PALETTE.coralBg, bold: true },
        row5Clip,
      );
      let dx = text(frame, contentX, row5Y, "⚠ ", { fg: PALETTE.coral, bg, bold: true }, row5Clip);
      const splitAt = span.diagnostic.indexOf("WHERE ");
      if (splitAt > 0) {
        dx = text(frame, dx, row5Y, span.diagnostic.slice(0, splitAt), { fg: PALETTE.textSecondary, bg }, row5Clip);
        text(frame, dx, row5Y, span.diagnostic.slice(splitAt), { fg: PALETTE.cyanVivid, bg, bold: true }, row5Clip);
      } else {
        text(frame, dx, row5Y, span.diagnostic, { fg: PALETTE.textSecondary, bg }, row5Clip);
      }
    } else {
      text(
        frame,
        innerX,
        row5Y,
        "  ●  ",
        { fg: PALETTE.cyanVivid, bg },
        row5Clip,
      );
      const endMs = span.startMs + span.durationMs;
      let dx = text(frame, contentX, row5Y, "Window ", { fg: PALETTE.textMuted, bg }, row5Clip);
      dx = text(
        frame,
        dx,
        row5Y,
        formatMsSpaced(span.startMs) + " → " + formatMsSpaced(endMs),
        { fg: PALETTE.iceSoft, bg },
        row5Clip,
      );
      dx = text(frame, dx, row5Y, "  ·  Self ", { fg: PALETTE.textMuted, bg }, row5Clip);
      dx = text(frame, dx, row5Y, formatMsSpaced(span.selfMs), { fg: PALETTE.iceBright, bg }, row5Clip);
      dx = text(frame, dx, row5Y, "  ·  ", { fg: PALETTE.textDim, bg }, row5Clip);
      text(frame, dx, row5Y, span.diagnostic, { fg: PALETTE.textSecondary, bg }, row5Clip);
    }
  }
}

function drawShortcutBar(
  frame: Frame,
  rect: Rect,
  visibleCount: number,
  selectedPos: number,
): void {
  paint(frame, rect, { bg: PALETTE.canvas });
  const y = rect.y;
  const bg = PALETTE.canvas;
  const inner: Rect = { x: rect.x + 1, y, columns: Math.max(0, rect.columns - 2), rows: 1 };

  const items: readonly [string, string][] = [
    ["↑/↓", "select span"],
    ["h", "jump to slowest"],
    ["f", "toggle hot only"],
    ["q", "quit"],
  ];

  let cx = inner.x;
  for (let i = 0; i < items.length; i++) {
    if (i > 0) {
      cx = text(frame, cx, y, " · ", { fg: PALETTE.textDim, bg }, inner);
    }
    cx = text(frame, cx, y, items[i][0], { fg: PALETTE.iceSoft, bg, bold: true }, inner);
    cx = text(frame, cx, y, " " + items[i][1], { fg: PALETTE.textMuted, bg }, inner);
  }

  // Right-aligned status summary
  const statusText = hotOnly
    ? "FILTER: HOT ONLY (" + String(visibleCount) + "/" + String(SPANS.length) + ")"
    : "span " + String(selectedPos + 1) + "/" + String(visibleCount) + " · all spans";
  const statusX = inner.x + inner.columns - statusText.length;
  if (statusX > cx + 2) {
    text(
      frame,
      statusX,
      y,
      statusText,
      { fg: hotOnly ? PALETTE.coral : PALETTE.textDim, bg, bold: hotOnly },
      inner,
    );
  }
}

// ---------------------------------------------------------------------------
// Main App Loop
// ---------------------------------------------------------------------------
const app = runApp({
  colors: "truecolor",
  view(frame: Frame): void {
    // Fill entire canvas with deep midnight navy #071124 first
    paint(frame, frame.rect, { bg: PALETTE.canvas, fg: PALETTE.textPrimary });

    const totalRows = frame.rect.rows;
    const totalCols = frame.rect.columns;

    const topHeight = totalRows >= 28 ? 4 : 3;
    const inspectorHeight = 7;
    const footerHeight = 1;
    const gapTop = totalRows >= 34 ? 1 : 0;
    const gapBottom = totalRows >= 34 ? 1 : 0;
    const waterfallHeight = Math.max(
      5,
      totalRows - topHeight - gapTop - gapBottom - inspectorHeight - footerHeight,
    );

    const topRect: Rect = { x: 0, y: 0, columns: totalCols, rows: topHeight };
    const waterfallRect: Rect = {
      x: 0,
      y: topHeight + gapTop,
      columns: totalCols,
      rows: waterfallHeight,
    };
    const inspectorRect: Rect = {
      x: 0,
      y: waterfallRect.y + waterfallHeight + gapBottom,
      columns: totalCols,
      rows: Math.min(inspectorHeight, Math.max(0, totalRows - (waterfallRect.y + waterfallHeight + gapBottom) - footerHeight)),
    };
    const footerRect: Rect = {
      x: 0,
      y: totalRows - 1,
      columns: totalCols,
      rows: 1,
    };

    const visible = getVisibleSpans();
    const selectedIdx = getSelectedIndex(visible);
    const activeSpan = visible[selectedIdx] ?? SPANS[0];

    drawTopSummaryCard(frame, topRect);
    drawWaterfallPanel(frame, waterfallRect, visible, selectedIdx);
    drawInspectorCard(frame, inspectorRect, activeSpan);
    drawShortcutBar(frame, footerRect, visible.length, selectedIdx);
  },
  keys(key: Key): boolean {
    if (
      key.name === "escape" ||
      (key.name === "char" && (key.text === "q" || key.text === "Q")) ||
      (key.ctrl && key.base === "c")
    ) {
      app.exit(0);
      return true;
    }

    const visible = getVisibleSpans();
    if (visible.length === 0) {
      return false;
    }
    const idx = getSelectedIndex(visible);

    if (key.name === "up" || (key.name === "char" && key.text === "k")) {
      const next = Math.max(0, idx - 1);
      selectedId = visible[next].id;
      return true;
    }
    if (key.name === "down" || (key.name === "char" && key.text === "j")) {
      const next = Math.min(visible.length - 1, idx + 1);
      selectedId = visible[next].id;
      return true;
    }
    if (key.name === "home" || (key.name === "char" && key.text === "g")) {
      selectedId = visible[0].id;
      return true;
    }
    if (key.name === "end" || (key.name === "char" && key.text === "G")) {
      selectedId = visible[visible.length - 1].id;
      return true;
    }
    if (key.name === "pageup") {
      const next = Math.max(0, idx - 6);
      selectedId = visible[next].id;
      return true;
    }
    if (key.name === "pagedown") {
      const next = Math.min(visible.length - 1, idx + 6);
      selectedId = visible[next].id;
      return true;
    }
    if (key.name === "char" && (key.text === "h" || key.text === "H")) {
      jumpToSlowest();
      return true;
    }
    if (key.name === "char" && (key.text === "f" || key.text === "F")) {
      hotOnly = !hotOnly;
      const nextVisible = getVisibleSpans();
      if (!nextVisible.some((s) => s.id === selectedId) && nextVisible.length > 0) {
        // Default to slowest visible hot span when filtering
        let slowest = nextVisible[0];
        for (let i = 1; i < nextVisible.length; i++) {
          if (nextVisible[i].durationMs > slowest.durationMs) {
            slowest = nextVisible[i];
          }
        }
        selectedId = slowest.id;
      }
      scrollOffset = 0;
      return true;
    }

    return false;
  },
});
