// Draws the night-mountain scene behind the hero and page headers.
//
// The official emblem shows a snow-capped peak, a pine forest and a sunset, so
// the site's backdrop is the same place seen at dusk: ridgelines receding into
// the dark with pines in front. Everything here is vector, generated from a
// fixed seed, so the scene is identical on every build and can be re-tuned by
// changing the numbers below and running:
//
//   node scripts/generate-scene.mjs
//
// It writes app/components/scene/scene-paths.ts. Do not edit that file by hand.

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const W = 1600;
const H = 900;

/** Small seeded random generator (mulberry32) so builds are repeatable. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (n) => Math.round(n * 10) / 10;

/**
 * Roughens a hand-placed outline (peaks and saddles) into a natural ridge by
 * midpoint displacement: each pass adds a point between every pair and nudges
 * it up or down by a shrinking amount.
 */
function roughen(points, { seed, displacement, roughness, passes }) {
  const rand = rng(seed);
  let pts = points.map(([x, y]) => ({ x, y }));
  let d = displacement;
  for (let p = 0; p < passes; p += 1) {
    const next = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      const span = Math.min(1, Math.abs(b.x - a.x) / 220);
      next.push(a, {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2 + (rand() - 0.5) * d * span,
      });
    }
    next.push(pts[pts.length - 1]);
    pts = next;
    d *= roughness;
  }
  return pts;
}

function closedPath(pts) {
  const line = pts.map((p, i) => `${i ? "L" : "M"}${r1(p.x)},${r1(p.y)}`).join("");
  return `${line}L${W + 60},${H + 10}L-60,${H + 10}Z`;
}

/** Snow on a peak: a jagged cap that follows the ridge down a little way. */
function snowCap(ridge, peakX, depth, seed) {
  const rand = rng(seed);
  let peakIndex = 0;
  let best = Infinity;
  ridge.forEach((p, i) => {
    const d = Math.abs(p.x - peakX);
    if (d < best) {
      best = d;
      peakIndex = i;
    }
  });
  const peak = ridge[peakIndex];
  const left = [];
  const right = [];
  for (let i = peakIndex - 1; i >= 0 && ridge[i].y < peak.y + depth; i -= 1) left.push(ridge[i]);
  for (let i = peakIndex + 1; i < ridge.length && ridge[i].y < peak.y + depth; i += 1) right.push(ridge[i]);
  if (!left.length || !right.length) return "";
  const edgeL = left[left.length - 1];
  const edgeR = right[right.length - 1];
  // The lower edge zigzags back from right to left, like snow in gullies.
  const teeth = 7;
  const lower = [];
  for (let t = 1; t < teeth; t += 1) {
    const f = t / teeth;
    const x = edgeR.x + (edgeL.x - edgeR.x) * f;
    const ridgeYAtX = peak.y + depth * (0.35 + 0.65 * Math.abs(0.5 - f) * 2);
    const y = t % 2 ? ridgeYAtX - depth * (0.42 + rand() * 0.2) : ridgeYAtX + depth * (0.05 + rand() * 0.25);
    lower.push({ x, y });
  }
  const outline = [...left.reverse(), peak, ...right, ...lower];
  return `${outline.map((p, i) => `${i ? "L" : "M"}${r1(p.x)},${r1(p.y)}`).join("")}Z`;
}

/** One pine: a pointed tip and drooping tiers that widen toward the ground. */
function pine(x, baseY, height, rand) {
  const tiers = 5 + Math.floor(rand() * 3);
  const halfWidth = height * (0.19 + rand() * 0.05);
  const top = baseY - height;
  const lean = (rand() - 0.5) * height * 0.03;
  const left = [];
  const right = [];
  for (let i = 1; i <= tiers; i += 1) {
    const f = i / tiers;
    const y = top + height * 0.9 * f;
    const w = halfWidth * (0.22 + 0.78 * f) * (0.9 + rand() * 0.2);
    const tuck = height * 0.045 * (0.7 + rand() * 0.6);
    left.push([x - w + lean * (1 - f), y]);
    right.push([x + w + lean * (1 - f), y]);
    if (i < tiers) {
      left.push([x - w * 0.48 + lean * (1 - f), y - tuck]);
      right.push([x + w * 0.48 + lean * (1 - f), y - tuck]);
    }
  }
  const trunk = Math.max(1.2, height * 0.018);
  const pts = [
    [x + lean, top],
    ...left,
    [x - trunk, top + height * 0.9],
    [x - trunk, baseY + 4],
    [x + trunk, baseY + 4],
    [x + trunk, top + height * 0.9],
    ...right.reverse(),
  ];
  return `${pts.map(([px, py], i) => `${i ? "L" : "M"}${r1(px)},${r1(py)}`).join("")}Z`;
}

