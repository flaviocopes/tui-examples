import {
  createMarkdown,
  drawBox,
  drawLines,
  drawMeter,
  paint,
  runApp,
  ScrollArea,
  split,
  text,
  Textarea,
  truncate,
  widthOf,
  wrap,
  type Frame,
  type Key,
  type Line,
  type Rect,
  type Span,
  type StyleInput,
  type Styles,
  type Theme,
} from "tui";

// ---------------------------------------------------------------------------
// Palette — obsidian surfaces, crisp typography, restrained electric accents
// ---------------------------------------------------------------------------

const C = {
  bg: "#0a0a0a",
  rail: "#0f0f13",
  card: "#131317",
  userCard: "#15151b",
  codeBg: "#18181f",
  chip: "#1b1b22",
  border: "#262630",
  borderActive: "#36465c",
  text: "#ededed",
  secondary: "#9ca3af",
  muted: "#6b7280",
  blue: "#52a8ff",
  blueBg: "#132235",
  emerald: "#3ecf8e",
  emeraldBg: "#11261e",
  amber: "#ffb224",
  amberBg: "#261d10",
  red: "#ff6166",
  codeText: "#c9d8ff",
} as const;

const APP_THEME: Theme = {
  primary: { fg: C.blue, bg: C.bg, bold: true },
  success: { fg: C.emerald, bg: C.bg, bold: true },
  destructive: { fg: C.red, bg: C.bg, bold: true },
  muted: { fg: C.muted, bg: C.bg },
  highlight: { fg: C.text, bg: C.chip, bold: true },
  selected: { fg: C.blue, bg: C.card, bold: true },
  code: { fg: C.codeText, bg: C.codeBg },
  link: { fg: C.blue, bg: C.bg, underline: true },
  heading: { fg: C.text, bg: C.bg, bold: true },
  border: { fg: C.border, bg: C.bg },
  match: { fg: C.bg, bg: C.amber, bold: true },
};

// ---------------------------------------------------------------------------
// Domain data — realistic 2-turn Cloudflare Worker debugging session
// ---------------------------------------------------------------------------

type Mode = "BUILD" | "PLAN";

interface ToolPill {
  kind: "read" | "edit" | "test";
  action: string;
  target: string;
  detail?: string;
  added?: number;
  removed?: number;
  passed?: string;
  duration?: string;
}

interface Turn {
  userTime: string;
  userText: string;
  tools: ToolPill[];
  codeHeader?: string;
  markdown: string;
}

interface ModifiedFile {
  status: "M" | "A";
  path: string;
  added: number;
  removed: number;
}

interface McpTool {
  name: string;
  summary: string;
}

const INITIAL_TURNS: Turn[] = [
  {
    userTime: "10:41",
    userText: "Edge cache is serving stale /api/session responses with Set-Cookie headers.",
    tools: [
      {
        kind: "read",
        action: "Read",
        target: "src/cache.ts",
        detail: "(42 lines)",
      },
    ],
    markdown:
      "Found the root cause in `src/cache.ts`: `buildCacheHeaders()` sets a public `Cache-Control: max-age=300` header even when upstream returns `Set-Cookie`.",
  },
  {
    userTime: "10:42",
    userText: "Fix src/cache.ts to bypass edge caching on Set-Cookie and run the tests.",
    tools: [
      {
        kind: "edit",
        action: "Edited",
        target: "src/cache.ts",
        added: 14,
        removed: 3,
      },
      {
        kind: "test",
        action: "npm test",
        target: "",
        passed: "18 passed",
        duration: "in 280ms",
      },
    ],
    codeHeader: "src/cache.ts",
    markdown: [
      "Updated `buildCacheHeaders()` to force private cache directives and skip the Cloudflare Cache API whenever `Set-Cookie` is present:",
      "",
      "```ts",
      'if (res.headers.has("set-cookie")) {',
      '  headers.set("Cache-Control", "private, no-store");',
      '  headers.append("Vary", "Cookie");',
      "  return new Response(res.body, { status: res.status, headers });",
      "}",
      "```",
      "",
      "- Forces `private, no-store` whenever upstream sets `Set-Cookie`",
      "- Appends `Vary: Cookie` so edge POPs never cross-serve user sessions",
      "- Skips `caches.default.put()` for personalized responses; all 18 tests pass",
    ].join("\n"),
  },
];

const INITIAL_FILES: ModifiedFile[] = [
  { status: "M", path: "src/cache.ts", added: 14, removed: 3 },
  { status: "M", path: "src/worker.ts", added: 4, removed: 1 },
  { status: "M", path: "test/cache.test.ts", added: 26, removed: 4 },
];

const MCP_TOOLS: McpTool[] = [
  { name: "ops", summary: "deploy · logs" },
  { name: "cloudflare", summary: "workers · kv" },
  { name: "git", summary: "diff · status" },
];

const INITIAL_DRAFT = "Add a regression test for stale-while-revalidate headers";

