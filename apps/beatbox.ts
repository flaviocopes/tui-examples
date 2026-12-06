import {
  createCanvas,
  drawBox,
  drawCanvas,
  drawMeter,
  paint,
  runApp,
  split,
  text,
  type Color,
  type Frame,
  type Key,
  type Rect,
} from "tui";

// ── Palette (Hardware-Synth Dark + Luminous Neon Accents) ──────────────────
const CHASSIS_BG = "#09090d";
const PANEL_BG = "#12121a";
const PAD_OFF_BG = "#1b1b26";
const PAD_OFF_BEAT_BG = "#212130";
const BORDER = "#252536";

const CYAN = "#22d3ee";
const VIOLET = "#a855f7";
const CORAL = "#fb7185";
const AMBER = "#fbbf24";
const EMERALD = "#34d399";

const TEXT_PRI = "#f4f4f8";
const TEXT_SEC = "#9e9eb8";
const TEXT_DIM = "#5d5d7a";
const TEXT_FAINT = "#383850";

const OLED_BG = 0x0b0b13;
const GRID_LINE = 0x151524;
const GRID_TICK = 0x1f1f34;
const GRID_VERT = 0x121220;

// ── Track Configuration ────────────────────────────────────────────────────
interface TrackDef {
  name: string;
  tag: string;
  accent: Color;
  fill: Color;
  bright: Color;
  ledHi: Color;
  tintBg: Color;
  steps: boolean[];
}

const TRACKS: TrackDef[] = [
  {
    name: "KICK",
    tag: "KIK",
    accent: CORAL,
    fill: "#d94664",
    bright: "#ff9eb0",
    ledHi: "#ffe4e8",
    tintBg: "#26121b",
    // Driving electro-techno kick: hits steps 1, 5, 7, 9, 13, 15
    steps: [
      true, false, false, false,
      true, false, true, false,
      true, false, false, false,
      true, false, true, false,
    ],
  },
  {
    name: "SNARE",
    tag: "SNR",
    accent: AMBER,
    fill: "#d49412",
    bright: "#fde067",
    ledHi: "#fef6d4",
    tintBg: "#261e0e",
    // Crisp 2 & 4 backbeat + ghost hits
    steps: [
      false, false, false, false,
      true, false, false, false,
      false, false, true, false,
      true, false, false, true,
    ],
  },
  {
    name: "HI-HAT",
    tag: "HAT",
    accent: CYAN,
    fill: "#0d9ec0",
    bright: "#7cebfb",
    ledHi: "#d8f9ff",
    tintBg: "#0d222b",
    // Syncopated electro 16th-note groove
    steps: [
      true, false, true, true,
      false, true, true, false,
      true, false, true, true,
      false, true, true, false,
    ],
  },
  {
    name: "ACID BASS",
    tag: "303",
    accent: EMERALD,
    fill: "#13a36e",
    bright: "#79f0c4",
    ledHi: "#d6fced",
    tintBg: "#0e261d",
    // Hypnotic TB-303 bassline
    steps: [
      true, true, false, true,
      false, true, true, true,
      false, true, true, false,
      false, true, false, true,
    ],
  },
];

// ── Synth Engine & Sequencer State ─────────────────────────────────────────
const BANDS = 32;
const STEPS = 16;

let playing = true;
let bpm = 128;
let swing = 18;
let cutoff = 74;
let reverb = 38;

let cursorTrack = 2; // HI-HAT
let cursorStep = 10; // Cleanly separated from playhead at ~0.9s (step ~6..7)

// Sequencer phase clock (in fractional 16th-note steps)
let stepPhase = 0.0;
let currentStep = 0;
let lastTriggeredStep = -1;

// Real-time DSP-style envelopes for spectrum + VU + waveform
const bandLevel = new Float64Array(BANDS);
const bandPeak = new Float64Array(BANDS);
const peakHold = new Float64Array(BANDS);

// Voice transient envelopes (kick, snare, hat, acid)
let envKick = 0.72;
let envSnare = 0.35;
let envHat = 0.52;
let envAcid = 0.68;

let vuLeft = 0.74;
let vuRight = 0.70;
let vuPeakL = 0.84;
let vuPeakR = 0.80;
let simTime = 0.0;

// ── Color Utilities (Pure Arithmetic, No Intl) ─────────────────────────────
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function rgbPack(r: number, g: number, b: number): number {
  const ri = r < 0 ? 0 : r > 255 ? 255 : Math.round(r);
  const gi = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
  const bi = b < 0 ? 0 : b > 255 ? 255 : Math.round(b);
  return (ri << 16) | (gi << 8) | bi;
}

