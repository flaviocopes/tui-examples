import {
  drawBox,
  drawMeter,
  drawSparkline,
  inset,
  matchesShortcut,
  mergeStyles,
  runApp,
  split,
  Table,
  text,
  truncate,
  type Frame,
  type TableColumn,
  type TableRow,
} from "tui";

interface ServiceInfo {
  id: string;
  name: string;
  status: "healthy" | "degraded";
  cpu: number;
  p50: number;
  p95: number;
  p99: number;
  uptime: string;
  reqPerSec: number;
  cpuHistory: number[];
  latencyHistory: number[];
}

interface Deployment {
  time: string;
  service: string;
  version: string;
  commit: string;
  author: string;
  duration: string;
  status: "succeeded" | "degraded" | "rolled back";
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function buildHistory(base: number, spread: number, min: number, max: number, count: number, seed: number): number[] {
  const rand = makeRng(seed);
  const out: number[] = [];
  let value = base;
  for (let i = 0; i < count; i++) {
    const delta = (rand() - 0.48) * spread;
    value = Math.max(min, Math.min(max, value * 0.72 + base * 0.28 + delta));
    out.push(Math.round(value));
  }
  out[out.length - 1] = base;
  return out;
}

const services: ServiceInfo[] = [
  {
    id: "api-gateway",
    name: "api-gateway",
    status: "healthy",
    cpu: 42,
    p50: 14,
    p95: 38,
    p99: 74,
    uptime: "99.98%",
    reqPerSec: 1240,
    cpuHistory: buildHistory(42, 16, 15, 85, 48, 101),
    latencyHistory: buildHistory(38, 18, 12, 95, 48, 201),
  },
  {
    id: "auth-service",
    name: "auth-service",
    status: "healthy",
    cpu: 28,
    p50: 9,
    p95: 24,
    p99: 48,
    uptime: "99.99%",
    reqPerSec: 860,
    cpuHistory: buildHistory(28, 12, 10, 65, 48, 102),
    latencyHistory: buildHistory(24, 10, 8, 60, 48, 202),
  },
  {
    id: "billing-worker",
    name: "billing-worker",
    status: "healthy",
    cpu: 35,
    p50: 22,
    p95: 64,
    p99: 118,
    uptime: "99.95%",
    reqPerSec: 310,
    cpuHistory: buildHistory(35, 18, 12, 75, 48, 103),
    latencyHistory: buildHistory(64, 24, 20, 140, 48, 203),
  },
  {
    id: "search-index",
    name: "search-index",
    status: "degraded",
    cpu: 84,
    p50: 95,
    p95: 246,
    p99: 410,
    uptime: "99.41%",
    reqPerSec: 540,
    cpuHistory: buildHistory(84, 14, 55, 98, 48, 104),
    latencyHistory: buildHistory(246, 65, 110, 420, 48, 204),
  },
  {
    id: "postgres-main",
    name: "postgres-main",
    status: "healthy",
    cpu: 51,
    p50: 6,
    p95: 19,
    p99: 41,
    uptime: "99.99%",
    reqPerSec: 2180,
    cpuHistory: buildHistory(51, 14, 25, 80, 48, 105),
    latencyHistory: buildHistory(19, 8, 5, 45, 48, 205),
  },
  {
    id: "redis-cache",
    name: "redis-cache",
    status: "healthy",
    cpu: 19,
    p50: 2,
    p95: 5,
    p99: 11,
    uptime: "100.0%",
    reqPerSec: 4620,
    cpuHistory: buildHistory(19, 8, 8, 40, 48, 106),
    latencyHistory: buildHistory(5, 3, 1, 15, 48, 206),
  },
  {
    id: "webhook-ingest",
    name: "webhook-ingest",
    status: "healthy",
    cpu: 31,
    p50: 18,
    p95: 52,
    p99: 96,
    uptime: "99.97%",
    reqPerSec: 420,
    cpuHistory: buildHistory(31, 15, 10, 70, 48, 107),
    latencyHistory: buildHistory(52, 20, 15, 120, 48, 207),
  },
  {
    id: "email-relay",
    name: "email-relay",
    status: "healthy",
    cpu: 14,
    p50: 31,
    p95: 88,
    p99: 142,
    uptime: "99.92%",
    reqPerSec: 145,
    cpuHistory: buildHistory(14, 8, 5, 38, 48, 108),
    latencyHistory: buildHistory(88, 26, 25, 165, 48, 208),
  },
];

const deployments: Deployment[] = [
  { time: "10:38 UTC", service: "api-gateway", version: "v2.14.3", commit: "a4f9c12", author: "elena", duration: "42s", status: "succeeded" },
  { time: "10:15 UTC", service: "search-index", version: "v1.8.0", commit: "8b21e04", author: "marcus", duration: "1m 18s", status: "degraded" },
  { time: "09:42 UTC", service: "billing-worker", version: "v3.2.1", commit: "c71d9e8", author: "priya", duration: "36s", status: "succeeded" },
  { time: "08:55 UTC", service: "auth-service", version: "v4.0.2", commit: "3e0ab41", author: "elena", duration: "29s", status: "succeeded" },
  { time: "07:20 UTC", service: "webhook-ingest", version: "v1.11.4", commit: "5d83b19", author: "david", duration: "34s", status: "succeeded" },
  { time: "06:48 UTC", service: "email-relay", version: "v1.4.7", commit: "f19c3d0", author: "priya", duration: "25s", status: "succeeded" },
  { time: "06:10 UTC", service: "api-gateway", version: "v2.14.2", commit: "90ab211", author: "marcus", duration: "51s", status: "rolled back" },
];

const serviceColumns: TableColumn[] = [
  { label: "Service" },
  { label: "Status", width: 8 },
  { label: "CPU", width: 5, align: "right" },
  { label: "p95", width: 6, align: "right" },
  { label: "Uptime", width: 7, align: "right" },
];

let selectedId = services[0].id;
let tickCount = 0;
const tickRng = makeRng(9001);

function pad2(n: number): string {
  return n < 10 ? "0" + String(n) : String(n);
}

function formatClock(): string {
  const now = new Date();
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
}

function padRight(s: string, width: number): string {
  const cut = truncate(s, width);
  return cut + " ".repeat(Math.max(0, width - cut.length));
}

function sampleMetrics(): void {
  tickCount++;
  for (const svc of services) {
    const cpuDelta = Math.round((tickRng() - 0.5) * 6);
    const minCpu = svc.status === "degraded" ? 72 : 8;
    const maxCpu = svc.status === "degraded" ? 96 : 70;
    svc.cpu = Math.max(minCpu, Math.min(maxCpu, svc.cpu + cpuDelta));
    svc.cpuHistory.push(svc.cpu);
    if (svc.cpuHistory.length > 48) {
      svc.cpuHistory.shift();
    }

    const latDelta = Math.round((tickRng() - 0.5) * (svc.status === "degraded" ? 24 : 8));
    const minLat = svc.status === "degraded" ? 180 : 3;
    const maxLat = svc.status === "degraded" ? 340 : 120;
    svc.p95 = Math.max(minLat, Math.min(maxLat, svc.p95 + latDelta));
    svc.p50 = Math.max(1, Math.round(svc.p95 * 0.38));
    svc.p99 = Math.round(svc.p95 * 1.75);
    svc.latencyHistory.push(svc.p95);
    if (svc.latencyHistory.length > 48) {
      svc.latencyHistory.shift();
    }
  }
}

function avgOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let total = 0;
  for (const v of values) total += v;
  return Math.round(total / values.length);
}