// ---------------------------------------------------------------------------
// Text & syntax helpers (no Intl / toLocaleString)
// ---------------------------------------------------------------------------

function drawRight(
  frame: Frame,
  rightEdge: number,
  y: number,
  value: string,
  style: StyleInput | number,
  clip: Rect,
): number {
  const w = widthOf(value);
  const x = Math.max(clip.x, rightEdge - w);
  text(frame, x, y, value, style, clip);
  return x;
}

const TS_KEYWORDS = new Set([
  "if",
  "else",
  "return",
  "new",
  "const",
  "let",
  "var",
  "function",
  "async",
  "await",
  "export",
  "import",
  "from",
  "true",
  "false",
  "null",
  "undefined",
  "type",
  "interface",
]);

const TS_TYPES = new Set(["Response", "Request", "Headers", "URL", "Cache", "Promise"]);

function tokenizeCodeLine(line: string, styles: Styles): Span[] {
  const spans: Span[] = [];
  const sKeyword = styles.style({ fg: C.blue, bg: C.codeBg, bold: true });
  const sType = styles.style({ fg: C.amber, bg: C.codeBg });
  const sString = styles.style({ fg: C.emerald, bg: C.codeBg });
  const sPunct = styles.style({ fg: C.secondary, bg: C.codeBg });
  const sIdent = styles.style({ fg: C.text, bg: C.codeBg });
  const sComment = styles.style({ fg: C.muted, bg: C.codeBg, italic: true });

  const push = (chunk: string, style: number) => {
    if (!chunk) return;
    const prev = spans[spans.length - 1];
    if (prev && prev.style === style) {
      prev.text += chunk;
    } else {
      spans.push({ text: chunk, style });
    }
  };

  let i = 0;
  while (i < line.length) {
    const ch = line[i] ?? "";
    if (ch === "/" && line[i + 1] === "/") {
      push(line.slice(i), sComment);
      break;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      let j = i + 1;
      while (j < line.length && line[j] !== quote) {
        if (line[j] === "\\") j++;
        j++;
      }
      if (j < line.length) j++;
      push(line.slice(i, j), sString);
      i = j;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_$]/.test(line[j] ?? "")) {
        j++;
      }
      const word = line.slice(i, j);
      if (TS_KEYWORDS.has(word)) {
        push(word, sKeyword);
      } else if (TS_TYPES.has(word)) {
        push(word, sType);
      } else {
        push(word, sIdent);
      }
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[0-9._]/.test(line[j] ?? "")) j++;
      push(line.slice(i, j), sType);
      i = j;
      continue;
    }
    if (/[(){}[\].,:;=<>&|!+\-*/?]/.test(ch)) {
      push(ch, sPunct);
      i++;
      continue;
    }
    push(ch, sIdent);
    i++;
  }
  return spans;
}

// ---------------------------------------------------------------------------
// Transcript line builder (using createMarkdown + custom cards & tool pills)
// ---------------------------------------------------------------------------

function buildToolPillSpans(pill: ToolPill, styles: Styles): { spans: Span[]; width: number } {
  const sCheck = styles.style({ fg: C.emerald, bg: C.chip, bold: true });
  const sAction = styles.style({ fg: C.text, bg: C.chip });
  const sTarget = styles.style({ fg: C.blue, bg: C.chip });
  const sDetail = styles.style({ fg: C.secondary, bg: C.chip });
  const sMuted = styles.style({ fg: C.muted, bg: C.chip });
  const sPlus = styles.style({ fg: C.emerald, bg: C.chip, bold: true });
  const sMinus = styles.style({ fg: C.red, bg: C.chip, bold: true });
  const sPass = styles.style({ fg: C.emerald, bg: C.chip });

  const spans: Span[] = [
    { text: " ", style: sAction },
    { text: "✓", style: sCheck },
    { text: " ", style: sAction },
  ];

  if (pill.kind === "read") {
    spans.push({ text: pill.action + " ", style: sAction });
    spans.push({ text: pill.target, style: sTarget });
    if (pill.detail) {
      spans.push({ text: " " + pill.detail, style: sDetail });
    }
    spans.push({ text: " ", style: sAction });
  } else if (pill.kind === "edit") {
    spans.push({ text: pill.action + " ", style: sAction });
    spans.push({ text: pill.target, style: sTarget });
    spans.push({ text: " (", style: sDetail });
    spans.push({ text: "+" + String(pill.added ?? 0), style: sPlus });
    spans.push({ text: " ", style: sDetail });
    spans.push({ text: "-" + String(pill.removed ?? 0), style: sMinus });
    spans.push({ text: ") ", style: sDetail });
  } else {
    spans.push({ text: pill.action + " ", style: sAction });
    spans.push({ text: "— ", style: sMuted });
    spans.push({ text: pill.passed ?? "", style: sPass });
    if (pill.duration) {
      spans.push({ text: " " + pill.duration, style: sDetail });
    }
    spans.push({ text: " ", style: sAction });
  }

  let width = 0;
  for (const s of spans) {
    width += widthOf(s.text);
  }
  return { spans, width };
}

