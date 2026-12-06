import {
  center,
  defaultTheme,
  Dialog,
  drawBox,
  drawMatches,
  findMatch,
  Input,
  Listbox,
  matchesShortcut,
  paint,
  runApp,
  Table,
  text,
  truncate,
  widthOf,
  type Frame,
  type Key,
  type ListboxItem,
  type Rect,
  type StyleInput,
  type TableColumn,
  type TableRow,
  type Theme,
} from "tui";

// ---------------------------------------------------------------------------
// Palette — Catppuccin Mocha-inspired warm dark
// ---------------------------------------------------------------------------

const C = {
  base: "#11111b",
  panel: "#181825",
  panelAlt: "#1c1c2b",
  elevated: "#232334",
  elevatedHover: "#2e2f46",
  inputBg: "#171724",
  border: "#313244",
  borderFocus: "#585b70",
  text: "#cdd6f4",
  subtext: "#a6adc8",
  muted: "#9399b2",
  subtle: "#6c7086",
  gutter: "#585b70",
  lavender: "#b4befe",
  mint: "#a6e3a1",
  peach: "#fab387",
  sky: "#89dceb",
  yellow: "#f9e2af",
  pillMintBg: "#1c2b26",
  pillSkyBg: "#1b2634",
  pillYellowBg: "#2c261f",
  pillAccentBg: "#272740",
  shadowBg: "#08080f",
  shadowFg: "#242536",
  scrimTarget: 0x090910,
} as const;

const THEME: Theme = {
  ...defaultTheme,
  primary: { fg: C.lavender, bg: C.elevated, bold: true },
  success: { fg: C.mint, bg: C.panel },
  destructive: { fg: C.peach, bg: C.panel },
  muted: { fg: C.muted, bg: C.panel },
  highlight: { fg: C.text, bg: C.elevatedHover, bold: true },
  selected: { fg: C.lavender, bg: C.elevated, bold: true },
  code: { fg: C.text, bg: C.panel },
  link: { fg: C.sky, bg: C.panel },
  // Dialog.Content uses theme.border and theme.heading for its floating modal chrome
  heading: { fg: C.text, bg: C.elevated, bold: true },
  border: { fg: C.lavender, bg: C.elevated },
  match: { fg: C.yellow, bg: C.elevated, bold: true },
};

// ---------------------------------------------------------------------------
// Data Model — Databases, Tables, Queries, Results, Actions
// ---------------------------------------------------------------------------

interface SchemaColumn {
  name: string;
  type: string;
  tag?: string;
}

interface QueryResult {
  columns: readonly TableColumn[];
  rows: readonly TableRow[];
  totals?: readonly string[];
  rowCountLabel: string;
  elapsedMs: string;
  sizeLabel: string;
  planSummary: string;
  colKinds: readonly ("text" | "int" | "money" | "sky" | "rate" | "status")[];
}

interface TableSpec {
  name: string;
  rowsLabel: string;
  queryTitle: string;
  tableSize: string;
  indexSize: string;
  cacheHit: string;
  sql: readonly string[];
  compactSql: readonly string[];
  schema: readonly SchemaColumn[];
  indexes: readonly string[];
  result: QueryResult;
}

interface DatabaseSpec {
  name: string;
  tables: readonly TableSpec[];
}

interface PaletteAction {
  id: string;
  icon: string;
  label: string;
  category: string;
  shortcut: string;
}

const PALETTE_ACTIONS: readonly PaletteAction[] = [
  { id: "explain", icon: "◆", label: "Explain Analyze Query", category: "plan", shortcut: "⌘E" },
  { id: "csv", icon: "↓", label: "Export Results as CSV", category: "export", shortcut: "⇧⌘C" },
  { id: "format", icon: "≡", label: "Format SQL", category: "editor", shortcut: "⌥⇧F" },
  { id: "indexes", icon: "◇", label: "Inspect Table Indexes", category: "schema", shortcut: "⌘I" },
  { id: "markdown", icon: "▤", label: "Copy as Markdown Table", category: "copy", shortcut: "⌘M" },
  { id: "switch_db", icon: "⇄", label: "Switch Database", category: "conn", shortcut: "⌘D" },
];