function maxOf(values: readonly number[]): number {
  let max = 0;
  for (const v of values) {
    if (v > max) max = v;
  }
  return max;
}

function render(frame: Frame): void {
  const { theme, styles } = frame;
  const borderStyle = styles.style(theme.border);
  const titleStyle = styles.style(theme.heading);
  const headerStyle = mergeStyles(theme.heading, theme.muted);

  const [headerRect, bodyRect, footerRect] = split(frame.rect, "rows", [1, -1, 1]);

  // Header bar
  const healthyCount = services.filter((s) => s.status === "healthy").length;
  const avgCpu = Math.round(services.reduce((acc, s) => acc + s.cpu, 0) / services.length);
  text(frame, headerRect.x + 1, headerRect.y, "Server Monitor", theme.primary, headerRect);
  const rightHeader = `${healthyCount}/${services.length} healthy  |  Avg CPU ${avgCpu}%  |  Updated ${formatClock()}`;
  const rightHeaderX = Math.max(headerRect.x + 18, headerRect.x + headerRect.columns - rightHeader.length - 1);
  text(frame, rightHeaderX, headerRect.y, rightHeader, theme.muted, headerRect);

  // Body split: top panels (services + CPU/latency stats) and bottom panel (recent deployments)
  const topHeight = Math.max(12, Math.min(15, bodyRect.rows - 10));
  const [topRect, bottomRect] = split(bodyRect, "rows", [topHeight, -1]);
  const leftWidth = Math.max(42, Math.floor(topRect.columns * 0.52));
  const [servicesRect, statsRect] = split(topRect, "columns", [leftWidth, -1]);

  // Left panel: Services table
  const servicesInner = inset(
    drawBox(frame.cells, servicesRect, {
      title: "Services",
      style: borderStyle,
      titleStyle,
    }),
    [0, 1],
  );

  const tableRows: TableRow[] = services.map((s) => ({
    value: s.id,
    cells: [s.name, s.status, `${s.cpu}%`, `${s.p95}ms`, s.uptime],
  }));

  const [tableArea, summaryArea] = split(servicesInner, "rows", [-1, 1]);
  Table.Root(
    frame,
    {
      id: "services",
      label: "Services",
      columns: serviceColumns,
      rows: tableRows,
      highlighted: selectedId,
      value: selectedId,
      onHighlight: (value) => {
        selectedId = value;
      },
      onValueChange: (value) => {
        selectedId = value;
      },
    },
    (root) => {
      Table.Content(root, tableArea);
    },
  );

  const degraded = services.length - healthyCount;
  const summaryText =
    degraded > 0
      ? `${healthyCount} healthy, ${degraded} degraded (search-index)`
      : `All ${services.length} services healthy`;
  text(
    frame,
    summaryArea.x,
    summaryArea.y,
    summaryText,
    degraded > 0 ? theme.destructive : theme.success,
    summaryArea,
  );

  // Right panel: CPU & Latency stats for selected service
  const statsInner = inset(
    drawBox(frame.cells, statsRect, {
      title: "CPU & Latency",
      style: borderStyle,
      titleStyle,
    }),
    [0, 1],
  );

  const selected = services.find((s) => s.id === selectedId) ?? services[0];
  const cpuAvg = avgOf(selected.cpuHistory);
  const cpuPeak = maxOf(selected.cpuHistory);
  const statusStyle = selected.status === "healthy" ? theme.success : theme.destructive;
  const cpuMeterStyle = selected.cpu >= 80 ? theme.destructive : theme.primary;

  let y = statsInner.y;
  const maxY = statsInner.y + statsInner.rows;

  if (y < maxY) {
    text(frame, statsInner.x, y, selected.name, theme.heading, statsInner);
    const badge = `[${selected.status}]`;
    text(frame, statsInner.x + statsInner.columns - badge.length, y, badge, statusStyle, statsInner);
    y += 2;
  }

  if (y < maxY) {
    text(frame, statsInner.x, y, "CPU Usage", theme.heading, statsInner);
    const cpuSummary = `${selected.cpu}% (avg ${cpuAvg}%, peak ${cpuPeak}%)`;
    const cpuX = Math.max(statsInner.x + 11, statsInner.x + statsInner.columns - cpuSummary.length);
    text(frame, cpuX, y, cpuSummary, theme.muted, statsInner);
    y += 1;
  }

  if (y < maxY) {
    drawMeter(frame, { x: statsInner.x, y, columns: statsInner.columns, rows: 1 }, selected.cpu / 100, {
      style: cpuMeterStyle,
    });
    y += 1;
  }

  if (y < maxY) {
    text(frame, statsInner.x, y, "CPU History", theme.muted, statsInner);
    y += 1;
  }

  if (y + 1 < maxY) {
    drawSparkline(
      frame,
      { x: statsInner.x, y, columns: statsInner.columns, rows: 2 },
      selected.cpuHistory,
      { min: 0, max: 100, style: cpuMeterStyle },
    );
    y += 3;
  }

  if (y < maxY) {
    text(frame, statsInner.x, y, "Latency", theme.heading, statsInner);
    const latSummary = `p50 ${selected.p50}ms  p95 ${selected.p95}ms  p99 ${selected.p99}ms`;
    const latX = Math.max(statsInner.x + 9, statsInner.x + statsInner.columns - latSummary.length);
    text(frame, latX, y, latSummary, theme.muted, statsInner);
    y += 1;
  }

  if (y < maxY) {
    text(frame, statsInner.x, y, "Latency History (ms)", theme.muted, statsInner);
    y += 1;
  }

  if (y + 1 < maxY) {
    drawSparkline(
      frame,
      { x: statsInner.x, y, columns: statsInner.columns, rows: 2 },
      selected.latencyHistory,
      { min: 0, style: selected.status === "degraded" ? theme.destructive : theme.code },
    );
    y += 2;
  }

  if (y < maxY) {
    text(
      frame,
      statsInner.x,
      y,
      `Throughput: ${selected.reqPerSec} req/s   Uptime: ${selected.uptime}`,
      theme.muted,
      statsInner,
    );
  }

  // Bottom panel: Recent Deployments
  const deployInner = inset(
    drawBox(frame.cells, bottomRect, {
      title: "Recent Deployments",
      style: borderStyle,
      titleStyle,
    }),
    [0, 1],
  );

  if (deployInner.rows > 0) {
    const colHeader =
      padRight("TIME", 12) +
      padRight("SERVICE", 19) +
      padRight("VERSION", 11) +
      padRight("COMMIT", 10) +
      padRight("AUTHOR", 12) +
      padRight("DURATION", 11) +
      "STATUS";
    text(frame, deployInner.x, deployInner.y, colHeader, headerStyle, deployInner);
  }

  if (deployInner.rows > 1) {
    text(
      frame,
      deployInner.x,
      deployInner.y + 1,
      "─".repeat(Math.max(0, deployInner.columns)),
      theme.muted,
      deployInner,
    );
  }

  const maxDeploys = Math.max(0, deployInner.rows - 2);
  for (let i = 0; i < Math.min(deployments.length, maxDeploys); i++) {
    const dep = deployments[i];
    const rowY = deployInner.y + 2 + i;
    const prefix =
      padRight(dep.time, 12) +
      padRight(dep.service, 19) +
      padRight(dep.version, 11) +
      padRight(dep.commit, 10) +
      padRight(dep.author, 12) +
      padRight(dep.duration, 11);
    text(frame, deployInner.x, rowY, prefix, {}, deployInner);

    const depStyle =
      dep.status === "succeeded"
        ? theme.success
        : dep.status === "degraded"
          ? theme.destructive
          : theme.code;
    text(frame, deployInner.x + prefix.length, rowY, dep.status, depStyle, deployInner);
  }

  // Footer bar
  const footerLeft = "Up/Down: select service   Ctrl+R: refresh   q: quit";
  text(frame, footerRect.x + 1, footerRect.y, footerLeft, theme.muted, footerRect);
  const footerRight = `samples: ${tickCount}`;
  text(
    frame,
    Math.max(footerRect.x + footerLeft.length + 2, footerRect.x + footerRect.columns - footerRight.length - 1),
    footerRect.y,
    footerRight,
    theme.muted,
    footerRect,
  );
}

const app = runApp({
  view: render,
  keys: (key) => {
    if (matchesShortcut(key, "q") || matchesShortcut(key, "escape") || matchesShortcut(key, "ctrl+c")) {
      clearInterval(timer);
      app.stop();
      return true;
    }
    if (matchesShortcut(key, "ctrl+r")) {
      sampleMetrics();
      app.redraw();
      return true;
    }
    return false;
  },
});

const timer = setInterval(() => {
  sampleMetrics();
  app.redraw();
}, 1000);

app.done().then(() => {
  clearInterval(timer);
});