function buildTranscriptLines(
  turns: readonly Turn[],
  width: number,
  styles: Styles,
  md: ReturnType<typeof createMarkdown>,
): Line[] {
  const lines: Line[] = [];
  const innerWidth = Math.max(24, width - 4); // 2-col left/right gutter

  const sCanvas = styles.style({ fg: C.text, bg: C.bg });
  const sBullet = styles.style({ fg: C.secondary, bg: C.bg });
  const sUserBar = styles.style({ fg: C.blue, bg: C.userCard });
  const sUserRole = styles.style({ fg: C.blue, bg: C.userCard, bold: true });
  const sUserTime = styles.style({ fg: C.muted, bg: C.userCard });
  const sUserText = styles.style({ fg: C.text, bg: C.userCard });
  const sUserFill = styles.style({ fg: C.userCard, bg: C.userCard });

  const sCodeBorder = styles.style({ fg: C.borderActive, bg: C.codeBg });
  const sCodeFill = styles.style({ fg: C.codeText, bg: C.codeBg });
  const sCodeHdr = styles.style({ fg: C.muted, bg: C.codeBg });
  const sCodeLang = styles.style({ fg: C.blue, bg: C.codeBg });

  const codeThemeStyleId = styles.style(APP_THEME.code);
  const gutter: Span = { text: "  ", style: sCanvas };
  const blankLine = (): Line => [{ text: " ".repeat(width), style: sCanvas }];

  // Top breathing room
  lines.push(blankLine());

  for (let t = 0; t < turns.length; t++) {
    const turn = turns[t]!;

    // 1. User message card (#15151b surface with subtle blue left accent bar)
    const cardWidth = innerWidth;
    const textWidth = Math.max(16, cardWidth - 3);
    const wrappedUser = wrap(turn.userText, textWidth);

    // Card header row: "▎ You  10:41"
    const headerLeft = " You";
    const headerRight = turn.userTime + " ";
    const headerGap = Math.max(
      1,
      cardWidth - 1 - widthOf(headerLeft) - widthOf(headerRight),
    );
    lines.push([
      gutter,
      { text: "▎", style: sUserBar },
      { text: headerLeft, style: sUserRole },
      { text: " ".repeat(headerGap), style: sUserFill },
      { text: headerRight, style: sUserTime },
    ]);

    for (const uLine of wrappedUser) {
      const body = " " + uLine;
      const fill = Math.max(0, cardWidth - 1 - widthOf(body));
      lines.push([
        gutter,
        { text: "▎", style: sUserBar },
        { text: body, style: sUserText },
        { text: " ".repeat(fill), style: sUserFill },
      ]);
    }

    lines.push(blankLine());

    // 2. Compact styled tool-call pills on #1b1b22
    if (turn.tools.length > 0) {
      const builtPills = turn.tools.map((p) => buildToolPillSpans(p, styles));
      const rowSpans: Span[] = [gutter];
      let used = 0;
      for (let i = 0; i < builtPills.length; i++) {
        const pill = builtPills[i]!;
        const sepWidth = used > 0 ? 2 : 0;
        if (used > 0 && used + sepWidth + pill.width > innerWidth) {
          lines.push([...rowSpans]);
          lines.push(blankLine());
          rowSpans.length = 0;
          rowSpans.push(gutter);
          used = 0;
        }
        if (used > 0) {
          rowSpans.push({ text: "  ", style: sCanvas });
          used += 2;
        }
        for (const sp of pill.spans) {
          rowSpans.push(sp);
        }
        used += pill.width;
      }
      if (rowSpans.length > 1) {
        lines.push(rowSpans);
      }
      lines.push(blankLine());
    }

    // 3. Assistant Markdown response via createMarkdown
    const rawMdLines = md.lines(turn.markdown, innerWidth);
    let inCodeBlock = false;
    const codeSlabWidth = Math.max(20, innerWidth - 2);

    for (let i = 0; i < rawMdLines.length; i++) {
      const row = rawMdLines[i]!;
      const isCodeRow =
        row.length === 2 &&
        row[0]?.text === "  " &&
        row[0]?.style === 0 &&
        row[1]?.style === codeThemeStyleId;

      if (isCodeRow) {
        if (!inCodeBlock) {
          inCodeBlock = true;
          if (turn.codeHeader) {
            const label = " " + turn.codeHeader;
            const lang = "ts ";
            const gap = Math.max(1, codeSlabWidth - 1 - widthOf(label) - widthOf(lang));
            lines.push([
              gutter,
              { text: "  ", style: sCanvas },
              { text: "▎", style: sCodeBorder },
              { text: label, style: sCodeHdr },
              { text: " ".repeat(gap), style: sCodeFill },
              { text: lang, style: sCodeLang },
            ]);
          }
        }

        const codeText = row[1]!.text;
        const innerCodeRoom = Math.max(1, codeSlabWidth - 3);
        const clipped = truncate(codeText, innerCodeRoom);
        const tokens = tokenizeCodeLine(clipped, styles);
        const usedCols = 2 + widthOf(clipped);
        const trail = Math.max(0, codeSlabWidth - 1 - usedCols);
        lines.push([
          gutter,
          { text: "  ", style: sCanvas },
          { text: "▎", style: sCodeBorder },
          { text: " ", style: sCodeFill },
          ...tokens,
          { text: " ".repeat(trail + 1), style: sCodeFill },
        ]);
        continue;
      }

      inCodeBlock = false;

      if (row.length === 0) {
        lines.push(blankLine());
        continue;
      }

      const mapped: Span[] = [gutter];
      for (const span of row) {
        // Ensure explicit obsidian bg on default spans from createMarkdown
        const style = span.style === 0 ? sCanvas : span.style;
        if (span.text === "• ") {
          mapped.push({ text: "• ", style: sBullet });
        } else {
          mapped.push({ text: span.text, style });
        }
      }
      lines.push(mapped);
    }

    if (t < turns.length - 1) {
      lines.push(blankLine());
    }
  }

  lines.push(blankLine());
  return lines;
}

