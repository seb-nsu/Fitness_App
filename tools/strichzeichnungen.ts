// Trial (Probe, 29.12.2026): three exercises as animated line drawings, one self-contained SVG each.
//
//   node tools/strichzeichnungen.ts        # writes docs/probe-strichzeichnungen/*.svg and prints the sizes
//
// Own code. The look and three ideas (thin open pen lines on paper, a faceless figure, solving the joints
// instead of swinging them freely) follow JDhruv14/line-art-animation, commit f9be468, MIT, see CREDITS.md.
// Unlike there, nothing runs at display time: the poses are computed here and stored as SMIL keyframes,
// so the file works as <img> without any script.

import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

type P = [x: number, y: number];

const INK = "#1c1c1c";
const PAPER = "#fdfcf8";
const SHIRT = "#ff8a4c";
const GROUND = 118;
/** Body segments in drawing units, for a figure of about 95. */
const L = { thigh: 23, shin: 23, torso: 28, upper: 14, fore: 14 };

/** Middle joint of a two-part limb. side +1: to the right of the line from a to b as seen in x. */
function joint(a: P, b: P, l1: number, l2: number, side: 1 | -1): P {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const [ux, uy] = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)];
  const c: P[] = [1, -1].map((s) => [a[0] + ux * along - uy * off * s, a[1] + uy * along + ux * off * s]);
  return (c[0]![0] - c[1]![0]) * side > 0 ? c[0]! : c[1]!;
}

/** Point at a distance and an angle: 0° is straight down, positive is forward (+x). */
const polar = (p: P, length: number, deg: number): P => [p[0] + length * Math.sin((deg * Math.PI) / 180), p[1] + length * Math.cos((deg * Math.PI) / 180)];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixP = (a: P, b: P, t: number): P => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
/** Smooth 0 → 1 between two points in time. */
const ease = (from: number, to: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
};

interface Pose {
  hip: P;
  shoulder: P;
  ankle: P;
  hand: P;
  head: P;
  /** Foot direction in degrees: 90 = flat, pointing forward. */
  foot: number;
  elbowSide: 1 | -1;
  bell?: P;
}

interface Drawing {
  file: string;
  title: string;
  seconds: number;
  box: [x: number, y: number, w: number, h: number];
  pose: (t: number) => Pose;
}

const drawings: Drawing[] = [
  {
    file: "kniebeuge",
    title: "Kniebeuge",
    seconds: 3.2,
    box: [-4, 12, 90, 114],
    pose: (t) => {
      const down = ease(0.05, 0.42, t) - ease(0.55, 0.92, t);
      const ankle: P = [38, 115];
      const hip = mixP([38, 69.3], [20, 97], down);
      const lean = mix(2, 36, down);
      const shoulder = polar(hip, L.torso, 180 - lean);
      return { ankle, hip, shoulder, hand: polar(shoulder, 27.5, mix(6, 88, down)), head: polar(shoulder, 13, 180 - mix(4, 22, down)), foot: 90, elbowSide: -1 };
    },
  },
  {
    file: "liegestuetz",
    title: "Liegestütz",
    seconds: 2.8,
    box: [-4, 62, 116, 64],
    pose: (t) => {
      const down = ease(0.05, 0.45, t) - ease(0.52, 0.9, t);
      const ankle: P = [8, 111];
      const hand: P = [80, 116.5];
      const height = mix(88.7, 107.5, down);
      const body = L.thigh + L.shin + L.torso - 0.4;
      const shoulder: P = [ankle[0] + Math.sqrt(body ** 2 - (ankle[1] - height) ** 2), height];
      const hip = mixP(ankle, shoulder, (L.thigh + L.shin - 0.2) / body);
      return { ankle, hip, shoulder, hand, head: [shoulder[0] + 12.5, shoulder[1] - mix(4, 1.5, down)], foot: 28, elbowSide: -1 };
    },
  },
  {
    file: "kettlebell-swing",
    title: "Kettlebell-Swing",
    seconds: 1.7,
    box: [-10, 12, 100, 114],
    pose: (t) => {
      // The hips drive: they are upright before the bell reaches its height, and the bell falls before they fold.
      const hinge = 1 - ease(0.02, 0.3, t) + ease(0.62, 0.98, t);
      const swing = ease(0.0, 0.46, t) - ease(0.5, 0.98, t);
      const ankle: P = [36, 115];
      const hip = mixP([36, 69.3], [17, 76], hinge);
      const lean = mix(-2, 62, hinge);
      const shoulder = polar(hip, L.torso, 180 - lean);
      const angle = mix(-34, 84, swing);
      const hand = polar(shoulder, 27.6, angle);
      return { ankle, hip, shoulder, hand, head: polar(shoulder, 13, 180 - mix(0, 56, hinge)), foot: 90, elbowSide: -1, bell: polar(hand, 7.5, angle) };
    },
  },
];

