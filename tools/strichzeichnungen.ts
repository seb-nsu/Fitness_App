// Exercises as animated line drawings: one self-contained SVG per exercise, plus a still picture.
//
//   node tools/strichzeichnungen.ts            # writes data/zeichnungen/
//   node tools/strichzeichnungen.ts --check    # only checks that the files are up to date
//
// Own code. The look and three ideas (thin open pen lines on paper, a faceless figure, solving the joints
// instead of swinging them freely) follow JDhruv14/line-art-animation, commit f9be468, MIT, see CREDITS.md.
// Unlike there, nothing runs at display time: the poses are computed here and stored as SMIL keyframes,
// so the file works as <img> without any script.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

type P = [x: number, y: number];

const INK = "#1c1c1c";
const PAPER = "#fdfcf8";
const SHIRT = "#ff8a4c";
const GROUND = 118;
/** Ankle height of a flat foot. */
const FLAT = 115;
/** Hand height when it rests on the floor. */
const PALM = 116.5;
/** Body segments in drawing units, for a figure of about 95. */
const L = { thigh: 23, shin: 23, torso: 28, upper: 14, fore: 14 };
/** Nearly straight limbs: fully straight ones flicker between the two possible bends. */
const LEG = 45.7;
const ARM = 27.6;

const RIGHT: P = [1, 0];
const LEFT: P = [-1, 0];
const UP: P = [0, -1];
const DOWN: P = [0, 1];

const dist = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const plus = (p: P, dx: number, dy = 0): P => [p[0] + dx, p[1] + dy];
/** Point at a distance and an angle: 0° is straight down, 90° is forward (+x), 180° is up. */
const polar = (p: P, length: number, deg: number): P => [p[0] + length * Math.sin((deg * Math.PI) / 180), p[1] + length * Math.cos((deg * Math.PI) / 180)];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixP = (a: P, b: P, t: number): P => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
/** Point on the line from a towards b, at most `max` away from a. */
const reach = (a: P, b: P, max: number): P => (dist(a, b) <= max ? b : mixP(a, b, max / dist(a, b)));

/** Middle joint of a two-part limb, on the side that `toward` points to. */
function joint(a: P, b: P, l1: number, l2: number, toward: P): P {
  const full = dist(a, b);
  const d = Math.min(full, l1 + l2 - 0.01);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const [ux, uy] = [(b[0] - a[0]) / full, (b[1] - a[1]) / full];
  const side = -uy * toward[0] + ux * toward[1] >= 0 ? 1 : -1;
  return [a[0] + ux * along - uy * off * side, a[1] + uy * along + ux * off * side];
}

/** Smooth 0 → 1 between two points in time. */
const ease = (from: number, to: number, t: number) => {
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return x * x * (3 - 2 * x);
};
/** There and back: 0 → 1 between a and b, 1 → 0 between c and d. */
const pulse = (t: number, a: number, b: number, c: number, d: number) => ease(a, b, t) - ease(c, d, t);
/** Eased values between keys [time, value]. */
function keys(t: number, list: [number, number][]): number {
  let i = 0;
  while (i < list.length - 2 && t > list[i + 1]![0]) i++;
  const [a, b] = [list[i]!, list[i + 1]!];
  return mix(a[1], b[1], ease(a[0], b[0], t));
}
const keysP = (t: number, list: [number, P][]): P => [keys(t, list.map(([k, p]) => [k, p[0]])), keys(t, list.map(([k, p]) => [k, p[1]]))];

interface Leg {
  ankle: P;
  /** Foot direction in degrees: 90 = flat, pointing forward. */
  foot: number;
  bend?: P;
  /** Fixed knee instead of a solved one. */
  knee?: P;
}
interface Arm {
  hand: P;
  bend?: P;
  /** Shorter in the picture when the arm points to the side. */
  length?: number;
}
interface Pose {
  hip: P;
  shoulder: P;
  head: P;
  /** Near side first. One entry: the far side is the same, a little offset. */
  legs: [Leg] | [Leg, Leg];
  arms: [Arm] | [Arm, Arm];
  /** Kettlebells, near side first. */
  bells?: P[];
}