// ---------------------------------------------------------------------------
// Textarea custom renderer (keeps #131317 interior bg + crisp beam cursor)
// ---------------------------------------------------------------------------

function wrapTextareaRows(
  value: string,
  columns: number,
): Array<{ start: number; end: number }> {
  const room = Math.max(1, columns);
  const rows: Array<{ start: number; end: number }> = [];
  let start = 0;
  while (true) {
    const nl = value.indexOf("\n", start);
    const stop = nl < 0 ? value.length : nl;
    let rowStart = start;
    let used = 0;
    let breakAt = -1;
    let at = start;
    while (at < stop) {
      const ch = value[at] ?? "";
      const w = widthOf(ch);
      const isSpace = ch === " ";
      if (used + w > room && !isSpace && at > rowStart) {
        const cut = breakAt > rowStart ? breakAt : at;
        rows.push({ start: rowStart, end: cut });
        used = widthOf(value.slice(cut, at));
        rowStart = cut;
        breakAt = -1;
      }
      used += w;
      at++;
      if (isSpace) {
        breakAt = at;
      }
    }
    rows.push({ start: rowStart, end: stop });
    if (nl < 0) return rows;
    start = nl + 1;
  }
}

// ---------------------------------------------------------------------------
// Application state & main UI loop
// ---------------------------------------------------------------------------

let mode: Mode = "BUILD";
let draft = INITIAL_DRAFT;
const turns: Turn[] = [...INITIAL_TURNS];
const modifiedFiles: ModifiedFile[] = [...INITIAL_FILES];
let contextTokensK = 46;
const contextMaxK = 200;
let promptTokensK = 34;
let cachedTokensK = 12;
let costCents = 8;
let testCount = 18;
let lastDurationMs = 280;
let initializedFocus = false;
let transcriptOffset = 0;
let transcriptMaxOffset = 0;
let pendingScrollToEnd = false;

let markdownCache: ReturnType<typeof createMarkdown> | null = null;
let markdownStyles: Styles | null = null;

function getMarkdown(styles: Styles): ReturnType<typeof createMarkdown> {
  if (!markdownCache || markdownStyles !== styles) {
    markdownCache = createMarkdown(styles, APP_THEME);
    markdownStyles = styles;
  }
  return markdownCache;
}

function submitDraft(value: string): void {
  const trimmed = value.trim();
  if (!trimmed) return;
  draft = "";
  const nextMinute = 42 + turns.length - 1;
  const timeStr = "10:" + String(nextMinute).padStart(2, "0");

  if (mode === "PLAN") {
    turns.push({
      userTime: timeStr,
      userText: trimmed,
      tools: [
        {
          kind: "read",
          action: "Read",
          target: "test/cache.test.ts",
          detail: "(64 lines)",
        },
      ],
      markdown: [
        "Plan ready before editing:",
        "",
        "- Add a test asserting `stale-while-revalidate=60` is preserved for anonymous GETs",
        "- Verify `Set-Cookie` responses drop `stale-while-revalidate` and enforce `private, no-store`",
      ].join("\n"),
    });
    contextTokensK = Math.min(contextMaxK, contextTokensK + 6);
    promptTokensK += 4;
    cachedTokensK += 2;
    costCents += 1;
  } else {
    testCount += 2;
    lastDurationMs = 295;
    turns.push({
      userTime: timeStr,
      userText: trimmed,
      tools: [
        {
          kind: "edit",
          action: "Edited",
          target: "test/cache.test.ts",
          added: 18,
          removed: 0,
        },
        {
          kind: "test",
          action: "npm test",
          target: "",
          passed: String(testCount) + " passed",
          duration: "in " + String(lastDurationMs) + "ms",
        },
      ],
      codeHeader: "test/cache.test.ts",
      markdown: [
        "Added regression coverage for `stale-while-revalidate` headers:",
        "",
        "```ts",
        'expect(res.headers.get("Cache-Control")).toBe("public, max-age=300, stale-while-revalidate=60");',
        "```",
        "",
        "- Anonymous responses keep `stale-while-revalidate=60` intact",
        "- Authenticated responses with `Set-Cookie` strip it and return `private, no-store`",
      ].join("\n"),
    });
    const testEntry = modifiedFiles.find((f) => f.path === "test/cache.test.ts");
    if (testEntry) {
      testEntry.added += 18;
    }
    contextTokensK = Math.min(contextMaxK, contextTokensK + 9);
    promptTokensK += 6;
    cachedTokensK += 3;
    costCents += 2;
  }
  pendingScrollToEnd = true;
}