const n = (v: number) => String(Math.round(v * 10) / 10);
const line = (...ps: P[]) => ps.map((p, i) => `${i ? "L" : "M"}${n(p[0])} ${n(p[1])}`).join("");
/** Soft bend through the middle joint instead of a corner. */
const bend = (a: P, m: P, b: P) => {
  const [p, q] = [mixP(a, m, 0.8), mixP(b, m, 0.8)];
  return `M${n(a[0])} ${n(a[1])}L${n(p[0])} ${n(p[1])}Q${n(m[0])} ${n(m[1])} ${n(q[0])} ${n(q[1])}L${n(b[0])} ${n(b[1])}`;
};
const shift = (p: P, dx: number, dy = 0): P => [p[0] + dx, p[1] + dy];

const STEPS = 20;
const PEN = 1.05;

function draw(d: Drawing): string {
  const poses = Array.from({ length: STEPS + 1 }, (_, i) => d.pose(i / STEPS));
  const timing = `dur="${d.seconds}s" repeatCount="indefinite"`;
  const values = (f: (p: Pose) => string) => poses.map(f);
  const animate = (attribute: string, list: string[]) =>
    new Set(list).size === 1 ? "" : `<animate attributeName="${attribute}" values="${list.join(";")}" ${timing}/>`;
  let count = 0;
  const defs: string[] = [];
  /** A limb: one path, drawn as a wide ink line with a narrower line in the fill colour on top. */
  const limb = (f: (p: Pose) => string, width: number, fill: string) => {
    const id = `p${count++}`;
    const list = values(f);
    defs.push(`<path id="${id}" d="${list[0]}">${animate("d", list)}</path>`);
    const use = (stroke: string, w: number) => `<use href="#${id}" stroke="${stroke}" stroke-width="${n(w)}"/>`;
    return use(INK, width) + (fill === INK ? "" : use(fill, width - 2 * PEN));
  };
  const knee = (p: Pose) => joint(p.hip, p.ankle, L.thigh, L.shin, 1);
  const elbow = (p: Pose) => joint(p.shoulder, p.hand, L.upper, L.fore, p.elbowSide);
  const foot = (p: Pose, dx: number) => line(shift(p.ankle, dx - 1, 1.2), shift(polar(shift(p.ankle, dx, 1.2), 6, p.foot), 0));
  const leg = (dx: number) => limb((p) => bend(shift(p.hip, dx / 2), shift(knee(p), dx), shift(p.ankle, dx)), 6.4, PAPER) + limb((p) => foot(p, dx), 3.2, INK);
  const arm = (dx: number) => limb((p) => bend(shift(p.shoulder, dx / 2), shift(elbow(p), dx), shift(p.hand, dx)), 5, PAPER);
  const circle = (f: (p: Pose) => P, r: number, fill: string) => {
    const xs = values((p) => n(f(p)[0]));
    const ys = values((p) => n(f(p)[1]));
    return `<circle cx="${xs[0]}" cy="${ys[0]}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="${PEN}">${animate("cx", xs)}${animate("cy", ys)}</circle>`;
  };
  const parts = [
    arm(2.5),
    leg(3),
    leg(0),
    limb((p) => bend(p.hip, mixP(p.hip, knee(p), 0.3), mixP(p.hip, knee(p), 0.55)), 8.6, INK), // shorts
    limb((p) => line(p.shoulder, mixP(p.shoulder, p.head, 0.6)), 4.2, PAPER),
    limb((p) => line(p.hip, p.shoulder), 11, SHIRT),
    circle((p) => p.head, 5.4, PAPER),
    ...(poses[0]!.bell ? [limb((p) => line(p.hand, p.bell!), 4.4, PAPER), circle((p) => p.bell!, 5, INK)] : []),
    arm(0),
  ];
  const [x, y, w, h] = d.box;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${d.box.join(" ")}" role="img" aria-label="${d.title}"><title>${d.title}</title>` +
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${PAPER}"/><defs>${defs.join("")}</defs>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M${x + 6} ${GROUND + 0.6}H${x + w - 6}" stroke="${INK}" stroke-width=".8"/>${parts.join("")}</g></svg>\n`
  );
}

const out = resolve(import.meta.dirname, "../docs/probe-strichzeichnungen");
mkdirSync(out, { recursive: true });
for (const d of drawings) {
  const svg = draw(d);
  writeFileSync(resolve(out, `${d.file}.svg`), svg);
  console.log(`${d.file}.svg: ${(svg.length / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} KB, gzip ${(gzipSync(svg).length / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} KB`);
}