const DATABASES: readonly DatabaseSpec[] = [
  {
    name: "flavio_shop",
    tables: [
      {
        name: "orders",
        rowsLabel: "14.2k",
        queryTitle: "revenue_by_app.sql",
        tableSize: "14.2 MB",
        indexSize: "4.2 MB",
        cacheHit: "99.4%",
        sql: [
          "SELECT p.name AS app, COUNT(o.id) AS orders,",
          "       SUM(o.amount_cents) / 100.0 AS revenue,",
          "       ROUND(AVG(o.amount_cents) / 100.0, 2) AS avg_ticket,",
          "       ROUND(100.0 * COUNT(r.id) / COUNT(o.id), 1) AS refund_rate",
          "FROM orders o",
          "JOIN products p ON p.id = o.product_id",
          "LEFT JOIN refunds r ON r.order_id = o.id",
          "WHERE o.status = 'paid' AND o.created_at >= NOW() - INTERVAL '30 days'",
          "GROUP BY p.name",
          "ORDER BY revenue DESC LIMIT 10;",
        ],
        compactSql: [
          "SELECT p.name AS app, COUNT(o.id) AS orders, SUM(o.amount_cents) / 100.0 AS revenue,",
          "       ROUND(AVG(o.amount_cents) / 100.0, 2) AS avg_ticket,",
          "       ROUND(100.0 * COUNT(r.id) / COUNT(o.id), 1) AS refund_rate",
          "FROM orders o JOIN products p ON p.id = o.product_id",
          "LEFT JOIN refunds r ON r.order_id = o.id",
          "WHERE o.status = 'paid' AND o.created_at >= NOW() - INTERVAL '30 days'",
          "GROUP BY p.name ORDER BY revenue DESC LIMIT 10;",
        ],
        schema: [
          { name: "id", type: "uuid", tag: "PK" },
          { name: "product_id", type: "text", tag: "FK" },
          { name: "customer_id", type: "uuid", tag: "FK" },
          { name: "amount_cents", type: "int4" },
          { name: "currency", type: "text" },
          { name: "status", type: "text" },
          { name: "created_at", type: "timestamptz" },
        ],
        indexes: ["orders_pkey", "idx_orders_created_at", "idx_orders_product_id"],
        result: {
          columns: [
            { label: "App" },
            { label: "Orders", width: 10, align: "right" },
            { label: "Revenue", width: 14, align: "right" },
            { label: "Avg Ticket", width: 13, align: "right" },
            { label: "Refund Rate", width: 13, align: "right" },
          ],
          rows: [
            { value: "shipyard", cells: ["Shipyard", "412", "$11,948.00", "$29.00", "0.7%"] },
            { value: "noterepo", cells: ["Note Repo", "348", "$8,352.00", "$24.00", "1.1%"] },
            { value: "skillscout", cells: ["SkillScout", "295", "$7,080.00", "$24.00", "0.9%"] },
            { value: "soundscape", cells: ["Soundscape", "244", "$5,856.00", "$24.00", "1.6%"] },
            { value: "footage", cells: ["Footage Ferry", "186", "$5,394.00", "$29.00", "2.1%"] },
            { value: "tranquillity", cells: ["Tranquillity Maker", "137", "$3,288.00", "$24.00", "1.5%"] },
          ],
          totals: ["Total · 6 apps", "1,622", "$41,918.00", "$25.84", "1.2%"],
          rowCountLabel: "6 rows",
          elapsedMs: "2.4 ms",
          sizeLabel: "1.2 KB",
          planSummary: "HashAggregate · Index Scan",
          colKinds: ["text", "int", "money", "sky", "rate"],
        },
      },
      {
        name: "customers",
        rowsLabel: "8.4k",
        queryTitle: "top_customers.sql",
        tableSize: "6.8 MB",
        indexSize: "2.4 MB",
        cacheHit: "99.7%",
        sql: [
          "SELECT c.email,",
          "       c.country_code AS country,",
          "       COUNT(o.id) AS orders,",
          "       SUM(o.amount_cents) / 100.0 AS lifetime_value,",
          "       MAX(o.created_at)::date AS last_order",
          "FROM customers c",
          "JOIN orders o ON o.customer_id = c.id",
          "WHERE o.status = 'paid'",
          "GROUP BY c.id",
          "ORDER BY lifetime_value DESC LIMIT 6;",
        ],
        compactSql: [
          "SELECT c.email, c.country_code AS country, COUNT(o.id) AS orders,",
          "       SUM(o.amount_cents) / 100.0 AS lifetime_value, MAX(o.created_at)::date AS last_order",
          "FROM customers c JOIN orders o ON o.customer_id = c.id",
          "WHERE o.status = 'paid' GROUP BY c.id ORDER BY lifetime_value DESC LIMIT 6;",
        ],
        schema: [
          { name: "id", type: "uuid", tag: "PK" },
          { name: "email", type: "citext", tag: "UQ" },
          { name: "country_code", type: "char(2)" },
          { name: "creem_id", type: "text" },
          { name: "created_at", type: "timestamptz" },
        ],
        indexes: ["customers_pkey", "customers_email_key", "idx_customers_country"],
        result: {
          columns: [
            { label: "Customer" },
            { label: "Country", width: 9, align: "right" },
            { label: "Orders", width: 9, align: "right" },
            { label: "LTV", width: 13, align: "right" },
            { label: "Last Order", width: 13, align: "right" },
          ],
          rows: [
            { value: "c1", cells: ["m.bergstrom@nordic.dev", "SE", "9", "$237.00", "2026-12-05"] },
            { value: "c2", cells: ["elena.rossi@studio.it", "IT", "8", "$212.00", "2026-12-04"] },
            { value: "c3", cells: ["david.chen@craftlabs.io", "US", "7", "$188.00", "2026-12-06"] },
            { value: "c4", cells: ["tomasz@koda.pl", "PL", "7", "$183.00", "2026-12-02"] },
            { value: "c5", cells: ["claire.moreau@atelier.fr", "FR", "6", "$159.00", "2026-12-01"] },
            { value: "c6", cells: ["kenji@tokyo-apps.jp", "JP", "6", "$154.00", "2026-11-29"] },
          ],
          totals: ["Top 6 · 8,412 total", "6 ctry", "43", "$1,133.00", "2026-12-06"],
          rowCountLabel: "6 rows",
          elapsedMs: "1.9 ms",
          sizeLabel: "1.1 KB",
          planSummary: "Limit · Index Scan",
          colKinds: ["text", "sky", "int", "money", "text"],
        },
      },
      {
        name: "subscriptions",
        rowsLabel: "3.1k",
        queryTitle: "active_subscriptions.sql",
        tableSize: "2.9 MB",
        indexSize: "1.1 MB",
        cacheHit: "99.9%",
        sql: [
          "SELECT plan_name AS plan,",
          "       billing_cycle AS cycle,",
          "       COUNT(*) FILTER (WHERE status = 'active') AS active,",
          "       SUM(mrr_cents) / 100.0 AS mrr,",
          "       ROUND(100.0 * AVG(CASE WHEN cancel_at IS NOT NULL THEN 1 ELSE 0 END), 1) AS churn",
          "FROM subscriptions",
          "WHERE created_at >= NOW() - INTERVAL '90 days'",
          "GROUP BY plan_name, billing_cycle",
          "ORDER BY mrr DESC",
          "LIMIT 6;",
        ],
        compactSql: [
          "SELECT plan_name AS plan, billing_cycle AS cycle, COUNT(*) AS active, SUM(mrr_cents) / 100.0 AS mrr",
          "FROM subscriptions WHERE created_at >= NOW() - INTERVAL '90 days'",
          "GROUP BY plan_name, billing_cycle ORDER BY mrr DESC LIMIT 6;",
        ],
        schema: [
          { name: "id", type: "uuid", tag: "PK" },
          { name: "customer_id", type: "uuid", tag: "FK" },
          { name: "plan_name", type: "text" },
          { name: "billing_cycle", type: "text" },
          { name: "mrr_cents", type: "int4" },
          { name: "status", type: "text" },
        ],
        indexes: ["subscriptions_pkey", "idx_subs_status", "idx_subs_customer"],
        result: {
          columns: [
            { label: "Plan" },
            { label: "Cycle", width: 10, align: "right" },
            { label: "Active", width: 10, align: "right" },
            { label: "MRR", width: 13, align: "right" },
            { label: "Churn", width: 10, align: "right" },
          ],
          rows: [
            { value: "s1", cells: ["All-Access Apps Pass", "annual", "1,140", "$9,500.00", "1.1%"] },
            { value: "s2", cells: ["Bootcamp Membership", "annual", "812", "$8,120.00", "0.8%"] },
            { value: "s3", cells: ["All-Access Apps Pass", "monthly", "624", "$5,616.00", "2.4%"] },
            { value: "s4", cells: ["AI Workshop Pro", "annual", "310", "$3,720.00", "0.9%"] },
            { value: "s5", cells: ["Team Seat Bundle (5x)", "annual", "148", "$2,960.00", "0.5%"] },
            { value: "s6", cells: ["Student Pass", "annual", "94", "$470.00", "1.4%"] },
          ],
          totals: ["Total · 6 plans", "—", "3,128", "$30,386.00", "1.3%"],
          rowCountLabel: "6 rows",
          elapsedMs: "1.6 ms",
          sizeLabel: "0.9 KB",
          planSummary: "HashAggregate · Seq Scan",
          colKinds: ["text", "sky", "int", "money", "rate"],
        },
      },
      {
        name: "licenses",
        rowsLabel: "11.8k",
        queryTitle: "license_activations.sql",
        tableSize: "8.4 MB",
        indexSize: "3.1 MB",
        cacheHit: "99.6%",
        sql: [
          "SELECT p.name AS app,",
          "       COUNT(l.id) AS issued,",
          "       SUM(l.activations) AS devices,",
          "       ROUND(AVG(l.activations), 2) AS per_key,",
          "       COUNT(*) FILTER (WHERE l.revoked_at IS NOT NULL) AS revoked",
          "FROM licenses l",
          "JOIN products p ON p.id = l.product_id",
          "GROUP BY p.name",
          "ORDER BY issued DESC",
          "LIMIT 6;",
        ],
        compactSql: [
          "SELECT p.name AS app, COUNT(l.id) AS issued, SUM(l.activations) AS devices",
          "FROM licenses l JOIN products p ON p.id = l.product_id",
          "GROUP BY p.name ORDER BY issued DESC LIMIT 6;",
        ],
        schema: [
          { name: "id", type: "uuid", tag: "PK" },
          { name: "product_id", type: "text", tag: "FK" },
          { name: "key_hash", type: "text", tag: "UQ" },
          { name: "activations", type: "int2" },
          { name: "revoked_at", type: "timestamptz" },
        ],
        indexes: ["licenses_pkey", "licenses_key_hash_key", "idx_licenses_product"],
        result: {
          columns: [
            { label: "App" },
            { label: "Issued", width: 10, align: "right" },
            { label: "Devices", width: 11, align: "right" },
            { label: "Per Key", width: 11, align: "right" },
            { label: "Revoked", width: 10, align: "right" },
          ],
          rows: [
            { value: "l1", cells: ["Shipyard", "2,840", "4,544", "1.60", "14"] },
            { value: "l2", cells: ["Note Repo", "2,415", "3,622", "1.50", "19"] },
            { value: "l3", cells: ["SkillScout", "2,108", "2,951", "1.40", "11"] },
            { value: "l4", cells: ["Soundscape", "1,890", "2,835", "1.50", "16"] },
            { value: "l5", cells: ["Footage Ferry", "1,412", "1,976", "1.40", "18"] },
            { value: "l6", cells: ["Tranquillity Maker", "1,148", "1,607", "1.40", "9"] },
          ],
          totals: ["Total · 6 apps", "11,813", "17,535", "1.48", "87"],
          rowCountLabel: "6 rows",
          elapsedMs: "2.1 ms",
          sizeLabel: "1.0 KB",
          planSummary: "Hash Join · Index Only Scan",
          colKinds: ["text", "int", "sky", "money", "int"],
        },
      },
      {
        name: "invoices",
        rowsLabel: "14.2k",
        queryTitle: "recent_invoices.sql",
        tableSize: "11.6 MB",
        indexSize: "3.8 MB",
        cacheHit: "99.2%",
        sql: [
          "SELECT i.invoice_number AS invoice,",
          "       c.country_code AS vat_zone,",
          "       i.subtotal_cents / 100.0 AS subtotal,",
          "       i.tax_cents / 100.0 AS tax,",
          "       i.status",
          "FROM invoices i",
          "JOIN customers c ON c.id = i.customer_id",
          "WHERE i.issued_at >= NOW() - INTERVAL '7 days'",
          "ORDER BY i.issued_at DESC",
          "LIMIT 6;",
        ],
        compactSql: [
          "SELECT i.invoice_number AS invoice, c.country_code AS vat_zone, i.subtotal_cents / 100.0 AS subtotal",
          "FROM invoices i JOIN customers c ON c.id = i.customer_id",
          "WHERE i.issued_at >= NOW() - INTERVAL '7 days' ORDER BY i.issued_at DESC LIMIT 6;",
        ],
        schema: [
          { name: "id", type: "uuid", tag: "PK" },
          { name: "invoice_number", type: "text", tag: "UQ" },
          { name: "customer_id", type: "uuid", tag: "FK" },
          { name: "subtotal_cents", type: "int4" },
          { name: "tax_cents", type: "int4" },
          { name: "status", type: "text" },
        ],
        indexes: ["invoices_pkey", "invoices_number_key", "idx_invoices_issued"],
        result: {
          columns: [
            { label: "Invoice" },
            { label: "VAT", width: 8, align: "right" },
            { label: "Subtotal", width: 12, align: "right" },
            { label: "Tax", width: 10, align: "right" },
            { label: "Status", width: 11, align: "right" },
          ],
          rows: [
            { value: "i1", cells: ["INV-2026-14209", "DE", "$29.00", "$5.51", "paid"] },
            { value: "i2", cells: ["INV-2026-14208", "US", "$24.00", "$0.00", "paid"] },
            { value: "i3", cells: ["INV-2026-14207", "IT", "$29.00", "$6.38", "paid"] },
            { value: "i4", cells: ["INV-2026-14206", "GB", "$24.00", "$4.80", "paid"] },
            { value: "i5", cells: ["INV-2026-14205", "NL", "$29.00", "$6.09", "paid"] },
            { value: "i6", cells: ["INV-2026-14204", "CA", "$24.00", "$1.20", "refunded"] },
          ],
          totals: ["6 latest · 7d window", "—", "$159.00", "$23.98", "83% paid"],
          rowCountLabel: "6 rows",
          elapsedMs: "1.4 ms",
          sizeLabel: "0.8 KB",
          planSummary: "Limit · Index Scan Backward",
          colKinds: ["text", "sky", "money", "int", "status"],
        },
      },
      {
        name: "webhook_events",
        rowsLabel: "92.6k",
        queryTitle: "webhook_delivery.sql",
        tableSize: "64.8 MB",
        indexSize: "19.2 MB",
        cacheHit: "97.8%",
        sql: [
          "SELECT event_type,",
          "       COUNT(*) AS total,",
          "       ROUND(AVG(latency_ms), 1) AS avg_ms,",
          "       PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95_ms,",
          "       COUNT(*) FILTER (WHERE http_status >= 500) AS failed",
          "FROM webhook_events",
          "WHERE received_at >= NOW() - INTERVAL '24 hours'",
          "GROUP BY event_type",
          "ORDER BY total DESC",
          "LIMIT 6;",
        ],
        compactSql: [
          "SELECT event_type, COUNT(*) AS total, ROUND(AVG(latency_ms), 1) AS avg_ms",
          "FROM webhook_events WHERE received_at >= NOW() - INTERVAL '24 hours'",
          "GROUP BY event_type ORDER BY total DESC LIMIT 6;",
        ],
        schema: [
          { name: "id", type: "bigserial", tag: "PK" },
          { name: "event_type", type: "text" },
          { name: "http_status", type: "int2" },
          { name: "latency_ms", type: "int4" },
          { name: "received_at", type: "timestamptz" },
        ],
        indexes: ["webhook_events_pkey", "idx_webhooks_received", "idx_webhooks_type"],
        result: {
          columns: [
            { label: "Event Type" },
            { label: "Total", width: 10, align: "right" },
            { label: "Avg ms", width: 10, align: "right" },
            { label: "p95 ms", width: 10, align: "right" },
            { label: "Failed", width: 9, align: "right" },
          ],
          rows: [
            { value: "w1", cells: ["checkout.completed", "1,482", "18.4", "42.0", "0"] },
            { value: "w2", cells: ["license.activated", "1,294", "11.2", "29.5", "0"] },
            { value: "w3", cells: ["invoice.paid", "1,210", "24.6", "61.0", "1"] },
            { value: "w4", cells: ["subscription.renewed", "418", "31.0", "78.4", "0"] },
            { value: "w5", cells: ["refund.created", "19", "27.8", "53.2", "0"] },
            { value: "w6", cells: ["license.revoked", "12", "14.1", "26.0", "0"] },
          ],
          totals: ["24h window · 6 types", "4,435", "19.8", "48.1", "1"],
          rowCountLabel: "6 rows",
          elapsedMs: "4.1 ms",
          sizeLabel: "1.3 KB",
          planSummary: "Sort · Bitmap Heap Scan",
          colKinds: ["text", "int", "sky", "int", "money"],
        },
      },
      {
        name: "refunds",
        rowsLabel: "218",
        queryTitle: "refund_reasons.sql",
        tableSize: "320 kB",
        indexSize: "128 kB",
        cacheHit: "100.0%",
        sql: [
          "SELECT reason,",
          "       COUNT(*) AS refunds,",
          "       SUM(amount_cents) / 100.0 AS refunded,",
          "       ROUND(AVG(EXTRACT(EPOCH FROM (created_at - order_at)) / 3600.0), 1) AS avg_hrs,",
          "       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS share",
          "FROM refunds",
          "WHERE created_at >= NOW() - INTERVAL '90 days'",
          "GROUP BY reason",
          "ORDER BY refunds DESC",
          "LIMIT 6;",
        ],
        compactSql: [
          "SELECT reason, COUNT(*) AS refunds, SUM(amount_cents) / 100.0 AS refunded",
          "FROM refunds WHERE created_at >= NOW() - INTERVAL '90 days'",
          "GROUP BY reason ORDER BY refunds DESC LIMIT 6;",
        ],
        schema: [
          { name: "id", type: "uuid", tag: "PK" },
          { name: "order_id", type: "uuid", tag: "FK" },
          { name: "amount_cents", type: "int4" },
          { name: "reason", type: "text" },
          { name: "created_at", type: "timestamptz" },
        ],
        indexes: ["refunds_pkey", "idx_refunds_order_id"],
        result: {
          columns: [
            { label: "Reason" },
            { label: "Refunds", width: 10, align: "right" },
            { label: "Amount", width: 13, align: "right" },
            { label: "Avg Hrs", width: 10, align: "right" },
            { label: "Share", width: 10, align: "right" },
          ],
          rows: [
            { value: "r1", cells: ["duplicate_purchase", "68", "$1,742.00", "3.2h", "31.2%"] },
            { value: "r2", cells: ["macos_version_mismatch", "52", "$1,324.00", "8.4h", "23.9%"] },
            { value: "r3", cells: ["switched_to_bundle", "41", "$1,056.00", "14.1h", "18.8%"] },
            { value: "r4", cells: ["not_needed_anymore", "29", "$738.00", "41.5h", "13.3%"] },
            { value: "r5", cells: ["vat_invoice_reissue", "17", "$442.00", "6.0h", "7.8%"] },
            { value: "r6", cells: ["other", "11", "$278.00", "29.0h", "5.0%"] },
          ],
          totals: ["90d total · 6 reasons", "218", "$5,580.00", "15.1h", "100.0%"],
          rowCountLabel: "6 rows",
          elapsedMs: "1.1 ms",
          sizeLabel: "0.9 KB",
          planSummary: "WindowAgg · Seq Scan",
          colKinds: ["text", "int", "money", "sky", "rate"],
        },
      },
    ],
  },
  {
    name: "support_portal",
    tables: [
      {
        name: "tickets",
        rowsLabel: "2.9k",
        queryTitle: "open_tickets.sql",
        tableSize: "4.6 MB",
        indexSize: "1.3 MB",
        cacheHit: "99.5%",
        sql: [
          "SELECT app_slug AS app,",
          "       COUNT(*) AS open_tickets,",
          "       ROUND(AVG(first_reply_min), 1) AS avg_reply_m,",
          "       COUNT(*) FILTER (WHERE priority = 'high') AS high_prio,",
          "       ROUND(100.0 * AVG(csat_score) / 5.0, 1) AS csat_pct",
          "FROM tickets",
          "WHERE created_at >= NOW() - INTERVAL '30 days'",
          "GROUP BY app_slug",
          "ORDER BY open_tickets DESC",
          "LIMIT 6;",
        ],
        compactSql: [
          "SELECT app_slug AS app, COUNT(*) AS open_tickets, ROUND(AVG(first_reply_min), 1) AS avg_reply_m",
          "FROM tickets WHERE created_at >= NOW() - INTERVAL '30 days'",
          "GROUP BY app_slug ORDER BY open_tickets DESC LIMIT 6;",
        ],
        schema: [
          { name: "id", type: "uuid", tag: "PK" },
          { name: "app_slug", type: "text" },
          { name: "priority", type: "text" },
          { name: "first_reply_min", type: "int4" },
          { name: "csat_score", type: "int2" },
        ],
        indexes: ["tickets_pkey", "idx_tickets_app_slug"],
        result: {
          columns: [
            { label: "App" },
            { label: "Tickets", width: 10, align: "right" },
            { label: "Avg Reply", width: 12, align: "right" },
            { label: "High", width: 9, align: "right" },
            { label: "CSAT", width: 10, align: "right" },
          ],
          rows: [
            { value: "t1", cells: ["Footage Ferry", "34", "18.2m", "2", "97.4%"] },
            { value: "t2", cells: ["Shipyard", "29", "14.0m", "1", "98.8%"] },
            { value: "t3", cells: ["Note Repo", "24", "16.5m", "0", "98.1%"] },
            { value: "t4", cells: ["SkillScout", "19", "12.8m", "0", "99.0%"] },
            { value: "t5", cells: ["Soundscape", "15", "15.4m", "0", "97.9%"] },
            { value: "t6", cells: ["Tranquillity Maker", "11", "11.0m", "0", "99.2%"] },
          ],
          totals: ["Total · 6 apps", "132", "15.1m", "3", "98.3%"],
          rowCountLabel: "6 rows",
          elapsedMs: "1.7 ms",
          sizeLabel: "0.9 KB",
          planSummary: "HashAggregate · Index Scan",
          colKinds: ["text", "int", "sky", "int", "money"],
        },
      },
      {
        name: "reviews",
        rowsLabel: "640",
        queryTitle: "buyer_reviews.sql",
        tableSize: "780 kB",
        indexSize: "240 kB",
        cacheHit: "100.0%",
        sql: [
          "SELECT app_slug AS app,",
          "       COUNT(*) AS reviews,",
          "       ROUND(AVG(rating), 2) AS avg_rating,",
          "       COUNT(*) FILTER (WHERE approved) AS published,",
          "       MAX(created_at)::date AS latest",
          "FROM reviews",
          "GROUP BY app_slug",
          "ORDER BY reviews DESC",
          "LIMIT 6;",
        ],
        compactSql: [
          "SELECT app_slug AS app, COUNT(*) AS reviews, ROUND(AVG(rating), 2) AS avg_rating",
          "FROM reviews GROUP BY app_slug ORDER BY reviews DESC LIMIT 6;",
        ],
        schema: [
          { name: "id", type: "uuid", tag: "PK" },
          { name: "app_slug", type: "text" },
          { name: "rating", type: "int2" },
          { name: "approved", type: "bool" },
          { name: "created_at", type: "timestamptz" },
        ],
        indexes: ["reviews_pkey", "idx_reviews_app"],
        result: {
          columns: [
            { label: "App" },
            { label: "Reviews", width: 10, align: "right" },
            { label: "Rating", width: 10, align: "right" },
            { label: "Published", width: 11, align: "right" },
            { label: "Latest", width: 12, align: "right" },
          ],
          rows: [
            { value: "rv1", cells: ["Shipyard", "148", "4.95", "144", "2026-12-05"] },
            { value: "rv2", cells: ["Note Repo", "132", "4.91", "129", "2026-12-04"] },
            { value: "rv3", cells: ["SkillScout", "114", "4.89", "110", "2026-12-05"] },
            { value: "rv4", cells: ["Soundscape", "98", "4.93", "96", "2026-12-03"] },
            { value: "rv5", cells: ["Footage Ferry", "84", "4.86", "80", "2026-12-06"] },
            { value: "rv6", cells: ["Tranquillity Maker", "64", "4.94", "62", "2026-12-01"] },
          ],
          totals: ["Total · 6 apps", "640", "4.92", "621", "2026-12-06"],
          rowCountLabel: "6 rows",
          elapsedMs: "1.3 ms",
          sizeLabel: "0.9 KB",
          planSummary: "HashAggregate · Seq Scan",
          colKinds: ["text", "int", "money", "sky", "text"],
        },
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// SQL Syntax Highlighter
// ---------------------------------------------------------------------------

const SQL_KEYWORDS = new Set([
  "SELECT",
  "FROM",
  "JOIN",
  "LEFT",
  "RIGHT",
  "INNER",
  "OUTER",
  "ON",
  "WHERE",
  "AND",
  "OR",
  "AS",
  "GROUP",
  "BY",
  "ORDER",
  "DESC",
  "ASC",
  "LIMIT",
  "INTERVAL",
  "FILTER",
  "CASE",
  "WHEN",
  "THEN",
  "ELSE",
  "END",
  "IS",
  "NOT",
  "NULL",
  "WITHIN",
  "OVER",
  "EXPLAIN",
  "ANALYZE",
  "BUFFERS",
]);

const SQL_FUNCTIONS = new Set([
  "COUNT",
  "SUM",
  "ROUND",
  "AVG",
  "MAX",
  "MIN",
  "NOW",
  "COALESCE",
  "EXTRACT",
  "EPOCH",
  "PERCENTILE_CONT",
  "PG_SIZE_PRETTY",
  "PG_RELATION_SIZE",
]);

function isWordStart(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
}

function isWordChar(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95;
}

function isDigit(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57;
}

function drawSqlLine(frame: Frame, x: number, y: number, line: string, clip: Rect, bg: `#${string}`): void {
  const kwStyle: StyleInput = { fg: C.peach, bg, bold: true };
  const fnStyle: StyleInput = { fg: C.lavender, bg };
  const strStyle: StyleInput = { fg: C.sky, bg };
  const numStyle: StyleInput = { fg: C.yellow, bg };
  const opStyle: StyleInput = { fg: C.muted, bg };
  const idStyle: StyleInput = { fg: C.text, bg };
  const commentStyle: StyleInput = { fg: C.subtle, bg, italic: true };

  let i = 0;
  let col = x;
  const maxX = clip.x + clip.columns;

  while (i < line.length && col < maxX) {
    const ch = line[i]!;
    if (ch === "-" && line[i + 1] === "-") {
      col = text(frame, col, y, line.slice(i), commentStyle, clip);
      break;
    }
    if (ch === "'") {
      let end = i + 1;
      while (end < line.length && line[end] !== "'") {
        end++;
      }
      if (end < line.length) {
        end++;
      }
      col = text(frame, col, y, line.slice(i, end), strStyle, clip);
      i = end;
      continue;
    }
    if (isDigit(ch)) {
      let end = i + 1;
      while (end < line.length && (isDigit(line[end]!) || line[end] === ".")) {
        end++;
      }
      col = text(frame, col, y, line.slice(i, end), numStyle, clip);
      i = end;
      continue;
    }
    if (isWordStart(ch)) {
      let end = i + 1;
      while (end < line.length && isWordChar(line[end]!)) {
        end++;
      }
      const word = line.slice(i, end);
      const upper = word.toUpperCase();
      let style = idStyle;
      if (SQL_KEYWORDS.has(upper)) {
        style = kwStyle;
      } else if (SQL_FUNCTIONS.has(upper)) {
        style = fnStyle;
      }
      col = text(frame, col, y, word, style, clip);
      i = end;
      continue;
    }
    if (ch === " ") {
      let end = i + 1;
      while (end < line.length && line[end] === " ") {
        end++;
      }
      col = text(frame, col, y, line.slice(i, end), idStyle, clip);
      i = end;
      continue;
    }
    // Operators and punctuation
    let end = i + 1;
    while (
      end < line.length &&
      line[end] !== " " &&
      line[end] !== "'" &&
      !isWordStart(line[end]!) &&
      !isDigit(line[end]!)
    ) {
      if (line[end] === "-" && line[end + 1] === "-") {
        break;
      }
      end++;
    }
    col = text(frame, col, y, line.slice(i, end), opStyle, clip);
    i = end;
  }
}

// ---------------------------------------------------------------------------
// Truecolor Backdrop Scrim + Drop Shadow for Floating Modal
// ---------------------------------------------------------------------------

function blendHex(rgb24: number, target: number, amount: number): `#${string}` {
  const r1 = (rgb24 >> 16) & 0xff;
  const g1 = (rgb24 >> 8) & 0xff;
  const b1 = rgb24 & 0xff;
  const r2 = (target >> 16) & 0xff;
  const g2 = (target >> 8) & 0xff;
  const b2 = target & 0xff;
  const r = Math.round(r1 + (r2 - r1) * amount);
  const g = Math.round(g1 + (g2 - g1) * amount);
  const b = Math.round(b1 + (b2 - b1) * amount);
  const hex = ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0");
  return `#${hex}`;
}

const RGB_BIT = 0x1000000;
const dimStyleCache = new Map<number, number>();

function applyBackdropScrim(frame: Frame, fgDim: number, bgDim: number): void {
  const { cells, styles } = frame;
  const total = cells.columns * cells.rows;
  const cellStyles = cells.styles;
  for (let i = 0; i < total; i++) {
    const id = cellStyles[i] ?? 0;
    let dimmed = dimStyleCache.get(id);
    if (dimmed === undefined) {
      const rawFg = styles.foregrounds[id] ?? -1;
      const rawBg = styles.backgrounds[id] ?? -1;
      const fgRgb = (rawFg & RGB_BIT) !== 0 ? rawFg & 0xffffff : 0xcdd6f4;
      const bgRgb = (rawBg & RGB_BIT) !== 0 ? rawBg & 0xffffff : 0x11111b;
      dimmed = styles.style({
        fg: blendHex(fgRgb, C.scrimTarget, fgDim),
        bg: blendHex(bgRgb, C.scrimTarget, bgDim),
      });
      dimStyleCache.set(id, dimmed);
    }
    cellStyles[i] = dimmed;
  }
}

function drawDropShadow(frame: Frame, rect: Rect): void {
  const shadowStyle = frame.styles.style({ fg: C.shadowFg, bg: C.shadowBg });
  const { cells } = frame;
  const cols = cells.columns;
  const rows = cells.rows;

  // Right shadow (2 columns wide)
  for (let y = rect.y + 1; y <= rect.y + rect.rows; y++) {
    if (y < 0 || y >= rows) continue;
    for (let dx = 0; dx < 2; dx++) {
      const x = rect.x + rect.columns + dx;
      if (x >= 0 && x < cols) {
        cells.styles[y * cols + x] = shadowStyle;
      }
    }
  }
  // Bottom shadow (1 row tall, shifted 2 columns right)
  const by = rect.y + rect.rows;
  if (by >= 0 && by < rows) {
    for (let x = rect.x + 2; x < rect.x + rect.columns; x++) {
      if (x >= 0 && x < cols) {
        cells.styles[by * cols + x] = shadowStyle;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Layout & Formatting Helpers
// ---------------------------------------------------------------------------

function fitCell(value: string, width: number, align: "left" | "right"): string {
  const cut = truncate(value, width);
  const pad = " ".repeat(Math.max(0, width - widthOf(cut)));
  return align === "right" ? pad + cut : cut + pad;
}

function computeColWidths(columns: readonly TableColumn[], totalWidth: number, gap: number): number[] {
  const gaps = Math.max(0, columns.length - 1) * gap;
  let fixed = 0;
  let flexCount = 0;
  for (const col of columns) {
    if (col.width !== undefined) {
      fixed += col.width;
    } else {
      flexCount++;
    }
  }
  const rem = Math.max(0, totalWidth - gaps - fixed);
  let given = 0;
  let seen = 0;
  return columns.map((col) => {
    if (col.width !== undefined) {
      return col.width;
    }
    seen++;
    const w = seen === flexCount ? rem - given : Math.floor(rem / Math.max(1, flexCount));
    given += w;
    return w;
  });
}

function drawPill(frame: Frame, x: number, y: number, segments: readonly { text: string; style: StyleInput }[], clip: Rect): number {
  let cursor = x;
  for (const seg of segments) {
    cursor = text(frame, cursor, y, seg.text, seg.style, clip);
  }
  return cursor;
}

function buildExplainResult(table: TableSpec): QueryResult {
  return {
    columns: [
      { label: "Query Plan (EXPLAIN ANALYZE, BUFFERS)" },
      { label: "Cost", width: 14, align: "right" },
      { label: "Actual ms", width: 11, align: "right" },
      { label: "Rows", width: 8, align: "right" },
    ],
    rows: [
      { value: "p1", cells: ["Limit  (actual time=2.31..2.36 rows=6 loops=1)", "182.4..182.6", "2.36", "6"] },
      { value: "p2", cells: ["  -> Sort (revenue DESC, Sort Method: quicksort 25kB)", "182.4..182.7", "2.35", "6"] },
      { value: "p3", cells: ["    -> HashAggregate (Group Key: p.name, Batches: 1)", "180.1..180.9", "2.24", "6"] },
      { value: "p4", cells: ["      -> Hash Left Join (r.order_id = o.id)", "124.0..171.2", "1.92", "1,622"] },
      { value: "p5", cells: ["        -> Index Scan on idx_orders_created_at", "0.29..98.4", "1.18", "1,622"] },
      { value: "p6", cells: ["        -> Hash on products p (Buffers: shared hit=42)", "1.06..1.14", "0.08", "6"] },
    ],
    totals: ["Planning: 0.14 ms · Execution: 2.36 ms · Buffers: shared hit=48", "—", "2.40", "6"],
    rowCountLabel: "6 plan nodes",
    elapsedMs: "2.4 ms",
    sizeLabel: "0.7 KB",
    planSummary: `EXPLAIN ANALYZE · ${table.name}`,
    colKinds: ["text", "sky", "money", "int"],
  };
}

function buildIndexesResult(table: TableSpec): QueryResult {
  const rows: TableRow[] = table.indexes.map((idx, i) => ({
    value: `idx_${i}`,
    cells: [
      idx,
      i === 0 ? "btree (UNIQUE)" : "btree",
      i === 0 ? "412 kB" : i === 1 ? "288 kB" : "196 kB",
      i === 0 ? "99.8%" : i === 1 ? "98.4%" : "96.1%",
      i === 0 ? "18,420" : i === 1 ? "9,114" : "4,832",
    ],
  }));
  return {
    columns: [
      { label: "Index Name" },
      { label: "Method", width: 16, align: "left" },
      { label: "Size", width: 10, align: "right" },
      { label: "Cache Hit", width: 11, align: "right" },
      { label: "Scans", width: 10, align: "right" },
    ],
    rows,
    totals: [`${table.indexes.length} indexes on public.${table.name}`, "btree", "896 kB", "98.6%", "32,366"],
    rowCountLabel: `${table.indexes.length} indexes`,
    elapsedMs: "0.9 ms",
    sizeLabel: "0.5 KB",
    planSummary: "pg_stat_user_indexes",
    colKinds: ["text", "sky", "int", "money", "int"],
  };
}

function resultToCsv(res: QueryResult): string {
  const header = res.columns.map((c) => c.label).join(",");
  const lines = res.rows.map((r) => r.cells.join(","));
  return [header, ...lines].join("\n");
}

function resultToMarkdown(res: QueryResult): string {
  const header = `| ${res.columns.map((c) => c.label).join(" | ")} |`;
  const sep = `| ${res.columns.map((c) => (c.align === "right" ? "---:" : "---")).join(" | ")} |`;
  const lines = res.rows.map((r) => `| ${r.cells.join(" | ")} |`);
  return [header, sep, ...lines].join("\n");
}

// ---------------------------------------------------------------------------
// Application State
// ---------------------------------------------------------------------------

let dbIndex = 0;
let selectedTableName = DATABASES[0]!.tables[0]!.name;
let selectedResultRow = DATABASES[0]!.tables[0]!.result.rows[0]!.value;
let compactSqlMode = false;
let queryMode: "data" | "explain" | "indexes" = "data";
let runCounter = 0;
let statusMessage = "";

let paletteOpen = false;
let paletteQuery = "";
let paletteHighlighted = PALETTE_ACTIONS[0]!.id;

function currentDb(): DatabaseSpec {
  return DATABASES[dbIndex]!;
}

function currentTable(): TableSpec {
  const db = currentDb();
  return db.tables.find((t) => t.name === selectedTableName) ?? db.tables[0]!;
}

function filteredActions(): readonly PaletteAction[] {
  const q = paletteQuery.trim();
  if (!q) {
    return PALETTE_ACTIONS;
  }
  return PALETTE_ACTIONS.filter(
    (a) => findMatch(a.label, q) >= 0 || findMatch(a.category, q) >= 0,
  );
}

function activeSqlLines(table: TableSpec): readonly string[] {
  if (queryMode === "explain") {
    return ["EXPLAIN (ANALYZE, BUFFERS)", ...(compactSqlMode ? table.compactSql : table.sql)];
  }
  if (queryMode === "indexes") {
    return [
      "SELECT indexrelname AS index_name,",
      "       pg_size_pretty(pg_relation_size(indexrelid)) AS size,",
      "       idx_scan AS scans",
      "FROM pg_stat_user_indexes",
      `WHERE relname = '${table.name}'`,
      "ORDER BY idx_scan DESC;",
    ];
  }
  return compactSqlMode ? table.compactSql : table.sql;
}

function activeResult(table: TableSpec): QueryResult {
  if (queryMode === "explain") {
    return buildExplainResult(table);
  }
  if (queryMode === "indexes") {
    return buildIndexesResult(table);
  }
  return table.result;
}

function executePaletteAction(actionId: string, frame: Frame): void {
  const table = currentTable();
  const res = activeResult(table);
  if (actionId === "explain") {
    queryMode = queryMode === "explain" ? "data" : "explain";
    statusMessage = queryMode === "explain" ? "EXPLAIN ANALYZE complete" : "Returned to query results";
  } else if (actionId === "csv") {
    frame.copy(resultToCsv(res));
    statusMessage = `Exported ${res.rows.length} rows as CSV`;
  } else if (actionId === "format") {
    compactSqlMode = !compactSqlMode;
    statusMessage = compactSqlMode ? "Compacted SQL formatting" : "Formatted SQL";
  } else if (actionId === "indexes") {
    queryMode = queryMode === "indexes" ? "data" : "indexes";
    statusMessage = queryMode === "indexes" ? `Inspecting ${table.name} indexes` : "Returned to query results";
  } else if (actionId === "markdown") {
    frame.copy(resultToMarkdown(res));
    statusMessage = "Copied Markdown table";
  } else if (actionId === "switch_db") {
    dbIndex = (dbIndex + 1) % DATABASES.length;
    const nextDb = currentDb();
    selectedTableName = nextDb.tables[0]!.name;
    selectedResultRow = nextDb.tables[0]!.result.rows[0]!.value;
    queryMode = "data";
    statusMessage = `Switched database to ${nextDb.name}`;
  }
  paletteOpen = false;
  paletteQuery = "";
  paletteHighlighted = PALETTE_ACTIONS[0]!.id;
  frame.redraw();
}

function openPalette(frame: Frame): void {
  paletteOpen = true;
  paletteQuery = "";
  paletteHighlighted = PALETTE_ACTIONS[0]!.id;
  frame.redraw();
}

// ---------------------------------------------------------------------------
// Drawing Helpers for Workspace Regions
// ---------------------------------------------------------------------------

function drawTopBar(frame: Frame, rect: Rect): void {
  paint(frame, rect, { fg: C.text, bg: C.panel });
  const y = rect.y;
  let x = rect.x + 1;

  // Brand mark
  x = drawPill(
    frame,
    x,
    y,
    [
      { text: "◆ ", style: { fg: C.lavender, bg: C.panel, bold: true } },
      { text: "sqllab", style: { fg: C.text, bg: C.panel, bold: true } },
      { text: "  ", style: { fg: C.muted, bg: C.panel } },
    ],
    rect,
  );

  // Connection pill
  x = drawPill(
    frame,
    x,
    y,
    [
      { text: " ● ", style: { fg: C.mint, bg: C.pillMintBg, bold: true } },
      { text: "prod-replica", style: { fg: C.text, bg: C.pillMintBg, bold: true } },
      { text: " · pg 17.2 ", style: { fg: C.muted, bg: C.pillMintBg } },
      { text: "  ", style: { fg: C.muted, bg: C.panel } },
    ],
    rect,
  );

  // Database pill
  x = drawPill(
    frame,
    x,
    y,
    [
      { text: " db ", style: { fg: C.subtle, bg: C.pillSkyBg } },
      { text: `${currentDb().name} `, style: { fg: C.sky, bg: C.pillSkyBg, bold: true } },
      { text: "  ", style: { fg: C.muted, bg: C.panel } },
    ],
    rect,
  );

  // Read-only badge
  drawPill(
    frame,
    x,
    y,
    [{ text: " READ ONLY ", style: { fg: C.yellow, bg: C.pillYellowBg, bold: true } }],
    rect,
  );

  // Right-aligned shortcut hint + optional status toast
  const hintKey = " Ctrl+K ";
  const hintRest = "commands ";
  const hintW = widthOf(hintKey) + widthOf(hintRest);
  const hintX = rect.x + rect.columns - hintW - 1;

  if (statusMessage) {
    const badge = ` ✓ ${statusMessage} `;
    const badgeW = widthOf(badge);
    const badgeX = hintX - badgeW - 2;
    if (badgeX > x + 14) {
      text(frame, badgeX, y, badge, { fg: C.mint, bg: C.pillMintBg }, rect);
    }
  }

  drawPill(
    frame,
    hintX,
    y,
    [
      { text: hintKey, style: { fg: C.lavender, bg: C.elevated, bold: true } },
      { text: hintRest, style: { fg: C.muted, bg: C.elevated } },
    ],
    rect,
  );
}

function drawBottomBar(frame: Frame, rect: Rect): void {
  paint(frame, rect, { fg: C.muted, bg: C.panel });
  const y = rect.y;

  const segments: { text: string; style: StyleInput }[] = [
    { text: " ↑/↓", style: { fg: C.text, bg: C.panel, bold: true } },
    { text: " tables", style: { fg: C.muted, bg: C.panel } },
    { text: " · ", style: { fg: C.gutter, bg: C.panel } },
    { text: "Ctrl+K", style: { fg: C.lavender, bg: C.panel, bold: true } },
    { text: " command palette", style: { fg: C.muted, bg: C.panel } },
    { text: " · ", style: { fg: C.gutter, bg: C.panel } },
    { text: "Tab", style: { fg: C.text, bg: C.panel, bold: true } },
    { text: " pane", style: { fg: C.muted, bg: C.panel } },
    { text: " · ", style: { fg: C.gutter, bg: C.panel } },
    { text: "q", style: { fg: C.text, bg: C.panel, bold: true } },
    { text: " quit", style: { fg: C.muted, bg: C.panel } },
  ];
  drawPill(frame, rect.x, y, segments, rect);

  const rightText = "prod-replica:5432 · TLS 1.3 ";
  const rx = rect.x + rect.columns - widthOf(rightText);
  text(frame, rx, y, rightText, { fg: C.subtle, bg: C.panel }, rect);
}

function drawSidebar(frame: Frame, rect: Rect, table: TableSpec): void {
  const tablesFocused = frame.focused === "tables/content" && !paletteOpen;
  const borderColor = tablesFocused ? C.borderFocus : C.border;
  paint(frame, rect, { fg: C.text, bg: C.panel });
  const inner = drawBox(frame.cells, rect, {
    border: "rounded",
    style: frame.styles.style({ fg: borderColor, bg: C.panel }),
    title: "Tables",
    titleStyle: frame.styles.style({
      fg: tablesFocused ? C.lavender : C.text,
      bg: C.panel,
      bold: true,
    }),
  });

  // Table count hint on right side of top border
  const db = currentDb();
  const countBadge = ` ${db.tables.length} `;
  text(
    frame,
    rect.x + rect.columns - widthOf(countBadge) - 2,
    rect.y,
    countBadge,
    { fg: C.subtle, bg: C.panel },
    rect,
  );

  const tableItems: ListboxItem[] = db.tables.map((t) => ({
    value: t.name,
    label: t.name,
  }));

  const listRows = Math.min(db.tables.length, Math.max(1, inner.rows - 12));
  const listRect: Rect = {
    x: inner.x,
    y: inner.y,
    columns: inner.columns,
    rows: listRows,
  };

  Listbox.Root(
    frame,
    {
      id: "tables",
      label: "Tables",
      items: tableItems,
      value: selectedTableName,
      highlighted: selectedTableName,
      activation: "automatic",
      onValueChange: (val) => {
        selectedTableName = val;
        const next = currentTable();
        selectedResultRow = next.result.rows[0]?.value ?? "";
        queryMode = "data";
        statusMessage = "";
      },
      onHighlight: (val) => {
        selectedTableName = val;
        const next = currentTable();
        selectedResultRow = next.result.rows[0]?.value ?? "";
        queryMode = "data";
      },
    },
    (list) => {
      Listbox.Content(list, listRect, (content) => {
        for (let i = 0; i < db.tables.length && i < content.rect.rows; i++) {
          const spec = db.tables[i]!;
          const rowRect: Rect = {
            x: content.rect.x,
            y: content.rect.y + i,
            columns: content.rect.columns,
            rows: 1,
          };
          Listbox.Item(
            content,
            rowRect,
            (item) => {
              const isSelected = spec.name === selectedTableName;
              const isActive = isSelected && item.focusWithin && !paletteOpen;
              const rowBg = isActive ? C.elevated : isSelected ? C.panelAlt : C.panel;
              paint(frame, item.rect, { fg: C.text, bg: rowBg });

              const accent = isSelected ? "▎" : " ";
              const icon = isSelected ? "▸ " : "  ";
              const countStr = spec.rowsLabel;
              const availName = Math.max(4, item.rect.columns - 4 - widthOf(countStr));
              const nameText = truncate(spec.name, availName);

              text(
                frame,
                item.rect.x,
                item.rect.y,
                accent,
                { fg: isSelected ? C.lavender : C.panel, bg: rowBg, bold: true },
                item.rect,
              );
              text(
                frame,
                item.rect.x + 1,
                item.rect.y,
                icon,
                { fg: isSelected ? C.lavender : C.subtle, bg: rowBg },
                item.rect,
              );
              text(
                frame,
                item.rect.x + 3,
                item.rect.y,
                nameText,
                {
                  fg: isSelected ? C.text : C.subtext,
                  bg: rowBg,
                  bold: isSelected,
                },
                item.rect,
              );
              const countX = item.rect.x + item.rect.columns - widthOf(countStr) - 1;
              text(
                frame,
                countX,
                item.rect.y,
                countStr,
                { fg: isSelected ? C.lavender : C.muted, bg: rowBg },
                item.rect,
              );
            },
            { value: spec.name, label: spec.name },
          );
        }
      });
    },
  );

  // Schema Inspector below the table list
  let sy = inner.y + listRows + 1;
  if (sy < inner.y + inner.rows - 4) {
    text(
      frame,
      inner.x,
      sy,
      "─".repeat(inner.columns),
      { fg: C.border, bg: C.panel },
      inner,
    );
    sy++;
    text(
      frame,
      inner.x + 1,
      sy,
      "SCHEMA",
      { fg: C.muted, bg: C.panel, bold: true },
      inner,
    );
    const colsLabel = `${table.schema.length} cols`;
    text(
      frame,
      inner.x + inner.columns - widthOf(colsLabel) - 1,
      sy,
      colsLabel,
      { fg: C.subtle, bg: C.panel },
      inner,
    );
    sy++;

    for (const col of table.schema) {
      if (sy >= inner.y + inner.rows - 4) break;
      const rightPart = col.tag ? `${col.type} ${col.tag}` : col.type;
      const maxName = Math.max(4, inner.columns - 3 - widthOf(rightPart));
      const colName = truncate(col.name, maxName);
      text(frame, inner.x + 1, sy, colName, { fg: C.text, bg: C.panel }, inner);

      if (col.tag) {
        const tagW = widthOf(col.tag);
        const typeW = widthOf(col.type);
        const tagX = inner.x + inner.columns - tagW - 1;
        const typeX = tagX - typeW - 1;
        text(frame, typeX, sy, col.type, { fg: C.sky, bg: C.panel }, inner);
        text(frame, tagX, sy, col.tag, { fg: C.yellow, bg: C.panel, bold: true }, inner);
      } else {
        const typeX = inner.x + inner.columns - widthOf(col.type) - 1;
        text(frame, typeX, sy, col.type, { fg: C.sky, bg: C.panel }, inner);
      }
      sy++;
    }

    // Indexes section if space allows
    sy++;
    if (sy < inner.y + inner.rows - 2) {
      text(
        frame,
        inner.x,
        sy,
        "─".repeat(inner.columns),
        { fg: C.border, bg: C.panel },
        inner,
      );
      sy++;
      text(
        frame,
        inner.x + 1,
        sy,
        "INDEXES",
        { fg: C.muted, bg: C.panel, bold: true },
        inner,
      );
      const idxCount = `${table.indexes.length}`;
      text(
        frame,
        inner.x + inner.columns - widthOf(idxCount) - 1,
        sy,
        idxCount,
        { fg: C.subtle, bg: C.panel },
        inner,
      );
      sy++;
      for (let i = 0; i < table.indexes.length && sy < inner.y + inner.rows; i++) {
        const idxName = truncate(table.indexes[i]!, inner.columns - 4);
        text(
          frame,
          inner.x + 1,
          sy,
          i === 0 ? "● " : "○ ",
          { fg: i === 0 ? C.mint : C.subtle, bg: C.panel },
          inner,
        );
        text(frame, inner.x + 3, sy, idxName, { fg: C.muted, bg: C.panel }, inner);
        sy++;
      }

      // Storage stats section at bottom of sidebar
      sy++;
      if (sy < inner.y + inner.rows - 3) {
        text(
          frame,
          inner.x,
          sy,
          "─".repeat(inner.columns),
          { fg: C.border, bg: C.panel },
          inner,
        );
        sy++;
        text(frame, inner.x + 1, sy, "STORAGE", { fg: C.muted, bg: C.panel, bold: true }, inner);
        sy++;
        const stats: readonly [string, string, `#${string}`][] = [
          ["Table", table.tableSize, C.subtext],
          ["Indexes", table.indexSize, C.sky],
          ["Cache hit", table.cacheHit, C.mint],
        ];
        for (const [k, v, vc] of stats) {
          if (sy >= inner.y + inner.rows) break;
          text(frame, inner.x + 1, sy, k, { fg: C.muted, bg: C.panel }, inner);
          text(
            frame,
            inner.x + inner.columns - widthOf(v) - 1,
            sy,
            v,
            { fg: vc, bg: C.panel, bold: vc === C.mint },
            inner,
          );
          sy++;
        }
      }
    }
  }
}

function drawSqlEditor(frame: Frame, rect: Rect, table: TableSpec, result: QueryResult): void {
  paint(frame, rect, { fg: C.text, bg: C.panel });
  const titleLabel =
    queryMode === "explain"
      ? `Query · EXPLAIN ${table.queryTitle}`
      : queryMode === "indexes"
        ? `Query · pg_stat_user_indexes (${table.name})`
        : `Query · ${table.queryTitle}`;

  const inner = drawBox(frame.cells, rect, {
    border: "rounded",
    style: frame.styles.style({ fg: C.border, bg: C.panel }),
    title: titleLabel,
    titleStyle: frame.styles.style({ fg: C.lavender, bg: C.panel, bold: true }),
  });

  // Right-aligned run-time badge on the top border: '⌘R Run · 2.4 ms'
  const runPart = " ⌘R Run ";
  const sepPart = "· ";
  const msPart = `${result.elapsedMs} `;
  const badgeW = widthOf(runPart) + widthOf(sepPart) + widthOf(msPart);
  const badgeX = rect.x + rect.columns - badgeW - 2;
  drawPill(
    frame,
    badgeX,
    rect.y,
    [
      { text: runPart, style: { fg: C.mint, bg: C.pillMintBg, bold: true } },
      { text: sepPart, style: { fg: C.muted, bg: C.pillMintBg } },
      { text: msPart, style: { fg: C.yellow, bg: C.pillMintBg, bold: true } },
    ],
    rect,
  );

  const lines = activeSqlLines(table);
  for (let i = 0; i < inner.rows; i++) {
    const y = inner.y + i;
    if (i < lines.length) {
      const numStr = String(i + 1).padStart(2, " ");
      text(frame, inner.x + 1, y, numStr, { fg: C.gutter, bg: C.panel }, inner);
      text(frame, inner.x + 4, y, "│", { fg: C.border, bg: C.panel }, inner);
      const codeClip: Rect = {
        x: inner.x + 6,
        y,
        columns: Math.max(0, inner.columns - 7),
        rows: 1,
      };
      drawSqlLine(frame, codeClip.x, y, lines[i]!, codeClip, C.panel);
    } else {
      text(frame, inner.x + 2, y, "~", { fg: C.border, bg: C.panel }, inner);
    }
  }
}

function cellStyleFor(
  kind: "text" | "int" | "money" | "sky" | "rate" | "status",
  rawValue: string,
  bg: `#${string}`,
  highlighted: boolean,
): StyleInput {
  if (kind === "money") {
    return { fg: C.mint, bg, bold: true };
  }
  if (kind === "int") {
    return { fg: C.yellow, bg, bold: highlighted };
  }
  if (kind === "sky") {
    return { fg: C.sky, bg, bold: highlighted };
  }
  if (kind === "rate") {
    const num = Number.parseFloat(rawValue);
    if (!Number.isNaN(num) && num < 1.0) {
      return { fg: C.mint, bg, bold: highlighted };
    }
    if (!Number.isNaN(num) && num >= 1.8) {
      return { fg: C.peach, bg, bold: true };
    }
    return { fg: C.subtext, bg, bold: highlighted };
  }
  if (kind === "status") {
    return { fg: rawValue === "paid" ? C.mint : C.peach, bg, bold: true };
  }
  return { fg: C.text, bg, bold: highlighted };
}

function drawResultsPanel(frame: Frame, rect: Rect, table: TableSpec, result: QueryResult): void {
  const tableFocused = frame.focused === "results/content" && !paletteOpen;
  const borderColor = tableFocused ? C.borderFocus : C.border;
  paint(frame, rect, { fg: C.text, bg: C.panel });

  const inner = drawBox(frame.cells, rect, {
    border: "rounded",
    style: frame.styles.style({ fg: borderColor, bg: C.panel }),
    title: "Results",
    titleStyle: frame.styles.style({
      fg: tableFocused ? C.lavender : C.text,
      bg: C.panel,
      bold: true,
    }),
  });

  // Subtle query execution badge on top border
  const planBadge = ` ${result.planSummary} `;
  text(
    frame,
    rect.x + rect.columns - widthOf(planBadge) - 2,
    rect.y,
    planBadge,
    { fg: C.subtle, bg: C.panel },
    rect,
  );

  // Reserve bottom 2 rows inside inner for divider + footer strip
  const footerY = inner.y + inner.rows - 1;
  const footerRuleY = footerY - 1;
  const tableArea: Rect = {
    x: inner.x + 1,
    y: inner.y,
    columns: Math.max(0, inner.columns - 2),
    rows: Math.max(1, footerRuleY - inner.y),
  };

  Table.Root(
    frame,
    {
      id: "results",
      label: "Query Results",
      columns: result.columns,
      rows: result.rows,
      value: selectedResultRow,
      highlighted: selectedResultRow,
      onValueChange: (val) => {
        selectedResultRow = val;
      },
      onHighlight: (val) => {
        selectedResultRow = val;
      },
    },
    (tbl) => {
      Table.Content(tbl, tableArea, (content) => {
        const gap = 2;
        const prefixW = 2;
        const dataWidth = Math.max(0, content.rect.columns - prefixW);
        const widths = computeColWidths(result.columns, dataWidth, gap);
        const hdrY = content.rect.y;

        // Column header row
        let cx = content.rect.x + prefixW;
        for (let c = 0; c < result.columns.length; c++) {
          const col = result.columns[c]!;
          const w = widths[c] ?? 0;
          const label = fitCell(col.label, w, col.align ?? "left");
          text(frame, cx, hdrY, label, { fg: C.muted, bg: C.panel, bold: true }, content.rect);
          cx += w + gap;
        }

        // Header divider
        const ruleY = hdrY + 1;
        if (ruleY < content.rect.y + content.rect.rows) {
          text(
            frame,
            content.rect.x,
            ruleY,
            "─".repeat(content.rect.columns),
            { fg: C.border, bg: C.panel },
            content.rect,
          );
        }

        // Data rows
        const currentVal = content.api.current();
        for (let r = 0; r < result.rows.length; r++) {
          const rowY = ruleY + 1 + r;
          if (rowY >= content.rect.y + content.rect.rows) break;
          const row = result.rows[r]!;
          const isSelected = row.value === currentVal;
          const isFocusRow = isSelected && content.focused && !paletteOpen;
          const rowBg = isFocusRow ? C.elevated : isSelected ? C.panelAlt : C.panel;

          const rowRect: Rect = {
            x: content.rect.x,
            y: rowY,
            columns: content.rect.columns,
            rows: 1,
          };
          paint(frame, rowRect, { fg: C.text, bg: rowBg });

          text(
            frame,
            content.rect.x,
            rowY,
            isSelected ? "▸ " : "  ",
            { fg: isSelected ? C.lavender : C.subtle, bg: rowBg, bold: isSelected },
            rowRect,
          );

          let rx = content.rect.x + prefixW;
          for (let c = 0; c < result.columns.length; c++) {
            const col = result.columns[c]!;
            const w = widths[c] ?? 0;
            const raw = row.cells[c] ?? "";
            const fitted = fitCell(raw, w, col.align ?? "left");
            const kind = result.colKinds[c] ?? "text";
            const st = cellStyleFor(kind, raw, rowBg, isSelected);
            text(frame, rx, rowY, fitted, st, rowRect);
            rx += w + gap;
          }
        }

        // Totals / Aggregate summary row right under data rows
        const totalsRuleY = ruleY + 1 + result.rows.length;
        const totalsY = totalsRuleY + 1;
        if (result.totals && totalsY < content.rect.y + content.rect.rows) {
          text(
            frame,
            content.rect.x,
            totalsRuleY,
            "─".repeat(content.rect.columns),
            { fg: C.border, bg: C.panel },
            content.rect,
          );
          let tx = content.rect.x + prefixW;
          for (let c = 0; c < result.columns.length; c++) {
            const col = result.columns[c]!;
            const w = widths[c] ?? 0;
            const raw = result.totals[c] ?? "";
            const fitted = fitCell(raw, w, col.align ?? "left");
            const st: StyleInput =
              c === 0
                ? { fg: C.muted, bg: C.panel, bold: true }
                : result.colKinds[c] === "money"
                  ? { fg: C.mint, bg: C.panel, bold: true }
                  : { fg: C.text, bg: C.panel, bold: true };
            text(frame, tx, totalsY, fitted, st, content.rect);
            tx += w + gap;
          }
        }

        // Subtle selected-row detail + execution plan summary if vertical space remains
        const activeRowObj = result.rows.find((r) => r.value === currentVal) ?? result.rows[0];
        const insightY = totalsY + 2;
        if (activeRowObj && queryMode === "data" && insightY < content.rect.y + content.rect.rows) {
          const detailRect: Rect = {
            x: content.rect.x,
            y: insightY,
            columns: content.rect.columns,
            rows: 1,
          };
          paint(frame, detailRect, { fg: C.muted, bg: C.panelAlt });
          const summaryParts: { text: string; style: StyleInput }[] = [
            { text: " Selected ", style: { fg: C.lavender, bg: C.pillAccentBg, bold: true } },
            { text: ` ${activeRowObj.cells[0] ?? ""} `, style: { fg: C.text, bg: C.panelAlt, bold: true } },
            { text: "· ", style: { fg: C.gutter, bg: C.panelAlt } },
            { text: `${result.columns[1]?.label ?? ""}: `, style: { fg: C.muted, bg: C.panelAlt } },
            { text: `${activeRowObj.cells[1] ?? ""} `, style: { fg: C.yellow, bg: C.panelAlt, bold: true } },
            { text: "· ", style: { fg: C.gutter, bg: C.panelAlt } },
            { text: `${result.columns[2]?.label ?? ""}: `, style: { fg: C.muted, bg: C.panelAlt } },
            { text: `${activeRowObj.cells[2] ?? ""} `, style: { fg: C.mint, bg: C.panelAlt, bold: true } },
            { text: "· ", style: { fg: C.gutter, bg: C.panelAlt } },
            { text: `${result.columns[4]?.label ?? ""}: `, style: { fg: C.muted, bg: C.panelAlt } },
            { text: `${activeRowObj.cells[4] ?? ""}`, style: { fg: C.sky, bg: C.panelAlt } },
          ];
          drawPill(frame, detailRect.x, insightY, summaryParts, detailRect);

          const planY = insightY + 1;
          if (planY < content.rect.y + content.rect.rows) {
            const planRect: Rect = {
              x: content.rect.x,
              y: planY,
              columns: content.rect.columns,
              rows: 1,
            };
            drawPill(
              frame,
              planRect.x,
              planY,
              [
                { text: " Plan     ", style: { fg: C.subtle, bg: C.panel } },
                { text: ` ${result.planSummary}`, style: { fg: C.subtext, bg: C.panel } },
                { text: "  ·  ", style: { fg: C.border, bg: C.panel } },
                { text: "48 shared hits", style: { fg: C.mint, bg: C.panel } },
                { text: "  ·  ", style: { fg: C.border, bg: C.panel } },
                { text: "0 disk reads", style: { fg: C.muted, bg: C.panel } },
              ],
              planRect,
            );
          }
        }
      });
    },
  );

  // Footer rule & strip ('6 rows · 2.4 ms · 1.2 KB')
  if (footerRuleY > inner.y) {
    text(
      frame,
      inner.x,
      footerRuleY,
      "─".repeat(inner.columns),
      { fg: C.border, bg: C.panel },
      inner,
    );
  }
  const footerRect: Rect = { x: inner.x, y: footerY, columns: inner.columns, rows: 1 };
  paint(frame, footerRect, { fg: C.muted, bg: C.panel });
  const runSuffix = runCounter > 0 ? ` · run #${runCounter + 1}` : "";
  drawPill(
    frame,
    inner.x + 1,
    footerY,
    [
      { text: "● ", style: { fg: C.mint, bg: C.panel } },
      { text: result.rowCountLabel, style: { fg: C.text, bg: C.panel, bold: true } },
      { text: ` · ${result.elapsedMs} · ${result.sizeLabel}${runSuffix}`, style: { fg: C.muted, bg: C.panel } },
    ],
    footerRect,
  );
  const rightMeta = `public.${table.name} · UTF-8 `;
  text(
    frame,
    inner.x + inner.columns - widthOf(rightMeta),
    footerY,
    rightMeta,
    { fg: C.subtle, bg: C.panel },
    footerRect,
  );
}

function drawCommandPalette(frame: Frame): void {
  const actions = filteredActions();
  if (actions.length > 0 && !actions.some((a) => a.id === paletteHighlighted)) {
    paletteHighlighted = actions[0]!.id;
  }

  const dialogW = Math.min(60, Math.max(46, frame.rect.columns - 12));
  const dialogH = Math.min(12, Math.max(9, frame.rect.rows - 6));
  const centered = center(frame.rect, dialogW, dialogH);
  // Subtle optical lift so both the SQL query above and results rows below breathe cleanly
  const dialogRect: Rect = {
    x: centered.x,
    y: Math.max(3, centered.y - 3),
    columns: centered.columns,
    rows: centered.rows,
  };

  if (paletteOpen) {
    applyBackdropScrim(frame, 0.36, 0.42);
    drawDropShadow(frame, dialogRect);
  }

  Dialog.Root(
    frame,
    {
      id: "command-palette",
      label: "Command Palette",
      title: "Command Palette",
      open: paletteOpen,
      onOpenChange: (open) => {
        paletteOpen = open;
        if (!open) {
          paletteQuery = "";
        }
      },
    },
    (dialog) => {
      Dialog.Content(dialog, dialogRect, (content) => {
        // Fill elevated modal surface
        paint(frame, content.rect, { fg: C.text, bg: C.elevated });

        // Subtle Esc hint on top border right
        const escHint = " Esc ";
        text(
          frame,
          dialogRect.x + dialogRect.columns - widthOf(escHint) - 2,
          dialogRect.y,
          escHint,
          { fg: C.muted, bg: C.elevated },
          dialogRect,
        );

        // Search input well (row 0 of inner content)
        const wellRect: Rect = {
          x: content.rect.x + 1,
          y: content.rect.y,
          columns: Math.max(10, content.rect.columns - 2),
          rows: 1,
        };
        paint(frame, wellRect, { fg: C.text, bg: C.inputBg });
        text(frame, wellRect.x, wellRect.y, " › ", { fg: C.lavender, bg: C.inputBg, bold: true }, wellRect);

        const countText = `${actions.length}/${PALETTE_ACTIONS.length} `;
        const countW = widthOf(countText);
        const fieldRect: Rect = {
          x: wellRect.x + 3,
          y: wellRect.y,
          columns: Math.max(6, wellRect.columns - 3 - countW - 1),
          rows: 1,
        };

        Input.Root(
          frame,
          {
            id: "palette-input",
            label: "Search commands",
            value: paletteQuery,
            placeholder: "Type a command or filter actions...",
            onValueChange: (val) => {
              paletteQuery = val;
              const next = filteredActions();
              if (next.length > 0) {
                paletteHighlighted = next[0]!.id;
              }
            },
            onSubmit: () => {
              const target = filteredActions().find((a) => a.id === paletteHighlighted) ?? filteredActions()[0];
              if (target) {
                executePaletteAction(target.id, frame);
              }
            },
          },
          (input) => {
            Input.Field(input, fieldRect, (field) => {
              const val = field.state.value.get();
              if (!val) {
                if (field.focused) {
                  text(frame, field.rect.x, field.rect.y, "▎", { fg: C.lavender, bg: C.inputBg, bold: true }, field.rect);
                  text(
                    frame,
                    field.rect.x + 1,
                    field.rect.y,
                    field.props.placeholder ?? "",
                    { fg: C.subtle, bg: C.inputBg },
                    field.rect,
                  );
                } else {
                  text(
                    frame,
                    field.rect.x,
                    field.rect.y,
                    field.props.placeholder ?? "",
                    { fg: C.subtle, bg: C.inputBg },
                    field.rect,
                  );
                }
              } else {
                const shown = truncate(val, Math.max(1, field.rect.columns - 1));
                const endX = text(frame, field.rect.x, field.rect.y, shown, { fg: C.text, bg: C.inputBg }, field.rect);
                if (field.focused && endX < field.rect.x + field.rect.columns) {
                  text(frame, endX, field.rect.y, "▎", { fg: C.lavender, bg: C.inputBg, bold: true }, field.rect);
                }
              }
            });
          },
        );

        text(
          frame,
          wellRect.x + wellRect.columns - countW,
          wellRect.y,
          countText,
          { fg: C.subtle, bg: C.inputBg },
          wellRect,
        );

        // Subtle horizontal divider below input well
        const divY = content.rect.y + 1;
        text(
          frame,
          content.rect.x,
          divY,
          "─".repeat(content.rect.columns),
          { fg: C.border, bg: C.elevated },
          content.rect,
        );

        // Footer bar inside dialog (last 2 rows: rule + hints)
        const modalFooterY = content.rect.y + content.rect.rows - 1;
        const modalRuleY = modalFooterY - 1;
        const listRect: Rect = {
          x: content.rect.x,
          y: divY + 1,
          columns: content.rect.columns,
          rows: Math.max(1, modalRuleY - (divY + 1)),
        };

        const listItems: ListboxItem[] = actions.map((a) => ({
          value: a.id,
          label: a.label,
        }));

        Listbox.Root(
          frame,
          {
            id: "palette-actions",
            label: "Commands",
            items: listItems,
            highlighted: paletteHighlighted,
            onHighlight: (val) => {
              paletteHighlighted = val;
            },
            onValueChange: (val) => {
              executePaletteAction(val, frame);
            },
          },
          (list) => {
            Listbox.Content(list, listRect, (lContent) => {
              if (actions.length === 0) {
                text(
                  frame,
                  lContent.rect.x + 2,
                  lContent.rect.y + 1,
                  `No commands matching "${paletteQuery}"`,
                  { fg: C.muted, bg: C.elevated, italic: true },
                  lContent.rect,
                );
                return;
              }
              for (let i = 0; i < actions.length && i < lContent.rect.rows; i++) {
                const action = actions[i]!;
                const itemRect: Rect = {
                  x: lContent.rect.x,
                  y: lContent.rect.y + i,
                  columns: lContent.rect.columns,
                  rows: 1,
                };
                Listbox.Item(
                  lContent,
                  itemRect,
                  (item) => {
                    const isHi = action.id === paletteHighlighted;
                    const bg = isHi ? C.elevatedHover : C.elevated;
                    paint(frame, item.rect, { fg: C.text, bg });

                    // Left lavender bar on active row
                    text(
                      frame,
                      item.rect.x,
                      item.rect.y,
                      isHi ? "▎" : " ",
                      { fg: isHi ? C.lavender : C.elevated, bg, bold: true },
                      item.rect,
                    );

                    // Action icon
                    text(
                      frame,
                      item.rect.x + 2,
                      item.rect.y,
                      action.icon,
                      { fg: isHi ? C.lavender : C.muted, bg, bold: isHi },
                      item.rect,
                    );

                    // Action label (with match highlights when searching)
                    const scInner = fitCell(action.shortcut, 3, "right");
                    const shortcutText = ` ${scInner} `;
                    const catText = action.category;
                    const rightReserve = widthOf(shortcutText) + widthOf(catText) + 5;
                    const labelClip: Rect = {
                      x: item.rect.x + 4,
                      y: item.rect.y,
                      columns: Math.max(8, item.rect.columns - 4 - rightReserve),
                      rows: 1,
                    };
                    if (paletteQuery.trim()) {
                      drawMatches(
                        frame,
                        labelClip.x,
                        item.rect.y,
                        action.label,
                        paletteQuery.trim(),
                        { fg: isHi ? C.text : C.subtext, bg, bold: isHi },
                        labelClip,
                        { fg: C.yellow, bg, bold: true },
                      );
                    } else {
                      text(
                        frame,
                        labelClip.x,
                        item.rect.y,
                        action.label,
                        { fg: isHi ? C.text : C.subtext, bg, bold: isHi },
                        labelClip,
                      );
                    }

                    // Category tag + shortcut keycap on right
                    const scX = item.rect.x + item.rect.columns - widthOf(shortcutText) - 1;
                    const catX = scX - widthOf(catText) - 2;
                    text(
                      frame,
                      catX,
                      item.rect.y,
                      catText,
                      { fg: isHi ? C.muted : C.subtle, bg },
                      item.rect,
                    );
                    text(
                      frame,
                      scX,
                      item.rect.y,
                      shortcutText,
                      {
                        fg: isHi ? C.lavender : C.muted,
                        bg: isHi ? C.elevated : C.panel,
                        bold: isHi,
                      },
                      item.rect,
                    );
                  },
                  { value: action.id, label: action.label },
                );
              }
            });
          },
        );

        // Modal footer divider & hints
        text(
          frame,
          content.rect.x,
          modalRuleY,
          "─".repeat(content.rect.columns),
          { fg: C.border, bg: C.elevated },
          content.rect,
        );
        const modalFooterRect: Rect = {
          x: content.rect.x,
          y: modalFooterY,
          columns: content.rect.columns,
          rows: 1,
        };
        drawPill(
          frame,
          content.rect.x + 1,
          modalFooterY,
          [
            { text: "↑/↓", style: { fg: C.lavender, bg: C.elevated, bold: true } },
            { text: " navigate  ", style: { fg: C.muted, bg: C.elevated } },
            { text: "↵", style: { fg: C.lavender, bg: C.elevated, bold: true } },
            { text: " run  ", style: { fg: C.muted, bg: C.elevated } },
            { text: "Tab", style: { fg: C.lavender, bg: C.elevated, bold: true } },
            { text: " list  ", style: { fg: C.muted, bg: C.elevated } },
            { text: "Esc", style: { fg: C.lavender, bg: C.elevated, bold: true } },
            { text: " close", style: { fg: C.muted, bg: C.elevated } },
          ],
          modalFooterRect,
        );
        const dbBadge = `${currentDb().name} `;
        text(
          frame,
          content.rect.x + content.rect.columns - widthOf(dbBadge),
          modalFooterY,
          dbBadge,
          { fg: C.sky, bg: C.elevated },
          modalFooterRect,
        );
      });
    },
  );
}

// ---------------------------------------------------------------------------
// Main Application Loop
// ---------------------------------------------------------------------------

const app = runApp({
  theme: THEME,
  mouse: true,
  view(frame) {
    const full = frame.rect;
    paint(frame, full, { fg: C.text, bg: C.base });

    const topBarRect: Rect = { x: 0, y: 0, columns: full.columns, rows: 1 };
    const bottomBarRect: Rect = { x: 0, y: Math.max(1, full.rows - 1), columns: full.columns, rows: 1 };

    drawTopBar(frame, topBarRect);

    // Workspace sits cleanly between top bar and bottom bar with 1-cell outer base margins
    const wsTop = full.rows >= 28 ? 2 : 1;
    const wsBottomPad = full.rows >= 28 ? 1 : 0;
    const wsRows = Math.max(10, full.rows - 1 - wsTop - wsBottomPad);
    const marginX = full.columns >= 80 ? 1 : 0;
    const sidebarW = Math.min(28, Math.max(22, Math.floor(full.columns * 0.24)));
    const sidebarRect: Rect = {
      x: marginX,
      y: wsTop,
      columns: sidebarW,
      rows: wsRows,
    };

    const rightX = marginX + sidebarW + 1;
    const rightW = Math.max(20, full.columns - rightX - marginX);
    const paneGap = wsRows >= 24 ? 1 : 0;
    const sqlH = Math.min(12, Math.max(8, Math.ceil(wsRows * 0.37)));
    const sqlRect: Rect = {
      x: rightX,
      y: wsTop,
      columns: rightW,
      rows: sqlH,
    };
    const resultsRect: Rect = {
      x: rightX,
      y: wsTop + sqlH + paneGap,
      columns: rightW,
      rows: Math.max(6, wsRows - sqlH - paneGap),
    };

    const table = currentTable();
    const result = activeResult(table);

    drawSidebar(frame, sidebarRect, table);
    drawSqlEditor(frame, sqlRect, table, result);
    drawResultsPanel(frame, resultsRect, table, result);
    drawBottomBar(frame, bottomBarRect);

    // Floating focus-trapped Command Palette modal
    drawCommandPalette(frame);
  },

  keys(key: Key, frame: Frame): boolean {
    if (paletteOpen) {
      return false;
    }
    if (matchesShortcut(key, "ctrl+k") || (key.name === "char" && key.text === "/" && !key.ctrl && !key.alt)) {
      openPalette(frame);
      return true;
    }
    if (matchesShortcut(key, "ctrl+r") || (key.name === "char" && key.text === "r" && !key.ctrl && !key.alt)) {
      runCounter++;
      statusMessage = `Query ran in ${activeResult(currentTable()).elapsedMs}`;
      return true;
    }
    if (key.name === "char" && key.text === "q" && !key.ctrl && !key.alt && key.alone) {
      app.stop();
      return true;
    }
    return false;
  },
});