function drawHeader(frame: Frame, rect: Rect, mainWidth: number): void {
  paint(frame, rect, { fg: C.text, bg: C.card });

  // Left: subtle brand glyph + workspace name + git branch pill + session name
  let x = rect.x + 2;
  x = text(frame, x, rect.y, "◆", { fg: C.blue, bg: C.card, bold: true }, rect);
  x = text(frame, x + 1, rect.y, "flaviocopes.com", { fg: C.text, bg: C.card, bold: true }, rect);

  x += 2;
  x = text(frame, x, rect.y, " ", { fg: C.emerald, bg: C.chip }, rect);
  x = text(frame, x, rect.y, "●", { fg: C.emerald, bg: C.chip }, rect);
  x = text(frame, x, rect.y, " main ", { fg: C.text, bg: C.chip }, rect);

  x += 2;
  text(
    frame,
    x,
    rect.y,
    "worker-cache-fix",
    { fg: C.muted, bg: C.card },
    rect,
  );

  // Right: active mode pill ([BUILD] or [PLAN])
  const modeLabel = mode === "BUILD" ? " [BUILD] " : " [PLAN] ";
  const modeStyle: StyleInput =
    mode === "BUILD"
      ? { fg: C.blue, bg: C.blueBg, bold: true }
      : { fg: C.amber, bg: C.amberBg, bold: true };
  const pillX = drawRight(frame, rect.x + rect.columns - 2, rect.y, modeLabel, modeStyle, rect);

  const otherLabel = mode === "BUILD" ? "PLAN" : "BUILD";
  drawRight(
    frame,
    pillX - 2,
    rect.y,
    "Tab → " + otherLabel,
    { fg: C.muted, bg: C.card },
    rect,
  );

  // Hairline rule directly beneath header with T-junction above vertical rail divider
  const ruleY = rect.y + 1;
  if (ruleY < frame.rect.rows) {
    const ruleRect: Rect = { x: 0, y: ruleY, columns: frame.rect.columns, rows: 1 };
    const leftRule = "─".repeat(Math.max(0, mainWidth));
    const rightRule = "─".repeat(Math.max(0, frame.rect.columns - mainWidth - 1));
    text(
      frame,
      0,
      ruleY,
      leftRule + "┬" + rightRule,
      { fg: C.border, bg: C.bg },
      ruleRect,
    );
  }
}