function lerpRgb(c1: number, c2: number, t: number): number {
  const k = clamp01(t);
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;
  return rgbPack(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

function scaleRgb(c: number, factor: number): number {
  const r = ((c >> 16) & 0xff) * factor;
  const g = ((c >> 8) & 0xff) * factor;
  const b = (c & 0xff) * factor;
  return rgbPack(r, g, b);
}

function addRgb(base: number, glow: number, strength: number): number {
  const r = ((base >> 16) & 0xff) + ((glow >> 16) & 0xff) * strength;
  const g = ((base >> 8) & 0xff) + ((glow >> 8) & 0xff) * strength;
  const b = (base & 0xff) + (glow & 0xff) * strength;
  return rgbPack(r, g, b);
}

function pad2(n: number): string {
  const v = Math.floor(n);
  return v < 10 ? "0" + String(v) : String(v);
}

function formatDb(linear: number): string {
  const clamped = Math.max(0.01, Math.min(1.0, linear));
  const db = 20 * Math.log10(clamped);
  const tenths = Math.round(db * 10);
  const absTenths = Math.abs(tenths);
  const whole = Math.floor(absTenths / 10);
  const frac = absTenths % 10;
  const sign = tenths < 0 ? "-" : " ";
  return sign + String(whole) + "." + String(frac);
}

// Precompute smooth vertical spectrum gradient LUT (deep emerald -> cyan -> violet -> hot coral)
const GRAD_STOPS: readonly { at: number; color: number }[] = [
  { at: 0.0, color: 0x076e52 },
  { at: 0.20, color: 0x10b981 },
  { at: 0.34, color: 0x34d399 },
  { at: 0.50, color: 0x22d3ee },
  { at: 0.68, color: 0xa855f7 },
  { at: 0.84, color: 0xfb7185 },
  { at: 1.0, color: 0xffb3c1 },
];

function sampleSpectrumGradient(u: number): number {
  const t = clamp01(u);
  for (let i = 0; i < GRAD_STOPS.length - 1; i++) {
    const a = GRAD_STOPS[i]!;
    const b = GRAD_STOPS[i + 1]!;
    if (t >= a.at && t <= b.at) {
      const span = b.at - a.at;
      const local = span > 0 ? (t - a.at) / span : 0;
      return lerpRgb(a.color, b.color, local);
    }
  }
  return GRAD_STOPS[GRAD_STOPS.length - 1]!.color;
}

const GRAD_LUT_SIZE = 64;
const gradLutMain = new Int32Array(GRAD_LUT_SIZE);
const gradLutRight = new Int32Array(GRAD_LUT_SIZE);
const gradLutTop = new Int32Array(GRAD_LUT_SIZE);

for (let i = 0; i < GRAD_LUT_SIZE; i++) {
  const u = i / (GRAD_LUT_SIZE - 1);
  const c = sampleSpectrumGradient(u);
  gradLutMain[i] = c;
  gradLutRight[i] = scaleRgb(c, 0.86);
  gradLutTop[i] = lerpRgb(c, 0xffffff, 0.22);
}

// ── Audio Spectrum & Envelope Simulation ───────────────────────────────────
function gaussian(x: number, center: number, sigma: number): number {
  const d = (x - center) / sigma;
  return Math.exp(-0.5 * d * d);
}

function triggerStep(stepIdx: number): void {
  if (TRACKS[0]!.steps[stepIdx]) {
    envKick = 1.0;
  }
  if (TRACKS[1]!.steps[stepIdx]) {
    envSnare = 1.0;
  }
  if (TRACKS[2]!.steps[stepIdx]) {
    envHat = 0.92;
  }
  if (TRACKS[3]!.steps[stepIdx]) {
    envAcid = 0.96;
  }
}

function stepAudioPhysics(dtSec: number): void {
  const dt = Math.min(0.06, Math.max(0.001, dtSec));
  simTime += dt;

  if (playing) {
    const stepsPerSec = (bpm / 60) * 4;
    stepPhase = (stepPhase + dt * stepsPerSec) % STEPS;
    const nextStep = Math.floor(stepPhase);
    if (nextStep !== lastTriggeredStep) {
      lastTriggeredStep = nextStep;
      currentStep = nextStep;
      triggerStep(currentStep);
    }
  }

  // Natural acoustic exponential decays (reverb extends tail smoothly)
  const tailScale = 0.8 + (reverb / 100) * 0.55;
  envKick *= Math.exp(-dt * (5.2 / tailScale));
  envSnare *= Math.exp(-dt * (7.0 / tailScale));
  envHat *= Math.exp(-dt * (10.5 / tailScale));
  envAcid *= Math.exp(-dt * (5.6 / tailScale));

  const cutoffNorm = cutoff / 100;
  const reverbNorm = reverb / 100;
  const acidCenter = 8.0 + cutoffNorm * 11.5 + Math.sin(simTime * 2.1) * 2.4;
  const subBeatPulse = playing ? 0.5 + 0.5 * Math.sin(stepPhase * Math.PI * 0.5) : 0.1;

  let energyL = 0;
  let energyR = 0;

  for (let b = 0; b < BANDS; b++) {
    let target = 0.05;
    if (playing) {
      // Sculpted 3-peak musical harmonic contour (Sub-bass Kick + Mid 303 Formant + Shimmering Highs)
      const u = b / (BANDS - 1);

      // Symmetrical-feeling harmonic arch with musical valleys (no flat plateau, no right-edge cliff)
      const subArch = 0.42 * gaussian(b, 3.6, 2.5);
      const midArch = 0.40 * gaussian(b, 14.8, 3.6);
      const highArch = 0.36 * gaussian(b, 24.5, 3.8);
      const bed = 0.14 + subArch + midArch + highArch;

      // Kick drum: deep resonant sub-bass dome + tight beater click
      const kick =
        envKick *
        (0.56 * gaussian(b, 3.2, 2.2) +
          0.18 * gaussian(b, 6.2, 1.5) +
          0.16 * gaussian(b, 19.5, 1.8));

      // Snare: punchy 250Hz chest + crisp 3kHz wire crack
      const snare =
        envSnare *
        (0.32 * gaussian(b, 10.2, 1.9) +
          0.42 * gaussian(b, 22.8, 2.8));

      // Hi-hat: sparkling upper harmonics & air across bands 23..31
      const hat =
        envHat *
        (0.46 * gaussian(b, 25.8, 2.9) +
          0.32 * gaussian(b, 29.2, 2.1));

      // TB-303 Acid Bass: sweeping resonant filter peak + 2nd harmonic
      const acid =
        envAcid *
        (0.46 * gaussian(b, acidCenter, 2.3) +
          0.24 * gaussian(b, acidCenter * 0.56, 1.8) +
          0.18 * gaussian(b, Math.min(28.5, acidCenter + 7.5), 2.1));

      // Subtle living micro-ripple so every adjacent band dances with organic motion
      const shimmer =
        0.068 * Math.sin(simTime * 7.8 + b * 0.78) +
        0.048 * Math.cos(simTime * 11.4 - b * 1.05) +
        0.032 * Math.sin(simTime * 4.5 + b * 1.65) * subBeatPulse;

      // Gentle outer edge taper so band 0 and band 31 frame the arch cleanly
      const edgeFrame = 1.0 - 0.34 * Math.pow(Math.abs(u - 0.48) * 2.0, 2.6);
      const glue = reverbNorm * 0.08;

      target = clamp01((bed + kick + snare + hat + acid + shimmer + glue) * edgeFrame);
      target = Math.min(0.96, Math.max(0.18, target));
    } else {
      // Gentle idle analog noise floor when paused
      target = 0.06 + 0.025 * Math.sin(simTime * 2.2 + b * 0.45);
    }

    // Fast attack, smooth musical release
    const prev = bandLevel[b] ?? 0;
    const rate = target > prev ? 22.0 : 7.4 / tailScale;
    const alpha = 1 - Math.exp(-dt * rate);
    const next = prev + (target - prev) * alpha;
    bandLevel[b] = next;

    // Peak-hold physics (hold briefly at apex, then float gracefully down)
    const prevPeak = bandPeak[b] ?? 0;
    if (next >= prevPeak) {
      bandPeak[b] = next;
      peakHold[b] = 0.28;
    } else {
      const hold = (peakHold[b] ?? 0) - dt;
      if (hold > 0) {
        peakHold[b] = hold;
      } else {
        peakHold[b] = 0;
        bandPeak[b] = Math.max(next, prevPeak - dt * 0.36);
      }
    }

    // Stereo energy split for L/R master VU (realistic mastered headroom around -2.4 to -1.4 dBFS)
    const pan = b % 2 === 0 ? 1.06 : 0.94;
    energyL += next * pan;
    energyR += next * (2.0 - pan);
  }

  const avgL = clamp01((energyL / BANDS) * 1.12 + (playing ? envKick * 0.10 : 0));
  const avgR = clamp01((energyR / BANDS) * 1.05 + (playing ? envSnare * 0.09 + envHat * 0.08 : 0));
  const vuAlpha = 1 - Math.exp(-dt * 14);
  vuLeft += (avgL - vuLeft) * vuAlpha;
  vuRight += (avgR - vuRight) * vuAlpha;
  vuPeakL = Math.min(0.92, Math.max(vuLeft, vuPeakL - dt * 0.22));
  vuPeakR = Math.min(0.90, Math.max(vuRight, vuPeakR - dt * 0.22));
}

// Pre-warm audio envelopes so peak-hold caps and reverb tails look lush from frame 1
// while offsetting phase slightly so t ~ 0.9s lands cleanly mid-step on STEP 07 / 16.
(function prewarm(): void {
  for (let i = 0; i < 60; i++) {
    stepAudioPhysics(1 / 30);
  }
  stepPhase = 0.38;
  currentStep = 0;
  lastTriggeredStep = 0;
  triggerStep(0);
})();

// ── Canvas Instance ────────────────────────────────────────────────────────
const spectrumCanvas = createCanvas("blocks");

// ── Rendering Helpers ──────────────────────────────────────────────────────
function drawPanelBox(frame: Frame, rect: Rect): Rect {
  paint(frame, rect, { bg: PANEL_BG });
  return drawBox(frame.cells, rect, {
    border: "rounded",
    style: frame.styles.style({ fg: BORDER, bg: PANEL_BG }),
  });
}

function drawTopBar(frame: Frame, rect: Rect): void {
  drawPanelBox(frame, rect);
  const y = rect.y + 1;

  // Left: Hardware brand & model title
  let x = rect.x + 2;
  x = text(frame, x, y, "◈ ", { fg: CYAN, bg: PANEL_BG, bold: true }, rect);
  x = text(frame, x, y, "PULSE-16", { fg: TEXT_PRI, bg: PANEL_BG, bold: true }, rect);
  x = text(frame, x, y, " · ", { fg: TEXT_DIM, bg: PANEL_BG }, rect);
  text(frame, x, y, "ANALOG DRUM & SPECTRUM", { fg: TEXT_SEC, bg: PANEL_BG }, rect);

  // Right: Status badges
  const stepLabel = pad2(currentStep + 1);
  const bpmLabel = String(bpm);
  const playText = playing ? " ● PLAYING " : " ❚❚ PAUSED ";
  const patText = " PAT A1 · 4/4 ";
  const stepFull = " STEP " + stepLabel + " / 16 · " + bpmLabel + " BPM ";

  const totalRightW = playText.length + 1 + patText.length + 1 + stepFull.length;
  let rx = rect.x + rect.columns - 2 - totalRightW;

  // 1. Playing / Paused glowing badge
  if (playing) {
    const pulseBright = stepPhase - Math.floor(stepPhase) < 0.35;
    const playBg = "#0e2b22";
    rx = text(frame, rx, y, " ", { bg: playBg }, rect);
    rx = text(frame, rx, y, "●", { fg: pulseBright ? "#6ee7b7" : EMERALD, bg: playBg, bold: true }, rect);
    rx = text(frame, rx, y, " PLAYING ", { fg: "#d1fae5", bg: playBg, bold: true }, rect);
  } else {
    const pauseBg = "#2b210e";
    rx = text(frame, rx, y, " ❚❚ PAUSED ", { fg: AMBER, bg: pauseBg, bold: true }, rect);
  }

  rx += 1;

  // 2. Pattern badge
  const patBg = "#1d1530";
  rx = text(frame, rx, y, " PAT A1", { fg: "#c084fc", bg: patBg, bold: true }, rect);
  rx = text(frame, rx, y, " · ", { fg: TEXT_DIM, bg: patBg }, rect);
  rx = text(frame, rx, y, "4/4 ", { fg: "#e9d5ff", bg: patBg }, rect);

  rx += 1;

  // 3. Live step counter & BPM badge
  const stepBg = "#11222e";
  rx = text(frame, rx, y, " STEP ", { fg: TEXT_DIM, bg: stepBg }, rect);
  rx = text(frame, rx, y, stepLabel, { fg: CYAN, bg: stepBg, bold: true }, rect);
  rx = text(frame, rx, y, " / 16", { fg: TEXT_DIM, bg: stepBg }, rect);
  rx = text(frame, rx, y, " · ", { fg: TEXT_FAINT, bg: stepBg }, rect);
  rx = text(frame, rx, y, bpmLabel, { fg: TEXT_PRI, bg: stepBg, bold: true }, rect);
  text(frame, rx, y, " BPM ", { fg: TEXT_SEC, bg: stepBg }, rect);
}

function renderSpectrumCanvas(cols: number, rows: number): void {
  if (spectrumCanvas.width !== cols || spectrumCanvas.height !== rows * 2) {
    spectrumCanvas.resize(cols, rows);
  }
  const w = spectrumCanvas.width;
  const h = spectrumCanvas.height;

  // 1. Deep OLED screen background
  spectrumCanvas.clear(OLED_BG);

  // 2. Subtle dark dB horizontal gridlines + octave vertical ticks
  const dbRows = [1, 7, 13, 19, 25];
  for (let i = 0; i < dbRows.length; i++) {
    const gy = dbRows[i]!;
    if (gy < h) {
      for (let px = 0; px < w; px++) {
        const col = px % 3 === 0 ? GRID_TICK : GRID_LINE;
        spectrumCanvas.set(px, gy, col);
      }
    }
  }
  // Subtle vertical octave guides in gap columns
  for (let band = 4; band < BANDS; band += 4) {
    const gx = band * 3;
    if (gx >= 0 && gx < w) {
      for (let py = 0; py < h; py += 2) {
        spectrumCanvas.set(gx, py, GRID_VERT);
      }
    }
  }

  // 3. 32-Band Frequency Spectrum Bars with smooth vertical neon gradient
  // Reserve top ~8px headroom (py = 0..6) for the oscilloscope so bars & peak caps never collide with the wave
  const floorY = h - 1;
  const maxBarPx = Math.max(8, h - 8); // 20px when h=28

  for (let b = 0; b < BANDS; b++) {
    const bx = 1 + b * 3;
    if (bx + 1 >= w) {
      break;
    }

    const level = bandLevel[b] ?? 0;
    const barPx = Math.max(1, Math.round(level * maxBarPx));
    const topPy = Math.max(floorY - maxBarPx, floorY - barPx + 1);

    for (let py = floorY; py >= topPy; py--) {
      const heightFrac = (floorY - py) / maxBarPx;
      const lutIdx = Math.min(GRAD_LUT_SIZE - 1, Math.max(0, Math.round(heightFrac * (GRAD_LUT_SIZE - 1))));
      const isTopEdge = py === topPy;
      const leftColor = isTopEdge ? gradLutTop[lutIdx]! : gradLutMain[lutIdx]!;
      const rightColor = isTopEdge ? gradLutMain[lutIdx]! : gradLutRight[lutIdx]!;
      spectrumCanvas.set(bx, py, leftColor);
      spectrumCanvas.set(bx + 1, py, rightColor);
    }

    // 4. Floating bright white/coral peak-hold caps
    const peak = bandPeak[b] ?? 0;
    const peakPx = Math.max(1, Math.round(peak * maxBarPx));
    const peakPy = Math.max(7, Math.min(floorY - 1, floorY - peakPx));
    if (peakPy <= topPy - 1) {
      let capLeft = 0xfff1f2;
      let capRight = 0xfda4af;
      if (peak >= 0.76) {
        capLeft = 0xffffff;
        capRight = 0xffb3c1;
      } else if (peak >= 0.54) {
        capLeft = 0xffe4e8;
        capRight = 0xfb7185;
      } else {
        capLeft = 0xe0faff;
        capRight = 0x67e8f9;
      }
      spectrumCanvas.set(bx, peakPy, capLeft);
      spectrumCanvas.set(bx + 1, peakPy, capRight);
    }
  }

  // 5. Glowing Smooth Synth Oscilloscope Waveform Overlay across top band (py = 1..6)
  const scopeCenterY = 3.45;
  const scopeAmp = playing ? 2.0 + envKick * 0.35 + envAcid * 0.22 : 0.55;
  const cutoffFreq = 2.0 + (cutoff / 100) * 1.5;

  // Delicate secondary violet sub-harmonic trace for analog depth
  let prevGhostY = -1;
  for (let px = 0; px < w; px++) {
    const xn = px / Math.max(1, w - 1);
    const p2 = xn * Math.PI * 2 * 2.2 - simTime * 3.8 + 1.4;
    const gy = Math.max(1, Math.min(6, Math.round(scopeCenterY + 0.35 + Math.sin(p2) * (scopeAmp * 0.56))));
    const existing = spectrumCanvas.get(px, gy);
    spectrumCanvas.set(px, gy, addRgb(existing, 0x5b21b6, 0.38));
    if (prevGhostY >= 0 && Math.abs(gy - prevGhostY) > 1) {
      const midY = Math.round((gy + prevGhostY) * 0.5);
      const exMid = spectrumCanvas.get(px, midY);
      spectrumCanvas.set(px, midY, addRgb(exMid, 0x5b21b6, 0.28));
    }
    prevGhostY = gy;
  }

  // Primary electric cyan + ice-white crest glowing oscilloscope wave
  let prevY = -1;
  for (let px = 0; px < w; px++) {
    const xn = px / Math.max(1, w - 1);
    const phase = xn * Math.PI * 2 * cutoffFreq - simTime * 6.4;
    const raw =
      0.55 * Math.sin(phase) +
      0.26 * Math.sin(phase * 2.0 + 0.65) +
      0.13 * Math.sin(phase * 3.0 - simTime * 3.2) +
      0.06 * Math.sin(phase * 5.0 + simTime * 7.5) * (0.4 + envAcid * 0.6);

    const wyFloat = scopeCenterY - raw * scopeAmp;
    const wy = Math.max(1, Math.min(6, Math.round(wyFloat)));

    // Soft cyan phosphor halo above & below trace
    if (wy - 1 >= 0) {
      const exUp = spectrumCanvas.get(px, wy - 1);
      spectrumCanvas.set(px, wy - 1, addRgb(exUp, 0x13596e, 0.48));
    }
    if (wy + 1 < h) {
      const exDn = spectrumCanvas.get(px, wy + 1);
      spectrumCanvas.set(px, wy + 1, addRgb(exDn, 0x13596e, 0.44));
    }

    // Core trace color: ice-white-cyan at crests, vibrant electric cyan through mid-crossings
    const crest = clamp01(Math.abs(raw));
    const coreColor = crest > 0.64 ? 0xe0fbff : crest > 0.36 ? 0x67e8f9 : 0x22d3ee;

    // Connect steep segments cleanly without gaps
    if (prevY >= 0 && Math.abs(wy - prevY) > 1) {
      const stepDir = wy > prevY ? 1 : -1;
      for (let yy = prevY + stepDir; yy !== wy; yy += stepDir) {
        if (yy >= 0 && yy < h) {
          spectrumCanvas.set(px, yy, 0x22d3ee);
        }
      }
    }
    spectrumCanvas.set(px, wy, coreColor);
    prevY = wy;
  }
}

function drawSpectrumPanel(frame: Frame, rect: Rect): void {
  const inner = drawPanelBox(frame, rect);

  // Module header overlaid cleanly in top border
  let hx = rect.x + 2;
  hx = text(frame, hx, rect.y, " ", { bg: PANEL_BG }, rect);
  hx = text(frame, hx, rect.y, "SPECTRUM", { fg: CYAN, bg: PANEL_BG, bold: true }, rect);
  hx = text(frame, hx, rect.y, " · ", { fg: TEXT_DIM, bg: PANEL_BG }, rect);
  hx = text(frame, hx, rect.y, "32-BAND FFT", { fg: TEXT_PRI, bg: PANEL_BG, bold: true }, rect);
  hx = text(frame, hx, rect.y, " + ", { fg: TEXT_DIM, bg: PANEL_BG }, rect);
  hx = text(frame, hx, rect.y, "OSCILLOSCOPE", { fg: VIOLET, bg: PANEL_BG, bold: true }, rect);
  text(frame, hx, rect.y, " ", { bg: PANEL_BG }, rect);

  // Right telemetry pill in top border
  const peakDb = formatDb(Math.max(vuPeakL, vuPeakR));
  const rightMeta = " 48 kHz · PEAK " + peakDb + " dBFS ";
  const rmx = rect.x + rect.columns - 2 - rightMeta.length;
  let rcx = text(frame, rmx, rect.y, " 48 kHz · PEAK ", { fg: TEXT_DIM, bg: PANEL_BG }, rect);
  rcx = text(
    frame,
    rcx,
    rect.y,
    peakDb,
    { fg: Math.max(vuPeakL, vuPeakR) > 0.82 ? CORAL : EMERALD, bg: PANEL_BG, bold: true },
    rect,
  );
  text(frame, rcx, rect.y, " dBFS ", { fg: TEXT_DIM, bg: PANEL_BG }, rect);

  const canvasRows = Math.max(4, inner.rows - 1);
  const dbColW = 6;
  const rightBayW = inner.columns >= 118 ? 18 : 0;
  const dividerW = rightBayW > 0 ? 1 : 0;
  const canvasCols = Math.min(97, Math.max(32, inner.columns - dbColW - dividerW - rightBayW));

  // Left dB axis labels
  const dbTicks: readonly { rowOffset: number; label: string; color: Color }[] = [
    { rowOffset: 0, label: "  0dB", color: CORAL },
    { rowOffset: 3, label: " -6dB", color: "#767696" },
    { rowOffset: 6, label: "-12dB", color: TEXT_DIM },
    { rowOffset: 9, label: "-24dB", color: "#4e4e6a" },
    { rowOffset: 12, label: "-48dB", color: "#42425c" },
  ];
  for (let i = 0; i < dbTicks.length; i++) {
    const tick = dbTicks[i]!;
    if (tick.rowOffset < canvasRows) {
      text(frame, inner.x, inner.y + tick.rowOffset, tick.label, { fg: tick.color, bg: PANEL_BG }, inner);
    }
  }

  // Spectrum + Oscilloscope half-block pixel canvas
  const canvasRect: Rect = {
    x: inner.x + dbColW,
    y: inner.y,
    columns: canvasCols,
    rows: canvasRows,
  };
  renderSpectrumCanvas(canvasRect.columns, canvasRect.rows);
  drawCanvas(frame, canvasRect, spectrumCanvas);

  // Frequency axis ticks silkscreened evenly edge-to-edge beneath all 32 bands
  const freqY = inner.y + canvasRows;
  const freqTicks: readonly { band: number; label: string }[] = [
    { band: 0, label: "32Hz" },
    { band: 4, label: "63Hz" },
    { band: 8, label: "125Hz" },
    { band: 13, label: "250Hz" },
    { band: 17, label: "500Hz" },
    { band: 21, label: "1kHz" },
    { band: 25, label: "4kHz" },
    { band: 30, label: "16kHz" },
  ];
  for (let i = 0; i < freqTicks.length; i++) {
    const ft = freqTicks[i]!;
    const fx = canvasRect.x + 1 + ft.band * 3;
    if (fx + ft.label.length <= canvasRect.x + canvasRect.columns) {
      text(frame, fx, freqY, ft.label, { fg: TEXT_DIM, bg: PANEL_BG }, inner);
    }
  }

  // Right Hardware Telemetry & Stereo Master VU Bay
  if (rightBayW > 0) {
    const divX = canvasRect.x + canvasRect.columns;
    for (let r = 0; r < inner.rows; r++) {
      text(frame, divX, inner.y + r, "│", { fg: BORDER, bg: PANEL_BG }, inner);
    }

    const bx = divX + 2;
    const bayClip: Rect = { x: divX + 1, y: inner.y, columns: rightBayW, rows: inner.rows };
    const masterDb = formatDb((vuLeft + vuRight) * 0.5);

    text(frame, bx, inner.y, "MASTER", { fg: TEXT_PRI, bg: PANEL_BG, bold: true }, bayClip);
    text(
      frame,
      bx + 8,
      inner.y,
      masterDb + "dB",
      { fg: Math.max(vuLeft, vuRight) > 0.86 ? CORAL : EMERALD, bg: PANEL_BG, bold: true },
      bayClip,
    );

    // Stereo vertical LED VU meters (8 crisp backlit block segments)
    const vuRows = Math.min(8, Math.max(4, canvasRows - 6));
    const vuTopY = inner.y + 1;
    const vuLabels = ["  0", " -3", " -6", "-12", "-18", "-24", "-36", "-48"];

    for (let row = 0; row < vuRows; row++) {
      const y = vuTopY + row;
      const frac = 1 - row / Math.max(1, vuRows - 1);
      const segColor =
        frac >= 0.86 ? CORAL : frac >= 0.65 ? AMBER : frac >= 0.36 ? CYAN : EMERALD;

      const litL = vuLeft >= frac - 0.04;
      const peakHitL = !litL && Math.abs(vuPeakL - frac) < 0.09;
      const litR = vuRight >= frac - 0.04;
      const peakHitR = !litR && Math.abs(vuPeakR - frac) < 0.09;

      // Left channel backlit LED brick (2 cols)
      if (litL) {
        text(frame, bx + 1, y, "▄▄", { fg: segColor, bg: PANEL_BG }, bayClip);
      } else if (peakHitL) {
        text(frame, bx + 1, y, "──", { fg: TEXT_PRI, bg: PANEL_BG, bold: true }, bayClip);
      } else {
        text(frame, bx + 1, y, "▄▄", { fg: "#1e1e2e", bg: PANEL_BG }, bayClip);
      }

      // Right channel backlit LED brick (2 cols)
      if (litR) {
        text(frame, bx + 5, y, "▄▄", { fg: segColor, bg: PANEL_BG }, bayClip);
      } else if (peakHitR) {
        text(frame, bx + 5, y, "──", { fg: TEXT_PRI, bg: PANEL_BG, bold: true }, bayClip);
      } else {
        text(frame, bx + 5, y, "▄▄", { fg: "#1e1e2e", bg: PANEL_BG }, bayClip);
      }

      // Scale ticks beside stereo bars
      const tickStr = vuLabels[row] ?? "";
      text(frame, bx + 9, y, tickStr, { fg: row === 0 ? CORAL : TEXT_DIM, bg: PANEL_BG }, bayClip);
    }

    const labelY = vuTopY + vuRows;
    text(frame, bx + 1, labelY, "L   R", { fg: TEXT_SEC, bg: PANEL_BG, bold: true }, bayClip);
    text(frame, bx + 9, labelY, "dBFS", { fg: TEXT_FAINT, bg: PANEL_BG }, bayClip);

    // Subtle divider + live synth patch readout
    const infoY = labelY + 1;
    if (infoY < inner.y + inner.rows) {
      text(frame, bx, infoY, "───────────────", { fg: BORDER, bg: PANEL_BG }, bayClip);
    }
    if (infoY + 1 < inner.y + inner.rows) {
      text(frame, bx, infoY + 1, "OSC ", { fg: TEXT_DIM, bg: PANEL_BG }, bayClip);
      text(frame, bx + 5, infoY + 1, "SAW + SUB", { fg: CYAN, bg: PANEL_BG }, bayClip);
    }
    if (infoY + 2 < inner.y + inner.rows) {
      text(frame, bx, infoY + 2, "FLT ", { fg: TEXT_DIM, bg: PANEL_BG }, bayClip);
      text(frame, bx + 5, infoY + 2, "LPF 24dB", { fg: VIOLET, bg: PANEL_BG }, bayClip);
    }
    if (infoY + 3 < inner.y + inner.rows) {
      text(frame, bx, infoY + 3, "KEY ", { fg: TEXT_DIM, bg: PANEL_BG }, bayClip);
      text(frame, bx + 5, infoY + 3, "F MINOR", { fg: AMBER, bg: PANEL_BG }, bayClip);
    }
    if (infoY + 4 < inner.y + inner.rows) {
      text(frame, bx, infoY + 4, "CLK ", { fg: TEXT_DIM, bg: PANEL_BG }, bayClip);
      text(frame, bx + 5, infoY + 4, "INT · 30f", { fg: EMERALD, bg: PANEL_BG }, bayClip);
    }
  }
}

function drawSequencerPanel(frame: Frame, rect: Rect): void {
  const inner = drawPanelBox(frame, rect);

  // Module header in top border
  let hx = rect.x + 2;
  hx = text(frame, hx, rect.y, " ", { bg: PANEL_BG }, rect);
  hx = text(frame, hx, rect.y, "16-STEP SEQUENCER", { fg: CORAL, bg: PANEL_BG, bold: true }, rect);
  hx = text(frame, hx, rect.y, " · ", { fg: TEXT_DIM, bg: PANEL_BG }, rect);
  hx = text(frame, hx, rect.y, "4-TRACK TR MATRIX", { fg: TEXT_PRI, bg: PANEL_BG, bold: true }, rect);
  text(frame, hx, rect.y, " ", { bg: PANEL_BG }, rect);

  // Right cursor readout in top border
  const curTrackDef = TRACKS[cursorTrack]!;
  const curStepStr = pad2(cursorStep + 1);
  const curStateStr = curTrackDef.steps[cursorStep] ? "ON " : "OFF";
  const rightStr = " SEL: " + curTrackDef.name + " · STEP " + curStepStr + " [" + curStateStr.trim() + "] ";
  let rx = rect.x + rect.columns - 2 - rightStr.length;
  rx = text(frame, rx, rect.y, " SEL: ", { fg: TEXT_DIM, bg: PANEL_BG }, rect);
  rx = text(frame, rx, rect.y, curTrackDef.name, { fg: curTrackDef.accent, bg: PANEL_BG, bold: true }, rect);
  rx = text(frame, rx, rect.y, " · STEP ", { fg: TEXT_DIM, bg: PANEL_BG }, rect);
  rx = text(frame, rx, rect.y, curStepStr, { fg: TEXT_PRI, bg: PANEL_BG, bold: true }, rect);
  rx = text(frame, rx, rect.y, " [", { fg: TEXT_DIM, bg: PANEL_BG }, rect);
  rx = text(
    frame,
    rx,
    rect.y,
    curTrackDef.steps[cursorStep] ? "ON" : "OFF",
    { fg: curTrackDef.steps[cursorStep] ? EMERALD : TEXT_DIM, bg: PANEL_BG, bold: true },
    rect,
  );
  text(frame, rx, rect.y, "] ", { fg: TEXT_DIM, bg: PANEL_BG }, rect);

  // Column geometry:
  // Track column x = inner.x + 1 .. inner.x + 17 (17 cols), vertical hairline at inner.x + 19,
  // 16 pads starting at inner.x + 22: each 5 cols wide, 1 col step gap, 2 cols beat-group gap (98 cols total)
  const divX = inner.x + 19;
  const gridStartX = inner.x + 22;
  const padWidth = 5;

  const padX = (step: number): number => gridStartX + step * 6 + Math.floor(step / 4);

  // Draw vertical divider across all inner rows
  for (let r = 0; r < inner.rows; r++) {
    text(frame, divX, inner.y + r, "│", { fg: BORDER, bg: PANEL_BG }, inner);
  }

  // Row 0 of inner: Beat Header Markers ('1   ·   ·   ·   2   ·   ·   ·   3   ·   ·   ·   4   ·   ·   ·')
  const headerY = inner.y;
  text(frame, inner.x + 1, headerY, "TRACK", { fg: TEXT_DIM, bg: PANEL_BG, bold: true }, inner);
  text(frame, inner.x + 13, headerY, "VOICE", { fg: TEXT_DIM, bg: PANEL_BG }, inner);

  for (let s = 0; s < STEPS; s++) {
    const px = padX(s);
    const isBeat = s % 4 === 0;
    const isPlayhead = s === currentStep;
    const marker = isBeat ? String(Math.floor(s / 4) + 1) : "·";

    if (isPlayhead) {
      paint(frame, { x: px, y: headerY, columns: padWidth, rows: 1 }, { bg: "#142a36" });
      text(frame, px + 2, headerY, marker, { fg: CYAN, bg: "#142a36", bold: true }, inner);
    } else if (isBeat) {
      text(frame, px + 2, headerY, marker, { fg: TEXT_PRI, bg: PANEL_BG, bold: true }, inner);
    } else {
      text(frame, px + 2, headerY, marker, { fg: TEXT_DIM, bg: PANEL_BG }, inner);
    }
  }

  // Row 1 of inner: Horizontal Playhead LED Chase Rail
  const railY = inner.y + 1;
  text(frame, inner.x, railY, "───────────────────", { fg: BORDER, bg: PANEL_BG }, inner);
  text(frame, divX, railY, "┼", { fg: BORDER, bg: PANEL_BG }, inner);

  for (let s = 0; s < STEPS; s++) {
    const px = padX(s);
    const isPlayhead = s === currentStep;
    const isBeat = s % 4 === 0;
    if (isPlayhead) {
      text(frame, px, railY, "━━▼━━", { fg: CYAN, bg: PANEL_BG, bold: true }, inner);
    } else {
      text(frame, px, railY, "─────", { fg: isBeat ? "#33334c" : BORDER, bg: PANEL_BG }, inner);
    }
  }

  // Track rows (spaced with 1-row dark channels carrying subtle playhead light-beam)
  const useSpacers = inner.rows >= 9;
  const playheadX = padX(currentStep);

  for (let t = 0; t < TRACKS.length; t++) {
    const track = TRACKS[t]!;
    const rowY = inner.y + 2 + (useSpacers ? t * 2 : t);
    if (rowY >= inner.y + inner.rows) {
      break;
    }

    // Subtle playhead column glow on spacer row between tracks
    if (useSpacers && t < TRACKS.length - 1) {
      const spacerY = rowY + 1;
      paint(
        frame,
        { x: playheadX, y: spacerY, columns: padWidth, rows: 1 },
        { bg: "#161b29" },
      );
    }

    const isSelectedRow = t === cursorTrack;
    const isTriggeredNow = playing && (track.steps[currentStep] ?? false);

    // Subtle highlight behind selected track header
    const rowLabelBg = isSelectedRow ? "#181826" : PANEL_BG;
    if (isSelectedRow) {
      paint(frame, { x: inner.x, y: rowY, columns: 19, rows: 1 }, { bg: rowLabelBg });
    }

    // Live trigger LED
    const ledGlyph = isTriggeredNow ? "●" : isSelectedRow ? "▸" : "○";
    const ledColor = isTriggeredNow ? track.bright : isSelectedRow ? track.accent : TEXT_FAINT;
    text(frame, inner.x + 1, rowY, ledGlyph, { fg: ledColor, bg: rowLabelBg, bold: isTriggeredNow || isSelectedRow }, inner);

    // Track Name
    text(
      frame,
      inner.x + 3,
      rowY,
      track.name,
      {
        fg: isTriggeredNow ? track.bright : isSelectedRow ? track.accent : TEXT_PRI,
        bg: rowLabelBg,
        bold: isTriggeredNow || isSelectedRow,
      },
      inner,
    );

    // Symmetrical 5-char Voice Tag Pill (' KIK ', ' SNR ', ' HAT ', ' 303 ')
    const tagPadded = " " + track.tag + " ";
    const tagBg = isTriggeredNow ? track.fill : track.tintBg;
    const tagFg = isTriggeredNow ? CHASSIS_BG : track.accent;
    text(frame, inner.x + 13, rowY, tagPadded, { fg: tagFg, bg: tagBg, bold: isTriggeredNow }, inner);

    // 16 Tactile Step Pads
    for (let s = 0; s < STEPS; s++) {
      const px = padX(s);
      const active = track.steps[s] ?? false;
      const isPlayhead = s === currentStep;
      const isCursor = isSelectedRow && s === cursorStep;
      const isBeat = s % 4 === 0;

      if (active && isPlayhead && playing) {
        // Maximum flash: pad firing right now!
        paint(frame, { x: px, y: rowY, columns: padWidth, rows: 1 }, { bg: track.bright });
        if (isCursor) {
          text(frame, px, rowY, "[", { fg: CHASSIS_BG, bg: track.bright, bold: true }, inner);
          text(frame, px + 1, rowY, "━━━", { fg: CHASSIS_BG, bg: track.bright, bold: true }, inner);
          text(frame, px + 4, rowY, "]", { fg: CHASSIS_BG, bg: track.bright, bold: true }, inner);
        } else {
          text(frame, px + 1, rowY, "━━━", { fg: CHASSIS_BG, bg: track.bright, bold: true }, inner);
        }
      } else if (active) {
        // Lit tactile colored pad
        paint(frame, { x: px, y: rowY, columns: padWidth, rows: 1 }, { bg: track.fill });
        if (isCursor) {
          text(frame, px, rowY, "[", { fg: "#ffffff", bg: track.fill, bold: true }, inner);
          text(frame, px + 1, rowY, "━━━", { fg: track.ledHi, bg: track.fill, bold: true }, inner);
          text(frame, px + 4, rowY, "]", { fg: "#ffffff", bg: track.fill, bold: true }, inner);
        } else {
          text(frame, px + 1, rowY, "━━━", { fg: track.ledHi, bg: track.fill }, inner);
        }
      } else if (isPlayhead) {
        // Inactive pad illuminated by playhead column sweep
        const bg = isCursor ? "#29344a" : "#21263b";
        paint(frame, { x: px, y: rowY, columns: padWidth, rows: 1 }, { bg });
        if (isCursor) {
          text(frame, px, rowY, "[", { fg: "#ffffff", bg, bold: true }, inner);
          text(frame, px + 2, rowY, "·", { fg: CYAN, bg, bold: true }, inner);
          text(frame, px + 4, rowY, "]", { fg: "#ffffff", bg, bold: true }, inner);
        } else {
          text(frame, px + 2, rowY, "·", { fg: "#5aa9c2", bg }, inner);
        }
      } else {
        // Dim inactive recessed rubber pad
        const bg = isCursor ? "#2a2a40" : isBeat ? PAD_OFF_BEAT_BG : PAD_OFF_BG;
        paint(frame, { x: px, y: rowY, columns: padWidth, rows: 1 }, { bg });
        if (isCursor) {
          text(frame, px, rowY, "[", { fg: "#ffffff", bg, bold: true }, inner);
          text(frame, px + 2, rowY, "·", { fg: TEXT_SEC, bg, bold: true }, inner);
          text(frame, px + 4, rowY, "]", { fg: "#ffffff", bg, bold: true }, inner);
        } else {
          text(frame, px + 2, rowY, "·", { fg: isBeat ? "#444462" : "#32324a", bg }, inner);
        }
      }
    }
  }
}

interface ParamSpec {
  label: string;
  valueText: string;
  norm: number;
  color: Color;
  subLabel: string;
}

function drawBottomRack(frame: Frame, rect: Rect): void {
  const cols = split(rect, "columns", [-1, -1, -1, -1], 1);
  const params: ParamSpec[] = [
    {
      label: "BPM",
      valueText: String(bpm),
      norm: (bpm - 60) / 140,
      color: CORAL,
      subLabel: "TEMPO",
    },
    {
      label: "SWING",
      valueText: String(swing) + "%",
      norm: swing / 100,
      color: AMBER,
      subLabel: "GROOVE",
    },
    {
      label: "CUTOFF",
      valueText: String(cutoff) + "%",
      norm: cutoff / 100,
      color: CYAN,
      subLabel: "FILTER",
    },
    {
      label: "REVERB",
      valueText: String(reverb) + "%",
      norm: reverb / 100,
      color: VIOLET,
      subLabel: "SPACE",
    },
  ];

  for (let i = 0; i < params.length; i++) {
    const p = params[i]!;
    const card = cols[i]!;
    const inner = drawPanelBox(frame, card);

    if (inner.rows < 2 || inner.columns < 8) {
      continue;
    }

    // Top row: colored LED + parameter label + crisp right-aligned value
    const topY = inner.y;
    let lx = inner.x + 1;
    lx = text(frame, lx, topY, "● ", { fg: p.color, bg: PANEL_BG, bold: true }, inner);
    lx = text(frame, lx, topY, p.label, { fg: TEXT_PRI, bg: PANEL_BG, bold: true }, inner);
    text(frame, lx + 1, topY, p.subLabel, { fg: "#4a4a66", bg: PANEL_BG }, inner);

    const vx = inner.x + inner.columns - 1 - p.valueText.length;
    text(frame, vx, topY, p.valueText, { fg: p.color, bg: PANEL_BG, bold: true }, inner);

    // Bottom row: high-precision eighth-cell drawMeter colored bar
    const meterRect: Rect = {
      x: inner.x + 1,
      y: inner.y + 1,
      columns: Math.max(4, inner.columns - 2),
      rows: 1,
    };
    drawMeter(frame, meterRect, clamp01(p.norm), {
      style: { fg: p.color, bg: PAD_OFF_BG },
      track: { fg: BORDER, bg: PANEL_BG },
    });
  }
}

function drawFooter(frame: Frame, rect: Rect): void {
  paint(frame, rect, { bg: CHASSIS_BG });
  const hints: readonly { key: string; desc: string }[] = [
    { key: "Space", desc: " play/pause" },
    { key: "arrows", desc: " select" },
    { key: "Enter", desc: " toggle pad" },
    { key: "[ / ]", desc: " BPM" },
    { key: "q", desc: " quit" },
  ];

  let totalLen = 0;
  for (let i = 0; i < hints.length; i++) {
    totalLen += hints[i]!.key.length + hints[i]!.desc.length;
    if (i < hints.length - 1) {
      totalLen += 3; // " · "
    }
  }

  let x = rect.x + Math.max(1, Math.floor((rect.columns - totalLen) / 2));
  const y = rect.y;

  for (let i = 0; i < hints.length; i++) {
    const h = hints[i]!;
    x = text(frame, x, y, h.key, { fg: TEXT_SEC, bg: CHASSIS_BG, bold: true }, rect);
    x = text(frame, x, y, h.desc, { fg: TEXT_DIM, bg: CHASSIS_BG }, rect);
    if (i < hints.length - 1) {
      x = text(frame, x, y, " · ", { fg: TEXT_FAINT, bg: CHASSIS_BG }, rect);
    }
  }
}

// ── Main App Entry ─────────────────────────────────────────────────────────
const app = runApp({
  fps: 30,
  view(frame: Frame) {
    // Advance physics at actual frame delta (fallback 1/30s on frame 0)
    const dtSec = frame.delta > 0 ? frame.delta / 1000 : 1 / 30;
    stepAudioPhysics(dtSec);

    // Fill hardware chassis background
    paint(frame, frame.rect, { bg: CHASSIS_BG });

    // Responsive vertical stack tailored precisely for 124×36:
    // Top bar (3) + Spectrum & Scope (-1 -> 17 at 36 rows) + Sequencer (11) + Rack (4) + Footer (1)
    const seqRows = frame.rect.rows >= 34 ? 11 : 8;
    const sections = split(frame.rect, "rows", [3, -1, seqRows, 4, 1], 0);
    const topBarRect = sections[0]!;
    const spectrumRect = sections[1]!;
    const sequencerRect = sections[2]!;
    const rackRect = sections[3]!;
    const footerRect = sections[4]!;

    drawTopBar(frame, topBarRect);
    drawSpectrumPanel(frame, spectrumRect);
    drawSequencerPanel(frame, sequencerRect);
    drawBottomRack(frame, rackRect);
    drawFooter(frame, footerRect);
  },
  keys(key: Key) {
    if (key.name === "escape" || (key.name === "char" && key.base === "q")) {
      app.stop();
      return true;
    }
    if (key.base === "space" || (key.name === "char" && key.text === " ")) {
      playing = !playing;
      return true;
    }
    if (key.name === "up" || (key.name === "char" && key.base === "k")) {
      cursorTrack = (cursorTrack + TRACKS.length - 1) % TRACKS.length;
      return true;
    }
    if (key.name === "down" || (key.name === "char" && key.base === "j")) {
      cursorTrack = (cursorTrack + 1) % TRACKS.length;
      return true;
    }
    if (key.name === "left" || (key.name === "char" && key.base === "h")) {
      cursorStep = (cursorStep + STEPS - 1) % STEPS;
      return true;
    }
    if (key.name === "right" || (key.name === "char" && key.base === "l")) {
      cursorStep = (cursorStep + 1) % STEPS;
      return true;
    }
    if (key.name === "enter") {
      const track = TRACKS[cursorTrack]!;
      track.steps[cursorStep] = !track.steps[cursorStep];
      if (track.steps[cursorStep]) {
        // Immediate tactile feedback pulse when toggling a pad on
        if (cursorTrack === 0) envKick = Math.max(envKick, 0.85);
        if (cursorTrack === 1) envSnare = Math.max(envSnare, 0.85);
        if (cursorTrack === 2) envHat = Math.max(envHat, 0.85);
        if (cursorTrack === 3) envAcid = Math.max(envAcid, 0.85);
      }
      return true;
    }
    if (key.name === "char" && key.text === "[") {
      bpm = Math.max(60, bpm - 2);
      return true;
    }
    if (key.name === "char" && key.text === "]") {
      bpm = Math.min(200, bpm + 2);
      return true;
    }
    // Bonus synth macro controls for interactive tweaking
    if (key.name === "char" && key.text === "-") {
      cutoff = Math.max(0, cutoff - 4);
      return true;
    }
    if (key.name === "char" && key.text === "=") {
      cutoff = Math.min(100, cutoff + 4);
      return true;
    }
    if (key.name === "char" && key.text === ",") {
      swing = Math.max(0, swing - 2);
      return true;
    }
    if (key.name === "char" && key.text === ".") {
      swing = Math.min(100, swing + 2);
      return true;
    }
    if (key.name === "char" && key.text === ";") {
      reverb = Math.max(0, reverb - 4);
      return true;
    }
    if (key.name === "char" && key.text === "'") {
      reverb = Math.min(100, reverb + 4);
      return true;
    }
    return false;
  },
});