/** A band of pines along a rolling ground line, plus the ground beneath. */
function forest({ seed, groundY, roll, minH, maxH, gapMin, gapMax, tallAt = [] }) {
  const rand = rng(seed);
  const ground = (x) =>
    groundY + Math.sin(x / 210 + seed) * roll + Math.sin(x / 73 + seed * 2) * roll * 0.35;
  let d = "";
  let x = -40;
  while (x < W + 40) {
    let h = minH + rand() * (maxH - minH);
    // A few taller trees stand out from the canopy, as in the emblem.
    for (const [tx, boost] of tallAt) {
      const near = Math.max(0, 1 - Math.abs(x - tx) / 90);
      h += boost * near;
    }
    d += pine(x, ground(x), h, rand);
    x += gapMin + rand() * (gapMax - gapMin);
  }
  const floor = [];
  for (let gx = -60; gx <= W + 60; gx += 40) floor.push({ x: gx, y: ground(gx) - 2 });
  return d + closedPath(floor);
}

function stars(seed, count) {
  const rand = rng(seed);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const y = rand() * 520;
    out.push({
      x: r1(rand() * W),
      y: r1(y),
      r: r1(0.4 + rand() * rand() * 1.5),
      // Fewer and fainter near the glow on the horizon.
      o: r1((0.25 + rand() * 0.75) * (1 - y / 700)),
      twinkle: rand() < 0.16,
    });
  }
  return out;
}

// ── Art direction ────────────────────────────────────────────────────────────
// Outlines are [x, y] with y measured down from the top of a 1600×900 frame.

const farRange = roughen(
  [[-60, 610], [120, 520], [260, 575], [430, 470], [560, 540], [720, 455], [860, 530], [1010, 430], [1180, 520], [1330, 445], [1480, 540], [1660, 480]],
  { seed: 11, displacement: 70, roughness: 0.56, passes: 5 },
);

const mainRange = roughen(
  [[-60, 690], [90, 640], [250, 660], [420, 560], [540, 610], [690, 520], [820, 585], [960, 470], [1085, 318], [1210, 470], [1320, 540], [1440, 500], [1560, 600], [1660, 570]],
  { seed: 23, displacement: 62, roughness: 0.54, passes: 5 },
);

const nearRange = roughen(
  [[-60, 760], [160, 705], [360, 745], [560, 690], [780, 742], [980, 700], [1200, 748], [1400, 698], [1660, 742]],
  { seed: 37, displacement: 46, roughness: 0.5, passes: 5 },
);

const scene = {
  width: W,
  height: H,
  farRange: closedPath(farRange),
  mainRange: closedPath(mainRange),
  nearRange: closedPath(nearRange),
  snow: [
    snowCap(mainRange, 1085, 92, 5),
    snowCap(mainRange, 690, 40, 6),
    snowCap(mainRange, 420, 30, 7),
    snowCap(farRange, 1010, 34, 8),
    snowCap(farRange, 430, 28, 9),
  ].filter(Boolean),
  forestFar: forest({ seed: 41, groundY: 800, roll: 12, minH: 46, maxH: 92, gapMin: 13, gapMax: 30 }),
  forestNear: forest({
    seed: 53,
    groundY: 872,
    roll: 16,
    minH: 84,
    maxH: 170,
    gapMin: 22,
    gapMax: 52,
    tallAt: [[90, 90], [1500, 110], [330, 40]],
  }),
  stars: stars(71, 150),
};

const banner = `// GENERATED by scripts/generate-scene.mjs — do not edit by hand.
// Change the art direction in that script and run it again.
`;

const out = resolve(dirname(fileURLToPath(import.meta.url)), "../app/components/scene/scene-paths.ts");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  `${banner}
export const scene = ${JSON.stringify(scene)} as const;
`,
);

const kb = (s) => `${(s.length / 1024).toFixed(1)} KB`;
console.log(
  `scene written: far ${kb(scene.farRange)}, main ${kb(scene.mainRange)}, near ${kb(scene.nearRange)}, ` +
    `forests ${kb(scene.forestFar)} + ${kb(scene.forestNear)}, ${scene.snow.length} snow caps, ${scene.stars.length} stars`,
);