function drawRightRail(frame: Frame, rect: Rect): void {
  paint(frame, rect, { fg: C.text, bg: C.rail });
  if (rect.columns < 16 || rect.rows < 16) return;

  const padX = 2;
  const rx = rect.x + padX;
  const rw = Math.max(10, rect.columns - padX * 2);
  const rightEdge = rx + rw;
  const rule = "─".repeat(rw);
  const clip: Rect = { x: rx, y: rect.y, columns: rw, rows: rect.rows };

  let y = rect.y + 1;

  // --- MODEL SECTION ---
  text(frame, rx, y, "MODEL", { fg: C.muted, bg: C.rail, bold: true }, clip);
  const readyLabel = "● Active";
  drawRight(frame, rightEdge, y, "Active", { fg: C.secondary, bg: C.rail }, clip);
  text(
    frame,
    rightEdge - widthOf(readyLabel),
    y,
    "●",
    { fg: C.emerald, bg: C.rail },
    clip,
  );
  y += 2;

  // Elevated Model Card (#131317)
  const cardRect: Rect = { x: rx, y, columns: rw, rows: 3 };
  paint(frame, cardRect, { fg: C.text, bg: C.card });

  // Row 0 of card: Model name + version chip
  text(frame, rx + 1, y, "Claude Sonnet", { fg: C.text, bg: C.card, bold: true }, cardRect);
  drawRight(frame, rightEdge - 1, y, " 4.5 ", { fg: C.blue, bg: C.chip, bold: true }, cardRect);

  // Row 1 of card: Session subtitle + speed
  text(frame, rx + 1, y + 1, "Worker Debug", { fg: C.secondary, bg: C.card }, cardRect);
  drawRight(
    frame,
    rightEdge - 1,
    y + 1,
    "~" + String(lastDurationMs) + "ms",
    { fg: C.muted, bg: C.card },
    cardRect,
  );

  // Row 2 of card: Mode status
  text(frame, rx + 1, y + 2, "Mode", { fg: C.muted, bg: C.card }, cardRect);
  const modeDesc = mode === "BUILD" ? "Build · auto-edit" : "Plan · read-only";
  drawRight(
    frame,
    rightEdge - 1,
    y + 2,
    modeDesc,
    { fg: mode === "BUILD" ? C.blue : C.amber, bg: C.card },
    cardRect,
  );

  y += 4;
  text(frame, rx, y, rule, { fg: C.border, bg: C.rail }, clip);
  y += 2;

  // --- CONTEXT WINDOW SECTION ---
  const pct = Math.round((contextTokensK / contextMaxK) * 100);
  text(frame, rx, y, "CONTEXT WINDOW", { fg: C.muted, bg: C.rail, bold: true }, clip);
  drawRight(frame, rightEdge, y, String(pct) + "%", { fg: C.blue, bg: C.rail, bold: true }, clip);
  y += 2;

  drawMeter(
    frame,
    { x: rx, y, columns: rw, rows: 1 },
    contextTokensK / contextMaxK,
    {
      style: { fg: C.blue, bg: C.rail },
      track: { fg: C.border, bg: C.rail },
    },
  );
  y += 1;

  // '46k / 200k tokens · 23%'
  let cx = rx;
  cx = text(frame, cx, y, String(contextTokensK) + "k", { fg: C.text, bg: C.rail, bold: true }, clip);
  cx = text(
    frame,
    cx,
    y,
    " / " + String(contextMaxK) + "k tokens · ",
    { fg: C.secondary, bg: C.rail },
    clip,
  );
  text(frame, cx, y, String(pct) + "%", { fg: C.blue, bg: C.rail }, clip);
  y += 1;

  const costDollars = "0." + String(costCents).padStart(2, "0");
  text(
    frame,
    rx,
    y,
    "Input " + String(promptTokensK) + "k · Cache " + String(cachedTokensK) + "k · $" + costDollars,
    { fg: C.muted, bg: C.rail },
    clip,
  );

  y += 2;
  text(frame, rx, y, rule, { fg: C.border, bg: C.rail }, clip);
  y += 2;

  // --- MODIFIED FILES SECTION ---
  text(frame, rx, y, "MODIFIED FILES", { fg: C.muted, bg: C.rail, bold: true }, clip);
  drawRight(
    frame,
    rightEdge,
    y,
    String(modifiedFiles.length) + " files",
    { fg: C.secondary, bg: C.rail },
    clip,
  );
  y += 2;

  let totalAdded = 0;
  let totalRemoved = 0;
  for (const f of modifiedFiles) {
    totalAdded += f.added;
    totalRemoved += f.removed;
    const statusColor = f.status === "A" ? C.emerald : C.amber;
    const plusStr = "+" + String(f.added);
    const minusStr = "-" + String(f.removed);
    const statsWidth = widthOf(plusStr) + 1 + widthOf(minusStr);
    const pathRoom = Math.max(8, rw - 2 - statsWidth - 1);

    text(frame, rx, y, f.status, { fg: statusColor, bg: C.rail, bold: true }, clip);
    text(
      frame,
      rx + 2,
      y,
      truncate(f.path, pathRoom),
      { fg: C.text, bg: C.rail },
      clip,
    );

    const minusX = drawRight(frame, rightEdge, y, minusStr, { fg: C.red, bg: C.rail }, clip);
    drawRight(frame, minusX - 1, y, plusStr, { fg: C.emerald, bg: C.rail }, clip);
    y += 1;
  }

  text(frame, rx, y, "Total diff", { fg: C.muted, bg: C.rail }, clip);
  const totMinus = "-" + String(totalRemoved);
  const totPlus = "+" + String(totalAdded);
  const totMinusX = drawRight(frame, rightEdge, y, totMinus, { fg: C.red, bg: C.rail, bold: true }, clip);
  drawRight(frame, totMinusX - 1, y, totPlus, { fg: C.emerald, bg: C.rail, bold: true }, clip);

  y += 2;
  text(frame, rx, y, rule, { fg: C.border, bg: C.rail }, clip);
  y += 2;

  // --- CONNECTED MCP TOOLS SECTION ---
  text(frame, rx, y, "CONNECTED MCP TOOLS", { fg: C.muted, bg: C.rail, bold: true }, clip);
  drawRight(
    frame,
    rightEdge,
    y,
    String(MCP_TOOLS.length) + " online",
    { fg: C.emerald, bg: C.rail },
    clip,
  );
  y += 2;

  for (const tool of MCP_TOOLS) {
    if (y >= rect.y + rect.rows - 2) break;
    text(frame, rx, y, "●", { fg: C.emerald, bg: C.rail }, clip);
    text(frame, rx + 2, y, tool.name, { fg: C.text, bg: C.rail, bold: true }, clip);
    drawRight(frame, rightEdge, y, tool.summary, { fg: C.muted, bg: C.rail }, clip);
    y += 1;
  }

  // Bottom anchored test status strip aligned with composer/footer baseline
  const bottomY = rect.y + rect.rows - 1;
  if (bottomY - 1 > y) {
    text(frame, rx, bottomY - 1, rule, { fg: C.border, bg: C.rail }, clip);
    text(frame, rx, bottomY, "✓", { fg: C.emerald, bg: C.rail, bold: true }, clip);
    text(
      frame,
      rx + 2,
      bottomY,
      String(testCount) + "/" + String(testCount) + " tests passing",
      { fg: C.secondary, bg: C.rail },
      clip,
    );
    drawRight(
      frame,
      rightEdge,
      bottomY,
      String(lastDurationMs) + "ms",
      { fg: C.muted, bg: C.rail },
      clip,
    );
  }
}