interface Drawing {
  /** Exercise id in data/uebungen/uebungen.json. */
  id: string;
  seconds: number;
  box: [x: number, y: number, w: number, h: number];
  /** Two moments that explain the movement without motion. */
  still: [number, number];
  pose: (t: number) => Pose;
  steps?: number;
}

const flat = (ankle: P): Leg => ({ ankle, foot: 90 });
/** Leg on the ball of the foot: the toes stay, the heel comes up. */
const onToes = (toe: P, foot: number, bend: P = RIGHT): Leg => {
  const off = polar([0, 1.2], 6, foot);
  return { ankle: [toe[0] - off[0], toe[1] - off[1]], foot, bend };
};
/** Body line forward, seen from the side: the direction the chest points to. */
const front = (lean: number): P => [Math.cos((lean * Math.PI) / 180), Math.sin((lean * Math.PI) / 180)];

/** Upright or bent body on given hips: lean 0 = upright, 90 = horizontal, head slightly less. */
const upper = (hip: P, lean: number, head = lean * 0.8) => {
  const shoulder = polar(hip, L.torso, 180 - lean);
  return { hip, shoulder, head: polar(shoulder, 13, 180 - head) };
};
const STAND: P = [38, 69.4];
const handsOnHips = (hip: P, lean = 0): Arm => ({ hand: [hip[0] + 4 + lean * 0.05, hip[1] - 6], bend: LEFT });

function squat(down: number, ankle: P = [38, FLAT], lift = 0) {
  const hip = plus(mixP([ankle[0], ankle[1] - 45.6], [ankle[0] - 18, ankle[1] - 18], down), 0, -lift);
  return upper(hip, mix(2, 36, down), mix(4, 22, down));
}

function hinge(h: number, foot = 36, back = 16, lean = 72) {
  return upper(mixP([foot, 69.4], [foot - back, 73], h), mix(2, lean, h), mix(2, lean - 14, h));
}

function swing(t: number, top: number): Pose {
  // The hips drive: they are upright before the bell reaches its height, and the bell falls before they fold.
  const h = 1 - ease(0.02, 0.3, t) + ease(0.62, 0.98, t);
  const s = ease(0, 0.46, t) - ease(0.5, 0.98, t);
  const hip = mixP([36, 69.3], [17, 76], h);
  const body = upper(hip, mix(-2, 62, h), mix(0, 56, h));
  const angle = mix(-34, top, s);
  const hand = polar(body.shoulder, ARM, angle);
  return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEFT }], bells: [polar(hand, 7.5, angle)] };
}

function lunge(down: number, frontFoot: P, rear: Leg, hipUp: P, hipDown: P): Pose {
  const body = upper(mixP(hipUp, hipDown, down), mix(1, 6, down), 4);
  return { ...body, legs: [flat(frontFoot), rear], arms: [handsOnHips(body.hip)] };
}

/** Straight body from a fixed point (toes or knees) to the shoulders, hands on the floor. */
function plank(from: P, length: number, height: number): { shoulder: P; hip: P } {
  const shoulder: P = [from[0] + Math.sqrt(length ** 2 - (from[1] - height) ** 2), height];
  return { shoulder, hip: mixP(shoulder, from, L.torso / length) };
}