function drawComposer(frame: Frame, boxRect: Rect, footerRect: Rect): void {
  const outerBox: Rect = {
    x: boxRect.x + 2,
    y: boxRect.y,
    columns: Math.max(20, boxRect.columns - 4),
    rows: boxRect.rows,
  };

  // Paint elevated composer interior (#131317) inside rounded border on #0a0a0a
  const borderStyle = frame.styles.style({
    fg: mode === "BUILD" ? C.borderActive : C.amber,
    bg: C.bg,
  });
  const inner = drawBox(frame.cells, outerBox, {
    border: "rounded",
    style: borderStyle,
  });
  paint(frame, inner, { fg: C.text, bg: C.card });

  // Prompt chevron on input row
  const promptColor = mode === "BUILD" ? C.blue : C.amber;
  text(frame, inner.x + 1, inner.y, "›", { fg: promptColor, bg: C.card, bold: true }, inner);

  const fieldRect: Rect = {
    x: inner.x + 3,
    y: inner.y,
    columns: Math.max(8, inner.columns - 4),
    rows: 1,
  };

  Textarea.Root(
    frame,
    {
      id: "composer",
      label: "Prompt",
      value: draft,
      placeholder: "Ask a follow-up or describe a change...",
      onValueChange: (next, details) => {
        if (draft === "" && next === "q" && details.source === "keyboard" && details.key?.alone) {
          details.cancel();
          app.stop();
          return;
        }
        draft = next;
      },
      onSubmit: (value) => {
        submitDraft(value);
      },
    },
    (root) => {
      Textarea.Field(root, fieldRect, (field) => {
        const { x, y, columns } = field.rect;
        const value = field.state.value.get();
        const cursor = Math.max(0, Math.min(value.length, field.state.cursor));
        field.state.cursor = cursor;
        field.state.columns = Math.max(1, columns);

        if (!value) {
          text(
            field.frame,
            x,
            y,
            field.props.placeholder ?? "",
            { fg: C.muted, bg: C.card },
            field.rect,
          );
          if (field.focused) {
            text(field.frame, x, y, "▏", { fg: promptColor, bg: C.card }, field.rect);
          }
          return;
        }

        const rows = wrapTextareaRows(value, columns);
        let at = 0;
        for (let i = 0; i < rows.length; i++) {
          if (rows[i]!.start <= cursor) at = i;
        }
        const row = rows[at] ?? { start: 0, end: value.length };
        const slice = value.slice(row.start, row.end);
        const relCursor = cursor - row.start;

        if (!field.focused) {
          text(field.frame, x, y, slice, { fg: C.text, bg: C.card }, field.rect);
          return;
        }

        const before = slice.slice(0, relCursor);
        const under = slice.slice(relCursor, relCursor + 1);
        const after = slice.slice(relCursor + 1);
        let cx = x;
        if (before) {
          cx = text(field.frame, cx, y, before, { fg: C.text, bg: C.card }, field.rect);
        }
        if (under) {
          cx = text(
            field.frame,
            cx,
            y,
            under,
            { fg: C.bg, bg: promptColor, bold: true },
            field.rect,
          );
          if (after) {
            text(field.frame, cx, y, after, { fg: C.text, bg: C.card }, field.rect);
          }
        } else {
          text(field.frame, cx, y, "▏", { fg: promptColor, bg: C.card }, field.rect);
        }
      });
    },
  );

  // Subtle composer action bar on inner row 1 (inside the rounded card)
  if (inner.rows >= 2) {
    const barY = inner.y + 1;
    const modeChip = mode === "BUILD" ? " [BUILD] " : " [PLAN] ";
    const modeChipStyle: StyleInput =
      mode === "BUILD"
        ? { fg: C.blue, bg: C.blueBg, bold: true }
        : { fg: C.amber, bg: C.amberBg, bold: true };
    let bx = inner.x + 1;
    bx = text(frame, bx, barY, modeChip, modeChipStyle, inner);
    text(
      frame,
      bx + 1,
      barY,
      mode === "BUILD" ? "Direct edits enabled" : "Read-only architecture mode",
      { fg: C.muted, bg: C.card },
      inner,
    );

    const sendHint = "Enter ↵";
    drawRight(frame, inner.x + inner.columns - 1, barY, sendHint, { fg: C.secondary, bg: C.card }, inner);
  }

  // Muted shortcut footer directly beneath composer box
  const fy = footerRect.y;
  let fx = footerRect.x + 2;
  const shortcuts: ReadonlyArray<[string, string]> = [
    ["Enter", "send"],
    ["Tab", "switch mode"],
    ["↑/↓", "scroll"],
    ["q", "quit"],
  ];
  for (let i = 0; i < shortcuts.length; i++) {
    const [k, label] = shortcuts[i]!;
    if (i > 0) {
      fx = text(frame, fx, fy, " · ", { fg: C.muted, bg: C.bg }, footerRect);
    }
    fx = text(frame, fx, fy, k, { fg: C.secondary, bg: C.bg }, footerRect);
    fx = text(frame, fx, fy, " " + label, { fg: C.muted, bg: C.bg }, footerRect);
  }
}

const app = runApp({
  theme: APP_THEME,
  mouse: true,
  view: (frame) => {
    // Keep composer focused on first frame; intercept Tab focus cycle to toggle [BUILD] / [PLAN]
    if (!initializedFocus) {
      initializedFocus = true;
      frame.focused = "composer/field";
    } else if (frame.focused === "transcript/viewport") {
      mode = mode === "BUILD" ? "PLAN" : "BUILD";
      frame.focused = "composer/field";
    }

    // Fill entire canvas with obsidian #0a0a0a
    paint(frame, frame.rect, { fg: C.text, bg: C.bg });

    const [headerRect, ruleSpacer, bodyRect] = split(frame.rect, "rows", [1, 1, -1]);
    const [mainRect, dividerRect, railRect] = split(bodyRect!, "columns", [-7, 1, -3]);

    // Header + hairline divider
    drawHeader(frame, headerRect!, mainRect!.columns);
    void ruleSpacer;

    // Vertical separator between main column and right rail
    const divStyle = frame.styles.style({ fg: C.border, bg: C.bg });
    for (let y = dividerRect!.y; y < dividerRect!.y + dividerRect!.rows; y++) {
      text(frame, dividerRect!.x, y, "│", divStyle, dividerRect!);
    }

    // Main column layout: Transcript | 1-row breathing gap | 4-row Composer | 1-row Footer
    const [transcriptRect, gapRect, composerRect, footerRect] = split(
      mainRect!,
      "rows",
      [-1, 1, 4, 1],
    );
    void gapRect;

    const md = getMarkdown(frame.styles);
    const transcriptLines = buildTranscriptLines(
      turns,
      Math.max(24, transcriptRect!.columns),
      frame.styles,
      md,
    );

    transcriptMaxOffset = Math.max(0, transcriptLines.length - transcriptRect!.rows);
    if (pendingScrollToEnd) {
      transcriptOffset = transcriptMaxOffset;
      pendingScrollToEnd = false;
    } else {
      transcriptOffset = Math.max(0, Math.min(transcriptOffset, transcriptMaxOffset));
    }

    ScrollArea.Root(
      frame,
      {
        id: "transcript",
        label: "Conversation Transcript",
        total: transcriptLines.length,
        offset: transcriptOffset,
        onOffsetChange: (next) => {
          transcriptOffset = next;
        },
      },
      (scroll) => {
        ScrollArea.Viewport(scroll, transcriptRect!, (viewport) => {
          drawLines(frame, viewport.rect, transcriptLines, viewport.api.offset());
        });
      },
    );

    drawComposer(frame, composerRect!, footerRect!);
    drawRightRail(frame, railRect!);
  },
  keys: (key: Key) => {
    if (key.name === "up" && !key.ctrl && !key.alt) {
      if (transcriptOffset > 0) {
        transcriptOffset--;
        return true;
      }
      return false;
    }
    if (key.name === "down" && !key.ctrl && !key.alt) {
      if (transcriptOffset < transcriptMaxOffset) {
        transcriptOffset++;
        return true;
      }
      return false;
    }
    if (key.name === "pageup") {
      transcriptOffset = Math.max(0, transcriptOffset - 8);
      return true;
    }
    if (key.name === "pagedown") {
      transcriptOffset = Math.min(transcriptMaxOffset, transcriptOffset + 8);
      return true;
    }
    if (key.name === "escape" || (key.ctrl && key.name === "char" && key.text === "q")) {
      app.stop();
      return true;
    }
    return false;
  },
});