const drawings: Drawing[] = [
  {
    id: "bodyweight-squat",
    seconds: 3.2,
    box: [-4, 12, 90, 114],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.55, 0.92);
      const body = squat(down);
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand: polar(body.shoulder, 27.5, mix(6, 88, down)), bend: LEFT }] };
    },
  },
  {
    id: "push-up",
    seconds: 2.8,
    box: [-4, 62, 116, 64],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.45, 0.52, 0.9);
      const toes: P = [8, 110.6];
      const { shoulder, hip } = plank(toes, LEG + L.torso, mix(88.9, 107.5, down));
      return { hip, shoulder, head: plus(shoulder, 12.5, -mix(4, 1.5, down)), legs: [{ ankle: toes, foot: 28, knee: mixP(hip, toes, 0.5) }], arms: [{ hand: [80, PALM], bend: LEFT }] };
    },
  },
  { id: "kettlebell-swing", seconds: 1.7, box: [-10, 12, 100, 114], still: [0, 0.48], pose: (t) => swing(t, 84) },
  { id: "own-kettlebell-swing-american", seconds: 2.1, box: [-10, -6, 100, 132], still: [0, 0.48], pose: (t) => swing(t, 172) },
  {
    id: "kettlebell-romanian-deadlift",
    seconds: 3.6,
    box: [-10, 12, 100, 114],
    still: [0, 0.5],
    pose: (t) => {
      const h = pulse(t, 0.04, 0.48, 0.56, 0.94);
      const body = hinge(h);
      const angle = mix(9, -8, h);
      const hand = polar(body.shoulder, ARM, angle);
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEFT }], bells: [polar(hand, 7.5, angle / 2)] };
    },
  },
  {
    id: "kettlebell-row",
    seconds: 2.4,
    box: [-10, 34, 100, 92],
    still: [0, 0.45],
    pose: (t) => {
      const pull = pulse(t, 0.06, 0.38, 0.5, 0.92);
      const body = hinge(1, 36, 17, 66);
      const hand = mixP(polar(body.shoulder, ARM, -2), plus(body.hip, 12, 3), pull);
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEFT }], bells: [plus(hand, 0, 7.5), plus(hand, 5, 7.5)] };
    },
  },
  {
    id: "kettlebell-curl",
    seconds: 2.6,
    box: [-8, 12, 92, 114],
    still: [0, 0.45],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.4, 0.5, 0.92);
      const body = upper(STAND, 0, 2);
      const elbow = polar(body.shoulder, L.upper, mix(-3, 6, up));
      const hand = polar(elbow, L.fore - 0.1, mix(12, 138, up));
      const bell = polar(hand, 7, mix(6, 62, up));
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: LEFT }], bells: [bell, plus(bell, 4)] };
    },
  },
  {
    id: "kettlebell-front-raise",
    seconds: 2.8,
    box: [-8, 12, 100, 114],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.44, 0.52, 0.94);
      const body = upper(STAND, mix(0, -2, up), 2);
      const angle = mix(9, 90, up);
      const hand = polar(body.shoulder, ARM, angle);
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: DOWN }], bells: [polar(hand, 7.5, angle * 0.7)] };
    },
  },
  {
    id: "kettlebell-floor-press",
    seconds: 2.8,
    box: [-4, 64, 108, 62],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const shoulder: P = [30, 111.5];
      const hand = mixP([42, 98], [31, 84], up);
      const bell = plus(hand, -5.5, mix(1, 3, up));
      return { shoulder, hip: [58, 111.5], head: [16.5, 111.5], legs: [{ ankle: [86, FLAT], foot: 90, bend: UP }], arms: [{ hand, bend: RIGHT }], bells: [bell, plus(bell, 4)] };
    },
  },
  {
    id: "prying-goblet-squat",
    seconds: 4.4,
    box: [-4, 12, 90, 114],
    still: [0, 0.5],
    pose: (t) => {
      const down = pulse(t, 0.04, 0.3, 0.72, 0.96);
      const body = squat(down);
      const hand = plus(body.shoulder, 9, 9);
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: DOWN }], bells: [plus(hand, 4.5, 3)] };
    },
  },
  {
    id: "bodyweight-reverse-lunge",
    seconds: 3.4,
    box: [-22, 12, 100, 114],
    still: [0, 0.48],
    pose: (t) => {
      const step = pulse(t, 0.04, 0.32, 0.6, 0.92);
      const down = pulse(t, 0.12, 0.42, 0.52, 0.86);
      const lift = 6 * Math.sin(Math.PI * step);
      const rear = onToes([mix(47, -2.4, step), 116.2 - lift], mix(90, 25, step));
      return lunge(down, [38, FLAT], rear, STAND, [18, 90.8]);
    },
  },
  {
    id: "forward-lunge",
    seconds: 3.4,
    box: [-8, 12, 100, 114],
    still: [0, 0.48],
    pose: (t) => {
      const step = pulse(t, 0.04, 0.3, 0.62, 0.92);
      const down = pulse(t, 0.12, 0.42, 0.52, 0.84);
      const lift = 6 * Math.sin(Math.PI * step);
      return lunge(down, [mix(18, 61, step), FLAT - lift], onToes([25, 116.2], mix(90, 25, down)), [mix(18, 32, step), 69.4 + 3 * step], [41, 90.8]);
    },
  },
  {
    id: "jump-squats",
    seconds: 1.9,
    box: [-4, -6, 90, 132],
    still: [0, 0.6],
    pose: (t) => {
      // Down, up into the jump, soft landing straight into the next repetition.
      const down = keys(t, [[0, 0.85], [0.1, 0.85], [0.36, 0], [0.78, 0], [1, 0.85]]);
      const air = t > 0.34 && t < 0.82 ? 1 - ((t - 0.58) / 0.24) ** 2 : 0;
      const lift = 16 * air;
      const body = squat(down, [38, FLAT - lift]);
      const leg = onToes([44, 116.2 - lift], mix(90, 35, Math.min(1, air * 1.6)));
      const hip = plus(body.hip, leg.ankle[0] - 38, leg.ankle[1] - (FLAT - lift));
      const whole = upper(hip, mix(0, 36, down), mix(0, 22, down));
      return { ...whole, legs: [leg], arms: [{ hand: polar(whole.shoulder, 26, mix(-25, 75, down)), bend: LEFT }] };
    },
  },
  {
    id: "squat-to-calf-raise",
    seconds: 3.8,
    box: [-4, 6, 90, 120],
    still: [0.4, 0.86],
    pose: (t) => {
      const down = pulse(t, 0.04, 0.34, 0.42, 0.7);
      const rise = pulse(t, 0.68, 0.82, 0.9, 1);
      const leg = onToes([44, 116.2], mix(90, 42, rise));
      const s = squat(down, [38, FLAT]);
      const hip = rise > 0 ? plus(s.hip, leg.ankle[0] - 38, leg.ankle[1] - FLAT) : s.hip;
      const body = upper(hip, mix(2, 36, down), mix(4, 22, down));
      // Arms crossed in front of the chest.
      return { ...body, legs: [leg], arms: [{ hand: plus(body.shoulder, 3, 6), bend: [0.8, 0.6], length: 11 }] };
    },
  },
  {
    id: "good-mornings",
    seconds: 3.4,
    box: [-10, 12, 100, 114],
    still: [0, 0.5],
    pose: (t) => {
      const h = pulse(t, 0.05, 0.46, 0.55, 0.94);
      const body = hinge(h, 36, 16, 70);
      const lean = mix(2, 70, h);
      const [fx, fy] = front(lean);
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand: plus(body.head, -3.5 * fx, -3.5 * fy), bend: [fx, fy], length: 10 }] };
    },
  },
  {
    id: "single-legged-romanian-deadlifts",
    seconds: 3.8,
    box: [-26, 12, 116, 114],
    still: [0, 0.5],
    pose: (t) => {
      const h = pulse(t, 0.05, 0.46, 0.55, 0.94);
      const lean = mix(1, 80, h);
      const body = upper(mixP(STAND, [34, 70.6], h), lean, mix(2, 68, h));
      const back = mix(2, -80, h);
      return {
        ...body,
        legs: [flat([38, FLAT]), { ankle: polar(body.hip, 45.4, back), foot: 90 + back, bend: front(-back) }],
        arms: [{ hand: polar(body.shoulder, ARM, mix(5, -2, h)), bend: LEFT }],
      };
    },
  },
  {
    id: "bodyweight-knee-push-ups",
    seconds: 2.8,
    box: [-4, 62, 110, 64],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.45, 0.52, 0.9);
      const knee: P = [28, 114.6];
      const { shoulder, hip } = plank(knee, L.thigh + L.torso, mix(89, 107.5, down));
      return { hip, shoulder, head: plus(shoulder, 12.5, -mix(4, 1.5, down)), legs: [{ ankle: polar(knee, L.shin, -100), foot: -170, knee }], arms: [{ hand: [74, PALM], bend: LEFT }] };
    },
  },
  {
    id: "pike-push-up",
    seconds: 3,
    box: [-4, 48, 96, 78],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.45, 0.53, 0.92);
      const leg = onToes([17, 116.2], 45, RIGHT);
      const hip = polar(leg.ankle, 45.6, 180 - mix(26, 38, down));
      const turn = mix(35, 42, down);
      const shoulder = polar(hip, L.torso, turn);
      return { hip, shoulder, head: polar(shoulder, 12.5, mix(14, 10, down)), legs: [leg], arms: [{ hand: [62.5, PALM], bend: LEFT }] };
    },
  },
  {
    id: "glute-bridge",
    seconds: 3,
    box: [-6, 74, 96, 52],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.4, 0.58, 0.94);
      const shoulder: P = [20, 112];
      const hip = polar(shoulder, L.torso, mix(90, 113.5, up));
      return { hip, shoulder, head: [6.5, 112.2], legs: [{ ankle: [66, FLAT], foot: 90, bend: UP }], arms: [{ hand: [47, 115.6], bend: UP }] };
    },
  },
  {
    id: "lying-straight-leg-raise",
    seconds: 3.6,
    box: [-6, 58, 116, 68],
    still: [0, 0.46],
    pose: (t) => {
      const angle = mix(94, 176, pulse(t, 0.05, 0.42, 0.5, 0.95));
      const hip: P = [50, 112];
      const leg = (a: number): Leg => ({ ankle: polar(hip, LEG, a), foot: a + 80, knee: polar(hip, LEG / 2, a) });
      return { hip, shoulder: [22, 112], head: [8.5, 112.2], legs: [leg(angle), leg(angle - 3)], arms: [{ hand: [49, 115.6], bend: UP }] };
    },
  },
  {
    id: "bird-dog",
    seconds: 6,
    box: [-24, 66, 122, 60],
    still: [0, 0.25],
    steps: 32,
    pose: (t) => {
      const hip: P = [30, 91.6];
      const shoulder: P = [57.9, 89.6];
      const leg = (x: number): Leg => {
        const knee = polar(hip, L.thigh, mix(0, -91, x));
        return { ankle: polar(knee, L.shin - 0.1, mix(-88, -91, x)), foot: mix(-88, -10, x * x), knee };
      };
      const arm = (x: number): Arm => ({ hand: x === 0 ? [58, PALM] : polar(shoulder, mix(26.9, ARM, x), mix(0, 94, x)), bend: LEFT });
      const first = pulse(t, 0.03, 0.17, 0.32, 0.47);
      const second = pulse(t, 0.53, 0.67, 0.82, 0.97);
      return { hip, shoulder, head: [70.5, 87.4], legs: [leg(second), leg(first)], arms: [arm(first), arm(second)] };
    },
  },
  {
    id: "own-burpee-no-jump",
    seconds: 6.4,
    box: [-24, 12, 116, 114],
    still: [0.22, 0.5],
    steps: 40,
    pose: (t) => {
      const plankHip: P = [33.4, 97.2];
      const crouch: P = [27, 93];
      const hip = keysP(t, [[0, [40, 69.4]], [0.18, crouch], [0.24, crouch], [0.34, [27, 92]], [0.45, plankHip], [0.55, plankHip], [0.66, [27, 92]], [0.76, crouch], [0.82, crouch], [1, [40, 69.4]]]);
      const lean = keys(t, [[0, 1], [0.18, 78], [0.24, 78], [0.45, 72.6], [0.55, 72.6], [0.76, 78], [0.82, 78], [1, 1]]);
      const body = upper(hip, lean, lean);
      const foot = (a: number, b: number, c: number, d: number): Leg => {
        const away = pulse(t, a, b, c, d);
        const heel = pulse(t, 0.04, 0.18, 0.82, 0.96);
        return onToes([mix(46, -7.2, away), 116.2 - 5 * Math.sin(Math.PI * away)], mix(mix(90, 55, heel), 28, away));
      };
      const onFloor = pulse(t, 0.02, 0.17, 0.83, 0.98);
      const target = mixP(polar(body.shoulder, ARM, 4), [60, PALM], onFloor);
      return { ...body, legs: [foot(0.24, 0.34, 0.55, 0.65), foot(0.34, 0.45, 0.65, 0.76)], arms: [{ hand: reach(body.shoulder, target, 27.9), bend: LEFT }] };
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

const PEN = 1.05;

/** All points of a pose, with the far side filled in and the joints solved. */
function solve(p: Pose) {
  const far = p.legs.length === 1;
  const legs = [p.legs[0], p.legs[1] ?? { ...p.legs[0], ankle: plus(p.legs[0].ankle, 3), knee: p.legs[0].knee && plus(p.legs[0].knee, 3) }].map((l, i) => {
    const hip = i === 1 && far ? plus(p.hip, 1.5) : p.hip;
    const solved = l.knee ?? joint(hip, l.ankle, L.thigh, L.shin, l.bend ?? RIGHT);
    const knee: P = [solved[0], Math.min(solved[1], 114.8)]; // a knee rests on the floor, it does not sink in
    return { hip, knee, ankle: l.ankle, foot: l.foot };
  });
  const arms = [p.arms[0], p.arms[1] ?? { ...p.arms[0], hand: plus(p.arms[0].hand, 2.5) }].map((a, i) => {
    const shoulder = i === 1 ? plus(p.shoulder, 1.2) : p.shoulder;
    const part = a.length ?? L.upper;
    return { shoulder, elbow: joint(shoulder, a.hand, part, part, a.bend ?? LEFT), hand: a.hand };
  });
  return { ...p, legs, arms };
}
type Solved = ReturnType<typeof solve>;

/** A limb must not get longer than it is, and nothing may go through the floor. */
function mistakes(d: Drawing): string[] {
  const found: string[] = [];
  for (let i = 0; i <= 200; i++) {
    const t = i / 200;
    const p = solve(d.pose(t));
    const at = (what: string, v: number) => found.push(`${d.id} t=${t.toFixed(2)}: ${what} ${v.toFixed(1)}`);
    p.legs.forEach((l, k) => {
      const long = dist(l.hip, l.ankle);
      if (long > L.thigh + L.shin + 0.6) at(`Bein ${k} zu lang`, long);
      const toe = polar(plus(l.ankle, 0, 1.2), 6, l.foot);
      if (toe[1] > 117.2 || l.ankle[1] > 115.4) at(`Fuß ${k} im Boden`, Math.max(toe[1], l.ankle[1]));
    });
    p.arms.forEach((a, k) => {
      const long = dist(a.shoulder, a.hand);
      if (long > L.upper + L.fore + 0.9) at(`Arm ${k} zu lang`, long);
      if (a.elbow[1] > 116.6) at(`Ellbogen ${k} im Boden`, a.elbow[1]);
    });
    if (Math.abs(dist(p.hip, p.shoulder) - L.torso) > 0.8) at("Rumpf falsch lang", dist(p.hip, p.shoulder));
    if (p.head[1] > 112.8) at("Kopf im Boden", p.head[1]);
  }
  const [a, b] = [solve(d.pose(0)), solve(d.pose(1))];
  if (dist(a.hip, b.hip) + dist(a.shoulder, b.shoulder) + dist(a.arms[0]!.hand, b.arms[0]!.hand) + dist(a.legs[1]!.ankle, b.legs[1]!.ankle) > 0.5) found.push(`${d.id}: Schleife springt`);
  return found;
}

/** The figure for one or more moments; more than one makes it move. */
function figure(poses: Solved[], seconds: number): string {
  const timing = `dur="${seconds}s" repeatCount="indefinite"`;
  const animate = (attribute: string, list: string[]) => (new Set(list).size === 1 ? "" : `<animate attributeName="${attribute}" values="${list.join(";")}" ${timing}/>`);
  /** A limb: a wide ink line with a narrower line in the fill colour on top. */
  const limb = (f: (p: Solved) => string, width: number, fill: string) => {
    const list = poses.map(f);
    const path = (stroke: string, w: number) => `<path d="${list[0]}" stroke="${stroke}" stroke-width="${n(w)}">${animate("d", list)}</path>`;
    return path(INK, width) + (fill === INK ? "" : path(fill, width - 2 * PEN));
  };
  const circle = (f: (p: Solved) => P, r: number, fill: string, rim = INK) => {
    const xs = poses.map((p) => n(f(p)[0]));
    const ys = poses.map((p) => n(f(p)[1]));
    return `<circle cx="${xs[0]}" cy="${ys[0]}" r="${r}" fill="${fill}" stroke="${rim}" stroke-width="${PEN}">${animate("cx", xs)}${animate("cy", ys)}</circle>`;
  };
  const leg = (i: 0 | 1) =>
    limb((p) => bend(p.legs[i]!.hip, p.legs[i]!.knee, p.legs[i]!.ankle), 6.4, PAPER) +
    limb((p) => { const l = p.legs[i]!; const s = plus(l.ankle, 0, 1.2); return line(polar(s, -1, l.foot), polar(s, 6, l.foot)); }, 3.2, INK) +
    limb((p) => { const l = p.legs[i]!; return line(l.hip, mixP(l.hip, l.knee, 0.55)); }, 8.6, INK); // shorts
  const arm = (i: 0 | 1) => limb((p) => bend(p.arms[i]!.shoulder, p.arms[i]!.elbow, p.arms[i]!.hand), 5, PAPER);
  const bells = poses[0]!.bells?.length ?? 0;
  // A light rim keeps the bell apart from the shorts and from the second bell.
  const bell = (i: number) => limb((p) => line(p.arms[i]!.hand, p.bells![i]!), 2.6, INK) + circle((p) => p.bells![i]!, 5, INK, PAPER);
  return [
    bells > 1 ? bell(1) : "",
    arm(1),
    leg(1),
    leg(0),
    limb((p) => line(p.shoulder, mixP(p.shoulder, p.head, 0.6)), 4.2, PAPER),
    limb((p) => line(p.hip, p.shoulder), 11, SHIRT),
    circle((p) => p.head, 5.4, PAPER),
    bells > 0 ? bell(0) : "",
    arm(0),
  ].join("");
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const floor = ([x, , w]: Drawing["box"]) => `<path d="M${x + 6} ${GROUND + 0.6}H${x + w - 6}" stroke="${INK}" stroke-width=".8"/>`;
const page = (title: string, [x, y, w, h]: Drawing["box"], inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" role="img" aria-label="${escape(title)}"><title>${escape(title)}</title>` +
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${PAPER}"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>\n`;

function moving(d: Drawing, title: string): string {
  const steps = d.steps ?? 20;
  return page(title, d.box, floor(d.box) + figure(Array.from({ length: steps + 1 }, (_, i) => solve(d.pose(i / steps))), d.seconds));
}

function still(d: Drawing, title: string): string {
  const [x, y, w, h] = d.box;
  const one = (t: number) => floor(d.box) + figure([solve(d.pose(t))], 1);
  return page(title, [x, y, 2 * w, h], `${one(d.still[0])}<g transform="translate(${w} 0)">${one(d.still[1])}</g>`);
}

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "data/zeichnungen");
const catalog = JSON.parse(readFileSync(resolve(root, "data/uebungen/uebungen.json"), "utf8")) as { exercises: { id: string; nameDe: string }[] };
const names = new Map(catalog.exercises.map((e) => [e.id, e.nameDe]));

const problems = drawings.flatMap(mistakes);
const files = new Map<string, string>();
for (const d of drawings) {
  const name = names.get(d.id);
  if (!name) problems.push(`${d.id}: nicht im Übungskatalog`);
  files.set(`${d.id}.svg`, moving(d, name ?? d.id));
  files.set(`${d.id}.standbild.svg`, still(d, name ?? d.id));
}
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
}

if (process.argv.includes("--check")) {
  const there = readdirSync(out).filter((f) => f.endsWith(".svg"));
  const old = [...files].filter(([f, svg]) => !there.includes(f) || readFileSync(resolve(out, f), "utf8") !== svg).map(([f]) => f);
  const extra = there.filter((f) => !files.has(f));
  if (old.length + extra.length > 0) {
    console.error(`Nicht aktuell: ${[...old, ...extra].join(", ")}. Bitte node tools/strichzeichnungen.ts ausführen.`);
    process.exitCode = 1;
  } else console.log(`${drawings.length} Zeichnungen sind aktuell.`);
} else {
  mkdirSync(out, { recursive: true });
  for (const [f, svg] of files) writeFileSync(resolve(out, f), svg);
  const all = [...files.values()].join("");
  console.log(`${drawings.length} Zeichnungen, ${files.size} Dateien, ${Math.round(all.length / 1024)} KB (gepackt etwa ${Math.round(gzipSync(all).length / 1024)} KB)`);
}
