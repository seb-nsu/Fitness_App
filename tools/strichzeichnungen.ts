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
const WOOD = "#ead9b8";
/** Resistance band. */
const BAND = "#2a7f86";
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
  /** Fixed elbow instead of a solved one. */
  elbow?: P;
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
  /** Dumbbells, near side first. Direction of the bar in degrees: 90 = lying forward, 0 = upright. */
  dumbbells?: { at: P; angle: number }[];
  /** Barbell, seen from its end: only the plate is visible. */
  bar?: P;
  /** Cable or band from the pulley to the handle, `under` = it runs between the legs. */
  cable?: { path: P[]; under?: boolean; band?: boolean };
  /** Resistance band, the last point is in the hand. */
  band?: P[];
  /** Round back (up) or hollow back (negative), 0 = straight. */
  arch?: number;
  /** Round pad of a machine. */
  pad?: P;
  /** Cushion that moves along. */
  cushion?: [P, P];
  /** Moving arm of a machine, behind the body. */
  lever?: P[];
  /** Foot plate of the leg press. */
  sled?: [P, P];
  /** Skipping rope: the middle of the loop, seen from the side. */
  rope?: P;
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
  /** A box to stand or sit on: left edge, top, width. */
  crate?: [x: number, top: number, w: number];
  /** Back rest on the bench. */
  back?: [x: number, top: number, w: number, h: number];
  /** Fixed bars and posts as lines. */
  rig?: P[][];
  /** Fixed bar seen from its end. */
  grip?: P;
  /** Cable towers with a weight stack: left edge and top. */
  towers?: [x: number, top: number][];
  /** Pulleys, each on the tower with the same number. */
  pulleys?: P[];
  /** Sloped cushion to lie on. */
  rest?: P[];
  /** Flywheel of a rowing machine. */
  wheel?: P;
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

function reverseLunge(t: number): Pose {
  const step = pulse(t, 0.04, 0.32, 0.6, 0.92);
  const down = pulse(t, 0.12, 0.42, 0.52, 0.86);
  const lift = 6 * Math.sin(Math.PI * step);
  const rear = onToes([mix(47, -2.4, step), 116.2 - lift], mix(90, 25, step));
  return lunge(down, [38, FLAT], rear, STAND, [18, 90.8]);
}

function singleLegHinge(t: number): Pose {
  const h = pulse(t, 0.05, 0.46, 0.55, 0.94);
  const lean = mix(1, 80, h);
  const body = upper(mixP(STAND, [34, 70.6], h), lean, mix(2, 68, h));
  const back = mix(2, -80, h);
  return {
    ...body,
    legs: [flat([38, FLAT]), { ankle: polar(body.hip, 45.4, back), foot: 90 + back, bend: front(-back) }],
    arms: [{ hand: polar(body.shoulder, ARM, mix(5, -2, h)), bend: LEFT }],
  };
}

function forwardLunge(t: number): Pose {
  const step = pulse(t, 0.04, 0.3, 0.62, 0.92);
  const down = pulse(t, 0.12, 0.42, 0.52, 0.84);
  const lift = 6 * Math.sin(Math.PI * step);
  return lunge(down, [mix(18, 61, step), FLAT - lift], onToes([25, 116.2], mix(90, 25, down)), [mix(18, 32, step), 69.4 + 3 * step], [41, 90.8]);
}

/** Bent arm swinging as in running, angle of the upper arm. */
const runArm = (shoulder: P, angle: number): Arm => ({ hand: polar(polar(shoulder, L.upper, angle), L.fore - 0.1, angle + 82), bend: [-0.6, 1] });
/** One hand from the hang to overhead (0 → 1), close to the body, with the elbow leading. */
const snatchHand = (shoulder: P, up: number, from: number): { hand: P; angle: number } => {
  const angle = mix(from, 176, up);
  const q = Math.min(1, Math.max(0, (angle - 38) / (176 - 38)));
  return { hand: polar(shoulder, ARM * (1 - 0.36 * Math.sin(Math.PI * q)), angle), angle };
};
const LEAD: P = [-0.5, -1];
/** Hands and toes on the floor, body straight: feet at the toes' ankle, shoulders at a height. */
const TOES = onToes([-7.2, 116.2], 28).ankle;
const highPlank = plank(TOES, LEG + L.torso, 88.9);
const straightLeg = (hip: P, ankle: P, foot: number): Leg => ({ ankle, foot, knee: mixP(hip, ankle, 0.5) });

/** Stand, crouch, jump the feet back and return; `chest` goes down to the floor, `jump` ends in the air. */
function floorTrip(t: number, chest: boolean, jump: boolean): Pose {
  const at = jump ? { down: 0.11, back: 0.14, top: 0.21, low: 0.29, lift: 0.34, up: 0.42, in: 0.5, rise: 0.53, stand: 0.68 } : { down: 0.2, back: 0.25, top: 0.38, low: 0.45, lift: 0.5, up: 0.56, in: 0.7, rise: 0.75, stand: 0.95 };
  const stand: P = [40, 69.4];
  const crouch: P = [27, 93];
  const low = chest ? plank(TOES, LEG + L.torso, 110.4) : highPlank;
  const air = jump && t > 0.68 && t < 0.88 ? 1 - ((t - 0.78) / 0.1) ** 2 : 0;
  const lean = keys(t, [[0, 1], [at.down, 78], [at.back, 78], [at.top, leanOf(highPlank.hip, highPlank.shoulder)], [at.low, leanOf(low.hip, low.shoulder)], [at.lift, leanOf(low.hip, low.shoulder)], [at.up, leanOf(highPlank.hip, highPlank.shoulder)], [at.in, 78], [at.rise, 78], [at.stand, 1], [1, 1]]);
  const away = pulse(t, at.back, at.top, at.up, at.in);
  const foot = keys(t, [[0, 90], [at.down, 55], [at.rise, 55], [at.stand, 90], [1, 90]]);
  const leg = onToes([mix(46, -7.2, away), 116.2 - 5 * Math.sin(Math.PI * away) - 15 * air], mix(mix(foot, 35, Math.min(1, air * 1.5)), 28, away));
  const base = keysP(t, [[0, stand], [at.down, crouch], [at.back, crouch], [at.top, highPlank.hip], [at.low, low.hip], [at.lift, low.hip], [at.up, highPlank.hip], [at.in, crouch], [at.rise, crouch], [at.stand, stand], [1, stand]]);
  const hip = air > 0 ? plus(base, leg.ankle[0] - 40, leg.ankle[1] - FLAT) : base;
  if (away > 0.97) leg.knee = mixP(hip, leg.ankle, 0.5);
  const body = upper(hip, lean, lean);
  const onFloor = pulse(t, at.down * 0.4, at.down, at.rise, at.rise + 0.09);
  const angle = jump ? keys(t, [[0, 4], [at.rise, 20], [0.7, 174], [0.85, 174], [0.98, 4], [1, 4]]) : 4;
  return { ...body, legs: [leg], arms: [{ hand: reach(body.shoulder, mixP(polar(body.shoulder, ARM, angle), [60, PALM], onFloor), ARM), bend: LEFT }] };
}

/** Leg of someone walking on the spot, phase 0 → 1: foot on the floor going back, then swinging forward. */
function walkingLeg(hipX: number, phase: number): Leg {
  const p = phase % 1;
  if (p < 0.5) {
    const x = hipX + mix(14, -14, p * 2);
    return onToes([x + 6, 116.2], mix(90, 48, ease(0.32, 0.5, p)));
  }
  const s = (p - 0.5) * 2;
  const start = onToes([hipX - 8, 116.2], 48);
  return { ankle: plus(mixP(start.ankle, [hipX + 14, FLAT], ease(0, 1, s)), 0, -6 * Math.sin(Math.PI * s)), foot: mix(48, 90, ease(0, 0.8, s)), bend: RIGHT };
}

/** One dumbbell per hand. */
const pair = (at: P, angle: number) => [{ at, angle }, { at: plus(at, 2.5, -1.6), angle }];
/** One dumbbell held upright in front of the chest with both hands. */
const goblet = (shoulder: P): Pick<Pose, "arms" | "dumbbells"> => {
  const hand = plus(shoulder, 9, 8);
  return { arms: [{ hand, bend: DOWN }], dumbbells: [{ at: plus(hand, 3.5, 0.5), angle: 0 }] };
};
/** Dumbbells on the shoulders (0) or pressed overhead (1), elbows in front. */
const press = (shoulder: P, up: number): Pick<Pose, "arms" | "dumbbells"> => {
  const hand = plus(shoulder, mix(5, 1.5, up) + 5 * Math.sin(Math.PI * up), mix(-2.5, -27.4, up));
  return { arms: [{ hand, bend: [1, 0.35], length: mix(10.5, L.upper, up) }], dumbbells: pair(hand, 90) };
};
/** Forward lean in degrees of a body given by hip and shoulder. */
const leanOf = (hip: P, shoulder: P) => (Math.atan2(shoulder[0] - hip[0], hip[1] - shoulder[1]) * 180) / Math.PI;

/** Lying on the back with the hands at the head, elbows in front; lean -90 is flat on the floor. */
function crunch(hip: P, lean: number): Pick<Pose, "hip" | "shoulder" | "head" | "arms"> {
  const body = upper(hip, lean, lean);
  const [fx, fy] = front(lean);
  return { ...body, arms: [{ hand: plus(body.head, -2 * fx, -2 * fy), bend: [fx, fy], length: 10 }] };
}

function deadBug(t: number): Pose {
  const hip: P = [58, 112];
  const shoulder: P = [30, 112];
  const leg = (x: number): Leg => {
    const knee = polar(hip, L.thigh, mix(176, 96, x));
    const angle = mix(92, 95, x);
    return { ankle: polar(knee, L.shin - 0.1, angle), foot: angle + 75, knee };
  };
  const arm = (x: number): Arm => ({ hand: polar(shoulder, ARM, mix(178, 258, x)), bend: LEFT });
  const first = pulse(t, 0.03, 0.18, 0.3, 0.47);
  const second = pulse(t, 0.53, 0.68, 0.8, 0.97);
  return { hip, shoulder, head: [16.5, 112], legs: [leg(second), leg(first)], arms: [arm(first), arm(second)] };
}

function thruster(t: number): Pose {
  const down = pulse(t, 0.02, 0.32, 0.38, 0.6);
  const body = upper(squat(down).hip, mix(1, 27, down), mix(2, 14, down));
  return { ...body, legs: [flat([38, FLAT])], ...press(body.shoulder, pulse(t, 0.5, 0.7, 0.8, 0.98)) };
}

/** Kettlebells instead of dumbbells for `press`: they lie on the forearm. */
const pressBells = (shoulder: P, up: number): Pick<Pose, "arms" | "bells"> => {
  const { arms } = press(shoulder, up);
  const bell = polar(arms[0].hand, 6.4, mix(50, -50, up));
  return { arms, bells: [bell, plus(bell, 3, -1)] };
};
/** Long arms with a dumbbell in each hand. */
const hanging = (body: Omit<Pose, "arms">): Pose => {
  const hand = polar(body.shoulder, ARM, 0);
  return { ...body, arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, 90) };
};

function bulgarian(t: number): Omit<Pose, "arms"> {
  const down = pulse(t, 0.05, 0.42, 0.54, 0.92);
  const body = upper(mixP([22, 73.4], [17, 91], down), mix(6, 16, down), mix(5, 8, down));
  return { ...body, legs: [flat([38, FLAT]), { ankle: [-7, 92.6], foot: -86, bend: [0.3, 1] }] };
}

function renegadeRow(t: number, floor: number, height: number): Pose {
  const { hip, shoulder } = plank(TOES, LEG + L.torso, height);
  const arm = (x: number, up: number): Arm => ({ hand: mixP([x, floor], plus(shoulder, x - 72, 13), up), bend: [-1, -0.4] });
  return { hip, shoulder, head: plus(shoulder, 12.2, -4.5), legs: [straightLeg(hip, TOES, 28)], arms: [arm(58, pulse(t, 0.04, 0.18, 0.27, 0.44)), arm(63, pulse(t, 0.54, 0.68, 0.77, 0.94))] };
}

/** Walking upright on the spot. */
function carry(t: number): Omit<Pose, "arms"> {
  const hip: P = [38, 71.8 - 1.2 * Math.abs(Math.sin(2 * Math.PI * t))];
  return { ...upper(hip, 2, 1), legs: [walkingLeg(38, t), walkingLeg(38, t + 0.5)] };
}

/** Two walking lunges, one per leg. The view moves along, so the hips stay in place. */
function walkingLunge(t: number): Omit<Pose, "arms"> {
  const second = t >= 0.5;
  const u = second ? t * 2 - 1 : t * 2;
  const up = pulse(u, 0.06, 0.46, 0.54, 0.94);
  const along = ease(0.08, 0.92, u);
  const rear = onToes([-2.4, 116.2], 25);
  const standing = onToes([mix(44, -2.4, along), 116.2], mix(90, 25, ease(0.55, 0.94, u)));
  const moving: Leg = { ankle: plus(mixP(rear.ankle, [38, FLAT], along), 0, -5 * Math.sin(Math.PI * along)), foot: mix(25, 90, ease(0.15, 0.7, u)), bend: RIGHT };
  return { ...upper([18, mix(90.8, 70.6, up)], mix(6, 2, up), 4), legs: second ? [moving, standing] : [standing, moving] };
}

function curlArms(shoulder: P, up: number, top: number): Pick<Pose, "arms" | "dumbbells"> {
  const elbow = polar(shoulder, L.upper, mix(-3, 6, up));
  const angle = mix(12, top, up);
  const hand = polar(elbow, L.fore - 0.1, angle);
  return { arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, angle + 84) };
}
function curl(t: number, top: number): Pose {
  const body = upper(STAND, 0, 2);
  return { ...body, legs: [flat([38, FLAT])], ...curlArms(body.shoulder, pulse(t, 0.06, 0.4, 0.5, 0.92), top) };
}

/** Lying on a flat bench, head on the left, feet on the floor. */
const BENCH: [number, number, number] = [8, 96, 54];
const onBench = (): Omit<Pose, "arms"> => ({ shoulder: [30, 90], hip: [58, 90], head: [16.5, 90], legs: [{ ankle: [79, FLAT], foot: 90, bend: UP }] });
/** Sitting with a back rest. */
const SEAT: [number, number, number] = [16, 94.5, 28];
const BACK: [number, number, number, number] = [18, 52, 6, 42.5];
const seated = (): Omit<Pose, "arms"> => ({ ...upper([30, 88.5], 0, 0), legs: [{ ankle: [54, FLAT], foot: 90, bend: [1, -1] }] });

/** Step onto a low box and down again. */
function lowStep(t: number): Omit<Pose, "arms"> {
  const up = pulse(t, 0.06, 0.4, 0.56, 0.92);
  const hip = mixP([29, 71.6], [51, 55.6], ease(0, 0.85, up));
  const via: P = [32, 96];
  const far = up < 0.5 ? mixP([26, FLAT], via, up * 2) : mixP(via, [54, 101], up * 2 - 1);
  const lean = 11 * Math.sin(Math.PI * up) + 2;
  return { ...upper(hip, lean, lean * 0.6), legs: [flat([51, 101]), { ankle: far, foot: 90 - 25 * Math.sin(Math.PI * up) }] };
}

/** Push-up on dumbbells, a row on each side, clean into the squat, stand up and press. */
function manMaker(t: number): Pose {
  const stand: P = [40, 69.4];
  const crouch: P = [27, 93];
  const deep: P = [22, 95];
  const top = plank(TOES, LEG + L.torso, 85.6);
  const low = plank(TOES, LEG + L.torso, 104);
  const [a, b] = [leanOf(top.hip, top.shoulder), leanOf(low.hip, low.shoulder)];
  const hip = keysP(t, [[0, stand], [0.1, crouch], [0.13, crouch], [0.19, top.hip], [0.25, low.hip], [0.31, top.hip], [0.55, top.hip], [0.61, crouch], [0.64, crouch], [0.71, deep], [0.75, deep], [0.84, stand], [1, stand]]);
  const lean = keys(t, [[0, 1], [0.1, 78], [0.13, 78], [0.19, a], [0.25, b], [0.31, a], [0.55, a], [0.61, 78], [0.64, 78], [0.71, 27], [0.75, 27], [0.84, 1], [1, 1]]);
  const body = upper(hip, lean, lean * mix(1, 0.6, pulse(t, 0.64, 0.71, 0.75, 0.84)));
  const away = pulse(t, 0.13, 0.19, 0.55, 0.61);
  const foot = keys(t, [[0, 90], [0.1, 55], [0.64, 55], [0.71, 90], [1, 90]]);
  const leg = onToes([mix(46, -7.2, away), 116.2 - 5 * Math.sin(Math.PI * away)], mix(foot, 28, away));
  if (away > 0.97) leg.knee = mixP(hip, leg.ankle, 0.5);
  const onFloor = pulse(t, 0.04, 0.1, 0.64, 0.69);
  const racked = pulse(t, 0.65, 0.72, 0.95, 1);
  const pressed = press(body.shoulder, pulse(t, 0.82, 0.89, 0.92, 0.96)).arms[0].hand;
  const arm = (x: number, row: number): Arm => {
    const floor = mixP([x, 112.4], plus(top.shoulder, x - 72, 13), row);
    const hand = mixP(mixP(polar(body.shoulder, ARM, 2), floor, onFloor), pressed, racked);
    return { hand: reach(body.shoulder, hand, ARM), bend: t < 0.65 || t > 0.995 ? [-1, -0.4] : [1, 0.35], length: mix(L.upper, 10.5, t > 0.82 && t < 0.95 ? 1 - pulse(t, 0.82, 0.89, 0.92, 0.95) : racked) };
  };
  const arms: [Arm, Arm] = [arm(58, pulse(t, 0.32, 0.37, 0.39, 0.43)), arm(63, pulse(t, 0.43, 0.48, 0.5, 0.54))];
  return { ...body, legs: [leg], arms, dumbbells: arms.map((x) => ({ at: x.hand, angle: 90 })) };
}

/** Skipping: the rope comes down in front, passes under the feet and rises behind, `turns` times per jump. */
function skipping(t: number, turns: number, height: number, half: number): Pose {
  const air = Math.max(0, 1 - ((t - 0.5) / half) ** 2);
  const leg = onToes([44, 116.2 - height * air], mix(62, 40, Math.min(1, air * 1.4)));
  const body = upper(plus(leg.ankle, -0.5, -45.2), 1, 1);
  const hand = plus(body.shoulder, 9, 23.5);
  const turn = 2 * Math.PI * turns * t;
  return { ...body, legs: [leg], arms: [{ hand: plus(hand, 1.2 * Math.sin(turn), 1.2 * Math.cos(turn)), bend: LEFT }], rope: polar(hand, 118 - hand[1] - 0.6 * (1 - air), 180 - 360 * turns * t) };
}

/** Dumbbells or a barbell from the hang to the shoulders; `depth` is how far the start is bent forward. */
function hangClean(t: number, depth: number): Pose {
  // The hips open first, then the weights fly up; a small dip catches them.
  const h = depth * (1 - ease(0.04, 0.24, t) + ease(0.8, 0.98, t));
  const catching = 0.22 * pulse(t, 0.3, 0.42, 0.46, 0.6);
  const open = hinge(h, 36, 17, 68);
  const body = catching > 0 ? upper(squat(catching, [36, FLAT]).hip, 2, 2) : open;
  const up = pulse(t, 0.16, 0.4, 0.68, 0.86);
  const rack = press(body.shoulder, 0).arms[0].hand;
  const hand = mixP(polar(body.shoulder, ARM, mix(4, -4, h)), rack, up);
  return { ...body, legs: [flat([36, FLAT])], arms: [{ hand: plus(hand, 5 * Math.sin(Math.PI * up)), bend: [1, 0.35], length: mix(L.upper, 10.5, up) }], dumbbells: pair(plus(hand, 5 * Math.sin(Math.PI * up)), 90) };
}

/** Upper back on a bench, a kettlebell on the hips. */
function hipThrust(t: number): Pose {
  const up = pulse(t, 0.06, 0.4, 0.58, 0.94);
  const shoulder: P = [20, 90];
  const hip = polar(shoulder, L.torso, mix(47, 91, up));
  const bell = plus(hip, mix(4, -1, up), -10.5);
  return { hip, shoulder, head: polar(shoulder, 13, mix(212, 262, up)), legs: [{ ankle: [70, FLAT], foot: 90, bend: UP }], arms: [{ hand: plus(bell, -5, -1.5), bend: DOWN }], bells: [bell] };
}

/** Barbell in the hands. */
const withBar = (pose: Pose, bar = pose.arms[0].hand): Pose => ({ ...pose, bar });
/** Hands on a bar that hangs from long arms and stays above the same spot. */
const hangingBar = (shoulder: P, x: number): P => {
  const dx = Math.max(-12, Math.min(12, x - shoulder[0]));
  return [shoulder[0] + dx, shoulder[1] + Math.sqrt(ARM ** 2 - dx ** 2)];
};
/** Start with the bar on the floor. */
const FLOOR_HIP: P = [18.6, 90.4];
const FLOOR_LEAN = 65;
/** From the floor (0) to standing (1): first the legs, then the back. */
const liftOff = (u: number) => {
  const lean = mix(FLOOR_LEAN, 0, ease(0.2, 1, u));
  return upper(mixP(FLOOR_HIP, STAND, ease(0, 0.95, u)), lean, lean * 0.75);
};
/** Pull-up bar from the side: end of the bar with a post behind the back. */
const rigSide = ([x, y]: P, post: number): Pick<Drawing, "rig" | "grip"> => ({ rig: [[[post, GROUND], [post, y], [x, y]]], grip: [x, y] });

/** Handle on a cable that comes from a pulley; `via` = where the cable bends around the body. */
const onCable = (pose: Pose, pulley: P, { under, via, band }: { under?: boolean; via?: P; band?: boolean } = {}): Pose => ({ ...pose, cable: { path: [pulley, ...(via ? [via] : []), pose.arms[0].hand], under, band } });
/** One foot in front of the other for a firm stand. */
const SPLIT: [Leg, Leg] = [flat([48, FLAT]), onToes([22, 116.2], 45)];
/** Barbell on the upper back, both hands on it. */
const onBack = (shoulder: P, lean: number): Pick<Pose, "arms" | "bar"> => {
  const [fx, fy] = front(lean);
  const bar = plus(shoulder, -4.5 * fx + 1.5 * fy, -4.5 * fy - 1.5 * fx);
  return { arms: [{ hand: bar, bend: [-0.2, 1], length: 10 }], bar };
};

/** Lying back on an incline bench, feet on the floor. */
const INCLINE: Pick<Drawing, "rest" | "rig"> = { rest: [[13, 69.5], [40, 96.5], [42.5, 98.8], [56, 98.8]], rig: [[[24, 81], [24, GROUND]], [[49, 99], [49, GROUND]]] };
const inclined = (): Omit<Pose, "arms"> => {
  const hip: P = [46, 90];
  const shoulder = polar(hip, L.torso, 225);
  return { hip, shoulder, head: polar(shoulder, 13, 222), legs: [{ ankle: [70, FLAT], foot: 90, bend: [1, -1] }] };
};
/** Head down on a decline bench, feet hooked under a roll. */
const DECLINE: Pick<Drawing, "rest" | "rig"> = { rest: [[17, 102.4], [73, 82]], rig: [[[30, 98], [30, GROUND]], [[66, 85], [66, GROUND], [87, GROUND]]] };
const declined = (): Omit<Pose, "arms"> => {
  const body = upper([52, 83], -110, -110);
  const knee = polar(body.hip, L.thigh, 110);
  const ankle = polar(knee, L.shin - 0.1, 22);
  return { ...body, legs: [{ ankle, foot: 80, knee }], pad: plus(ankle, 5.5, -5.5) };
};
/** The same body higher up, for example on a treadmill. */
const higher = (p: Pose, by: number): Pose => {
  const up = (q: P) => plus(q, 0, -by);
  const legs = p.legs.map((l) => ({ ...l, ankle: up(l.ankle) })) as Pose["legs"];
  const arms = p.arms.map((a) => ({ ...a, hand: up(a.hand) })) as Pose["arms"];
  return { ...p, hip: up(p.hip), shoulder: up(p.shoulder), head: up(p.head), legs, arms };
};

/** Easy running on the spot. */
function jog(t: number): Pose {
  const wave = Math.cos(2 * Math.PI * t);
  const body = upper([36, 71 - 2 * Math.abs(wave)], 6, 3);
  const leg = (phase: number): Leg => {
    const p = phase % 1;
    const foot = keys(p, [[0, 88], [0.25, 88], [0.5, 40], [0.66, 15], [0.9, 88], [1, 88]]);
    const floor = 116.2 - 1.2 - 6 * Math.max(0, Math.cos((foot * Math.PI) / 180));
    const lift = p < 0.5 ? 0 : 19 * Math.sin(Math.PI * (p * 2 - 1));
    return { ankle: reach(body.hip, [body.hip[0] + 14 * Math.cos(2 * Math.PI * p), Math.min(FLAT - lift, floor)], LEG), foot, bend: RIGHT };
  };
  return { ...body, legs: [leg(t), leg(t + 0.5)], arms: [runArm(body.shoulder, -34 * wave), runArm(plus(body.shoulder, 1.2), 34 * wave)] };
}

/** Barbell with one end fixed at the floor; the plate sits `beside` the hand, seen from its edge. */
const landmine = (pivot: P, hand: P, beside: number): Pick<Pose, "lever" | "sled"> => {
  const long = dist(pivot, hand);
  const [ux, uy] = [(hand[0] - pivot[0]) / long, (hand[1] - pivot[1]) / long];
  const at = plus(hand, beside * ux, beside * uy);
  return { lever: [pivot, plus(hand, Math.max(3, beside + 4) * ux, Math.max(3, beside + 4) * uy)], sled: [plus(at, -10 * uy, 10 * ux), plus(at, 10 * uy, -10 * ux)] };
};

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
    pose: reverseLunge,
  },
  {
    id: "forward-lunge",
    seconds: 3.4,
    box: [-8, 12, 100, 114],
    still: [0, 0.48],
    pose: forwardLunge,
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
    pose: singleLegHinge,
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
  {
    id: "dumbbell-goblet-squat",
    seconds: 3.2,
    box: [-4, 12, 90, 114],
    still: [0, 0.48],
    pose: (t) => {
      const body = squat(pulse(t, 0.05, 0.42, 0.55, 0.92));
      return { ...body, legs: [flat([38, FLAT])], ...goblet(body.shoulder) };
    },
  },
  {
    id: "dumbbell-front-squat",
    seconds: 3.2,
    box: [-4, 12, 90, 114],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.55, 0.92);
      const body = upper(squat(down).hip, mix(1, 27, down), mix(2, 14, down));
      return { ...body, legs: [flat([38, FLAT])], ...press(body.shoulder, 0) };
    },
  },
  {
    id: "dumbbell-thruster",
    seconds: 3,
    box: [-4, -6, 90, 132],
    still: [0.36, 0.74],
    steps: 28,
    pose: thruster,
  },
  {
    id: "dumbbell-push-press",
    seconds: 2.8,
    box: [-4, -6, 90, 132],
    still: [0.18, 0.6],
    steps: 28,
    pose: (t) => {
      const body = upper(squat(0.24 * pulse(t, 0.03, 0.18, 0.2, 0.34)).hip, 1, 1);
      return { ...body, legs: [flat([38, FLAT])], ...press(body.shoulder, pulse(t, 0.27, 0.5, 0.68, 0.94)) };
    },
  },
  {
    id: "dumbbell-row-bilateral",
    seconds: 2.4,
    box: [-10, 34, 100, 92],
    still: [0, 0.45],
    pose: (t) => {
      const pull = pulse(t, 0.06, 0.38, 0.5, 0.92);
      const body = hinge(1, 36, 17, 66);
      const hand = mixP(polar(body.shoulder, ARM, -2), plus(body.hip, 14, 2), pull);
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "dumbbell-deadlift",
    seconds: 3.4,
    box: [-8, 12, 98, 114],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.44, 0.54, 0.92);
      const body = upper(mixP(STAND, [21, 91], down), mix(1, 58, down), mix(1, 44, down));
      const hand = polar(body.shoulder, ARM, mix(3, -3, down));
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "dumbbell-goblet-split-squat",
    seconds: 3,
    box: [-22, 16, 100, 110],
    still: [0, 0.48],
    pose: (t) => {
      const pose = lunge(pulse(t, 0.05, 0.42, 0.54, 0.92), [38, FLAT], onToes([-2.4, 116.2], 25), [18, 74.6], [18, 90.8]);
      return { ...pose, ...goblet(pose.shoulder) };
    },
  },
  {
    id: "dumbbell-goblet-reverse-lunge",
    seconds: 3.4,
    box: [-22, 12, 100, 114],
    still: [0, 0.48],
    pose: (t) => {
      const pose = reverseLunge(t);
      return { ...pose, ...goblet(pose.shoulder) };
    },
  },
  {
    id: "dumbbell-bulgarian-split-squat",
    seconds: 3.2,
    box: [-28, 14, 106, 112],
    still: [0, 0.48],
    crate: [-22, 96, 20],
    pose: (t) => hanging(bulgarian(t)),
  },
  {
    id: "single-leg-dumbbell-romanian-deadlift",
    seconds: 3.8,
    box: [-26, 12, 116, 114],
    still: [0, 0.5],
    pose: (t) => {
      const pose = singleLegHinge(t);
      const hand = pose.arms[0].hand;
      return { ...pose, dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "dumbbell-standing-single-arm-curl",
    seconds: 2.6,
    box: [-8, 12, 92, 114],
    still: [0, 0.45],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.4, 0.5, 0.92);
      const body = upper(STAND, 0, 2);
      const elbow = polar(body.shoulder, L.upper, mix(-3, 6, up));
      const angle = mix(12, 142, up);
      const hand = polar(elbow, L.fore - 0.1, angle);
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: LEFT }, { hand: polar(body.shoulder, ARM, 5), bend: LEFT }], dumbbells: [{ at: hand, angle: angle + 84 }] };
    },
  },
  {
    id: "dumbbell-situp",
    seconds: 3.4,
    box: [-4, 46, 118, 80],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.05, 0.42, 0.54, 0.95);
      const hip: P = [50, 112];
      const body = upper(hip, mix(-90, -6, up), mix(-91, 0, up));
      const ankle: P = [50 + LEG, 113.6];
      const hand = polar(body.shoulder, ARM, mix(178, 174, up));
      return { ...body, legs: [{ ankle, foot: 172, knee: mixP(hip, ankle, 0.5) }], arms: [{ hand, bend: RIGHT }], dumbbells: [{ at: hand, angle: 90 }] };
    },
  },
  {
    id: "own-dumbbell-hang-clean",
    seconds: 2.4,
    box: [-10, 12, 100, 114],
    still: [0, 0.55],
    steps: 28,
    pose: (t) => hangClean(t, 0.62),
  },
  {
    id: "step-up",
    seconds: 3.4,
    box: [-2, -10, 98, 136],
    still: [0, 0.48],
    steps: 28,
    crate: [40, 94, 34],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.4, 0.56, 0.92);
      const hip = mixP([27, 71], [51, 45.6], up);
      const body = upper(hip, 10 * Math.sin(Math.PI * up) + 2, 6 * Math.sin(Math.PI * up));
      const far: P = up < 0.5 ? mixP([26, FLAT], [36, 88], up * 2) : mixP([36, 88], [71, 69], up * 2 - 1);
      return { ...body, legs: [flat([51, 91]), { ankle: far, foot: mix(90, 70, up) }], arms: [handsOnHips(hip)] };
    },
  },
  {
    id: "box-jump",
    seconds: 4.6,
    box: [-8, -10, 106, 136],
    still: [0.13, 0.36],
    steps: 46,
    crate: [52, 94, 38],
    pose: (t) => {
      const from: P = [20, FLAT];
      const to: P = [66, 91];
      const s = Math.min(1, Math.max(0, (t - 0.24) / 0.16));
      const air = 4 * s * (1 - s);
      const feet = plus(mixP(from, to, s), 0, -20 * air);
      const down = keys(t, [[0, 0], [0.04, 0], [0.14, 0.6], [0.24, 0], [0.33, 0.55], [0.44, 0.65], [0.58, 0], [1, 0]]);
      const arm = keys(t, [[0, 4], [0.04, 4], [0.14, -48], [0.29, 100], [0.44, 60], [0.58, 4], [1, 4]]);
      let hip = squat(down, feet).hip;
      const legs: [Leg, Leg] = [{ ankle: feet, foot: mix(90, 60, air) }, { ankle: plus(feet, 3), foot: mix(90, 60, air) }];
      let lean = mix(1, 40, down);
      if (t > 0.62) {
        // Step down again, one foot after the other.
        const far = ease(0.64, 0.8, t);
        const near = ease(0.81, 0.96, t);
        hip = t < 0.8 ? mixP([66, 45.4], [38, 73.2], far) : mixP([38, 73.2], [20, 69.4], near);
        lean = 1 + 14 * Math.sin(Math.PI * ease(0.64, 0.96, t));
        legs[0] = flat(plus(mixP(to, from, near), 0, -7 * Math.sin(Math.PI * near)));
        legs[1] = flat(plus(mixP(plus(to, 3), plus(from, 3), far), 0, -7 * Math.sin(Math.PI * far)));
      }
      const body = upper(hip, lean, lean * 0.6);
      return { ...body, legs, arms: [{ hand: polar(body.shoulder, 26.5, arm), bend: LEFT }] };
    },
  },
  {
    id: "bodyweight-box-squat",
    seconds: 3.6,
    box: [-10, 12, 98, 114],
    still: [0, 0.5],
    crate: [-2, 97.5, 26],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.4, 0.58, 0.93);
      const body = upper(mixP([40, 69.4], [17, 91.5], down), mix(2, 32, down), mix(3, 18, down));
      return { ...body, legs: [flat([40, FLAT])], arms: [{ hand: polar(body.shoulder, 27.5, mix(6, 86, down)), bend: LEFT }] };
    },
  },
  {
    id: "single-leg-hip-thrust",
    seconds: 3,
    box: [-6, 70, 108, 56],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.4, 0.58, 0.94);
      const shoulder: P = [20, 112];
      const angle = mix(90, 113.5, up);
      const hip = polar(shoulder, L.torso, angle);
      const free = mix(112, 115, up);
      return {
        hip,
        shoulder,
        head: [6.5, 112.2],
        legs: [{ ankle: [66, FLAT], foot: 90, bend: UP }, { ankle: polar(hip, LEG, free), foot: free + 80, knee: polar(hip, LEG / 2, free) }],
        arms: [{ hand: [47, 115.6], bend: UP }],
      };
    },
  },
  {
    id: "own-tuck-up",
    seconds: 2.6,
    box: [-10, 58, 124, 68],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.05, 0.42, 0.5, 0.94);
      const hip: P = [54, 112];
      const body = upper(hip, mix(-88, -34, up), mix(-84, -16, up));
      const knee = polar(hip, L.thigh, mix(95, 152, up));
      const angle = mix(95, 62, up);
      return { ...body, legs: [{ ankle: polar(knee, L.shin - 0.1, angle), foot: angle + mix(60, 40, up), knee }], arms: [{ hand: polar(body.shoulder, ARM, mix(262, 78, up)), bend: UP }] };
    },
  },
  {
    id: "dead-bug-weighted",
    seconds: 6,
    box: [-10, 72, 124, 54],
    still: [0, 0.25],
    steps: 32,
    pose: (t) => {
      const pose = deadBug(t);
      return { ...pose, dumbbells: pose.arms.map((a, i) => ({ at: plus(a.hand, i * 2.5), angle: 90 })) };
    },
  },
  {
    id: "burpee",
    seconds: 4.4,
    box: [-24, -8, 116, 134],
    still: [0.38, 0.95],
    steps: 44,
    pose: (t) => {
      const heel = 116.2 - 1.2 - 6 * Math.cos((42 * Math.PI) / 180);
      const tall: P = [46 - 6 * Math.sin((42 * Math.PI) / 180), heel - 45.6];
      const stand: P = [40, 69.4];
      const crouch: P = [27, 93];
      const toes = onToes([-7.2, 116.2], 28).ankle;
      const top = plank(toes, LEG + L.torso, 88.9);
      const low = plank(toes, LEG + L.torso, 107.5);
      const hip = keysP(t, [[0, tall], [0.14, crouch], [0.18, crouch], [0.28, top.hip], [0.38, low.hip], [0.41, low.hip], [0.51, top.hip], [0.62, crouch], [0.66, crouch], [0.84, stand], [0.92, tall], [1, tall]]);
      const [a, b] = [leanOf(top.hip, top.shoulder), leanOf(low.hip, low.shoulder)];
      const lean = keys(t, [[0, 0], [0.14, 78], [0.18, 78], [0.28, a], [0.38, b], [0.41, b], [0.51, a], [0.62, 78], [0.66, 78], [0.84, 1], [0.92, 0], [1, 0]]);
      const body = upper(hip, lean, lean);
      const away = pulse(t, 0.18, 0.28, 0.51, 0.62);
      const rise = keys(t, [[0, 42], [0.08, 90], [0.14, 55], [0.66, 55], [0.8, 90], [0.84, 90], [0.92, 42], [1, 42]]);
      const leg = onToes([mix(46, -7.2, away), 116.2 - 5 * Math.sin(Math.PI * away)], mix(rise, 28, away));
      if (away > 0.97) leg.knee = mixP(body.hip, leg.ankle, 0.5);
      const onFloor = pulse(t, 0.05, 0.14, 0.66, 0.76);
      const angle = keys(t, [[0, 176], [0.1, 20], [0.68, 20], [0.9, 176], [1, 176]]);
      const target = mixP(polar(body.shoulder, ARM, angle), [60, PALM], onFloor);
      return { ...body, legs: [leg], arms: [{ hand: reach(body.shoulder, target, ARM), bend: LEFT }] };
    },
  },
  {
    id: "own-burpee-chest-to-floor",
    seconds: 4.2,
    box: [-24, -18, 116, 144],
    still: [0.32, 0.78],
    steps: 50,
    pose: (t) => floorTrip(t, true, true),
  },
  { id: "squat-thrusts", seconds: 3, box: [-24, 12, 116, 114], still: [0.22, 0.45], steps: 36, pose: (t) => floorTrip(t, false, false) },
  {
    id: "vertical-jump",
    seconds: 2.8,
    box: [-10, -20, 100, 146],
    still: [0.2, 0.48],
    steps: 36,
    pose: (t) => {
      const down = keys(t, [[0, 0], [0.04, 0], [0.2, 0.6], [0.34, 0], [0.62, 0], [0.72, 0.4], [0.9, 0], [1, 0]]);
      const air = Math.abs(t - 0.48) < 0.14 ? 1 - ((t - 0.48) / 0.14) ** 2 : 0;
      const leg = onToes([44, 116.2 - 22 * air], mix(90, 35, Math.min(1, air * 1.5)));
      const hip = plus(squat(down).hip, leg.ankle[0] - 38, leg.ankle[1] - FLAT);
      const body = upper(hip, mix(0, 42, down), mix(0, 20, down));
      const arm = keys(t, [[0, 4], [0.04, 4], [0.2, -52], [0.38, 170], [0.58, 160], [0.74, 40], [0.9, 4], [1, 4]]);
      return { ...body, legs: [leg], arms: [{ hand: polar(body.shoulder, 27.2, arm), bend: LEFT }] };
    },
  },
  {
    id: "pogo-hops",
    seconds: 0.75,
    box: [-4, 0, 90, 126],
    still: [0, 0.5],
    pose: (t) => {
      const air = Math.max(0, 1 - ((t - 0.5) / 0.36) ** 2);
      const soft = 1 - Math.min(1, Math.abs(t - Math.round(t)) / 0.14);
      const leg = onToes([44, 116.2 - 9 * air], mix(mix(56, 70, soft), 32, Math.min(1, air * 1.4)));
      const hip = plus(leg.ankle, 0, -45.6 + 1.2 * soft);
      const body = upper(hip, 1, 1);
      return { ...body, legs: [leg], arms: [runArm(body.shoulder, mix(-8, 4, air))] };
    },
  },
  {
    id: "high-knees-running",
    seconds: 0.9,
    box: [-10, 6, 100, 120],
    still: [0.25, 0.75],
    steps: 24,
    pose: (t) => {
      const wave = Math.sin(2 * Math.PI * t);
      const hip: P = [38.5, 67.8 - 1.2 * Math.abs(wave)];
      const support = onToes([44, 116.2], 60);
      const leg = (a: number): Leg => ({ ankle: mixP(support.ankle, [hip[0] + 21, hip[1] + 22], a), foot: mix(60, 75, a), bend: RIGHT });
      const body = upper(hip, 3, 2);
      return { ...body, legs: [leg(Math.max(0, wave)), leg(Math.max(0, -wave))], arms: [runArm(body.shoulder, -38 * wave), runArm(plus(body.shoulder, 1.2), 38 * wave)] };
    },
  },
  {
    id: "kettlebell-farmers-carry",
    seconds: 1.5,
    box: [-10, 14, 100, 112],
    still: [0, 0.25],
    steps: 28,
    pose: (t) => {
      const body = carry(t);
      const hand = polar(body.shoulder, ARM, 1);
      return { ...body, arms: [{ hand, bend: LEFT }], bells: [plus(hand, 0, 7.5), plus(hand, 5, 7.5)] };
    },
  },
  {
    id: "own-kettlebell-snatch",
    seconds: 2.6,
    box: [-14, -6, 104, 132],
    still: [0, 0.5],
    steps: 32,
    pose: (t) => {
      const h = 1 - ease(0.03, 0.28, t) + ease(0.7, 0.97, t);
      const body = upper(mixP([36, 69.3], [17, 76], h), mix(-1, 62, h), mix(0, 54, h));
      const up = ease(0.02, 0.44, t) - ease(0.58, 0.97, t);
      const { hand, angle } = snatchHand(body.shoulder, up, -34);
      // Overhead the bell turns around the wrist and rests on the back of the forearm.
      const bell = polar(hand, mix(7.5, 6.2, up), angle + 125 * ease(0.78, 1, up));
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEAD }, { hand: polar(body.shoulder, 26, mix(-30, 12, 1 - h)), bend: LEFT }], bells: [bell] };
    },
  },
  {
    id: "single-arm-dumbbell-snatch",
    seconds: 3,
    box: [-12, -6, 102, 132],
    still: [0, 0.5],
    steps: 32,
    pose: (t) => {
      const h = 1 - ease(0.05, 0.32, t) + ease(0.66, 0.95, t);
      const body = upper(mixP(STAND, [21, 92.5], h), mix(0, 60, h), mix(0, 44, h));
      const { hand } = snatchHand(body.shoulder, ease(0.12, 0.46, t) - ease(0.58, 0.9, t), -2);
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: LEAD }, { hand: polar(body.shoulder, 26, mix(6, -14, h)), bend: LEFT }], dumbbells: [{ at: hand, angle: 90 }] };
    },
  },
  {
    id: "kettlebell-renegade-rows",
    seconds: 4,
    box: [-20, 56, 112, 70],
    still: [0, 0.22],
    steps: 32,
    pose: (t) => {
      const pose = renegadeRow(t, 108, 81.2);
      return { ...pose, bells: pose.arms.map((a) => plus(a.hand, 0, 5)) };
    },
  },
  {
    id: "dumbbell-overhead-squat",
    seconds: 3.4,
    box: [-4, -6, 90, 132],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.55, 0.92);
      const body = upper(squat(0.95 * down).hip, mix(1, 26, down), mix(1, 12, down));
      const hand = polar(body.shoulder, ARM, mix(177, 184, down));
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: RIGHT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "dumbbell-alternating-forward-lunge",
    seconds: 6,
    box: [-8, 12, 100, 114],
    still: [0.24, 0.74],
    steps: 44,
    pose: (t) => {
      const pose = forwardLunge(t < 0.5 ? t * 2 : t * 2 - 1);
      const b = pose.legs[1]!;
      const a: Leg = { ...pose.legs[0], ankle: [Math.max(19, pose.legs[0].ankle[0]), pose.legs[0].ankle[1]] }; // both feet level when standing
      const hand = polar(pose.shoulder, ARM, 1);
      return { ...pose, legs: t < 0.5 ? [a, b] : [b, a], arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "own-jumping-lunge",
    seconds: 2.4,
    box: [-24, 0, 100, 126],
    still: [0, 0.5],
    steps: 40,
    pose: (t) => {
      const second = t >= 0.5;
      const u = second ? t - 0.5 : t;
      const down = keys(u, [[0, 1], [0.05, 1], [0.2, 0], [0.38, 0], [0.5, 1]]);
      const air = Math.abs(u - 0.29) < 0.11 ? 1 - ((u - 0.29) / 0.11) ** 2 : 0;
      const change = ease(0.19, 0.39, u);
      const rear = onToes([-2.4, 116.2], 25);
      const leg = (back: number): Leg => ({ ankle: plus(mixP([38, FLAT], rear.ankle, back), 0, -13 * air), foot: mix(90, 25, back), bend: RIGHT });
      const near = second ? 1 - change : change;
      const body = upper([18, mix(74.8, 90.8, down) - 13 * air], mix(2, 7, down), 4);
      return { ...body, legs: [leg(near), leg(1 - near)], arms: [runArm(body.shoulder, mix(-36, 34, near)), runArm(plus(body.shoulder, 1.2), mix(34, -36, near))] };
    },
  },
  {
    id: "own-plank-shoulder-tap",
    seconds: 3.2,
    box: [-20, 64, 112, 62],
    still: [0, 0.22],
    steps: 32,
    pose: (t) => {
      const { hip, shoulder } = highPlank;
      const arm = (x: number, up: number): Arm => ({ hand: mixP([x, PALM], plus(shoulder, 5, 4), up), bend: LEFT });
      return { hip, shoulder, head: plus(shoulder, 12.4, -4), legs: [straightLeg(hip, TOES, 28)], arms: [arm(60, pulse(t, 0.04, 0.18, 0.26, 0.44)), arm(63, pulse(t, 0.54, 0.68, 0.76, 0.94))] };
    },
  },
  {
    id: "own-hand-release-push-up",
    seconds: 3.4,
    box: [-20, 62, 116, 64],
    still: [0, 0.46],
    steps: 30,
    pose: (t) => {
      const down = pulse(t, 0.04, 0.32, 0.62, 0.92);
      const { hip, shoulder } = plank(TOES, LEG + L.torso, mix(88.9, 110.4, down));
      const free = pulse(t, 0.35, 0.43, 0.5, 0.58);
      const arm: Arm = { hand: [60, PALM], bend: [-0.4, -1] };
      if (free > 0) {
        // The elbow stays where it is, only the forearm lifts off.
        arm.elbow = joint(shoulder, arm.hand, L.upper, L.fore, arm.bend!);
        arm.hand = polar(arm.elbow, L.fore, (Math.atan2(60 - arm.elbow[0], PALM - arm.elbow[1]) * 180) / Math.PI + 34 * free);
      }
      return { hip, shoulder, head: plus(shoulder, 12.5, -mix(4, 0.5, down)), legs: [straightLeg(hip, TOES, 28)], arms: [arm] };
    },
  },
  {
    id: "own-butterfly-sit-up",
    seconds: 3,
    box: [-16, 58, 108, 68],
    still: [0, 0.48],
    steps: 28,
    pose: (t) => {
      const up = pulse(t, 0.05, 0.42, 0.52, 0.95);
      const hip: P = [50, 112];
      const body = upper(hip, mix(-90, 30, up), mix(-91, 40, up));
      // Knees fall out to the sides, so the legs look short from here.
      return { ...body, legs: [{ ankle: [74, 114], foot: 120, knee: [63, 106.5] }], arms: [{ hand: polar(body.shoulder, ARM, mix(262, 26, up)), bend: UP }] };
    },
  },
  {
    id: "z-press",
    seconds: 2.8,
    box: [14, 44, 88, 82],
    still: [0, 0.48],
    pose: (t) => {
      const hip: P = [38, 112];
      const body = upper(hip, 0, 0);
      return { ...body, legs: [straightLeg(hip, [38 + LEG, 113.6], 172)], ...press(body.shoulder, pulse(t, 0.06, 0.42, 0.54, 0.94)) };
    },
  },
  {
    id: "pistol-squat",
    seconds: 3.8,
    box: [-6, 12, 92, 114],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.54, 0.93);
      const hip = mixP(STAND, [20.5, 98], down);
      const body = upper(hip, mix(2, 42, down), mix(3, 24, down));
      const free = mix(16, 88, down);
      return { ...body, legs: [flat([38, FLAT]), { ankle: polar(hip, 45.4, free), foot: free + 84, bend: UP }], arms: [{ hand: polar(body.shoulder, 27.4, mix(10, 86, down)), bend: DOWN }] };
    },
  },
  {
    id: "own-hollow-rock",
    seconds: 1.8,
    box: [-18, 74, 128, 52],
    still: [0.25, 0.75],
    steps: 24,
    pose: (t) => {
      const k = 8 * Math.sin(2 * Math.PI * t);
      const hip: P = [50 + k * 0.25, 112];
      const shoulder = polar(hip, L.torso, 256 - k);
      return { hip, shoulder, head: polar(shoulder, 13, 248 - k), legs: [straightLeg(hip, polar(hip, LEG, 104 - k), 128 - k)], arms: [{ hand: polar(shoulder, ARM, 252 - k), bend: UP }] };
    },
  },
  {
    id: "quadruped-bent-knee-hip-extension",
    seconds: 2.6,
    box: [-16, 60, 106, 66],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.54, 0.94);
      const hip: P = [30, 91.6];
      const leg = (x: number): Leg => {
        const knee = polar(hip, L.thigh, mix(0, -86, x));
        return { ankle: polar(knee, L.shin - 0.1, mix(-88, -174, x)), foot: -90, knee };
      };
      return { hip, shoulder: [57.9, 89.6], head: [70.5, 87.4], legs: [leg(up), leg(0)], arms: [{ hand: [58, PALM], bend: LEFT }] };
    },
  },
  {
    id: "lunge-sprint",
    seconds: 2,
    box: [-24, 12, 104, 114],
    still: [0, 0.46],
    steps: 24,
    pose: (t) => {
      const up = pulse(t, 0.05, 0.4, 0.52, 0.94);
      const hip = mixP([18, 90.8], [36, 69.6], up);
      const body = upper(hip, mix(14, 5, up), mix(8, 3, up));
      const rear = onToes([-2.4, 116.2], 25);
      const raised: P = [57, 91];
      const pass: P = [22, 100];
      const ankle = up < 0.5 ? mixP(rear.ankle, pass, up * 2) : mixP(pass, raised, up * 2 - 1);
      return { ...body, legs: [flat([38, FLAT]), { ankle, foot: mix(25, 78, up), bend: RIGHT }], arms: [runArm(body.shoulder, mix(-36, 36, up)), runArm(plus(body.shoulder, 1.2), mix(36, -36, up))] };
    },
  },
  {
    id: "mountain-climber",
    seconds: 1,
    box: [-20, 64, 112, 62],
    still: [0.25, 0.75],
    steps: 24,
    pose: (t) => {
      const { hip, shoulder } = highPlank;
      const wave = Math.sin(2 * Math.PI * t);
      const leg = (a: number): Leg => ({ ankle: plus(mixP(TOES, [35, 109], a), 0, -3 * Math.sin(Math.PI * a)), foot: mix(28, 45, a), bend: [1, 1] });
      return { hip, shoulder, head: plus(shoulder, 12.4, -4), legs: [leg(Math.max(0, wave)), leg(Math.max(0, -wave))], arms: [{ hand: [60, PALM], bend: LEFT }] };
    },
  },
  {
    id: "sit-up",
    seconds: 3,
    box: [-16, 58, 108, 68],
    still: [0, 0.48],
    steps: 28,
    pose: (t) => {
      const up = pulse(t, 0.05, 0.42, 0.52, 0.95);
      const body = upper([50, 112], mix(-90, 18, up), mix(-91, 24, up));
      return { ...body, legs: [{ ankle: [78, FLAT], foot: 90, bend: UP }], arms: [{ hand: polar(body.shoulder, ARM, mix(262, 62, up)), bend: UP }] };
    },
  },
  {
    id: "v-up",
    seconds: 2.8,
    box: [-10, 58, 124, 68],
    still: [0, 0.48],
    steps: 28,
    pose: (t) => {
      const up = pulse(t, 0.05, 0.42, 0.5, 0.94);
      const hip: P = [54, 112];
      const body = upper(hip, mix(-88, -27, up), mix(-84, -8, up));
      const angle = mix(95, 146, up);
      return { ...body, legs: [straightLeg(hip, polar(hip, LEG, angle), angle + 45)], arms: [{ hand: polar(body.shoulder, ARM, mix(262, 112, up)), bend: UP }] };
    },
  },
  {
    id: "crunches",
    seconds: 2.4,
    box: [-4, 72, 100, 54],
    still: [0, 0.46],
    pose: (t) => {
      const body = crunch([50, 112], mix(-90, -64, pulse(t, 0.06, 0.4, 0.52, 0.94)));
      return { ...body, legs: [{ ankle: [78, FLAT], foot: 90, bend: UP }] };
    },
  },
  {
    id: "reverse-crunch",
    seconds: 2.8,
    box: [-4, 58, 100, 68],
    still: [0, 0.46],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.5, 0.95);
      const shoulder: P = [22, 112];
      const hip = polar(shoulder, L.torso, mix(90, 114, up));
      const knee = polar(hip, L.thigh, mix(174, 226, up));
      const angle = mix(92, 116, up);
      return { hip, shoulder, head: [8.5, 112.2], legs: [{ ankle: polar(knee, L.shin - 0.1, angle), foot: angle + 70, knee }], arms: [{ hand: [49, 115.6], bend: UP }] };
    },
  },
  {
    id: "bicycle-crunches",
    seconds: 2,
    box: [-6, 66, 116, 60],
    still: [0.25, 0.75],
    steps: 28,
    pose: (t) => {
      const wave = Math.sin(2 * Math.PI * t);
      const hip: P = [50, 112];
      const leg = (a: number): Leg => {
        const knee = polar(hip, L.thigh, a > 0 ? mix(168, 200, a) : mix(168, 106, -a));
        const angle = a > 0 ? 92 : mix(92, 104, -a);
        return { ankle: polar(knee, L.shin - 0.1, angle), foot: angle + 60, knee };
      };
      return { ...crunch(hip, -68 + 7 * Math.abs(wave)), legs: [leg(wave), leg(-wave)] };
    },
  },
  { id: "dead-bug", seconds: 6, box: [-10, 72, 124, 54], still: [0, 0.25], steps: 32, pose: deadBug },
  {
    id: "jump-rope",
    seconds: 0.7,
    box: [-22, 2, 136, 124],
    still: [0.25, 0.5],
    steps: 32,
    pose: (t) => skipping(t, 1, 7, 0.32),
  },
  {
    id: "tuck-jump",
    seconds: 2.2,
    box: [-8, -20, 100, 146],
    still: [0.16, 0.48],
    steps: 40,
    pose: (t) => {
      const down = keys(t, [[0, 0], [0.16, 0.45], [0.3, 0], [0.66, 0], [0.76, 0.4], [0.94, 0], [1, 0]]);
      const air = Math.abs(t - 0.48) < 0.18 ? 1 - ((t - 0.48) / 0.18) ** 2 : 0;
      const tuck = pulse(t, 0.33, 0.46, 0.5, 0.63);
      const leg = onToes([44, 116.2 - 24 * air], mix(90, 35, Math.min(1, air * 1.8)));
      const hip = plus(squat(down).hip, leg.ankle[0] - 38, leg.ankle[1] - FLAT);
      const body = upper(hip, mix(0, 40, down) + 12 * tuck, mix(0, 20, down) + 8 * tuck);
      leg.ankle = mixP(leg.ankle, plus(hip, 11, 17), tuck);
      const arm = keys(t, [[0, 4], [0.16, -40], [0.36, 95], [0.48, 52], [0.62, 80], [0.76, 45], [0.94, 4], [1, 4]]);
      return { ...body, legs: [leg], arms: [{ hand: polar(body.shoulder, 26.5, arm), bend: LEFT }] };
    },
  },
  {
    id: "broad-jump",
    seconds: 5,
    box: [-24, 4, 134, 122],
    still: [0.14, 0.31],
    steps: 60,
    pose: (t) => {
      const [from, to] = [14, 74];
      const s = Math.min(1, Math.max(0, (t - 0.24) / 0.14));
      const air = 4 * s * (1 - s);
      const push = onToes([from + 6, 116.2], mix(90, 50, ease(0.16, 0.24, t)));
      const crouched = (x: number, down: number) => squat(down, [x, FLAT]).hip;
      let hip = keysP(t, [[0, crouched(from, 0)], [0.04, crouched(from, 0)], [0.14, crouched(from, 0.6)], [0.24, [from + 16, 73]]]);
      let legs: [Leg, Leg] = [push, { ...push, ankle: plus(push.ankle, 3) }];
      if (s > 0) {
        hip = s < 1 ? plus(mixP([from + 16, 73], [to - 14, 84], s), 0, -20 * air) : keysP(t, [[0.38, [to - 14, 84]], [0.45, crouched(to, 0.75)], [0.6, crouched(to, 0)], [0.64, crouched(to, 0)]]);
        const feet = reach(hip, plus(mixP(onToes([from + 6, 116.2], 50).ankle, [to, FLAT], s), 0, -15 * air), LEG);
        const foot = mix(50, 90, ease(0, 0.6, s));
        legs = [{ ankle: feet, foot }, { ankle: plus(feet, 3), foot }];
      }
      if (t > 0.64) {
        // Walk back in three steps to the start.
        const [a, b, c] = [ease(0.64, 0.76, t), ease(0.75, 0.88, t), ease(0.87, 0.98, t)];
        const step = (x: number, k: number): P => [x, FLAT - 5 * Math.sin(Math.PI * k)];
        legs = [flat(step(mix(to, from, b), b)), flat(step(mix(mix(to + 3, 46, a), from + 3, c), a < 1 ? a : c))];
        const apart = Math.abs(legs[0].ankle[0] - legs[1]!.ankle[0]);
        const x = keys(t, [[0.64, to], [0.76, 59], [0.88, 29], [0.98, from], [1, from]]);
        hip = [x, 69.4 + Math.max(0, apart - 3) * 0.14];
      }
      const lean = keys(t, [[0, 1], [0.04, 1], [0.14, 44], [0.24, 20], [0.31, 12], [0.38, 32], [0.45, 38], [0.6, 1], [1, 1]]);
      const body = upper(hip, lean, lean * 0.6);
      const arm = keys(t, [[0, 4], [0.04, 4], [0.14, -55], [0.25, 140], [0.38, 95], [0.46, 70], [0.6, 4], [1, 4]]);
      return { ...body, legs, arms: [{ hand: polar(body.shoulder, 27, arm), bend: LEFT }] };
    },
  },
  {
    id: "own-inchworm",
    seconds: 7,
    box: [-44, 12, 136, 114],
    still: [0.2, 0.5],
    steps: 64,
    pose: (t) => {
      const u = keys(t, [[0, 0], [0.17, 0], [0.47, 1], [0.54, 1], [0.84, 0], [1, 0]]);
      const fold = pulse(t, 0.02, 0.17, 0.84, 0.99);
      const { ankle, foot } = onToes([-7.2, 116.2], mix(90, 28, u));
      // Legs stay straight and turn around the feet; the shoulders keep their height above the hands.
      const hip = polar(ankle, 45.6, 180 - mix(mix(0, -5, fold), leanOf(TOES, highPlank.hip), u));
      const height = 89.4 + 2.5 * Math.sin(Math.PI * u) - 0.5 * u;
      const folded = 180 - (Math.acos((height - hip[1]) / L.torso) * 180) / Math.PI;
      const lean = mix(1, folded, fold);
      const body = upper(hip, lean, mix(lean, lean + 14 * (1 - u), fold));
      const [near, far] = [6, 60];
      const p = Math.min(3.999, Math.max(0, (body.shoulder[0] - 3.5) / (highPlank.shoulder[0] - 3.5)) * 4);
      const hand = (a: number, b: number): Arm => {
        const k = ease(a, b, p % 1);
        const floor: P = [mix(near, far, (Math.floor(p) + k) / 4), PALM - 3 * Math.sin(Math.PI * k)];
        return { hand: reach(body.shoulder, mixP(polar(body.shoulder, ARM, 4), floor, ease(0.5, 1, fold)), 28), bend: LEFT };
      };
      return { ...body, legs: [straightLeg(hip, ankle, foot)], arms: [hand(0, 0.5), hand(0.5, 1)] };
    },
  },
  {
    id: "supermans",
    seconds: 3.2,
    box: [-10, 78, 136, 48],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.38, 0.58, 0.94);
      const hip: P = [50, 112];
      const shoulder = polar(hip, L.torso, mix(90, 104, up));
      const back = mix(-89, -103, up);
      return { hip, shoulder, head: polar(shoulder, 13, mix(91, 106, up)), legs: [straightLeg(hip, polar(hip, LEG, back), back)], arms: [{ hand: polar(shoulder, ARM, mix(84, 108, up)), bend: DOWN }] };
    },
  },
  {
    id: "own-kettlebell-clean",
    seconds: 2.4,
    box: [-14, 12, 100, 114],
    still: [0, 0.5],
    steps: 32,
    pose: (t) => {
      const h = 1 - ease(0.03, 0.28, t) + ease(0.68, 0.97, t);
      const body = upper(mixP([36, 69.3], [17, 76], h), mix(-1, 62, h), mix(0, 54, h));
      const up = ease(0.03, 0.42, t) - ease(0.58, 0.96, t);
      // Close to the body: the arm swings forward only a little, then the elbow bends.
      const hand = mixP(polar(body.shoulder, ARM, mix(-34, 26, Math.min(1, up * 1.6))), plus(body.shoulder, 7, 1), ease(0.35, 1, up));
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: [-1, 0.6] }, { hand: polar(body.shoulder, 26, mix(-30, 12, 1 - h)), bend: LEFT }], bells: [polar(hand, mix(7.5, 6.4, up), mix(-34, 40, up))] };
    },
  },
  {
    id: "kettlebell-thruster",
    seconds: 3,
    box: [-4, -6, 90, 132],
    still: [0.36, 0.74],
    steps: 28,
    pose: (t) => {
      const { dumbbells: _, ...pose } = thruster(t);
      return { ...pose, ...pressBells(pose.shoulder, pulse(t, 0.5, 0.7, 0.8, 0.98)) };
    },
  },
  {
    id: "kettlebell-goblet-squat",
    seconds: 3.2,
    box: [-4, 12, 90, 114],
    still: [0, 0.48],
    pose: (t) => {
      const body = squat(pulse(t, 0.05, 0.42, 0.55, 0.92));
      const hand = plus(body.shoulder, 9, 9);
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: DOWN }], bells: [plus(hand, 4.5, 3)] };
    },
  },
  {
    id: "dumbbell-curl",
    seconds: 2.6,
    box: [-8, 12, 92, 114],
    still: [0, 0.45],
    pose: (t) => curl(t, 142),
  },
  {
    id: "standing-dumbbell-overhead-press",
    seconds: 3,
    box: [-4, -6, 90, 132],
    still: [0, 0.48],
    pose: (t) => {
      const body = upper(STAND, 0, 0);
      return { ...body, legs: [flat([38, FLAT])], ...press(body.shoulder, pulse(t, 0.06, 0.42, 0.54, 0.94)) };
    },
  },
  {
    id: "devil-press",
    seconds: 5.2,
    box: [-24, -6, 116, 132],
    still: [0.47, 0.98],
    steps: 56,
    pose: (t) => {
      const body = floorTrip(t, true, false);
      const { hand } = snatchHand(body.shoulder, 1 - ease(0, 0.17, t) + ease(0.8, 0.97, t), -14);
      const held = mixP(hand, [60, 111.5], pulse(t, 0.11, 0.2, 0.74, 0.83));
      const at = reach(body.shoulder, held, ARM);
      return { ...body, arms: [{ hand: at, bend: LEAD }], dumbbells: pair(at, 90) };
    },
  },
  {
    id: "single-leg-glute-bridge",
    seconds: 3,
    box: [-6, 62, 100, 64],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.4, 0.58, 0.94);
      const shoulder: P = [20, 112];
      const hip = polar(shoulder, L.torso, mix(90, 113.5, up));
      const knee = polar(hip, L.thigh, 192);
      return { hip, shoulder, head: [6.5, 112.2], legs: [{ ankle: [66, FLAT], foot: 90, bend: UP }, { ankle: polar(knee, L.shin - 0.1, 96), foot: 165, knee }], arms: [{ hand: [47, 115.6], bend: UP }] };
    },
  },
  {
    id: "incline-push-up",
    seconds: 2.8,
    box: [-20, 40, 116, 86],
    still: [0, 0.48],
    crate: [55, 90, 32],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.45, 0.52, 0.9);
      const { hip, shoulder } = plank(TOES, LEG + L.torso, mix(64, 78.5, down));
      return { hip, shoulder, head: plus(shoulder, 11, -mix(7.5, 6, down)), legs: [straightLeg(hip, TOES, 28)], arms: [{ hand: [61, 88.5], bend: LEFT }] };
    },
  },
  {
    id: "front-plank",
    seconds: 6,
    box: [-20, 74, 112, 52],
    still: [0, 0.5],
    steps: 32,
    pose: (t) => {
      // Knees leave the floor, the body gets straight and holds.
      const up = pulse(t, 0.06, 0.2, 0.84, 0.97);
      const straight = plank(TOES, LEG + L.torso, 101.4);
      const elbow = plus(straight.shoulder, 0, 14);
      const shoulder = plus(straight.shoulder, -3 * (1 - up));
      const knee = mixP([12.4, 114.6], mixP(straight.hip, TOES, 0.5), up);
      const hip = joint(shoulder, knee, L.torso, LEG / 2 + 0.01, UP);
      return { hip, shoulder, head: plus(shoulder, 12.6, -2.5), legs: [{ ankle: TOES, foot: 28, knee }], arms: [{ hand: plus(elbow, 13.8, 0.6), elbow }] };
    },
  },
  {
    id: "lunge-walking",
    seconds: 4.4,
    box: [-22, 12, 100, 114],
    still: [0, 0.25],
    steps: 48,
    pose: (t) => {
      const pose = walkingLunge(t);
      return { ...pose, arms: [handsOnHips(pose.hip)] };
    },
  },
  {
    id: "dumbbell-walking-lunges",
    seconds: 4.4,
    box: [-22, 12, 100, 114],
    still: [0, 0.25],
    steps: 48,
    pose: (t) => hanging(walkingLunge(t)),
  },
  {
    id: "dumbbell-squat",
    seconds: 3.2,
    box: [-4, 12, 90, 114],
    still: [0, 0.48],
    pose: (t) => hanging({ ...squat(pulse(t, 0.05, 0.42, 0.55, 0.92)), legs: [flat([38, FLAT])] }),
  },
  { id: "dumbbell-reverse-lunge", seconds: 3.4, box: [-22, 12, 100, 114], still: [0, 0.48], pose: (t) => hanging(reverseLunge(t)) },
  {
    id: "own-dumbbell-renegade-row",
    seconds: 4,
    box: [-20, 58, 112, 68],
    still: [0, 0.22],
    steps: 32,
    pose: (t) => {
      const pose = renegadeRow(t, 112.4, 85.6);
      return { ...pose, dumbbells: pose.arms.map((a) => ({ at: a.hand, angle: 90 })) };
    },
  },
  { id: "dumbbell-farmer-carry", seconds: 1.5, box: [-10, 14, 100, 112], still: [0, 0.25], steps: 28, pose: (t) => hanging(carry(t)) },
  {
    id: "kettlebell-push-press",
    seconds: 2.8,
    box: [-4, -6, 90, 132],
    still: [0.18, 0.6],
    steps: 28,
    pose: (t) => {
      const body = upper(squat(0.24 * pulse(t, 0.03, 0.18, 0.2, 0.34)).hip, 1, 1);
      return { ...body, legs: [flat([38, FLAT])], ...pressBells(body.shoulder, pulse(t, 0.27, 0.5, 0.68, 0.94)) };
    },
  },
  {
    id: "two-arm-kettlebell-military-press",
    seconds: 3,
    box: [-4, -6, 90, 132],
    still: [0, 0.48],
    pose: (t) => {
      const body = upper(STAND, 0, 0);
      return { ...body, legs: [flat([38, FLAT])], ...pressBells(body.shoulder, pulse(t, 0.06, 0.42, 0.54, 0.94)) };
    },
  },
  {
    id: "own-kettlebell-single-arm-swing",
    seconds: 1.7,
    box: [-14, 12, 104, 114],
    still: [0, 0.48],
    steps: 24,
    pose: (t) => {
      const pose = swing(t, 84);
      const s = ease(0, 0.46, t) - ease(0.5, 0.98, t);
      return { ...pose, arms: [pose.arms[0], { hand: polar(pose.shoulder, 26, mix(-62, 28, s)), bend: LEFT }] };
    },
  },
  { id: "own-double-unders", seconds: 0.9, box: [-28, -18, 146, 144], still: [0, 0.25], steps: 48, pose: (t) => skipping(t, 2, 13, 0.4) },
  { id: "dumbbell-hammer-curl", seconds: 2.6, box: [-8, 12, 92, 114], still: [0, 0.45], pose: (t) => curl(t, 130) },
  {
    id: "dumbbell-front-raise",
    seconds: 2.8,
    box: [-8, 12, 100, 114],
    still: [0, 0.48],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.44, 0.52, 0.94);
      const body = upper(STAND, mix(0, -2, up), 1);
      const angle = mix(8, 98, up);
      const hand = polar(body.shoulder, ARM, angle);
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: [-0.4, 1] }], dumbbells: pair(hand, angle + 88) };
    },
  },
  {
    id: "dumbbell-tricep-kickback",
    seconds: 2.6,
    box: [-18, 34, 108, 92],
    still: [0, 0.45],
    pose: (t) => {
      const out = pulse(t, 0.06, 0.4, 0.52, 0.94);
      const body = hinge(1, 36, 17, 66);
      const elbow = polar(body.shoulder, L.upper, -74);
      const angle = mix(4, -72, out);
      const hand = polar(elbow, L.fore, angle);
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, elbow }], dumbbells: pair(hand, angle + 90) };
    },
  },
  {
    id: "hollow-body-hold",
    seconds: 6,
    box: [-18, 80, 128, 46],
    still: [0, 0.5],
    steps: 32,
    pose: (t) => {
      const up = pulse(t, 0.06, 0.22, 0.8, 0.96);
      const hip: P = [50, 112];
      const shoulder = polar(hip, L.torso, mix(270, 256, up));
      const legs = mix(92, 104, up);
      return { hip, shoulder, head: polar(shoulder, 13, mix(269, 248, up)), legs: [straightLeg(hip, polar(hip, LEG, legs), mix(150, 128, up))], arms: [{ hand: polar(shoulder, ARM, mix(266, 250, up)), bend: UP }] };
    },
  },
  {
    id: "bear-crawl",
    seconds: 1.8,
    box: [-16, 64, 108, 62],
    still: [0.25, 0.75],
    steps: 28,
    pose: (t) => {
      const hip: P = [30, 86.5];
      const shoulder: P = [57.8, 89.8];
      // On the floor going back, then forward through the air; opposite hand and foot together.
      const at = (x: number, y: number, phase: number): P => {
        const p = phase % 1;
        if (p < 0.5) return [x + mix(6, -6, p * 2), y];
        const s = p * 2 - 1;
        return [x + mix(-6, 6, ease(0, 1, s)), y - 4 * Math.sin(Math.PI * s)];
      };
      const toes = onToes([13, 116.2], 32).ankle;
      const leg = (phase: number): Leg => ({ ankle: at(toes[0], toes[1], phase), foot: 32, bend: [1, 1] });
      const arm = (phase: number): Arm => ({ hand: at(58, PALM, phase), bend: LEFT });
      return { hip, shoulder, head: plus(shoulder, 12.6, -1.5), legs: [leg(t + 0.5), leg(t)], arms: [arm(t), arm(t + 0.5)] };
    },
  },
  {
    id: "decline-push-up",
    seconds: 2.8,
    box: [-32, 58, 128, 68],
    still: [0, 0.48],
    crate: [-26, 94, 26],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.45, 0.52, 0.9);
      const { ankle } = onToes([-6, 92.2], 28);
      const { hip, shoulder } = plank(ankle, LEG + L.torso, mix(89.4, 107, down));
      return { hip, shoulder, head: plus(shoulder, 12.8, mix(-1.5, 2.5, down)), legs: [straightLeg(hip, ankle, 28)], arms: [{ hand: [63, PALM], bend: LEFT }] };
    },
  },
  {
    id: "dumbbell-step-up-low",
    seconds: 3.4,
    box: [-6, 0, 98, 126],
    still: [0, 0.48],
    steps: 32,
    crate: [40, 104, 34],
    pose: (t) => hanging(lowStep(t)),
  },
  {
    id: "bulgarian-split-squat",
    seconds: 3.2,
    box: [-28, 14, 106, 112],
    still: [0, 0.48],
    crate: [-22, 96, 20],
    pose: (t) => {
      const pose = bulgarian(t);
      return { ...pose, arms: [handsOnHips(pose.hip, 10)] };
    },
  },
  {
    id: "bench-dips",
    seconds: 2.8,
    box: [-12, 40, 100, 86],
    still: [0, 0.48],
    crate: [-6, 93, 26],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.44, 0.52, 0.92);
      const body = upper([29, mix(91, 105.5, down)], mix(-16, -14, down), mix(-6, -2, down));
      return { ...body, legs: [{ ankle: [68, 113.8], foot: 130, bend: UP }], arms: [{ hand: [17.5, 91.5], bend: LEFT }] };
    },
  },
  {
    id: "dumbbell-bench-press",
    seconds: 3,
    box: [-4, 46, 104, 80],
    still: [0, 0.48],
    crate: BENCH,
    pose: (t) => {
      const body = onBench();
      const hand = plus(body.shoulder, ...mixP([8, -9], [1, -27.5], pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return { ...body, arms: [{ hand, bend: RIGHT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "dumbbell-pullover",
    seconds: 3.6,
    box: [-12, 46, 112, 80],
    still: [0, 0.48],
    crate: BENCH,
    pose: (t) => {
      const body = onBench();
      const angle = mix(178, 258, pulse(t, 0.06, 0.44, 0.52, 0.94));
      const hand = polar(body.shoulder, 26.6, angle);
      return { ...body, arms: [{ hand, bend: LEFT }], dumbbells: [{ at: polar(hand, 4.5, angle), angle }] };
    },
  },
  {
    id: "dumbbell-skullcrusher",
    seconds: 2.8,
    box: [-4, 46, 104, 80],
    still: [0, 0.48],
    crate: BENCH,
    pose: (t) => {
      const body = onBench();
      const elbow = polar(body.shoulder, L.upper, 186);
      const angle = mix(180, 284, pulse(t, 0.06, 0.42, 0.5, 0.94));
      const hand = polar(elbow, L.fore, angle);
      return { ...body, arms: [{ hand, elbow }], dumbbells: pair(hand, angle + 90) };
    },
  },
  {
    id: "floor-press",
    seconds: 2.8,
    box: [-4, 66, 108, 60],
    still: [0, 0.48],
    pose: (t) => {
      const shoulder: P = [30, 111.5];
      const hand = plus(shoulder, ...mixP([9, -11], [1, -27.5], pulse(t, 0.08, 0.42, 0.52, 0.92)));
      return { shoulder, hip: [58, 111.5], head: [16.5, 111.5], legs: [{ ankle: [86, FLAT], foot: 90, bend: UP }], arms: [{ hand, bend: RIGHT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "dumbbell-row-unilateral",
    seconds: 2.6,
    box: [-6, 44, 96, 82],
    still: [0, 0.45],
    crate: [2, 96, 72],
    pose: (t) => {
      const pull = pulse(t, 0.06, 0.38, 0.5, 0.92);
      const hip: P = [30, 70.4];
      const shoulder: P = [58, 69];
      const knee: P = [31, 93.2];
      const hand = mixP(polar(shoulder, ARM, -1), [45, 73], pull);
      return { hip, shoulder, head: [70.8, 66.5], legs: [flat([34, FLAT]), { ankle: polar(knee, L.shin, -90), foot: -90, knee }], arms: [{ hand, bend: LEFT }, { hand: [61, 94.6], bend: LEFT }], dumbbells: [{ at: hand, angle: 90 }] };
    },
  },
  {
    id: "dumbbell-seated-overhead-press",
    seconds: 3,
    box: [-2, 14, 88, 112],
    still: [0, 0.48],
    crate: SEAT,
    back: BACK,
    pose: (t) => {
      const body = seated();
      return { ...body, ...press(body.shoulder, pulse(t, 0.06, 0.42, 0.54, 0.94)) };
    },
  },
  {
    id: "seated-dumbbell-curl",
    seconds: 2.6,
    box: [-2, 34, 88, 92],
    still: [0, 0.45],
    crate: SEAT,
    back: BACK,
    pose: (t) => {
      const body = seated();
      return { ...body, ...curlArms(body.shoulder, pulse(t, 0.06, 0.4, 0.5, 0.92), 142) };
    },
  },
  {
    id: "kettlebell-hip-thrust",
    seconds: 3,
    box: [-10, 66, 106, 60],
    still: [0, 0.48],
    crate: [-4, 96.5, 23],
    pose: hipThrust,
  },
  {
    id: "man-maker",
    seconds: 10,
    box: [-24, -6, 116, 132],
    still: [0.4, 0.74],
    steps: 100,
    pose: manMaker,
  },
  {
    id: "kettlebell-gorilla-row",
    seconds: 4,
    box: [-10, 46, 100, 80],
    still: [0, 0.22],
    steps: 32,
    pose: (t) => {
      const body = upper([20, 85], 79, 64);
      const arm = (x: number, up: number): Arm => ({ hand: mixP([x, 105.6], plus(body.hip, 13, 4), up), bend: LEFT });
      const arms: [Arm, Arm] = [arm(48, pulse(t, 0.04, 0.18, 0.27, 0.44)), arm(54, pulse(t, 0.54, 0.68, 0.77, 0.94))];
      return { ...body, legs: [flat([36, FLAT])], arms, bells: arms.map((a) => plus(a.hand, 0, 7.4)) };
    },
  },
  {
    id: "own-sprint",
    seconds: 0.6,
    box: [-14, 6, 108, 120],
    still: [0, 0.25],
    steps: 32,
    pose: (t) => {
      const wave = Math.cos(2 * Math.PI * t);
      const body = upper([36, 70.5 - 2.5 * Math.abs(wave)], 12, 6);
      // Backwards on the floor, then the heel comes up and the knee drives forward.
      const leg = (phase: number): Leg => {
        const p = phase % 1;
        const foot = keys(p, [[0, 82], [0.25, 72], [0.5, 30], [0.66, 5], [0.9, 80], [1, 82]]);
        const floor = 116.2 - 1.2 - 6 * Math.cos((foot * Math.PI) / 180);
        const lift = p < 0.5 ? 0 : 27 * Math.sin(Math.PI * (p * 2 - 1));
        return { ankle: reach(body.hip, [body.hip[0] - 1 + 17 * Math.cos(2 * Math.PI * p), Math.min(FLAT - lift, floor)], LEG), foot, bend: RIGHT };
      };
      return { ...body, legs: [leg(t), leg(t + 0.5)], arms: [runArm(body.shoulder, -46 * wave), runArm(plus(body.shoulder, 1.2), 46 * wave)] };
    },
  },
  {
    id: "kettlebell-calf-raise",
    seconds: 2.4,
    box: [-4, 4, 88, 122],
    still: [0, 0.48],
    pose: (t) => {
      const leg = onToes([44, 116.2], mix(90, 40, pulse(t, 0.06, 0.4, 0.54, 0.94)));
      const body = upper(plus(leg.ankle, 0, -45.6), 1, 1);
      const hand = polar(body.shoulder, ARM, 1);
      return { ...body, legs: [leg], arms: [{ hand, bend: LEFT }], bells: [plus(hand, 0, 7.5), plus(hand, 5, 7.5)] };
    },
  },
  {
    id: "half-kneeling-hip-flexor-rock",
    seconds: 3.6,
    box: [-22, 38, 106, 88],
    still: [0, 0.48],
    pose: (t) => {
      const push = pulse(t, 0.06, 0.44, 0.54, 0.94);
      const knee: P = [18, 114.4];
      const body = upper(polar(knee, L.thigh, mix(184, 150, push)), mix(3, -4, push), mix(2, -3, push));
      return { ...body, legs: [flat([51, FLAT]), { ankle: [-4.8, 113.4], foot: -84, knee }], arms: [handsOnHips(body.hip)] };
    },
  },
  {
    id: "bodyweight-step-up",
    seconds: 3.4,
    box: [-6, 0, 98, 126],
    still: [0, 0.48],
    steps: 32,
    crate: [40, 104, 34],
    pose: (t) => {
      const body = lowStep(t);
      return { ...body, arms: [handsOnHips(body.hip)] };
    },
  },
  {
    id: "dumbbell-goblet-forward-lunge",
    seconds: 3.4,
    box: [-8, 12, 100, 114],
    still: [0, 0.48],
    pose: (t) => {
      const pose = forwardLunge(t);
      return { ...pose, ...goblet(pose.shoulder) };
    },
  },
  {
    id: "barbell-squat",
    seconds: 3.4,
    box: [-6, 10, 94, 116],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.52, 0.92);
      const body = upper(squat(down).hip, mix(3, 38, down), mix(3, 24, down));
      return { ...body, legs: [flat([38, FLAT])], ...onBack(body.shoulder, mix(3, 38, down)) };
    },
  },
  {
    id: "front-squat",
    seconds: 3.4,
    box: [-4, 10, 94, 116],
    still: [0, 0.48],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.52, 0.92);
      const body = upper(squat(down).hip, mix(1, 24, down), mix(2, 12, down));
      return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: plus(body.shoulder, 7, -5), elbow: polar(body.shoulder, L.upper, 80) }] });
    },
  },
  {
    id: "barbell-deadlift",
    seconds: 3.6,
    box: [-8, 12, 98, 114],
    still: [0, 0.5],
    steps: 28,
    pose: (t) => {
      const body = liftOff(pulse(t, 0.06, 0.44, 0.54, 0.94));
      return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: hangingBar(body.shoulder, 43), bend: LEFT }] });
    },
  },
  {
    id: "barbell-romanian-deadlift",
    seconds: 3.6,
    box: [-10, 12, 98, 114],
    still: [0, 0.5],
    pose: (t) => {
      const body = hinge(pulse(t, 0.04, 0.48, 0.56, 0.94));
      return withBar({ ...body, legs: [flat([36, FLAT])], arms: [{ hand: hangingBar(body.shoulder, 41), bend: LEFT }] });
    },
  },
  {
    id: "barbell-bent-over-row-overhand",
    seconds: 2.4,
    box: [-10, 34, 98, 92],
    still: [0, 0.45],
    pose: (t) => {
      const body = hinge(1, 36, 17, 66);
      const hand = mixP(polar(body.shoulder, ARM, -2), plus(body.hip, 15, 2), pulse(t, 0.06, 0.38, 0.5, 0.92));
      return withBar({ ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEFT }] });
    },
  },
  {
    id: "barbell-bench-press",
    seconds: 3,
    box: [-4, 44, 104, 82],
    still: [0, 0.48],
    crate: BENCH,
    pose: (t) => {
      const body = onBench();
      const hand = plus(body.shoulder, ...mixP([8, -8], [1, -27.5], pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return withBar({ ...body, arms: [{ hand, bend: RIGHT }] });
    },
  },
  {
    id: "barbell-overhead-press",
    seconds: 3,
    box: [-4, -6, 92, 132],
    still: [0, 0.48],
    pose: (t) => {
      const body = upper(STAND, 0, 0);
      return withBar({ ...body, legs: [flat([38, FLAT])], arms: press(body.shoulder, pulse(t, 0.06, 0.42, 0.54, 0.94)).arms });
    },
  },
  {
    id: "barbell-thruster",
    seconds: 3,
    box: [-4, -6, 92, 132],
    still: [0.36, 0.74],
    steps: 28,
    pose: (t) => {
      const { dumbbells: _, ...pose } = thruster(t);
      return withBar(pose);
    },
  },
  {
    id: "power-clean",
    seconds: 2.6,
    box: [-10, 10, 102, 116],
    still: [0, 0.55],
    steps: 32,
    pose: (t) => {
      const { dumbbells: _, ...pose } = hangClean(t, 0.95);
      return withBar(pose);
    },
  },
  {
    id: "barbell-clean-and-jerk",
    seconds: 7,
    box: [-10, -6, 102, 132],
    still: [0.295, 0.74],
    steps: 84,
    pose: (t) => {
      const deep = squat(0.92).hip;
      const hip = keysP(t, [[0, FLOOR_HIP], [0.04, FLOOR_HIP], [0.11, [25, 79]], [0.18, STAND], [0.26, deep], [0.31, deep], [0.44, STAND], [0.5, STAND], [0.54, squat(0.22).hip], [0.57, STAND], [0.61, squat(0.3).hip], [0.64, squat(0.3).hip], [0.7, STAND], [0.86, STAND], [0.97, FLOOR_HIP], [1, FLOOR_HIP]]);
      const lean = keys(t, [[0, FLOOR_LEAN], [0.04, FLOOR_LEAN], [0.11, 58], [0.18, -2], [0.26, 23], [0.31, 23], [0.44, 0], [0.86, 0], [0.97, FLOOR_LEAN], [1, FLOOR_LEAN]]);
      const body = upper(hip, lean, lean * 0.7);
      const racked = pulse(t, 0.15, 0.25, 0.81, 0.87);
      const up = pulse(t, 0.55, 0.61, 0.76, 0.81);
      const hand = plus(mixP(hangingBar(body.shoulder, 43), press(body.shoulder, up).arms[0].hand, racked), 4 * Math.sin(Math.PI * racked));
      return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: [1, 0.35], length: mix(L.upper, 10.5, racked * (1 - up)) }] });
    },
  },
  {
    id: "barbell-snatch",
    seconds: 5,
    box: [-10, -6, 102, 132],
    still: [0, 0.32],
    steps: 64,
    pose: (t) => {
      const deep = squat(0.92).hip;
      const hip = keysP(t, [[0, FLOOR_HIP], [0.05, FLOOR_HIP], [0.13, [25, 79]], [0.21, STAND], [0.3, deep], [0.36, deep], [0.52, STAND], [0.8, STAND], [0.95, FLOOR_HIP], [1, FLOOR_HIP]]);
      const lean = keys(t, [[0, FLOOR_LEAN], [0.05, FLOOR_LEAN], [0.13, 58], [0.21, -2], [0.3, 26], [0.36, 26], [0.52, 1], [0.8, 1], [0.95, FLOOR_LEAN], [1, FLOOR_LEAN]]);
      const body = upper(hip, lean, lean * 0.6);
      const hang = hangingBar(body.shoulder, 43);
      // Close to the body up to the chest, then past the face and under the bar.
      const up = ease(0.17, 0.3, t) - ease(0.66, 0.82, t);
      const [dx, dy] = keysP(up, [[0, [hang[0] - body.shoulder[0], hang[1] - body.shoulder[1]]], [0.4, [10, 6]], [0.7, [11, -12]], [1, [1, -27.4]]]);
      return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: plus(body.shoulder, dx, dy), bend: [1, 0.35] }] });
    },
  },
  {
    id: "barbell-hip-thrust",
    seconds: 3,
    box: [-10, 62, 106, 64],
    still: [0, 0.48],
    crate: [-4, 96.5, 23],
    pose: (t) => {
      const { bells: _, ...pose } = hipThrust(t);
      const bar = plus(pose.hip, mix(4.5, 0, pulse(t, 0.06, 0.4, 0.58, 0.94)), -7);
      return withBar({ ...pose, arms: [{ hand: reach(pose.shoulder, bar, 27), bend: DOWN }] }, bar);
    },
  },
  {
    id: "barbell-curl",
    seconds: 2.6,
    box: [-8, 12, 92, 114],
    still: [0, 0.45],
    pose: (t) => {
      const { dumbbells: _, ...pose } = curl(t, 140);
      return withBar(pose);
    },
  },
  {
    id: "push-jerk",
    seconds: 3.4,
    box: [-4, -6, 92, 132],
    still: [0.14, 0.33],
    steps: 40,
    pose: (t) => {
      // Dip, drive, and under the bar again before standing up.
      const down = keys(t, [[0, 0], [0.03, 0], [0.15, 0.26], [0.23, 0], [0.31, 0.32], [0.37, 0.32], [0.5, 0], [1, 0]]);
      const body = upper(squat(down).hip, 1, 1);
      return withBar({ ...body, legs: [flat([38, FLAT])], arms: press(body.shoulder, pulse(t, 0.2, 0.31, 0.7, 0.94)).arms });
    },
  },
  {
    id: "chin-ups",
    seconds: 3.2,
    box: [-4, -14, 92, 140],
    still: [0, 0.48],
    ...rigSide([46, 8], 6),
    pose: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.5, 0.94);
      const hand: P = [46, 8];
      const body = upper(plus(mixP(polar(hand, ARM, -5), [38.5, 17.5], up), 28 * Math.sin((mix(2, 9, up) * Math.PI) / 180), 28 * Math.cos((mix(2, 9, up) * Math.PI) / 180)), -mix(2, 9, up), mix(0, -4, up));
      const knee = polar(body.hip, L.thigh, 14);
      return { ...body, legs: [{ ankle: polar(knee, L.shin, -28), foot: 10, knee }], arms: [{ hand, bend: [0.3, 1] }] };
    },
  },
  {
    id: "hanging-knee-raises",
    seconds: 2.8,
    box: [-4, -4, 96, 130],
    still: [0, 0.48],
    ...rigSide([44, 8], 6),
    pose: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const hand: P = [44, 8];
      const shoulder = polar(hand, ARM, mix(-3, -10, up));
      const hip = polar(shoulder, L.torso, mix(0, 12, up));
      const knee = polar(hip, L.thigh, mix(4, 112, up));
      return { hip, shoulder, head: polar(shoulder, 13, mix(176, 172, up)), legs: [{ ankle: polar(knee, L.shin, mix(-4, 12, up)), foot: mix(35, 70, up), knee }], arms: [{ hand, bend: LEFT }] };
    },
  },
  {
    id: "toes-to-bar",
    seconds: 2.8,
    box: [-4, -4, 108, 130],
    still: [0, 0.48],
    steps: 32,
    ...rigSide([44, 8], 6),
    pose: (t) => {
      const up = pulse(t, 0.06, 0.44, 0.5, 0.94);
      const hand: P = [44, 8];
      const shoulder = polar(hand, ARM, mix(-3, -30, up));
      const hip = polar(shoulder, L.torso, mix(-2, 36, up));
      const angle = mix(-4, 181, up);
      const knee = polar(hip, L.thigh, angle);
      const shin = angle - 50 * Math.sin(Math.PI * up);
      return { hip, shoulder, head: polar(shoulder, 13, mix(176, 190, up)), legs: [{ ankle: polar(knee, L.shin, shin), foot: shin + mix(30, 10, up), knee }], arms: [{ hand, bend: LEFT }] };
    },
  },
  {
    id: "parralel-bar-dips",
    seconds: 2.8,
    box: [-10, 6, 100, 120],
    still: [0, 0.48],
    rig: [[[6, GROUND], [6, 66], [74, 66], [74, GROUND]]],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.44, 0.52, 0.92);
      const hand: P = [40, 64.5];
      const shoulder = mixP([41, 37.2], [48, 55], down);
      const lean = mix(4, 24, down);
      const hip = polar(shoulder, L.torso, -lean);
      const knee = polar(hip, L.thigh, mix(4, 12, down));
      return { hip, shoulder, head: polar(shoulder, 13, 180 - lean * 0.6), legs: [{ ankle: polar(knee, L.shin, -92), foot: -80, knee }], arms: [{ hand, bend: LEFT }] };
    },
  },
  {
    id: "lat-pulldown",
    seconds: 3.2,
    box: [-4, -8, 100, 134],
    still: [0, 0.48],
    crate: [18, 94.5, 22],
    towers: [[74, -3]],
    pulleys: [[46, 1]],
    rig: [[[50, 82.5], [74, 82.5]]],
    pose: (t) => {
      const down = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = upper([30, 88.5], mix(-5, -14, down), mix(0, -8, down));
      const hand = plus(body.shoulder, ...mixP([13, -24], [10, -4], down));
      return onCable({ ...body, legs: [{ ankle: [54, FLAT], foot: 90, bend: [1, -1] }], arms: [{ hand, bend: [0.2, 1] }], pad: [50, 82.5] }, [46, 1]);
    },
  },
  {
    id: "machine-seated-cable-row",
    seconds: 3,
    box: [-4, 40, 106, 86],
    still: [0, 0.48],
    crate: [8, 100, 30],
    towers: [[86, 46]],
    pulleys: [[80, 78]],
    rig: [[[68, GROUND], [68, 90]]],
    pose: (t) => {
      const pull = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = upper([24, 94], mix(14, -3, pull), mix(10, 0, pull));
      const hand = mixP(polar(body.shoulder, ARM, 80), plus(body.hip, 11, -13), pull);
      return onCable({ ...body, legs: [{ ankle: [63, 103], foot: 170, bend: UP }], arms: [{ hand, bend: [-1, 0.6] }] }, [80, 78]);
    },
  },
  {
    id: "cable-bar-pushdown",
    seconds: 2.6,
    box: [-4, 0, 96, 126],
    still: [0, 0.45],
    towers: [[74, 5]],
    pulleys: [[62, 11]],
    pose: (t) => {
      const body = upper([37, 69.5], 7, 6);
      const elbow = polar(body.shoulder, L.upper, 2);
      const hand = polar(elbow, L.fore - 0.1, mix(122, 8, pulse(t, 0.06, 0.4, 0.5, 0.92)));
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand, elbow }] }, [62, 11]);
    },
  },
  {
    id: "cable-bar-curl",
    seconds: 2.6,
    box: [-4, 12, 96, 114],
    still: [0, 0.45],
    towers: [[74, 17]],
    pulleys: [[68, 108]],
    pose: (t) => {
      const { dumbbells: _, ...pose } = curl(t, 138);
      return onCable(pose, [68, 108]);
    },
  },
  {
    id: "cable-rope-overhead-tricep-extension",
    seconds: 2.8,
    box: [-22, 4, 106, 122],
    still: [0, 0.45],
    towers: [[-17, 9]],
    pulleys: [[-3, 16]],
    pose: (t) => {
      const body = upper([34, 71], 32, 26);
      const elbow = polar(body.shoulder, L.upper, 128);
      const hand = polar(elbow, L.fore - 0.1, mix(238, 140, pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return onCable({ ...body, legs: SPLIT, arms: [{ hand, elbow }] }, [-3, 16]);
    },
  },
  {
    id: "machine-face-pulls",
    seconds: 2.8,
    box: [-4, 6, 104, 120],
    still: [0, 0.45],
    towers: [[84, 11]],
    pulleys: [[78, 22]],
    pose: (t) => {
      const pull = pulse(t, 0.06, 0.4, 0.52, 0.94);
      const body = upper([37, 69.5], mix(0, -5, pull), 0);
      const hand = plus(body.shoulder, ...mixP([26.6, -6], [7, -9], pull));
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: [-1, -0.2], length: mix(L.upper, 10.5, pull) }] }, [78, 22]);
    },
  },
  {
    id: "straight-arm-lat-pulldown",
    seconds: 3,
    box: [-6, 0, 106, 126],
    still: [0, 0.45],
    towers: [[84, 5]],
    pulleys: [[74, 11]],
    pose: (t) => {
      const down = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = upper([33, 70.4], mix(24, 14, down), mix(16, 10, down));
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: polar(body.shoulder, 27, mix(122, 4, down)), bend: [-0.4, 1] }] }, [74, 11]);
    },
  },
  {
    id: "cable-pull-through",
    seconds: 3.2,
    box: [-30, 12, 104, 114],
    still: [0, 0.5],
    towers: [[-25, 40]],
    pulleys: [[-13, 106]],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.44, 0.54, 0.94);
      const body = hinge(1 - up, 36, 16, 70);
      const hand = polar(body.shoulder, ARM, mix(-34, 14, up));
      return onCable({ ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEFT }] }, [-13, 106], { under: true });
    },
  },
  {
    id: "cable-front-raise",
    seconds: 2.8,
    box: [-26, 12, 106, 114],
    still: [0, 0.48],
    towers: [[-21, 40]],
    pulleys: [[-9, 106]],
    pose: (t) => {
      const body = upper(STAND, 1, 0);
      const hand = polar(body.shoulder, ARM, mix(14, 92, pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: LEFT }] }, [-9, 106], { under: true, via: [43.5, 78] });
    },
  },
  {
    id: "cable-chest-press",
    seconds: 2.8,
    box: [-26, 12, 112, 114],
    still: [0, 0.45],
    towers: [[-21, 17]],
    pulleys: [[-9, 42]],
    pose: (t) => {
      const body = upper([35, 71], 10, 6);
      const hand = plus(body.shoulder, ...mixP([5, 7], [27.2, 2], pulse(t, 0.06, 0.4, 0.5, 0.92)));
      return onCable({ ...body, legs: SPLIT, arms: [{ hand, bend: [-1, 0.5] }] }, [-9, 42]);
    },
  },
  {
    id: "kneeling-cable-crunch",
    seconds: 3,
    box: [-4, 12, 104, 114],
    still: [0, 0.48],
    towers: [[84, 17]],
    pulleys: [[74, 23]],
    pose: (t) => {
      const down = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const knee: P = [34, 114.4];
      const lean = mix(14, 74, down);
      const body = crunch(polar(knee, L.thigh, mix(182, 196, down)), lean);
      return onCable({ ...body, legs: [{ ankle: [11.2, 114.6], foot: -84, knee }] }, [74, 23]);
    },
  },
  {
    id: "cable-tricep-kickback",
    seconds: 2.6,
    box: [-12, 26, 112, 100],
    still: [0, 0.45],
    towers: [[84, 31]],
    pulleys: [[78, 84]],
    pose: (t) => {
      const body = hinge(0.8, 36, 16, 72);
      const elbow = polar(body.shoulder, L.upper, -58);
      const hand = polar(elbow, L.fore - 0.1, mix(24, -66, pulse(t, 0.06, 0.4, 0.52, 0.92)));
      return onCable({ ...body, legs: [flat([36, FLAT])], arms: [{ hand, elbow }, { hand: reach(body.shoulder, [44, 90], 27), bend: LEFT }] }, [78, 84]);
    },
  },
  {
    id: "machine-leg-extension",
    seconds: 2.8,
    box: [0, 34, 88, 92],
    still: [0, 0.45],
    crate: [16, 90.5, 32],
    back: [18, 46, 6, 44.5],
    pose: (t) => {
      const body = upper([30, 84.5], 0, 0);
      const knee = plus(body.hip, L.thigh, 0.5);
      const shin = mix(-12, 86, pulse(t, 0.06, 0.4, 0.5, 0.92));
      const ankle = polar(knee, L.shin, shin);
      return { ...body, legs: [{ ankle, foot: shin + 84, knee }], arms: [{ hand: [33, 82.5], bend: LEFT }], pad: polar(polar(knee, 19, shin), 5.2, shin + 90) };
    },
  },
  {
    id: "lying-leg-curl",
    seconds: 2.8,
    box: [-2, 44, 116, 82],
    still: [0, 0.45],
    crate: [18, 90, 60],
    pose: (t) => {
      const hip: P = [58, 84];
      const knee: P = [81, 85];
      const shin = mix(91, 198, pulse(t, 0.06, 0.4, 0.5, 0.92));
      return { hip, shoulder: [30, 84], head: [17.5, 81.5], legs: [{ ankle: polar(knee, L.shin, shin), foot: shin - 72, knee }], arms: [{ hand: [23, 101], bend: LEFT }], pad: polar(polar(knee, 19, shin), 5.2, shin + 90) };
    },
  },
  {
    id: "machine-leg-press",
    seconds: 3.2,
    box: [-4, 34, 112, 92],
    still: [0, 0.48],
    rig: [[[44.5, GROUND], [99, 63.5], [99, GROUND]], [[12, 88], [12, GROUND]]],
    rest: [[8.5, 83.5], [35, 109.5], [48, 109.5]],
    pose: (t) => {
      const hip: P = [40, 101];
      const shoulder = polar(hip, L.torso, 226);
      const ankle = polar(hip, mix(45, 25, pulse(t, 0.06, 0.44, 0.52, 0.94)), 135);
      const sole = polar(ankle, 4.2, 135);
      return { hip, shoulder, head: polar(shoulder, 13, 212), legs: [{ ankle, foot: 218, bend: [-1, -1] }], arms: [{ hand: [42, 98], bend: [0, 1] }], sled: [polar(sole, 13, 225), polar(sole, 12, 45)], bar: polar(ankle, 13, 135) };
    },
  },
  {
    id: "barbell-reverse-lunge",
    seconds: 3.4,
    box: [-22, 10, 100, 116],
    still: [0, 0.48],
    pose: (t) => {
      const pose = reverseLunge(t);
      return { ...pose, ...onBack(pose.shoulder, leanOf(pose.hip, pose.shoulder)) };
    },
  },
  {
    id: "hanging-leg-raise",
    seconds: 3,
    box: [-4, -4, 108, 130],
    still: [0, 0.48],
    ...rigSide([44, 8], 6),
    pose: (t) => {
      const up = pulse(t, 0.06, 0.44, 0.5, 0.94);
      const hand: P = [44, 8];
      const shoulder = polar(hand, ARM, mix(-3, -14, up));
      const hip = polar(shoulder, L.torso, mix(-1, 16, up));
      const angle = mix(-2, 104, up);
      return { hip, shoulder, head: polar(shoulder, 13, mix(176, 174, up)), legs: [straightLeg(hip, polar(hip, LEG, angle), angle + 30)], arms: [{ hand, bend: LEFT }] };
    },
  },
  {
    id: "dumbbell-incline-bench-press",
    seconds: 3,
    box: [-4, 24, 92, 102],
    still: [0, 0.48],
    ...INCLINE,
    pose: (t) => {
      const body = inclined();
      const hand = plus(body.shoulder, ...mixP([8, -5], [1, -27.4], pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return { ...body, arms: [{ hand, bend: [1, 0.6] }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "dumbbell-incline-curl",
    seconds: 2.8,
    box: [-4, 40, 92, 86],
    still: [0, 0.45],
    ...INCLINE,
    pose: (t) => {
      const body = inclined();
      const up = pulse(t, 0.06, 0.4, 0.5, 0.92);
      const elbow = polar(body.shoulder, L.upper, mix(0, 6, up));
      const angle = mix(6, 146, up);
      const hand = polar(elbow, L.fore - 0.1, angle);
      return { ...body, arms: [{ hand, elbow }], dumbbells: pair(hand, angle + 84) };
    },
  },
  {
    id: "chest-supported-dumbbell-row",
    seconds: 2.6,
    box: [-10, 38, 96, 88],
    still: [0, 0.45],
    rest: [[32.4, 88], [62, 63.4]],
    rig: [[[49, 76], [49, GROUND]]],
    pose: (t) => {
      const body = upper([30, 82], 50, 40);
      const hand = mixP(polar(body.shoulder, ARM, 2), plus(body.shoulder, -11, 15), pulse(t, 0.06, 0.38, 0.5, 0.92));
      return { ...body, legs: [onToes([6, 116.2], 50)], arms: [{ hand, bend: [-1, -0.5] }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "dumbbell-preacher-curl",
    seconds: 2.8,
    box: [-2, 38, 86, 88],
    still: [0, 0.45],
    crate: [18, 96.5, 20],
    rest: [[39, 74.5], [51.5, 85]],
    rig: [[[47, 82], [47, GROUND]]],
    pose: (t) => {
      const body = upper([28, 90.5], 14, 10);
      const elbow = polar(body.shoulder, L.upper, 50);
      const angle = mix(68, 160, pulse(t, 0.06, 0.4, 0.5, 0.92));
      const hand = polar(elbow, L.fore - 0.1, angle);
      return { ...body, legs: [{ ankle: [54, FLAT], foot: 90, bend: [1, -1] }], arms: [{ hand, elbow }], dumbbells: pair(hand, angle + 84) };
    },
  },
  {
    id: "machine-chest-press",
    seconds: 2.8,
    box: [-6, 16, 94, 110],
    still: [0, 0.45],
    crate: SEAT,
    back: BACK,
    towers: [[0, 21]],
    rig: [[[8, 26], [46, 26]]],
    pose: (t) => {
      const body = seated();
      const hand = plus(body.shoulder, ...mixP([7, 7], [27.2, 4], pulse(t, 0.06, 0.4, 0.5, 0.92)));
      return { ...body, arms: [{ hand, bend: [-1, 0.6] }], lever: [[46, 26], hand] };
    },
  },
  {
    id: "selectorized-overhead-press-machine",
    seconds: 2.8,
    box: [-6, 20, 86, 106],
    still: [0, 0.45],
    crate: SEAT,
    back: BACK,
    towers: [[0, 34]],
    pose: (t) => {
      const body = seated();
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const hand = plus(body.shoulder, mix(7, 3, up), mix(-4, -27, up));
      return { ...body, arms: [{ hand, bend: [1, 0.6], length: mix(11.5, L.upper, up) }], lever: [[8, 46], hand] };
    },
  },
  {
    id: "machine-hack-squat",
    seconds: 3.4,
    box: [-8, 16, 104, 110],
    still: [0, 0.48],
    rig: [[[1, 32], [60, 116.3]], [[1, 32], [1, GROUND]], [[56, 116.3], [77.5, 101.2]], [[77.5, 101.2], [77.5, GROUND]]],
    pose: (t) => {
      const ankle: P = [66, 105];
      const hip = polar(ankle, mix(45.5, 23, pulse(t, 0.05, 0.44, 0.52, 0.94)), 215);
      const shoulder = polar(hip, L.torso, 215);
      const behind = (p: P) => polar(p, 8.7, 305);
      return { hip, shoulder, head: polar(shoulder, 13, 206), legs: [{ ankle, foot: 125, bend: [1, -0.8] }], arms: [{ hand: plus(shoulder, 9, -3), bend: [1, 1], length: 11 }], cushion: [behind(polar(shoulder, 5, 215)), behind(polar(hip, 5, 35))], pad: plus(shoulder, 3.5, -6) };
    },
  },
  {
    id: "smith-machine-squat",
    seconds: 3.4,
    box: [-6, 6, 94, 120],
    still: [0, 0.48],
    rig: [[[34, GROUND], [34, 11], [8, 11], [8, GROUND]]],
    pose: (t) => {
      // The bar runs on a rail, so the body moves around it.
      const down = pulse(t, 0.05, 0.42, 0.52, 0.92);
      const lean = mix(3, 34, down);
      const free = upper(squat(down).hip, lean, mix(3, 22, down));
      const dx = 34 - onBack(free.shoulder, lean).bar![0];
      const body = { hip: plus(free.hip, dx), shoulder: plus(free.shoulder, dx), head: plus(free.head, dx) };
      return { ...body, legs: [flat([42, FLAT])], ...onBack(body.shoulder, lean) };
    },
  },
  {
    id: "machine-seated-calf-raises",
    seconds: 2.4,
    box: [-2, 38, 104, 88],
    still: [0, 0.45],
    crate: [18, 95, 22],
    rig: [[[53, GROUND], [53, 113.4], [64, 113.4], [64, GROUND]], [[88, 96], [88, GROUND]]],
    pose: (t) => {
      const body = upper([30, 89], 4, 4);
      const leg = onToes([57, 111], mix(112, 56, pulse(t, 0.06, 0.4, 0.54, 0.92)), [1, -1]);
      const knee = joint(body.hip, leg.ankle, L.thigh, L.shin, [1, -1]);
      const pad = plus(knee, -4, -6.5);
      const pivot: P = [88, 96];
      return { ...body, legs: [leg], arms: [{ hand: plus(pad, 1, -3), bend: [-0.5, 1] }], pad, lever: [pad, pivot], bar: mixP(pad, pivot, 0.55) };
    },
  },
  {
    id: "seated-leg-curl",
    seconds: 2.8,
    box: [0, 34, 88, 92],
    still: [0, 0.45],
    crate: [16, 90.5, 25],
    back: [18, 46, 6, 44.5],
    rest: [[42, 76], [48, 76.3]],
    pose: (t) => {
      const body = upper([30, 84.5], 0, 0);
      const knee = plus(body.hip, L.thigh, 0.5);
      const shin = mix(84, -8, pulse(t, 0.06, 0.4, 0.5, 0.92));
      return { ...body, legs: [{ ankle: polar(knee, L.shin, shin), foot: shin + 84, knee }], arms: [{ hand: [42, 73], bend: [-0.6, 1] }], pad: polar(polar(knee, 19, shin), 5.4, shin - 90) };
    },
  },
  {
    id: "machine-assisted-pull-up",
    seconds: 3.2,
    box: [-10, -16, 90, 142],
    still: [0, 0.48],
    towers: [[-5, -11]],
    rig: [[[3, 8], [46, 8]]],
    grip: [46, 8],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.5, 0.94);
      const hand: P = [46, 8];
      const lean = mix(1, 6, up);
      const shoulder = mixP(polar(hand, ARM, -8), [37, 18], up);
      const hip = polar(shoulder, L.torso, lean);
      const knee = polar(hip, L.thigh, 4);
      const y = knee[1] + 6.6;
      return { hip, shoulder, head: polar(shoulder, 13, 180 + lean * 0.4), legs: [{ ankle: polar(knee, L.shin, -90), foot: -86, knee }], arms: [{ hand, bend: [0.3, 1] }], cushion: [[knee[0] - 15, y], [knee[0] + 4, y]], lever: [[3, y + 3], [knee[0] + 2, y + 3]] };
    },
  },
  {
    id: "machine-45-degree-back-extension",
    seconds: 3,
    box: [-8, 32, 110, 94],
    still: [0, 0.48],
    rest: [[51, 85], [43, 91.7]],
    rig: [[[47, 88], [47, GROUND]], [[5.4, 102.8], [15.5, 115]], [[10, 108.5], [10, GROUND]]],
    pose: (t) => {
      const down = pulse(t, 0.06, 0.44, 0.52, 0.94);
      const ankle: P = [14, 104];
      const hip = polar(ankle, 45.6, 130);
      const lean = mix(50, 132, down);
      const body = upper(hip, lean, mix(50, 146, down));
      const [fx, fy] = front(lean);
      return { ...body, legs: [straightLeg(hip, ankle, 40)], arms: [{ hand: plus(mixP(body.shoulder, hip, 0.2), 6 * fx, 6 * fy), bend: [fx, fy], length: 9 }], pad: plus(mixP(ankle, hip, 0.12), -4, -4.8) };
    },
  },
  {
    id: "machine-neutral-row",
    seconds: 2.8,
    box: [-2, 36, 98, 90],
    still: [0, 0.45],
    crate: [18, 94.5, 22],
    towers: [[80, 41]],
    rig: [[[42.5, 72], [80, 72]], [[62, 102], [80, 102]]],
    rest: [[41, 64], [41, 79]],
    pose: (t) => {
      const body = upper([30, 88.5], 3, 2);
      const hand = mixP(polar(body.shoulder, 27, 82), plus(body.shoulder, 3, 15), pulse(t, 0.06, 0.4, 0.52, 0.94));
      return { ...body, legs: [{ ankle: [54, FLAT], foot: 90, bend: [1, -1] }], arms: [{ hand, bend: [-1, -0.2] }], lever: [[62, 102], hand] };
    },
  },
  {
    id: "arnold-press",
    seconds: 3,
    box: [-2, 22, 82, 104],
    still: [0, 0.48],
    crate: SEAT,
    back: BACK,
    pose: (t) => {
      const body = seated();
      const up = pulse(t, 0.06, 0.44, 0.52, 0.94);
      const hand = plus(body.shoulder, mix(10, 1.5, up), mix(-3, -27.4, up));
      return { ...body, arms: [{ hand, bend: [1, 1], length: mix(12, L.upper, up) }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "ski-erg",
    seconds: 2.2,
    box: [-10, -4, 108, 130],
    still: [0, 0.45],
    steps: 28,
    towers: [[80, 1]],
    pulleys: [[74, 7]],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.52, 0.95);
      const body = hinge(0.62 * down, 38, 17, 72);
      const angle = mix(142, -8, pulse(t, 0.03, 0.42, 0.52, 0.97));
      const hand = polar(body.shoulder, ARM * (1 - 0.3 * Math.sin((Math.PI * (angle + 8)) / 150)), angle);
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: [-0.6, 1] }] }, [74, 7]);
    },
  },
  {
    id: "treadmill-run",
    seconds: 0.75,
    box: [-22, 0, 116, 126],
    still: [0, 0.25],
    steps: 32,
    crate: [-14, 111.4, 94],
    rig: [[[74, 111], [80, 60], [66, 57]]],
    pose: (t) => higher(jog(t), 7),
  },
  {
    id: "rowing-machine-steady-state",
    seconds: 2.8,
    box: [-10, 44, 124, 82],
    still: [0, 0.42],
    steps: 32,
    rig: [[[2, 105], [93, 105]], [[6, 105], [6, GROUND]], [[93, GROUND], [93, 88]], [[66.5, 105], [73, 93]]],
    wheel: [93, 86],
    pose: (t) => {
      // Legs, back, arms on the way out, the other way round on the way back.
      const push = pulse(t, 0.03, 0.3, 0.62, 0.95);
      const lean = mix(26, -20, pulse(t, 0.14, 0.38, 0.5, 0.74));
      const pull = pulse(t, 0.24, 0.42, 0.46, 0.62);
      const hip: P = [mix(44, 23, push), 93.5];
      const body = upper(hip, lean, lean * 0.6);
      const hand = mixP(polar(body.shoulder, ARM, 78), plus(body.shoulder, 9, 14), pull);
      return onCable({ ...body, legs: [{ ankle: [66.5, 97], foot: 152, bend: UP }], arms: [{ hand, bend: [-1, 0.6] }], cushion: [[hip[0] - 5, 101.5], [hip[0] + 5, 101.5]] }, [93, 86]);
    },
  },
  {
    id: "hand-plank",
    seconds: 4,
    box: [-20, 66, 112, 60],
    still: [0, 0.5],
    pose: (t) => {
      // Only the breath moves.
      const { hip, shoulder } = plank(TOES, LEG + L.torso, 89.2 + 0.5 * Math.cos(2 * Math.PI * t));
      return { hip, shoulder, head: plus(shoulder, 12.5, -4), legs: [straightLeg(hip, TOES, 28)], arms: [{ hand: [highPlank.shoulder[0], PALM], bend: LEFT }] };
    },
  },
  {
    id: "cat-camel",
    seconds: 5,
    box: [-10, 66, 100, 60],
    still: [0.2, 0.7],
    steps: 28,
    pose: (t) => {
      const round = Math.sin(2 * Math.PI * (t - 0.45));
      const hip: P = [30, 91.8];
      return { hip, shoulder: [57.9, 90.4], head: [mix(70.4, 69.6, (round + 1) / 2), mix(83, 97, (round + 1) / 2)], arch: mix(-3.5, 6, (round + 1) / 2), legs: [{ ankle: [7, 114.4], foot: -88, knee: [30, 114.6] }], arms: [{ hand: [58, PALM], bend: LEFT }] };
    },
  },
  {
    id: "wall-sit",
    seconds: 4,
    box: [-2, 40, 84, 86],
    still: [0, 0.5],
    rig: [[[18, 44], [18, GROUND]]],
    pose: (t) => {
      const body = upper([25.5, 92 + 0.4 * Math.cos(2 * Math.PI * t)], 0, 0);
      return { ...body, legs: [{ ankle: [48.5, FLAT], foot: 90, bend: [1, -1] }], arms: [{ hand: [40, 86.5], bend: [-0.5, 1] }] };
    },
  },
  {
    id: "pause-squat",
    seconds: 5,
    box: [-4, 12, 90, 114],
    still: [0, 0.5],
    steps: 28,
    pose: (t) => {
      const down = pulse(t, 0.03, 0.27, 0.73, 0.95);
      const body = squat(down);
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand: polar(body.shoulder, 27.5, mix(6, 88, down)), bend: LEFT }] };
    },
  },
  {
    id: "hip-hinge-drill",
    seconds: 3.4,
    box: [-10, 12, 98, 114],
    still: [0, 0.5],
    pose: (t) => {
      const body = hinge(pulse(t, 0.05, 0.46, 0.55, 0.94));
      const [fx, fy] = front(leanOf(body.hip, body.shoulder));
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand: plus(mixP(body.hip, body.shoulder, 0.2), 4 * fx, 4 * fy), bend: [-fx, -fy] }] };
    },
  },
  {
    id: "single-leg-balance",
    seconds: 6,
    box: [-4, 12, 88, 114],
    still: [0, 0.5],
    steps: 40,
    pose: (t) => {
      const up = pulse(t, 0.03, 0.16, 0.84, 0.97);
      const sway = up * Math.sin(6 * Math.PI * t);
      const body = upper(plus(STAND, 0.5 * sway), 1.5 * sway, 0);
      const knee = polar(body.hip, L.thigh, mix(3, 84, up));
      return { ...body, legs: [{ ankle: polar(knee, L.shin - 0.1, mix(-3, 2, up)), foot: mix(90, 72, up), knee }, flat([38, FLAT])], arms: [handsOnHips(body.hip)] };
    },
  },
  {
    id: "tibialis-raise",
    seconds: 2,
    box: [0, 10, 78, 116],
    still: [0, 0.45],
    rig: [[[18.5, 14], [18.5, GROUND]]],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.38, 0.52, 0.9);
      return { ...upper([26.5, 70.9], -3, -1), legs: [{ ankle: [38, FLAT], foot: mix(90, 126, up) }], arms: [{ hand: [27.5, 70], bend: LEFT }] };
    },
  },
  {
    id: "own-chair-dip",
    seconds: 2.8,
    box: [-6, 42, 92, 84],
    still: [0, 0.48],
    crate: [2, 91, 20],
    back: [2, 58, 3, 33],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.44, 0.52, 0.92);
      const shoulder = mixP([25, 62.8], [26.5, 80], down);
      const hip = polar(shoulder, L.torso, mix(14, 12, down));
      return { hip, shoulder, head: polar(shoulder, 13, 176), legs: [{ ankle: [67, FLAT], foot: 95, bend: UP }], arms: [{ hand: [20.5, 89.5], bend: LEFT }] };
    },
  },
  {
    id: "prone-press-up-spinal-extension",
    seconds: 4,
    box: [-18, 70, 112, 56],
    still: [0, 0.5],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.58, 0.94);
      const hip: P = [40, 112];
      const shoulder = polar(hip, L.torso, mix(91, 130, up));
      return { hip, shoulder, head: polar(shoulder, 13, mix(99, 166, up)), arch: -5 * up, legs: [straightLeg(hip, [-5.4, 113.6], -84)], arms: [{ hand: [63.5, PALM], bend: [-1, -1] }] };
    },
  },
  {
    id: "own-handstand-push-up",
    seconds: 3,
    box: [-2, 0, 92, 126],
    still: [0, 0.48],
    rig: [[[58, 4], [58, GROUND]]],
    pose: (t) => {
      const down = pulse(t, 0.06, 0.44, 0.52, 0.92);
      const shoulder: P = [mix(43, 42, down), mix(89.4, 99.4, down)];
      const hip = polar(shoulder, L.torso, 176);
      const ankle = polar(hip, LEG, 174);
      return { hip, shoulder, head: polar(shoulder, 13, mix(-6, -12, down)), legs: [straightLeg(hip, ankle, 200)], arms: [{ hand: [42, PALM], bend: LEFT }] };
    },
  },
  {
    id: "band-row",
    seconds: 2.6,
    box: [-4, 12, 104, 114],
    still: [0, 0.45],
    rig: [[[92, 30], [92, GROUND]]],
    pose: (t) => {
      const body = upper([36, 69.6], -2, 0);
      const hand = mixP(polar(body.shoulder, ARM, 80), plus(body.shoulder, 5, 16), pulse(t, 0.06, 0.4, 0.52, 0.94));
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: [-1, 0.4] }], band: [[92, 52], hand] };
    },
  },
  {
    id: "own-band-chest-press",
    seconds: 2.6,
    box: [-24, 12, 110, 114],
    still: [0, 0.45],
    rig: [[[-14, 24], [-14, GROUND]]],
    pose: (t) => {
      const body = upper([35, 71], 8, 5);
      const hand = plus(body.shoulder, ...mixP([5, 7], [27.2, 2], pulse(t, 0.06, 0.4, 0.5, 0.92)));
      return { ...body, legs: SPLIT, arms: [{ hand, bend: [-1, 0.5] }], band: [[-14, 46], hand] };
    },
  },
  {
    id: "band-curl",
    seconds: 2.6,
    box: [-4, 12, 88, 114],
    still: [0, 0.45],
    pose: (t) => {
      const { dumbbells: _, ...pose } = curl(t, 138);
      return { ...pose, band: [[41, 116.6], pose.arms[0].hand] };
    },
  },
  {
    id: "band-overhead-press",
    seconds: 2.8,
    box: [-4, -4, 88, 130],
    still: [0, 0.48],
    pose: (t) => {
      const body = upper(STAND, 0, 0);
      const { arms } = press(body.shoulder, pulse(t, 0.06, 0.42, 0.54, 0.94));
      return { ...body, legs: [flat([38, FLAT])], arms, band: [[41, 116.6], arms[0].hand] };
    },
  },
  {
    id: "band-good-morning",
    seconds: 3.4,
    box: [-10, 12, 98, 114],
    still: [0, 0.5],
    pose: (t) => {
      const body = hinge(pulse(t, 0.05, 0.46, 0.55, 0.94));
      const { arms, bar } = onBack(body.shoulder, leanOf(body.hip, body.shoulder));
      return { ...body, legs: [flat([36, FLAT])], arms, band: [[40, 116.6], bar!] };
    },
  },
  {
    id: "alternating-hammer-curl",
    seconds: 4,
    box: [-4, 12, 88, 114],
    still: [0.25, 0.75],
    steps: 32,
    pose: (t) => {
      const body = upper(STAND, 0, 1);
      const near = curlArms(body.shoulder, pulse(t, 0.03, 0.21, 0.27, 0.47), 138);
      const far = curlArms(plus(body.shoulder, 1.2), pulse(t, 0.53, 0.71, 0.77, 0.97), 138);
      return { ...body, legs: [flat([38, FLAT])], arms: [near.arms[0], far.arms[0]], dumbbells: [near.dumbbells![0]!, far.dumbbells![0]!] };
    },
  },
  {
    id: "diamond-push-ups",
    seconds: 2.8,
    box: [-4, 62, 112, 64],
    still: [0, 0.48],
    pose: (t) => {
      const toes: P = [8, 110.6];
      const down = pulse(t, 0.05, 0.45, 0.52, 0.9);
      const { shoulder, hip } = plank(toes, LEG + L.torso, mix(89.2, 107.5, down));
      return { hip, shoulder, head: plus(shoulder, 12.5, -mix(4, 1.5, down)), legs: [straightLeg(hip, toes, 28)], arms: [{ hand: [74.5, PALM], bend: LEFT }] };
    },
  },
  { id: "trail-run", seconds: 0.75, box: [-14, 6, 104, 120], still: [0, 0.25], steps: 32, pose: jog },
  {
    id: "leg-swings-front-to-back",
    seconds: 2,
    box: [-10, 12, 104, 114],
    still: [0.25, 0.75],
    steps: 28,
    rig: [[[62, 40], [62, GROUND]]],
    pose: (t) => {
      const wave = Math.sin(2 * Math.PI * t);
      const body = upper(STAND, 1 - 4 * wave, 0);
      const angle = 5 + 37 * wave;
      return { ...body, legs: [straightLeg(body.hip, polar(body.hip, 43.8, angle), angle + 88), flat([38, FLAT])], arms: [handsOnHips(body.hip), { hand: [61, 48], bend: DOWN }] };
    },
  },
  {
    id: "bodyweight-deadlift",
    seconds: 3.4,
    box: [-10, 12, 98, 114],
    still: [0, 0.5],
    pose: (t) => {
      const body = hinge(pulse(t, 0.05, 0.46, 0.55, 0.94), 36, 17, 76);
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand: hangingBar(body.shoulder, 44), bend: LEFT }] };
    },
  },
  {
    id: "split-squat-isometric-hold",
    seconds: 4,
    box: [-22, 34, 100, 92],
    still: [0, 0.5],
    pose: (t) => lunge(0.5 + 0.12 * Math.cos(2 * Math.PI * t), [38, FLAT], onToes([-2.4, 116.2], 25), [18, 84.5], [18, 91]),
  },
  {
    id: "bodyweight-spinal-jefferson-curl",
    seconds: 6,
    box: [-8, 12, 96, 114],
    still: [0, 0.5],
    steps: 32,
    pose: (t) => {
      const down = pulse(t, 0.05, 0.46, 0.54, 0.95);
      const lean = mix(1, 118, down);
      const body = upper(mixP(STAND, [33, 69.9], down), lean, mix(1, 158, ease(0, 0.8, down)));
      return { ...body, arch: 8 * Math.sin((Math.PI / 2) * Math.min(1, down * 1.5)), legs: [flat([38, FLAT])], arms: [{ hand: polar(body.shoulder, ARM, mix(4, -9, down)), bend: LEFT }] };
    },
  },
  {
    id: "bodyweight-squat-to-stand",
    seconds: 4.6,
    box: [-6, 54, 92, 72],
    still: [0, 0.5],
    steps: 28,
    pose: (t) => {
      const down = pulse(t, 0.05, 0.44, 0.54, 0.94);
      const body = upper(mixP([31, 70], [20, 101], down), mix(124, 54, down), mix(146, 34, down));
      return { ...body, arch: mix(5, 0, down), legs: [flat([38, FLAT])], arms: [{ hand: reach(body.shoulder, [45, 112.5], ARM), bend: mixP([-1, 0], [1, 0.4], down) }] };
    },
  },
  {
    id: "snap-down-landing",
    seconds: 2.6,
    box: [-10, -10, 100, 136],
    still: [0, 0.5],
    steps: 40,
    pose: (t) => {
      const down = pulse(t, 0.24, 0.34, 0.66, 0.92);
      const leg = onToes([44, 116.2], mix(62, 90, down));
      const body = squat(0.5 * down, leg.ankle);
      return { ...body, legs: [leg], arms: [{ hand: polar(body.shoulder, ARM, mix(173, -34, pulse(t, 0.2, 0.33, 0.66, 0.94))), bend: [-0.6, 1] }] };
    },
  },
  {
    id: "shadow-boxing",
    seconds: 1.8,
    box: [-4, 12, 96, 114],
    still: [0.14, 0.64],
    steps: 40,
    pose: (t) => {
      const near = pulse(t, 0.04, 0.13, 0.17, 0.32);
      const far = pulse(t, 0.54, 0.63, 0.67, 0.82);
      const body = upper([35, 71.5 + 0.7 * Math.cos(4 * Math.PI * t)], mix(6, 12, near + far), 6);
      const fist = (from: P, out: number): Arm => ({ hand: plus(from, ...mixP([9, -7], [27.3, -1], out)), bend: [0.4, 1], length: mix(11.5, L.upper, out) });
      return { ...body, legs: SPLIT, arms: [fist(body.shoulder, near), fist(plus(body.shoulder, 1.2), far)] };
    },
  },
  {
    id: "bodyweight-alternating-reverse-lunges",
    seconds: 5.6,
    box: [-22, 12, 100, 114],
    still: [0.24, 0.74],
    steps: 44,
    pose: (t) => {
      const second = t >= 0.5;
      const u = second ? t * 2 - 1 : t * 2;
      const step = pulse(u, 0.04, 0.32, 0.6, 0.92);
      const [stand, back] = second ? [41, 38] : [38, 41];
      const rear = onToes([mix(back + 6, -2.4, step), 116.2 - 6 * Math.sin(Math.PI * step)], mix(90, 25, step));
      const pose = lunge(pulse(u, 0.12, 0.42, 0.52, 0.86), [stand, FLAT], rear, STAND, [18, 90.8]);
      return second ? { ...pose, legs: [rear, flat([stand, FLAT])] } : pose;
    },
  },
  {
    id: "band-pull-through",
    seconds: 3.2,
    box: [-30, 12, 104, 114],
    still: [0, 0.5],
    rig: [[[-20, 60], [-20, GROUND]]],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.44, 0.54, 0.94);
      const body = hinge(1 - up, 36, 16, 70);
      return onCable({ ...body, legs: [flat([36, FLAT])], arms: [{ hand: polar(body.shoulder, ARM, mix(-34, 14, up)), bend: LEFT }] }, [-20, 104], { under: true, band: true });
    },
  },
  {
    id: "band-romanian-deadlift",
    seconds: 3.4,
    box: [-10, 12, 98, 114],
    still: [0, 0.5],
    pose: (t) => {
      const body = hinge(pulse(t, 0.04, 0.48, 0.56, 0.94));
      return onCable({ ...body, legs: [flat([36, FLAT])], arms: [{ hand: hangingBar(body.shoulder, 42), bend: LEFT }] }, [40, 116.6], { band: true });
    },
  },
  {
    id: "band-straight-arm-pulldown",
    seconds: 3,
    box: [-6, 0, 100, 126],
    still: [0, 0.45],
    rig: [[[86, 6], [86, GROUND]]],
    pose: (t) => {
      const down = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = upper([33, 70.4], mix(20, 13, down), mix(14, 9, down));
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: polar(body.shoulder, 27, mix(118, 4, down)), bend: [-0.4, 1] }] }, [86, 14], { band: true });
    },
  },
  {
    id: "band-tricep-kickbacks",
    seconds: 2.6,
    box: [-14, 26, 100, 100],
    still: [0, 0.45],
    pose: (t) => {
      const body = hinge(0.8, 36, 16, 72);
      const elbow = polar(body.shoulder, L.upper, -58);
      const hand = polar(elbow, L.fore - 0.1, mix(20, -66, pulse(t, 0.06, 0.4, 0.52, 0.92)));
      return onCable({ ...body, legs: [flat([36, FLAT])], arms: [{ hand, elbow }] }, [39, 116.6], { band: true });
    },
  },
  {
    id: "dumbbell-neutral-grip-bent-over-row",
    seconds: 2.4,
    box: [-10, 34, 98, 92],
    still: [0, 0.45],
    pose: (t) => {
      const body = hinge(1, 36, 17, 66);
      const hand = mixP(polar(body.shoulder, ARM, -2), plus(body.hip, 14, 2), pulse(t, 0.06, 0.38, 0.5, 0.92));
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "dumbbell-stiff-leg-deadlift",
    seconds: 3.6,
    box: [-10, 12, 98, 114],
    still: [0, 0.5],
    pose: (t) => {
      const down = pulse(t, 0.04, 0.48, 0.56, 0.94);
      const body = upper(mixP([36, 69.4], [26, 70.6], down), mix(2, 88, down), mix(2, 78, down));
      const hand = hangingBar(body.shoulder, 43);
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "barbell-bulgarian-split-squat",
    seconds: 3.2,
    box: [-28, 8, 106, 118],
    still: [0, 0.48],
    crate: [-22, 96, 20],
    pose: (t) => {
      const body = bulgarian(t);
      return { ...body, ...onBack(body.shoulder, leanOf(body.hip, body.shoulder)) };
    },
  },
  {
    id: "barbell-front-raise",
    seconds: 2.8,
    box: [-6, 12, 100, 114],
    still: [0, 0.48],
    pose: (t) => {
      const body = upper(STAND, 0, 0);
      return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: polar(body.shoulder, ARM, mix(12, 98, pulse(t, 0.06, 0.42, 0.52, 0.94))), bend: LEFT }] });
    },
  },
  {
    id: "barbell-glute-bridge",
    seconds: 3,
    box: [-6, 66, 96, 60],
    still: [0, 0.48],
    pose: (t) => {
      const shoulder: P = [20, 112];
      const hip = polar(shoulder, L.torso, mix(90, 113, pulse(t, 0.06, 0.4, 0.58, 0.94)));
      const bar = plus(hip, 1, -8);
      return withBar({ hip, shoulder, head: [6.5, 112.2], legs: [{ ankle: [66, FLAT], foot: 90, bend: UP }], arms: [{ hand: reach(shoulder, bar, 27), bend: UP }] }, bar);
    },
  },
  {
    id: "barbell-floor-press",
    seconds: 2.8,
    box: [-4, 62, 108, 64],
    still: [0, 0.48],
    pose: (t) => {
      const shoulder: P = [30, 111.5];
      const hand = plus(shoulder, ...mixP([9, -11], [1, -27.5], pulse(t, 0.08, 0.42, 0.52, 0.92)));
      return withBar({ shoulder, hip: [58, 111.5], head: [16.5, 111.5], legs: [{ ankle: [86, FLAT], foot: 90, bend: UP }], arms: [{ hand, bend: RIGHT }] });
    },
  },
  {
    id: "pendlay-row",
    seconds: 2.6,
    box: [-10, 46, 98, 80],
    still: [0, 0.4],
    pose: (t) => {
      const body = upper([16, 82], 84, 70);
      const hand = mixP([43.5, 106.5], plus(body.shoulder, -8, 13), pulse(t, 0.12, 0.34, 0.42, 0.74));
      return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: LEFT }] });
    },
  },
  {
    id: "barbell-split-squat",
    seconds: 3,
    box: [-22, 14, 100, 112],
    still: [0, 0.48],
    pose: (t) => {
      const pose = lunge(pulse(t, 0.06, 0.44, 0.52, 0.94), [38, FLAT], onToes([-2.4, 116.2], 25), [17.5, 76], [18, 90.8]);
      return { ...pose, ...onBack(pose.shoulder, leanOf(pose.hip, pose.shoulder)) };
    },
  },
  {
    id: "barbell-skullcrusher",
    seconds: 2.8,
    box: [-4, 46, 104, 80],
    still: [0, 0.48],
    crate: BENCH,
    pose: (t) => {
      const body = onBench();
      const elbow = polar(body.shoulder, L.upper, 186);
      return withBar({ ...body, arms: [{ hand: polar(elbow, L.fore, mix(180, 284, pulse(t, 0.06, 0.42, 0.5, 0.94))), elbow }] });
    },
  },
  {
    id: "barbell-pullover",
    seconds: 3.6,
    box: [-16, 46, 116, 80],
    still: [0, 0.48],
    crate: BENCH,
    pose: (t) => {
      const body = onBench();
      return withBar({ ...body, arms: [{ hand: polar(body.shoulder, 26.6, mix(178, 256, pulse(t, 0.06, 0.44, 0.52, 0.94))), bend: LEFT }] });
    },
  },
  {
    id: "split-jerk",
    seconds: 4,
    box: [-10, -6, 100, 132],
    still: [0.13, 0.4],
    steps: 48,
    pose: (t) => {
      const dip = 0.24 * pulse(t, 0.03, 0.13, 0.14, 0.21);
      const split = pulse(t, 0.22, 0.32, 0.48, 0.62);
      const hop = 3 * Math.sin(Math.PI * split);
      const body = upper(mixP(squat(dip).hip, [33, 79.5], split), 1, 1);
      const legs: [Leg, Leg] = [flat([mix(38, 54, split), FLAT - hop]), onToes([mix(47, 14, split), 116.2 - hop], mix(90, 40, split))];
      return withBar({ ...body, legs, arms: press(body.shoulder, pulse(t, 0.19, 0.31, 0.74, 0.95)).arms });
    },
  },
  {
    id: "nordic-hamstring-curl",
    seconds: 4,
    box: [-8, 40, 108, 86],
    still: [0, 0.5],
    rig: [[[4, 107.6], [4, GROUND]]],
    pose: (t) => {
      const knee: P = [30, 114.6];
      const lean = mix(1, 60, pulse(t, 0.05, 0.55, 0.62, 0.95));
      const hip = polar(knee, L.thigh, 180 - lean);
      const [fx, fy] = front(lean);
      const shoulder = polar(hip, L.torso, 180 - lean);
      return { hip, shoulder, head: polar(shoulder, 13, 180 - lean), legs: [{ ankle: [7, 114.4], foot: -88, knee }], arms: [{ hand: plus(shoulder, 10 * fx - 1 * fy, 10 * fy + 1 * fx), bend: [-fy, fx], length: 11 }], pad: [7.5, 107.6] };
    },
  },
  {
    id: "landmine-press",
    seconds: 2.8,
    box: [-6, 12, 114, 114],
    still: [0, 0.48],
    grip: [100, 116],
    pose: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = upper([36, 70], mix(6, 13, up), mix(4, 8, up));
      const x = mix(51, 66, up);
      const hand: P = [x, 116 - Math.sqrt(87 ** 2 - (100 - x) ** 2)];
      return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: [0.3, 1], length: mix(11.5, L.upper, up) }], ...landmine([100, 116], hand, -9) };
    },
  },
  {
    id: "landmine-t-bar-rows",
    seconds: 2.6,
    box: [-22, 34, 108, 92],
    still: [0, 0.45],
    grip: [-16, 116],
    pose: (t) => {
      const body = hinge(0.92, 36, 17, 70);
      const y = mix(body.shoulder[1] + 27.4, body.shoulder[1] + 11, pulse(t, 0.06, 0.38, 0.5, 0.92));
      const hand: P = [-16 + Math.sqrt(67 ** 2 - (116 - y) ** 2), y];
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: LEFT }], ...landmine([-16, 116], hand, 8) };
    },
  },
  {
    id: "cable-kickback",
    seconds: 2.6,
    box: [-14, 12, 98, 114],
    still: [0, 0.45],
    towers: [[70, 22]],
    pulleys: [[64, 110]],
    pose: (t) => {
      const back = pulse(t, 0.06, 0.4, 0.52, 0.94);
      const body = upper([37, 69.8], mix(12, 20, back), mix(8, 14, back));
      const angle = mix(6, -36, back);
      const ankle = polar(body.hip, 44, angle);
      return { ...body, legs: [straightLeg(body.hip, ankle, 88 + angle), flat([38, FLAT])], arms: [{ hand: reach(body.shoulder, [68, 56], 26.5), bend: DOWN }], cable: { path: [[64, 110], ankle] } };
    },
  },
  {
    id: "cable-overhead-tricep-press",
    seconds: 2.8,
    box: [-24, -6, 108, 132],
    still: [0, 0.45],
    towers: [[-19, 20]],
    pulleys: [[-7, 108]],
    pose: (t) => {
      const body = upper(STAND, 3, 0);
      const elbow = polar(body.shoulder, L.upper, 168);
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: polar(elbow, L.fore - 0.1, mix(298, 180, pulse(t, 0.06, 0.42, 0.52, 0.94))), elbow }] }, [-7, 108]);
    },
  },
  {
    id: "dumbbell-seated-overhead-tricep-extension",
    seconds: 2.8,
    box: [-4, 16, 84, 110],
    still: [0, 0.45],
    crate: SEAT,
    back: [18, 62, 6, 32.5],
    pose: (t) => {
      const body = seated();
      const elbow = polar(body.shoulder, L.upper, 170);
      const angle = mix(292, 180, pulse(t, 0.06, 0.42, 0.52, 0.94));
      const hand = polar(elbow, L.fore - 0.1, angle);
      return { ...body, arms: [{ hand, elbow }], dumbbells: [{ at: polar(hand, 4.5, angle), angle }] };
    },
  },
  {
    id: "reverse-hyperextension",
    seconds: 3,
    box: [-2, 44, 116, 82],
    still: [0, 0.48],
    crate: [12, 80, 48],
    pose: (t) => {
      const hip: P = [57, 74];
      const angle = mix(40, 93, pulse(t, 0.06, 0.42, 0.52, 0.94));
      return { hip, shoulder: [29, 74], head: [16.5, 72], legs: [straightLeg(hip, polar(hip, LEG, angle), angle - 66)], arms: [{ hand: [20, 91], bend: LEFT }] };
    },
  },
  {
    id: "cable-rope-pushdown",
    seconds: 2.6,
    box: [-4, 0, 96, 126],
    still: [0, 0.45],
    towers: [[74, 5]],
    pulleys: [[62, 11]],
    pose: (t) => {
      const body = upper([36, 69.6], 12, 9);
      const elbow = polar(body.shoulder, L.upper, -2);
      const hand = polar(elbow, L.fore - 0.1, mix(118, 1, pulse(t, 0.06, 0.4, 0.52, 0.92)));
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand, elbow }] }, [62, 11]);
    },
  },
  {
    id: "cable-rope-pullover",
    seconds: 3,
    box: [-10, 0, 106, 126],
    still: [0, 0.46],
    towers: [[80, 5]],
    pulleys: [[74, 11]],
    pose: (t) => {
      const down = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = upper([29, 71], mix(34, 22, down), mix(26, 16, down));
      return onCable({ ...body, legs: [flat([36, FLAT])], arms: [{ hand: polar(body.shoulder, 26.6, mix(122, 4, down)), bend: [-0.3, 1] }] }, [74, 11]);
    },
  },
  {
    id: "cable-rope-hammer-curl",
    seconds: 2.6,
    box: [-4, 12, 96, 114],
    still: [0, 0.45],
    towers: [[74, 17]],
    pulleys: [[68, 108]],
    pose: (t) => {
      const body = upper(STAND, 0, 2);
      const up = pulse(t, 0.06, 0.4, 0.5, 0.92);
      const elbow = polar(body.shoulder, L.upper, mix(-2, 3, up));
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: polar(elbow, L.fore - 0.1, mix(20, 128, up)), elbow }] }, [68, 108]);
    },
  },
  {
    id: "bayesian-curl",
    seconds: 2.8,
    box: [-24, 12, 108, 114],
    still: [0, 0.45],
    towers: [[-19, 17]],
    pulleys: [[-7, 108]],
    pose: (t) => {
      const body = upper([36, 71], 8, 5);
      const elbow = polar(body.shoulder, L.upper, -26);
      const hand = polar(elbow, L.fore - 0.1, mix(-24, 116, pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return onCable({ ...body, legs: SPLIT, arms: [{ hand, elbow }, handsOnHips(body.hip)] }, [-7, 108]);
    },
  },
  {
    id: "cable-row-bar-standing-row",
    seconds: 2.6,
    box: [-6, 12, 108, 114],
    still: [0, 0.45],
    towers: [[84, 17]],
    pulleys: [[78, 64]],
    pose: (t) => {
      const pull = pulse(t, 0.06, 0.38, 0.5, 0.92);
      const body = upper([30, 73], mix(8, 0, pull), mix(4, 0, pull));
      const hand = plus(body.shoulder, ...mixP([25.5, 8.5], [7, 15], pull));
      return onCable({ ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: [-1, 0.6] }] }, [78, 64]);
    },
  },
  {
    id: "cable-rope-kneeling-face-pull",
    seconds: 2.8,
    box: [-6, 8, 106, 118],
    still: [0, 0.45],
    towers: [[84, 13]],
    pulleys: [[78, 22]],
    pose: (t) => {
      const pull = pulse(t, 0.06, 0.4, 0.52, 0.94);
      const knee: P = [28, 114.4];
      const body = upper(polar(knee, L.thigh, 176), mix(3, -3, pull), 0);
      const hand = plus(body.shoulder, ...mixP([23, -14], [5.5, -9], pull));
      const legs: [Leg, Leg] = [flat([52, FLAT]), { ankle: [5.2, 114.6], foot: -84, knee }];
      return onCable({ ...body, legs, arms: [{ hand, elbow: plus(body.shoulder, ...mixP([11.5, -6], [-6.5, -2], pull)) }] }, [78, 22]);
    },
  },
  {
    id: "dumbbell-good-morning",
    seconds: 3.4,
    box: [-10, 12, 100, 114],
    still: [0, 0.5],
    pose: (t) => {
      const h = pulse(t, 0.05, 0.46, 0.55, 0.94);
      const lean = mix(2, 70, h);
      const body = hinge(h, 36, 16, 70);
      const [fx, fy] = front(lean);
      const hand = plus(body.shoulder, 9 * fx - 5 * fy, 9 * fy + 5 * fx);
      return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: [-fy, fx], length: 11 }], dumbbells: [{ at: plus(hand, 3 * fx, 3 * fy), angle: -lean }] };
    },
  },
  {
    id: "single-arm-dumbbell-bench-press",
    seconds: 3,
    box: [-4, 46, 104, 80],
    still: [0, 0.48],
    crate: BENCH,
    pose: (t) => {
      const body = onBench();
      const hand = plus(body.shoulder, ...mixP([8, -9], [1, -27.5], pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return { ...body, arms: [{ hand, bend: RIGHT }, { hand: plus(body.shoulder, 15, -13), bend: [0.4, -1] }], dumbbells: [{ at: hand, angle: 90 }] };
    },
  },
  {
    id: "dumbbell-suitcase-carry",
    seconds: 1.6,
    box: [-6, 12, 92, 114],
    still: [0, 0.25],
    pose: (t) => {
      const body = carry(t);
      const hand = polar(body.shoulder, ARM, 1);
      return { ...body, arms: [{ hand, bend: LEFT }, { hand: polar(body.shoulder, 26.6, 5 - 16 * Math.cos(2 * Math.PI * t)), bend: LEFT }], dumbbells: [{ at: hand, angle: 90 }] };
    },
  },
  {
    id: "dumbbell-single-leg-calf-raise",
    seconds: 2.6,
    box: [-10, 2, 94, 124],
    still: [0, 0.48],
    crate: [41, 109, 17],
    rig: [[[66, GROUND], [66, 8]]],
    pose: (t) => {
      const leg = onToes([46.5, 107.2], mix(110, 46, pulse(t, 0.06, 0.4, 0.54, 0.94)));
      const body = upper(plus(leg.ankle, 0, -45.6), 2, 1);
      const knee = polar(body.hip, L.thigh, 10);
      const hand = polar(body.shoulder, ARM, -3);
      return { ...body, legs: [leg, { ankle: polar(knee, L.shin, -62), foot: 10, knee }], arms: [{ hand, bend: LEFT }, { hand: [66, 46], bend: DOWN }], dumbbells: [{ at: hand, angle: 90 }] };
    },
  },
  {
    id: "dumbbell-leg-curl",
    seconds: 3,
    box: [-2, 44, 120, 82],
    still: [0, 0.45],
    crate: [18, 90, 60],
    pose: (t) => {
      const knee: P = [81, 85];
      const shin = mix(88, 172, pulse(t, 0.06, 0.42, 0.52, 0.94));
      const ankle = polar(knee, L.shin, shin);
      return { hip: [58, 84], shoulder: [30, 84], head: [17.5, 81.5], legs: [{ ankle, foot: shin - 40, knee }], arms: [{ hand: [23, 101], bend: LEFT }], dumbbells: [{ at: polar(ankle, 4, shin), angle: shin }] };
    },
  },
  {
    id: "dumbbell-spinal-jefferson-curl",
    seconds: 6,
    box: [-8, 12, 96, 114],
    still: [0, 0.5],
    steps: 32,
    pose: (t) => {
      const down = pulse(t, 0.05, 0.46, 0.54, 0.95);
      const body = upper(mixP(STAND, [33, 69.9], down), mix(1, 112, down), mix(1, 152, ease(0, 0.8, down)));
      const hand = polar(body.shoulder, ARM, mix(5, -4, down));
      return { ...body, arch: 8 * Math.sin((Math.PI / 2) * Math.min(1, down * 1.5)), legs: [flat([38, FLAT])], arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "seated-calf-raise",
    seconds: 2.4,
    box: [-2, 38, 90, 88],
    still: [0, 0.45],
    crate: [18, 95, 22],
    pose: (t) => {
      const body = upper([30, 89], 4, 6);
      const leg = onToes([57, 116.2], mix(90, 46, pulse(t, 0.06, 0.4, 0.54, 0.92)), [1, -1]);
      const at = plus(joint(body.hip, leg.ankle, L.thigh, L.shin, [1, -1]), -5, -9.5);
      return { ...body, legs: [leg], arms: [{ hand: plus(at, -0.5, -1), bend: [-0.5, 1] }], dumbbells: [{ at, angle: 0 }] };
    },
  },
  {
    id: "seal-row",
    seconds: 2.6,
    box: [-2, 50, 114, 76],
    still: [0, 0.42],
    rest: [[20, 79.5], [98, 79.5]],
    rig: [[[52, 80], [52, GROUND]], [[90, 80], [90, GROUND]]],
    pose: (t) => {
      const hip: P = [54, 72.5];
      const shoulder: P = [26, 72.5];
      const hand = mixP([27, 100], [32, 87.5], pulse(t, 0.06, 0.36, 0.48, 0.9));
      return withBar({ hip, shoulder, head: [13.5, 71], legs: [straightLeg(hip, [99.4, 74.5], 20)], arms: [{ hand, bend: [1, -0.6] }] });
    },
  },
  {
    id: "decline-sit-up",
    seconds: 3,
    box: [-4, 48, 106, 78],
    still: [0, 0.48],
    ...DECLINE,
    pose: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const lying = declined();
      return { ...lying, ...crunch(lying.hip, mix(-110, -74, up)), arch: 5 * up };
    },
  },
  {
    id: "barbell-walking-lunge",
    seconds: 4.4,
    box: [-22, 12, 100, 114],
    still: [0, 0.25],
    steps: 48,
    pose: (t) => {
      const body = walkingLunge(t);
      return { ...body, ...onBack(body.shoulder, leanOf(body.hip, body.shoulder)) };
    },
  },
  {
    id: "barbell-power-snatch",
    seconds: 4,
    box: [-10, -6, 102, 132],
    still: [0, 0.32],
    steps: 56,
    pose: (t) => {
      const low: P = [20, 77];
      const hip = keysP(t, [[0, low], [0.05, low], [0.18, STAND], [0.28, squat(0.32).hip], [0.34, squat(0.32).hip], [0.46, STAND], [0.7, STAND], [0.93, low], [1, low]]);
      const lean = keys(t, [[0, 66], [0.05, 66], [0.18, -2], [0.28, 10], [0.34, 10], [0.46, 1], [0.7, 1], [0.93, 66], [1, 66]]);
      const body = upper(hip, lean, lean * 0.6);
      const hang = hangingBar(body.shoulder, 44);
      // Close to the body up to the chest, then past the face and under the bar.
      const up = ease(0.14, 0.28, t) - ease(0.58, 0.76, t);
      const [dx, dy] = keysP(up, [[0, [hang[0] - body.shoulder[0], hang[1] - body.shoulder[1]]], [0.4, [10, 6]], [0.7, [11, -12]], [1, [1, -27.4]]]);
      return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: plus(body.shoulder, dx, dy), bend: [1, 0.35] }] });
    },
  },
  {
    id: "barbell-incline-bench-press",
    seconds: 3,
    box: [-4, 20, 92, 106],
    still: [0, 0.48],
    ...INCLINE,
    pose: (t) => {
      const body = inclined();
      return withBar({ ...body, arms: [{ hand: plus(body.shoulder, ...mixP([8, -5], [1, -27.4], pulse(t, 0.06, 0.42, 0.52, 0.94))), bend: [1, 0.6] }] });
    },
  },
  {
    id: "decline-barbell-bench-press",
    seconds: 3,
    box: [-4, 48, 106, 78],
    still: [0, 0.48],
    ...DECLINE,
    pose: (t) => {
      const body = declined();
      return withBar({ ...body, arms: [{ hand: plus(body.shoulder, ...mixP([11, -9.5], [2, -27.4], pulse(t, 0.06, 0.42, 0.52, 0.94))), bend: [1, 0.3] }] });
    },
  },
  {
    id: "barbell-close-grip-bench-press",
    seconds: 3,
    box: [-4, 42, 104, 84],
    still: [0, 0.48],
    crate: BENCH,
    pose: (t) => {
      const body = onBench();
      return withBar({ ...body, arms: [{ hand: plus(body.shoulder, ...mixP([12, -9.5], [1.5, -27.4], pulse(t, 0.06, 0.42, 0.52, 0.94))), bend: [1, 0.3] }] });
    },
  },
  {
    id: "barbell-spinal-jefferson-curl",
    seconds: 6,
    box: [-8, 12, 96, 114],
    still: [0, 0.5],
    steps: 32,
    pose: (t) => {
      const down = pulse(t, 0.05, 0.46, 0.54, 0.95);
      const body = upper(mixP(STAND, [33, 69.9], down), mix(1, 107, down), mix(1, 146, ease(0, 0.8, down)));
      return withBar({ ...body, arch: 8 * Math.sin((Math.PI / 2) * Math.min(1, down * 1.5)), legs: [flat([38, FLAT])], arms: [{ hand: polar(body.shoulder, ARM, mix(8, -4, down)), bend: LEFT }] });
    },
  },
  {
    id: "seated-barbell-military-press",
    seconds: 3,
    box: [-2, 10, 88, 116],
    still: [0, 0.48],
    crate: SEAT,
    back: BACK,
    pose: (t) => {
      const body = seated();
      return withBar({ ...body, arms: press(body.shoulder, pulse(t, 0.06, 0.42, 0.54, 0.94)).arms });
    },
  },
  {
    id: "dumbbell-goblet-bulgarian-split-squat",
    seconds: 3.2,
    box: [-28, 14, 106, 112],
    still: [0, 0.48],
    crate: [-22, 96, 20],
    pose: (t) => {
      const body = bulgarian(t);
      return { ...body, ...goblet(body.shoulder) };
    },
  },
  {
    id: "front-foot-elevated-split-squat",
    seconds: 3.2,
    box: [-22, 10, 100, 116],
    still: [0, 0.48],
    crate: [30, 110, 20],
    pose: (t) => {
      const { arms: _, ...pose } = lunge(pulse(t, 0.05, 0.42, 0.54, 0.92), [38, 107], onToes([-2.4, 116.2], 25), [18, 74], [17, 91.5]);
      return hanging(pose);
    },
  },
  {
    id: "deficit-dumbbell-romanian-deadlift",
    seconds: 3.6,
    box: [-10, 2, 100, 124],
    still: [0, 0.5],
    crate: [25, 108, 22],
    pose: (t) => {
      const h = pulse(t, 0.05, 0.46, 0.55, 0.94);
      const body = upper(mixP([36, 69.4], [18, 80], h), mix(2, 96, h), mix(2, 78, h));
      const pose = higher({ ...body, legs: [flat([36, FLAT])], arms: [{ hand: hangingBar(body.shoulder, 45), bend: LEFT }] }, 10);
      return { ...pose, dumbbells: pair(pose.arms[0].hand, 90) };
    },
  },
  {
    id: "kickstand-dumbbell-romanian-deadlift",
    seconds: 3.4,
    box: [-10, 12, 100, 114],
    still: [0, 0.5],
    pose: (t) => {
      const body = hinge(pulse(t, 0.05, 0.46, 0.55, 0.94), 36, 16, 70);
      const hand = hangingBar(body.shoulder, 44);
      return { ...body, legs: [flat([36, FLAT]), onToes([26, 116.2], 45)], arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, 90) };
    },
  },
  {
    id: "spider-curl",
    seconds: 2.8,
    box: [-10, 38, 96, 88],
    still: [0, 0.45],
    rest: [[32.4, 88], [62, 63.4]],
    rig: [[[49, 76], [49, GROUND]]],
    pose: (t) => {
      const body = upper([30, 82], 50, 40);
      const elbow = polar(body.shoulder, L.upper, 4);
      const angle = mix(6, 136, pulse(t, 0.06, 0.4, 0.52, 0.94));
      const hand = polar(elbow, L.fore - 0.1, angle);
      return { ...body, legs: [onToes([6, 116.2], 50)], arms: [{ hand, elbow }], dumbbells: pair(hand, angle + 84) };
    },
  },
  {
    id: "dumbbell-concentration-curl",
    seconds: 2.8,
    box: [-4, 40, 92, 86],
    still: [0, 0.45],
    crate: SEAT,
    pose: (t) => {
      const body = upper([30, 88.5], 40, 48);
      const elbow = polar(body.shoulder, L.upper, 8);
      const angle = mix(4, 148, pulse(t, 0.06, 0.4, 0.52, 0.94));
      const hand = polar(elbow, L.fore - 0.1, angle);
      return { ...body, legs: [{ ankle: [54, FLAT], foot: 90, bend: [1, -1] }], arms: [{ hand, elbow }, { hand: [56, 88], bend: LEFT }], dumbbells: [{ at: hand, angle: angle + 84 }] };
    },
  },
  {
    id: "heel-elevated-dumbbell-front-squat",
    seconds: 3.2,
    box: [-4, 10, 90, 116],
    still: [0, 0.48],
    crate: [32, 114.6, 9],
    pose: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.55, 0.92);
      const leg = onToes([44.5, 116.2], 70);
      const body = upper(squat(down, leg.ankle).hip, mix(1, 21, down), mix(1, 10, down));
      return { ...body, legs: [leg], ...press(body.shoulder, 0) };
    },
  },
  {
    id: "cable-single-arm-neutral-grip-row",
    seconds: 2.6,
    box: [-6, 12, 108, 114],
    still: [0, 0.45],
    towers: [[84, 17]],
    pulleys: [[78, 64]],
    pose: (t) => {
      const pull = pulse(t, 0.06, 0.38, 0.5, 0.92);
      const body = upper([33, 71.5], mix(12, 6, pull), mix(8, 4, pull));
      const hand = plus(body.shoulder, ...mixP([25.5, 8.5], [3, 16], pull));
      return onCable({ ...body, legs: SPLIT, arms: [{ hand, bend: [-1, 0.6] }, handsOnHips(body.hip)] }, [78, 64]);
    },
  },
  {
    id: "cable-standing-single-arm-chest-press",
    seconds: 2.8,
    box: [-26, 12, 112, 114],
    still: [0, 0.45],
    towers: [[-21, 17]],
    pulleys: [[-9, 42]],
    pose: (t) => {
      const body = upper([35, 71], 10, 6);
      const hand = plus(body.shoulder, ...mixP([5, 7], [27.2, 2], pulse(t, 0.06, 0.4, 0.5, 0.92)));
      return onCable({ ...body, legs: SPLIT, arms: [{ hand, bend: [-1, 0.5] }, handsOnHips(body.hip)] }, [-9, 42]);
    },
  },
  {
    id: "cable-seated-rope-face-pull",
    seconds: 2.8,
    box: [-6, 14, 106, 112],
    still: [0, 0.45],
    towers: [[84, 19]],
    pulleys: [[78, 28]],
    pose: (t) => {
      const pull = pulse(t, 0.06, 0.4, 0.52, 0.94);
      const body = upper([28, 112], mix(6, -6, pull), mix(4, -4, pull));
      const hand = plus(body.shoulder, ...mixP([20, -17], [5.5, -9.5], pull));
      return onCable({ ...body, legs: [{ ankle: [60, FLAT], foot: 90, bend: UP }], arms: [{ hand, elbow: plus(body.shoulder, ...mixP([10.5, -8], [-6.5, -2], pull)) }] }, [78, 28]);
    },
  },
];

// ---- Seen from the front, for movements to the side ----

type Side = -1 | 1;
interface FrontLeg {
  ankle: P;
  /** How far the knee goes out to the side when it bends: 0 = only towards the viewer, 1 = fully. */
  out?: number;
  /** Fixed knee, for sitting. */
  knee?: P;
  /** Tip of the foot relative to the ankle. */
  toe?: P;
}
/** All pairs: left in the picture first. */
interface FrontPose {
  hip: P;
  /** Middle between the shoulders. */
  shoulder: P;
  head: P;
  legs: [FrontLeg, FrontLeg];
  arms: [Arm, Arm];
  /** Shoulders pulled up. */
  shrug?: number;
  /** The hips stay level while the upper body tilts. */
  level?: boolean;
  bells?: P[];
  /** Without an angle the dumbbell points at the viewer. */
  dumbbells?: { at: P; angle?: number }[];
  /** Middle of a barbell. */
  bar?: P;
  /** Short bar without plates. */
  rod?: [P, P];
  cables?: P[][];
  /** Moving arms of a machine, behind the body. */
  levers?: P[][];
  bands?: P[][];
  /** Sitting on the floor: the legs are in front of the upper body. */
  legsInFront?: boolean;
  /** Round pads of a machine. */
  pads?: P[];
  /** Arms and weights are behind the head: 0 or 1. */
  behind?: number;
}
interface FrontDrawing extends Omit<Drawing, "pose"> {
  front: (t: number) => FrontPose;
}

/** Middle of the picture, half the width of the hips and of the shoulders. */
const MID = 40;
const HIPS = 4.5;
const SHOULDERS = 8.5;
type Trunk = Pick<FrontPose, "hip" | "shoulder" | "head"> & Pick<FrontPose, "shrug" | "level">;
/** Direction across the body, to the right when it is upright. */
const across = (b: Trunk): P => {
  const long = dist(b.hip, b.shoulder);
  return [(b.hip[1] - b.shoulder[1]) / long, (b.shoulder[0] - b.hip[0]) / long];
};
const hipJoint = (b: Trunk, s: Side): P => { const [x, y] = b.level ? RIGHT : across(b); return plus(b.hip, s * HIPS * x, s * HIPS * y); };
const shoulderJoint = (b: Trunk, s: Side): P => { const [x, y] = across(b); const up = b.shrug ?? 0; return plus(b.shoulder, s * SHOULDERS * x + up * y, s * SHOULDERS * y - up * x); };
/** Body on given hips, `tilt` to the right; `torso` gets shorter when the body leans towards the viewer. */
const trunk = (hip: P, tilt = 0, torso = L.torso, head = tilt * 0.8): Trunk => {
  const shoulder = polar(hip, torso, 180 - tilt);
  return { hip, shoulder, head: polar(shoulder, 13 - (L.torso - torso) * 0.25, 180 - head) };
};
const both = <T>(f: (s: Side) => T): [T, T] => [f(-1), f(1)];
/** Hip height on a straight leg whose ankle is `dx` beside the hip joint. */
const onLeg = (dx: number, ankle = FLAT) => ankle - Math.sqrt(LEG ** 2 - dx ** 2);
/** Arm raised to the side, 0 = hanging, 180 = overhead. */
const sideArm = (b: Trunk, s: Side, angle: number, length = ARM): Arm => ({ hand: polar(shoulderJoint(b, s), length, s * angle), bend: [s, 0.3] });
const inHands = (arms: [Arm, Arm], angle?: number) => arms.map((a) => ({ at: a.hand, angle }));
/** Hands together in front of the chest. */
const handsTogether = (b: Trunk): [Arm, Arm] => both((s) => ({ hand: plus(b.shoulder, s * 1.6, 10), bend: [s, 1], length: 10 }));

/** Step to the side and sit down over that leg, the other one stays straight. */
function sideLunge(k: number, s: Side): Trunk & Pick<FrontPose, "legs"> {
  const x = 31 * k;
  const hip: P = [MID + s * x, onLeg(x - HIPS + 6)];
  const bent: FrontLeg = { ankle: [MID + s * (6 + 36 * k), FLAT - 4 * Math.sin(Math.PI * k)], out: 0.35 };
  const long: FrontLeg = { ankle: [MID - s * 6, FLAT] };
  return { ...trunk(hip, s * 5 * k, mix(L.torso, 23, k)), legs: s === 1 ? [long, bent] : [bent, long] };
}

/** Wide stance, sitting deep over one side: -1 left, 0 middle, 1 right. */
function cossack(k: number): Trunk & Pick<FrontPose, "legs"> {
  const away = Math.abs(k);
  const hip: P = [MID + 19.5 * k, onLeg(27 - HIPS + 19.5 * away)];
  return { ...trunk(hip, 4 * k, mix(L.torso, 22, away)), legs: both((s) => ({ ankle: [MID + s * 27, FLAT], out: 0.5, toe: k * s < 0 ? [s * mix(2.5, 1, away), mix(1.2, -4, away)] : undefined })) };
}

/** Side support on the forearm, head on the right. `up` lifts the hips off the floor. */
function sidePlank(up: number): Trunk & Pick<FrontPose, "legs"> & { support: Arm } {
  const shoulder: P = [74, 93.5];
  const body = { hip: polar(shoulder, L.torso, mix(-62, -76.5, up)), shoulder, head: polar(shoulder, 13, 101) };
  const elbow: P = [shoulderJoint(body, 1)[0], 115.4];
  return { ...body, legs: [{ ankle: [5.5, 109.4], toe: [-1.5, 2.5] }, { ankle: [5, 113.6], toe: [-1.5, 2] }], support: { elbow, hand: plus(elbow, 7.5, 0.8) } };
}

const standing = (x: number): [FrontLeg, FrontLeg] => both((s) => ({ ankle: [MID + s * x, FLAT] }));
/** One arm from the shoulder (0) to overhead (1), elbow beside the body. */
const pressSide = (b: Trunk, s: Side, up: number): Arm => ({ hand: plus(shoulderJoint(b, s), s * (mix(5, 0.5, up) + 4 * Math.sin(Math.PI * up)), mix(-4, -27.4, up)), bend: [s, 1], length: mix(11.5, L.upper, up) });

/** Fold sideways over the hips, right arm straight up, left hand sliding down the leg. */
function windmill(t: number): FrontPose {
  const down = pulse(t, 0.05, 0.44, 0.55, 0.94);
  const body = trunk([MID + 6 * down, mix(onLeg(14 - HIPS), 74, down)], mix(0, -66, down), L.torso, mix(0, -50, down));
  return { ...body, legs: both((s) => ({ ankle: [MID + s * 14, FLAT], out: 0.4 })), arms: [{ hand: polar(shoulderJoint(body, -1), ARM, mix(-9, 0, down)), bend: [-1, 0] }, { hand: polar(shoulderJoint(body, 1), ARM, 179), bend: [1, 0] }] };
}

/** Sitting, seen from the front: the thighs point at the viewer. */
const SEATED_FRONT: [FrontLeg, FrontLeg] = both((s) => ({ ankle: [MID + s * 9, FLAT], knee: [MID + s * 9, 92.5] }));
/** Sitting with the knees together (0) or apart (1), pads outside (1) or inside (-1) of the knees. */
function hipMachine(open: number, side: Side): FrontPose {
  const body = trunk([MID, 88.5]);
  const x = mix(side === 1 ? 5.5 : 10, 20, open);
  return { ...body, legs: both((s) => ({ ankle: [MID + s * (x + 0.5), FLAT - 3], knee: [MID + s * x, 93 - 1.5 * open] })), arms: both((s) => ({ hand: [MID + s * 13, 86], bend: [s, 0] })), pads: both((s) => [MID + s * (x + side * 6.4), 94 - 1.5 * open]) };
}

/** Sitting on the floor, leaning back, both hands from side to side. */
function russianTwist(t: number): FrontPose {
  const turn = Math.sin(2 * Math.PI * t);
  const body = trunk([MID, 111.5], 5 * turn, 25);
  const hand: P = [MID + 17 * turn, 91 + 10 * turn * turn];
  return { ...body, legsInFront: true, legs: both((s) => ({ ankle: [MID + s * 7, FLAT - 1], knee: [MID + s * 6, 98] })), arms: both((s) => ({ hand: plus(hand, s * 1.6), bend: [s, 0.8], length: 13.5 })) };
}

/** Both arms from the pulleys at height `y` to the middle; `hand` and `elbow` at the end, from the shoulder. */
function cableFly(t: number, y: number, open: number, [handX, handY]: P, [elbowX, elbowY]: P): FrontPose {
  const close = pulse(t, 0.06, 0.44, 0.54, 0.94);
  const body = trunk([MID, onLeg(8 - HIPS)]);
  const arms = both((s): Arm => {
    const from = shoulderJoint(body, s);
    return { hand: mixP(polar(from, 26.5, s * open), [MID + s * handX, from[1] + handY], close), elbow: mixP(polar(from, 13.6, s * (open - 8)), plus(from, s * elbowX, elbowY), close) };
  });
  return { ...body, legs: standing(8), arms, cables: [[[-16, y], arms[0].hand], [[96, y], arms[1].hand]] };
}

const frontDrawings: FrontDrawing[] = [
  {
    id: "jumping-jack",
    seconds: 1.1,
    box: [-16, -2, 112, 128],
    still: [0, 0.5],
    steps: 28,
    front: (t) => {
      const open = pulse(t, 0.06, 0.44, 0.56, 0.94);
      const x = mix(5, 18, open);
      const ankle = FLAT - 1.5 - 4 * Math.sin(2 * Math.PI * t) ** 2;
      const body = trunk([MID, onLeg(x - HIPS, ankle) + 0.6]);
      return { ...body, legs: both((s) => ({ ankle: [MID + s * x, ankle] })), arms: both((s) => sideArm(body, s, mix(7, 166, open))) };
    },
  },
  {
    id: "own-star-jump",
    seconds: 2,
    box: [-16, -16, 112, 142],
    still: [0.18, 0.5],
    steps: 40,
    front: (t) => {
      const down = keys(t, [[0, 0], [0.18, 0.75], [0.35, 0], [0.65, 0], [0.76, 0.5], [0.96, 0], [1, 0]]);
      const air = Math.abs(t - 0.5) < 0.16 ? 1 - ((t - 0.5) / 0.16) ** 2 : 0;
      const star = pulse(t, 0.34, 0.47, 0.53, 0.66);
      const body = trunk([MID, mix(69.6, 92, down) - 20 * air], 0, mix(L.torso, 21, down));
      const legs = both((s): FrontLeg => ({ ankle: mixP([MID + s * 7, FLAT - 20 * air], polar(hipJoint(body, s), LEG, s * 30), star), out: 0.45 }));
      return { ...body, legs, arms: both((s) => sideArm(body, s, mix(mix(7, -14, down), 128, star))) };
    },
  },
  {
    id: "dumbbell-lateral-raise",
    seconds: 2.8,
    box: [-6, 12, 92, 114],
    still: [0, 0.48],
    front: (t) => {
      const body = trunk([MID, 69.6]);
      const arms = both((s) => sideArm(body, s, mix(8, 89, pulse(t, 0.06, 0.42, 0.52, 0.94))));
      return { ...body, legs: standing(6), arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "bodyweight-alternating-lateral-lunge",
    seconds: 5.6,
    box: [-22, 12, 124, 114],
    still: [0.24, 0.74],
    steps: 44,
    front: (t) => {
      const u = (t * 2) % 1;
      const body = sideLunge(pulse(u, 0.06, 0.42, 0.54, 0.92), t < 0.5 ? 1 : -1);
      return { ...body, arms: handsTogether(body) };
    },
  },
  {
    id: "dumbbell-lateral-lunge",
    seconds: 3.2,
    box: [14, 12, 92, 114],
    still: [0, 0.48],
    steps: 28,
    front: (t) => {
      const body = sideLunge(pulse(t, 0.06, 0.42, 0.54, 0.92), 1);
      const arms = both((s) => sideArm(body, s, 3));
      return { ...body, arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "cossack-squat",
    seconds: 5.6,
    box: [-18, 18, 116, 108],
    still: [0.26, 0.76],
    steps: 44,
    front: (t) => {
      const body = cossack(pulse(t, 0.03, 0.22, 0.3, 0.48) - pulse(t, 0.53, 0.72, 0.8, 0.98));
      return { ...body, arms: handsTogether(body) };
    },
  },
  {
    id: "dumbbell-sumo-squat",
    seconds: 3.2,
    box: [-6, 14, 92, 112],
    still: [0, 0.48],
    front: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.55, 0.92);
      const body = trunk([MID, mix(onLeg(16 - HIPS), 93, down)], 0, mix(L.torso, 25, down));
      const hand: P = [MID, body.shoulder[1] + 26];
      return { ...body, legs: both((s) => ({ ankle: [MID + s * 16, FLAT], out: 0.8 })), arms: both((s) => ({ hand: plus(hand, s * 1.5), bend: [s, 0] })), dumbbells: [{ at: plus(hand, 0, 5), angle: 0 }] };
    },
  },
  {
    id: "kettlebell-sumo-deadlift",
    seconds: 3.2,
    box: [-6, 14, 92, 112],
    still: [0, 0.5],
    front: (t) => {
      const up = pulse(t, 0.08, 0.44, 0.56, 0.94);
      const body = trunk([MID, mix(92, onLeg(16 - HIPS), up)], 0, mix(14.5, L.torso, up));
      const hand: P = [MID, body.shoulder[1] + 26.6];
      return { ...body, legs: both((s) => ({ ankle: [MID + s * 16, FLAT], out: 0.7 })), arms: both((s) => ({ hand: plus(hand, s * 1.5), bend: [s, 0] })), bells: [plus(hand, 0, 7.5)] };
    },
  },
  {
    id: "skater-bound",
    seconds: 2.4,
    box: [-22, 2, 124, 124],
    still: [0, 0.5],
    steps: 44,
    front: (t) => {
      // One leap to the right, then the same to the left.
      const s: Side = t % 1 < 0.5 ? 1 : -1; // the end is the start again
      const u = (t * 2) % 1;
      const at = (x: number, y: number): P => [MID + s * x, y];
      const x = mix(-19, 19, ease(0.18, 0.76, u));
      const air = u > 0.24 && u < 0.72 ? 1 - ((u - 0.48) / 0.24) ** 2 : 0;
      const down = keys(u, [[0, 1], [0.24, 0], [0.72, 0], [1, 1]]);
      const body = trunk(at(x, FLAT - mix(43.6, 29, down) - 9 * air), s * mix(-9, 9, ease(0.1, 0.9, u)), mix(L.torso, 22, down));
      const push = ease(0.26, 0.92, u);
      const land = ease(0.12, 0.7, u);
      const from: FrontLeg = { ankle: at(mix(-22, 7, push), mix(FLAT, 106, ease(0.24, 0.5, u))), out: 0.3 };
      const to: FrontLeg = { ankle: at(mix(-7, 22, land), mix(106, FLAT, ease(0.5, 0.72, u))), out: 0.3 };
      const arm = s * mix(-34, 34, ease(0.12, 0.8, u));
      return { ...body, legs: s === 1 ? [from, to] : [to, from], arms: both((k) => ({ hand: polar(shoulderJoint(body, k), 23, arm), bend: [k, 0.3] })) };
    },
  },
  {
    id: "dumbbell-side-bend",
    seconds: 4.4,
    box: [-10, 12, 100, 114],
    still: [0.25, 0.75],
    steps: 32,
    front: (t) => {
      const tilt = 20 * Math.sin(2 * Math.PI * t);
      const body = { ...trunk([MID - tilt * 0.08, 69.7], tilt), level: true };
      const arms = both((s): Arm => ({ hand: polar(shoulderJoint(body, s), ARM, s * 6 - tilt * 0.35), bend: [s, 0] }));
      return { ...body, legs: standing(7), arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "dumbbell-shrug",
    seconds: 2.2,
    box: [-4, 12, 88, 114],
    still: [0, 0.48],
    front: (t) => {
      const body = { ...trunk([MID, 69.6]), shrug: 5 * pulse(t, 0.08, 0.4, 0.55, 0.92) };
      const arms = both((s) => sideArm(body, s, 7));
      return { ...body, legs: standing(6), arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "kettlebell-halo",
    seconds: 3.6,
    box: [-4, 4, 88, 122],
    still: [0, 0.5],
    steps: 36,
    front: (t) => {
      const turn = 2 * Math.PI * t;
      const body = trunk([MID, 69.6]);
      const height = Math.cos(turn);
      const hand: P = [MID - 8.6 * Math.sin(turn), 37.5 + 11.5 * height];
      const arms = both((s): Arm => ({ hand: plus(hand, s * 2), elbow: plus(shoulderJoint(body, s), s * mix(6, 4, (1 - height) / 2) - 6.6 * Math.sin(turn), 1 + 10 * height) }));
      return { ...body, legs: standing(6), arms, bells: [plus(hand, 0, -7)], behind: height < -0.35 ? 1 : 0 };
    },
  },
  {
    id: "kettlebell-windmill",
    seconds: 4.4,
    box: [-24, 2, 118, 124],
    still: [0, 0.5],
    steps: 28,
    front: (t) => {
      const pose = windmill(t);
      return { ...pose, bells: [polar(pose.arms[1].hand, 6.4, 62)] };
    },
  },
  {
    id: "elbow-side-plank",
    seconds: 6,
    box: [-8, 70, 108, 56],
    still: [0, 0.5],
    steps: 32,
    front: (t) => {
      const { support, ...body } = sidePlank(pulse(t, 0.06, 0.2, 0.82, 0.96));
      return { ...body, arms: [{ hand: plus(hipJoint(body, -1), 2, -1), bend: UP }, support] };
    },
  },
  {
    id: "side-plank-lateral-raise",
    seconds: 3,
    box: [-8, 46, 108, 80],
    still: [0, 0.48],
    front: (t) => {
      const { support, ...body } = sidePlank(1);
      const hand = polar(shoulderJoint(body, -1), ARM, mix(-82, -178, pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return { ...body, arms: [{ hand, bend: UP }, support], dumbbells: [{ at: hand }] };
    },
  },
  {
    id: "bodyweight-hip-abduction",
    seconds: 2.8,
    box: [-8, 12, 104, 114],
    still: [0, 0.48],
    front: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = trunk([MID - 1.5 * up, 69.6], -3 * up);
      const swing = polar(hipJoint(body, 1), LEG, mix(3, 42, up));
      return { ...body, legs: [{ ankle: [MID - 4, FLAT] }, { ankle: [swing[0], Math.min(FLAT, swing[1])], toe: [mix(2.5, 3.5, up), mix(1.2, 0.5, up)] }], arms: both((s) => ({ hand: plus(hipJoint(body, s), s * 1.5, -5), bend: [s, 0] })) };
    },
  },
  {
    id: "abdominals-stretch-variation-three",
    seconds: 5,
    box: [-10, 6, 100, 120],
    still: [0, 0.5],
    steps: 28,
    front: (t) => {
      const over = pulse(t, 0.06, 0.34, 0.7, 0.95);
      const tilt = mix(0, 26, over);
      const body = { ...trunk([MID - 3 * over, onLeg(12 - HIPS) + 0.9 * over], tilt), level: true };
      return { ...body, legs: both((s) => ({ ankle: [MID + s * 12, FLAT], out: 0.2 })), arms: [{ hand: polar(shoulderJoint(body, -1), mix(ARM, 25.5, over), mix(181, 124, over)), bend: [-1, -1] }, { hand: plus(hipJoint(body, 1), 1.5, -5), bend: [1, 0] }] };
    },
  },
  {
    id: "dumbbell-upright-row",
    seconds: 2.6,
    box: [-4, 12, 88, 114],
    still: [0, 0.48],
    front: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = trunk([MID, 69.6]);
      const arms = both((s): Arm => ({ hand: [MID + s * 10, mix(69, 47, up)], bend: [s, -0.2] }));
      return { ...body, legs: standing(6), arms, dumbbells: inHands(arms, 90) };
    },
  },
  {
    id: "standing-alternating-dumbbell-overhead-press",
    seconds: 4.4,
    box: [-6, -4, 92, 130],
    still: [0.24, 0.74],
    steps: 36,
    front: (t) => {
      const body = trunk([MID, 69.6]);
      const arms = both((s) => pressSide(body, s, s === 1 ? pulse(t, 0.04, 0.2, 0.28, 0.46) : pulse(t, 0.54, 0.7, 0.78, 0.96)));
      return { ...body, legs: standing(6), arms, dumbbells: inHands(arms, 90) };
    },
  },
  {
    id: "single-arm-kettlebell-military-press-to-side",
    seconds: 3,
    box: [-4, -4, 92, 130],
    still: [0, 0.48],
    front: (t) => {
      const body = trunk([MID, 69.6]);
      const arm = pressSide(body, 1, pulse(t, 0.06, 0.42, 0.54, 0.94));
      return { ...body, legs: standing(6), arms: [sideArm(body, -1, 14), arm], bells: [polar(arm.hand, 6.4, 58)] };
    },
  },
  {
    id: "dumbbell-cossack-squat",
    seconds: 5.6,
    box: [-18, 18, 116, 108],
    still: [0.26, 0.76],
    steps: 44,
    front: (t) => {
      const body = cossack(pulse(t, 0.03, 0.22, 0.3, 0.48) - pulse(t, 0.53, 0.72, 0.8, 0.98));
      const arms = both((s): Arm => ({ hand: plus(body.shoulder, s * 5.5, 26.5), bend: [s, 0] }));
      return { ...body, arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "dumbbell-rear-delt-fly",
    seconds: 2.8,
    box: [-6, 40, 92, 86],
    still: [0, 0.48],
    front: (t) => {
      // Bent forward towards the viewer: the back is short, the head is in front of the chest.
      const hip: P = [MID, 73];
      const shoulder: P = [MID, 63];
      const body = { hip, shoulder, head: [MID, 62] as P };
      const arms = both((s) => sideArm(body, s, mix(-4, 84, pulse(t, 0.06, 0.42, 0.52, 0.94))));
      return { ...body, legs: standing(7), arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "kettlebell-suitcase-carry",
    seconds: 1.5,
    box: [-6, 12, 92, 114],
    still: [0.25, 0.75],
    steps: 28,
    front: (t) => {
      const wave = Math.sin(2 * Math.PI * t);
      const body = trunk([MID - 0.8 * wave, 69.8]);
      const arms: [Arm, Arm] = [sideArm(body, -1, 14), sideArm(body, 1, 9)];
      return { ...body, legs: both((s) => ({ ankle: [MID + s * 5.5, FLAT - 7 * Math.max(0, s * wave)] })), arms, bells: [plus(arms[1].hand, 0.5, 7.5)] };
    },
  },
  {
    id: "dumbbell-seated-lateral-raises",
    seconds: 2.8,
    box: [-6, 32, 92, 94],
    still: [0, 0.48],
    crate: [31, 94, 18],
    back: [30, 50, 20, 44],
    front: (t) => {
      const body = trunk([MID, 88.5]);
      const arms = both((s) => sideArm(body, s, mix(12, 89, pulse(t, 0.06, 0.42, 0.52, 0.94))));
      return { ...body, legs: both((s) => ({ ankle: [MID + s * 9, FLAT], knee: [MID + s * 9, 92.5] })), arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "dumbbell-windmill",
    seconds: 4.4,
    box: [-24, 2, 118, 124],
    still: [0, 0.5],
    steps: 28,
    front: (t) => {
      const pose = windmill(t);
      return { ...pose, dumbbells: [{ at: pose.arms[1].hand, angle: 90 }] };
    },
  },
  {
    id: "sumo-deadlift",
    seconds: 3.6,
    box: [-10, 14, 100, 112],
    still: [0, 0.5],
    front: (t) => {
      const up = pulse(t, 0.08, 0.44, 0.56, 0.94);
      const body = trunk([MID, mix(91, onLeg(18 - HIPS), up)], 0, mix(13, L.torso, up));
      const y = body.shoulder[1] + mix(27.4, 26.6, up);
      return { ...body, legs: both((s) => ({ ankle: [MID + s * 18, FLAT], out: 0.75 })), arms: both((s) => ({ hand: [MID + s * 6, y], bend: [s, 0] })), bar: [MID, y] };
    },
  },
  {
    id: "pull-ups",
    seconds: 3.2,
    box: [-8, -16, 96, 142],
    still: [0, 0.48],
    rig: [[[0, GROUND], [0, 8], [80, 8], [80, GROUND]]],
    front: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.5, 0.94);
      const body = trunk([MID, mix(35, 16, up) + L.torso]);
      return { ...body, legs: both((s) => ({ ankle: [MID + s * 4, body.hip[1] + 41], toe: [s, 3] })), arms: both((s) => ({ hand: [MID + s * 15, 8], bend: [s, 1] })) };
    },
  },
  {
    id: "cable-pec-fly",
    seconds: 3,
    box: [-32, 6, 144, 120],
    still: [0, 0.48],
    towers: [[-28, 11], [100, 11]],
    pulleys: [[-16, 24], [96, 24]],
    front: (t) => {
      const close = pulse(t, 0.06, 0.44, 0.54, 0.94);
      const body = trunk([MID, onLeg(8 - HIPS)]);
      const arms = both((s): Arm => ({ hand: mixP(polar(shoulderJoint(body, s), 26.5, s * 96), [MID + s * 1.8, body.shoulder[1] + 11], close), elbow: mixP(polar(shoulderJoint(body, s), 13.6, s * 86), plus(shoulderJoint(body, s), s * 3.5, 10), close) }));
      return { ...body, legs: standing(8), arms, cables: [[[-16, 24], arms[0].hand], [[96, 24], arms[1].hand]] };
    },
  },
  {
    id: "cable-upright-row",
    seconds: 2.8,
    box: [-6, 12, 92, 114],
    still: [0, 0.45],
    pulleys: [[MID, 113.5]],
    front: (t) => {
      const body = trunk([MID, onLeg(9 - HIPS)]);
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const y = body.shoulder[1] + mix(27, 3, up);
      return { ...body, legs: standing(9), arms: both((s) => ({ hand: [MID + s * 5, y], elbow: plus(shoulderJoint(body, s), s * mix(1.9, 9.5, up), mix(13.8, -2.5, up)) })), rod: [[MID - 11, y], [MID + 11, y]], cables: [[[MID, 113.5], [MID, y]]] };
    },
  },
  {
    id: "cable-low-single-arm-lateral-raise",
    seconds: 2.8,
    box: [-24, 12, 110, 114],
    still: [0, 0.48],
    towers: [[-19, 17]],
    pulleys: [[-7, 108]],
    front: (t) => {
      const body = trunk([MID, 69.6]);
      const arm = sideArm(body, 1, mix(-12, 88, pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return { ...body, legs: standing(6), arms: [{ hand: plus(body.hip, -8, -4), bend: LEFT }, arm], cables: [[[-7, 108], arm.hand]] };
    },
  },
  {
    id: "machine-pec-fly",
    seconds: 3,
    box: [-10, 14, 100, 112],
    still: [0, 0.48],
    crate: [28, 94.5, 24],
    back: [34, 52, 12, 43],
    rig: [[[MID, 60], [MID, 22]]],
    front: (t) => {
      const close = pulse(t, 0.06, 0.44, 0.54, 0.94);
      const body = trunk([MID, 88.5]);
      const arms = both((s): Arm => ({ hand: mixP(polar(shoulderJoint(body, s), 26.5, s * 92), [MID + s * 2.6, body.shoulder[1] + 9], close), elbow: mixP(polar(shoulderJoint(body, s), 13.6, s * 84), plus(shoulderJoint(body, s), s * 3.5, 9), close) }));
      return { ...body, legs: SEATED_FRONT, arms, levers: both((s) => { const [x, y] = arms[s === 1 ? 1 : 0].hand; return [[MID, 22], [x, 22], [x, y + 5]] as P[]; }) };
    },
  },
  {
    id: "machine-hip-abduction",
    seconds: 2.8,
    box: [-10, 30, 100, 96],
    still: [0, 0.45],
    crate: [26, 94.5, 28],
    back: [33, 42, 14, 53],
    front: (t) => hipMachine(pulse(t, 0.06, 0.4, 0.52, 0.94), 1),
  },
  {
    id: "machine-hip-adduction",
    seconds: 2.8,
    box: [-10, 30, 100, 96],
    still: [0, 0.45],
    crate: [26, 94.5, 28],
    back: [33, 42, 14, 53],
    front: (t) => hipMachine(1 - pulse(t, 0.06, 0.4, 0.52, 0.94), -1),
  },
  { id: "bodyweight-russian-twist", seconds: 2.8, box: [-6, 62, 92, 64], still: [0.25, 0.75], steps: 28, front: russianTwist },
  {
    id: "dumbbell-russian-twist",
    seconds: 3.2,
    box: [-6, 62, 92, 64],
    still: [0.25, 0.75],
    steps: 28,
    front: (t) => {
      const pose = russianTwist(t);
      return { ...pose, dumbbells: [{ at: mixP(pose.arms[0].hand, pose.arms[1].hand, 0.5), angle: 90 }] };
    },
  },
  {
    id: "own-band-pull-apart",
    seconds: 2.6,
    box: [-6, 12, 92, 114],
    still: [0, 0.45],
    front: (t) => {
      const wide = pulse(t, 0.06, 0.4, 0.52, 0.94);
      const body = trunk([MID, 69.6]);
      const arms = both((s): Arm => {
        const from = shoulderJoint(body, s);
        return { hand: mixP(plus(from, s * -1, 4), polar(from, ARM, s * 88), wide), elbow: mixP(plus(from, s * 1.5, 5), polar(from, L.upper - 0.1, s * 86), wide) };
      });
      return { ...body, legs: standing(6), arms, bands: [[arms[0].hand, arms[1].hand]] };
    },
  },
  {
    id: "band-lateral-raise",
    seconds: 2.8,
    box: [-6, 12, 92, 114],
    still: [0, 0.48],
    front: (t) => {
      const body = trunk([MID, 69.6]);
      const arms = both((s) => sideArm(body, s, mix(9, 88, pulse(t, 0.06, 0.42, 0.52, 0.94))));
      return { ...body, legs: standing(6), arms, bands: [[arms[0].hand, [MID - 7, 117], [MID + 7, 117], arms[1].hand]] };
    },
  },
  {
    id: "band-squat",
    seconds: 3.2,
    box: [-6, 14, 92, 112],
    still: [0, 0.48],
    front: (t) => {
      const down = pulse(t, 0.05, 0.42, 0.55, 0.92);
      const body = trunk([MID, mix(onLeg(10 - HIPS), 94, down)], 0, mix(L.torso, 24, down));
      const knee = (s: Side): P => [MID + s * mix(7.5, 14.5, down), mix(92.5, 95, down)];
      const loop = both((s) => plus(knee(s), s * 3, mix(-3, -1, down)));
      return { ...body, legs: both((s) => ({ ankle: [MID + s * 10, FLAT], knee: knee(s) })), arms: handsTogether(body), bands: [loop] };
    },
  },
  {
    id: "band-external-rotation",
    seconds: 2.6,
    box: [-6, 12, 92, 114],
    still: [0, 0.45],
    front: (t) => {
      const out = pulse(t, 0.06, 0.4, 0.52, 0.94);
      const body = trunk([MID, 69.6]);
      const arms = both((s): Arm => {
        const elbow = plus(shoulderJoint(body, s), s * 1.5, 13.8);
        return { elbow, hand: plus(elbow, s * mix(-3.5, 13, out), mix(1.5, -0.5, out)) };
      });
      return { ...body, legs: standing(6), arms, bands: [[arms[0].hand, arms[1].hand]] };
    },
  },
  {
    id: "single-arm-dumbbell-overhead-press",
    seconds: 2.8,
    box: [-6, -6, 92, 132],
    still: [0, 0.48],
    front: (t) => {
      const body = trunk([MID, 69.6]);
      const arm = pressSide(body, 1, pulse(t, 0.06, 0.42, 0.54, 0.94));
      return { ...body, legs: standing(6), arms: [{ hand: plus(body.hip, -8, -4), bend: LEFT }, arm], dumbbells: [{ at: arm.hand, angle: 90 }] };
    },
  },
  {
    id: "lateral-raise-to-front-raise",
    seconds: 4.4,
    box: [-6, 12, 92, 114],
    still: [0.33, 0.62],
    steps: 36,
    front: (t) => {
      const body = trunk([MID, 69.6]);
      const arms = both((s): Arm => {
        const from = shoulderJoint(body, s);
        const angle = s * mix(8, 88, ease(0.04, 0.28, t));
        const [side, front] = [ease(0.36, 0.56, t), ease(0.66, 0.94, t)];
        // From the side to the front the arms point more and more at the viewer.
        const hand = mixP(mixP(polar(from, ARM, angle), plus(from, -s * 1, 3), side), polar(from, ARM, s * 8), front);
        const elbow = mixP(mixP(polar(from, L.upper - 0.1, angle), plus(from, s * 1, 4), side), polar(from, L.upper - 0.1, s * 8), front);
        return { hand, elbow };
      });
      return { ...body, legs: standing(6), arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "barbell-shrug",
    seconds: 2.2,
    box: [-6, 12, 92, 114],
    still: [0, 0.45],
    front: (t) => {
      const shrug = 4 * pulse(t, 0.06, 0.38, 0.52, 0.9);
      const body = { ...trunk([MID, 69.6]), shrug };
      const y = body.shoulder[1] + 27 - shrug;
      return { ...body, legs: standing(6), arms: both((s) => ({ hand: [MID + s * 11, y], bend: [s, 0] })), bar: [MID, y] };
    },
  },
  {
    id: "barbell-upright-row",
    seconds: 2.8,
    box: [-6, 12, 92, 114],
    still: [0, 0.45],
    front: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = trunk([MID, 69.6]);
      const y = body.shoulder[1] + mix(27, 3, up);
      return { ...body, legs: standing(6), arms: both((s) => ({ hand: [MID + s * 5, y], elbow: plus(shoulderJoint(body, s), s * mix(1.9, 9.5, up), mix(13.8, -2.5, up)) })), bar: [MID, y] };
    },
  },
  {
    id: "cable-low-to-high-fly",
    seconds: 3,
    box: [-32, 6, 144, 120],
    still: [0, 0.48],
    towers: [[-28, 11], [100, 11]],
    pulleys: [[-16, 108], [96, 108]],
    front: (t) => cableFly(t, 108, 34, [1.8, -2], [3.5, 8]),
  },
  {
    id: "cable-high-to-low-fly",
    seconds: 3,
    box: [-32, 6, 144, 120],
    still: [0, 0.48],
    towers: [[-28, 11], [100, 11]],
    pulleys: [[-16, 18], [96, 18]],
    front: (t) => cableFly(t, 18, 104, [1.8, 24], [2, 13]),
  },
  {
    id: "cable-overhead-press",
    seconds: 2.8,
    box: [-32, -4, 144, 130],
    still: [0, 0.48],
    towers: [[-28, 11], [100, 11]],
    pulleys: [[-16, 108], [96, 108]],
    front: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = trunk([MID, onLeg(8 - HIPS)]);
      const arms = both((s) => pressSide(body, s, up));
      return { ...body, legs: standing(8), arms, cables: [[[-16, 108], arms[0].hand], [[96, 108], arms[1].hand]] };
    },
  },
  {
    id: "cable-hip-abduction",
    seconds: 2.8,
    box: [-10, 12, 104, 114],
    still: [0, 0.48],
    towers: [[2, 17]],
    pulleys: [[15, 108]],
    front: (t) => {
      const out = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body: Trunk = { ...trunk([MID - 1.5 * out, 69.6], -3 * out), level: true };
      const ankle = polar(hipJoint(body, 1), 45, mix(-4, 34, out));
      return { ...body, legs: [{ ankle: [36, FLAT] }, { ankle }], arms: [{ hand: [9.5, 56], bend: DOWN }, { hand: plus(body.hip, 8, -4), bend: RIGHT }], cables: [[[15, 108], ankle]] };
    },
  },
  {
    id: "cable-side-bend",
    seconds: 3.2,
    box: [-24, 12, 114, 114],
    still: [0, 0.48],
    towers: [[-19, 17]],
    pulleys: [[-7, 108]],
    front: (t) => {
      const tilt = mix(-18, 16, pulse(t, 0.06, 0.44, 0.54, 0.94));
      const body: Trunk = { ...trunk([MID - tilt * 0.08, 69.7], tilt), level: true };
      const hand = polar(shoulderJoint(body, -1), ARM, -8 - tilt * 0.35);
      return { ...body, legs: standing(7), arms: [{ hand, bend: LEFT }, { hand: plus(body.hip, 8, -4), bend: RIGHT }], cables: [[[-7, 108], hand]] };
    },
  },
  {
    id: "cross-body-hammer-curl",
    seconds: 2.8,
    box: [-4, 12, 88, 114],
    still: [0, 0.48],
    front: (t) => {
      const up = pulse(t, 0.06, 0.42, 0.52, 0.94);
      const body = trunk([MID, 69.6]);
      const from = shoulderJoint(body, 1);
      const arms: [Arm, Arm] = [sideArm(body, -1, 7), { hand: mixP(polar(from, 27.4, 7), [MID - 2.5, from[1] + 5], up), elbow: plus(from, mix(2, -1, up), 13.7) }];
      return { ...body, legs: standing(6), arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "dumbbell-seated-shrug",
    seconds: 2.2,
    box: [-6, 32, 92, 94],
    still: [0, 0.48],
    crate: [31, 94, 18],
    front: (t) => {
      const body = { ...trunk([MID, 88.5]), shrug: 5 * pulse(t, 0.08, 0.4, 0.55, 0.92) };
      const arms = both((s) => sideArm(body, s, 12));
      return { ...body, legs: SEATED_FRONT, arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "dumbbell-seated-full-lateral-raise",
    seconds: 3.4,
    box: [-6, 16, 92, 110],
    still: [0, 0.48],
    crate: [31, 94, 18],
    front: (t) => {
      const body = trunk([MID, 88.5]);
      const arms = both((s) => sideArm(body, s, mix(12, 170, pulse(t, 0.06, 0.44, 0.54, 0.94))));
      return { ...body, legs: SEATED_FRONT, arms, dumbbells: inHands(arms) };
    },
  },
  {
    id: "cable-crossover-rear-delt-fly",
    seconds: 3,
    box: [-32, 6, 144, 120],
    still: [0, 0.48],
    towers: [[-28, 11], [100, 11]],
    pulleys: [[-16, 40], [96, 40]],
    front: (t) => {
      const open = pulse(t, 0.06, 0.44, 0.54, 0.94);
      const body = trunk([MID, onLeg(8 - HIPS)]);
      const arms = both((s): Arm => {
        const from = shoulderJoint(body, s);
        return { hand: mixP([MID - s * 6, from[1] + 1.5 + s], polar(from, 27, s * 86), open), elbow: mixP(plus(from, -s * 4.5, 4.5), polar(from, 13.8, s * 82), open) };
      });
      return { ...body, legs: standing(8), arms, cables: [[[96, 40], arms[0].hand], [[-16, 40], arms[1].hand]] };
    },
  },
  {
    id: "leaning-cable-lateral-raise",
    seconds: 2.8,
    box: [-10, 12, 108, 114],
    still: [0, 0.48],
    towers: [[2, 17]],
    pulleys: [[15, 108]],
    front: (t) => {
      const body = trunk([37, 70.8], 13, L.torso, 8);
      const arm = sideArm(body, 1, mix(-8, 84, pulse(t, 0.06, 0.42, 0.52, 0.94)));
      return { ...body, legs: [{ ankle: [25, FLAT] }, { ankle: [32, FLAT] }], arms: [{ hand: [9.5, 51], bend: DOWN }, arm], cables: [[[15, 108], arm.hand]] };
    },
  },
];

// ---- Relatives: many exercises are a known movement with other equipment, another grip or a small change ----

const side = new Map(drawings.map((d) => [d.id, d]));
const seen = new Map(frontDrawings.map((d) => [d.id, d]));
type Setup = Partial<Omit<Drawing, "id" | "pose">>;
/** New movement seen from the side. */
function make(id: string, seconds: number, box: Drawing["box"], pose: Drawing["pose"], setup: Setup = {}) {
  const d: Drawing = { still: [0, 0.48], ...setup, id, seconds, box, pose };
  side.set(id, d);
  drawings.push(d);
}
/** The movement of `of`, changed by `change`. Unchanged when the difference cannot be seen from the side, for example the grip. */
function like(id: string, of: string, change: (p: Pose, t: number) => Pose = (p) => p, setup: Setup = {}) {
  const base = side.get(of)!;
  const { id: _, pose, ...rest } = base;
  make(id, base.seconds, base.box, (t) => change(pose(t), t), { ...rest, ...setup });
  if (setup.seconds || setup.box) Object.assign(side.get(id)!, { seconds: setup.seconds ?? base.seconds, box: setup.box ?? base.box });
}
function makeFront(id: string, seconds: number, box: Drawing["box"], pose: FrontDrawing["front"], setup: Setup = {}) {
  const d: FrontDrawing = { still: [0, 0.48], ...setup, id, seconds, box, front: pose };
  seen.set(id, d);
  frontDrawings.push(d);
}
function likeFront(id: string, of: string, change: (p: FrontPose, t: number) => FrontPose = (p) => p, setup: Setup = {}) {
  const base = seen.get(of)!;
  const { id: _, front: pose, ...rest } = base;
  makeFront(id, base.seconds, base.box, (t) => change(pose(t), t), { ...rest, ...setup });
  if (setup.seconds || setup.box) Object.assign(seen.get(id)!, { seconds: setup.seconds ?? base.seconds, box: setup.box ?? base.box });
}
/** There and back once per loop. */
const once = (t: number) => pulse(t, 0.06, 0.42, 0.52, 0.94);
const noLoad = ({ dumbbells: _d, bells: _b, bar: _r, ...pose }: Pose): Pose => pose;
const asBar = (p: Pose): Pose => withBar(noLoad(p));
const asDumbbells = (p: Pose, angle = 90): Pose => ({ ...noLoad(p), dumbbells: pair(p.arms[0].hand, angle) });
const asBells = (p: Pose, drop = 7.5): Pose => ({ ...noLoad(p), bells: [plus(p.arms[0].hand, 0, drop), plus(p.arms[0].hand, 4, drop)] });
/** Only the near arm works, the far one rests at the hip or where told. */
const oneArm = (p: Pose, far: Arm = handsOnHips(p.hip)): Pose => ({ ...p, arms: [p.arms[0], far], ...(p.dumbbells ? { dumbbells: [p.dumbbells[0]!] } : {}), ...(p.bells ? { bells: [p.bells[0]!] } : {}) });
/** The whole pose with everything in the hands higher up. */
const raise = (p: Pose, by: number): Pose => ({ ...higher(p, by), ...(p.bar ? { bar: plus(p.bar, 0, -by) } : {}), ...(p.dumbbells ? { dumbbells: p.dumbbells.map((d) => ({ ...d, at: plus(d.at, 0, -by) })) } : {}), ...(p.bells ? { bells: p.bells.map((b) => plus(b, 0, -by)) } : {}) });
const barOnBack = (p: Pose): Pose => ({ ...noLoad(p), ...onBack(p.shoulder, leanOf(p.hip, p.shoulder)) });
const barInFront = (p: Pose): Pose => withBar({ ...noLoad(p), arms: [{ hand: plus(p.shoulder, 7, -5), elbow: polar(p.shoulder, L.upper, 80) }] });
/** Hand on the thigh, for support while bent over. */
const onThigh = (p: Pose): Arm => ({ hand: plus(p.hip, 14, 13), bend: LEFT });

// Barbell
likeFront("barbell-behind-the-back-30-degree-shrug", "barbell-shrug", (p) => ({ ...p, behind: 1 }));
for (const id of ["barbell-bent-over-row", "underhand-barbell-row"]) like(id, "barbell-bent-over-row-overhand");
for (const id of ["close-grip-barbell-curl", "reverse-grip-barbell-curl", "wide-grip-barbell-curl"]) like(id, "barbell-curl");
for (const id of ["reverse-grip-barbell-bench-press", "wide-grip-barbell-bench-press"]) like(id, "barbell-bench-press");
like("ez-bar-skullcrusher", "barbell-skullcrusher");
likeFront("ez-bar-upright-row", "barbell-upright-row");
like("ez-bar-preacher-curl", "dumbbell-preacher-curl", asBar);
like("ez-bar-reverse-preacher-curl", "dumbbell-preacher-curl", asBar);
like("lying-cambered-barbell-row", "seal-row");
like("snatch-grip-deadlift", "barbell-deadlift");
like("barbell-forward-lunges", "dumbbell-alternating-forward-lunge", barOnBack);
like("barbell-lunge", "forward-lunge", barOnBack);
like("barbell-step-up-knee-drive", "step-up", barOnBack);
like("barbell-front-rack-step-up-knee-drive", "step-up", barInFront);
like("barbell-box-squats", "bodyweight-box-squat", barOnBack);
like("barbell-banded-back-squat", "barbell-squat", (p) => ({ ...p, band: [[p.bar![0] + 2, GROUND], p.bar!] }));
like("barbell-stiff-leg-deadlifts", "dumbbell-stiff-leg-deadlift", asBar);
like("deficit-barbell-romanian-deadlift", "deficit-dumbbell-romanian-deadlift", asBar);
like("single-leg-barbell-squat", "barbell-bulgarian-split-squat", (p) => ({ ...p, legs: [p.legs[0], { ...p.legs[1]!, ankle: [-7, 104.6] }] }), { crate: [-22, 108, 20] });
like("barbell-rear-delt-row", "barbell-bent-over-row-overhand", (p, t) => withBar({ ...p, arms: [{ hand: mixP(polar(p.shoulder, ARM, -2), plus(p.shoulder, -3, 13), pulse(t, 0.06, 0.38, 0.5, 0.92)), bend: LEFT, length: mix(L.upper, 9.5, pulse(t, 0.06, 0.38, 0.5, 0.92)) }] }));
like("straight-bar-bench-mid-row", "barbell-bent-over-row-overhand", (p) => raise(p, 20), { crate: [16, 98, 44], box: [-10, 14, 98, 112] });
make("yates-row", 2.4, [-8, 18, 96, 108], (t) => {
  const body = hinge(1, 36, 12, 42);
  return withBar({ ...body, legs: [flat([36, FLAT])], arms: [{ hand: mixP(polar(body.shoulder, ARM, 2), plus(body.hip, 13, -4), pulse(t, 0.06, 0.38, 0.5, 0.92)), bend: LEFT }] });
});
make("barbell-drag-curl", 2.6, [-8, 12, 92, 114], (t) => {
  const body = upper(STAND, 0, 2);
  return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: plus(body.shoulder, 6.5, mix(26.6, 9, pulse(t, 0.06, 0.4, 0.5, 0.92))), bend: LEFT }] });
});
make("barbell-hack-squat", 3.4, [-10, 12, 94, 114], (t) => {
  const down = 0.6 * once(t);
  const body = upper(squat(down).hip, mix(1, 24, down / 0.6), mix(1, 12, down / 0.6));
  return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: polar(body.shoulder, ARM, mix(-22, -38, down / 0.6)), bend: LEFT }] });
});
/** Lying back on a steep bench. */
const STEEP: Setup = { rest: [[17.4, 65], [35.7, 96.6], [38.5, 98.8], [52, 98.8]], rig: [[[24, 77], [24, GROUND]], [[46, 99], [46, GROUND]]] };
const steep = (): Omit<Pose, "arms"> => {
  const hip: P = [42, 90];
  const shoulder = polar(hip, L.torso, 210);
  return { hip, shoulder, head: polar(shoulder, 13, 206), legs: [{ ankle: [66, FLAT], foot: 90, bend: [1, -1] }] };
};
make("barbell-high-incline-bench-press", 3, [-2, 14, 88, 112], (t) => {
  const body = steep();
  return withBar({ ...body, arms: [{ hand: plus(body.shoulder, ...mixP([8, -4], [1, -27.4], once(t))), bend: [1, 0.6] }] });
}, STEEP);
like("dumbbell-neutral-high-incline-bench-press", "barbell-high-incline-bench-press", asDumbbells);
make("behind-the-neck-press", 2.8, [-6, -6, 92, 132], (t) => {
  const up = once(t);
  const body = upper(STAND, 0, mix(9, 1, up));
  return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: plus(body.shoulder, ...mixP([-5, -3.5], [-0.5, -27.4], up)), bend: [0.4, 1], length: mix(10, L.upper, up) }] });
});
make("bradford-press", 4, [-6, 2, 92, 124], (t) => {
  const body = upper(STAND, 0, 3);
  const over = 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
  const hand = plus(body.shoulder, mix(8, -6, over), -4 - 18.5 * Math.sin(Math.PI * over));
  return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: [0.5, 1], length: 12.2 }] });
}, { still: [0, 0.5], steps: 32 });
make("jm-press", 2.8, [-4, 42, 104, 84], (t) => {
  const body = onBench();
  const down = once(t);
  return withBar({ ...body, arms: [{ hand: plus(body.shoulder, ...mixP([1, -27.4], [-1, -13], down)), bend: RIGHT }] });
}, { crate: BENCH });
const landmineRow = (id: string, legs?: Pose["legs"]) => like(id, "landmine-t-bar-rows", (p) => oneArm({ ...p, legs: legs ?? p.legs }, onThigh(p)));
landmineRow("barbell-landmine-row");
landmineRow("single-arm-landmine-row");
landmineRow("meadows-row", [onToes([12, 116.2], 50), flat([36, FLAT])]);
like("single-arm-landmine-press", "landmine-press", (p) => oneArm(p));
make("trap-bar-deadlift", 3.4, [-8, 12, 98, 114], (t) => {
  const u = once(t);
  const lean = mix(50, 0, ease(0.1, 1, u));
  const body = upper(mixP([20, 93], STAND, u), lean, lean * 0.6);
  return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: hangingBar(body.shoulder, 38), bend: LEFT }] });
});
make("trap-bar-carry", 1.6, [-6, 12, 92, 114], (t) => {
  const body = carry(t);
  return withBar({ ...body, arms: [{ hand: polar(body.shoulder, ARM, 0), bend: LEFT }] });
}, { still: [0, 0.25] });
likeFront("trap-bar-shrug", "barbell-shrug");
like("zercher-squat", "front-squat", (p) => {
  const elbow = plus(p.shoulder, 6.5, 12.3);
  return withBar({ ...noLoad(p), arms: [{ hand: plus(p.shoulder, 10.5, -1), elbow }] }, plus(elbow, 3, -2));
});
make("barbell-rack-pull", 3, [-8, 12, 98, 114], (t) => {
  const body = liftOff(mix(0.52, 1, once(t)));
  return withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: hangingBar(body.shoulder, 43), bend: LEFT }] });
}, { rig: [[[60, GROUND], [60, 50]], [[43, 88], [60, 88]]] });
make("deficit-deadlift", 3.6, [-8, 6, 98, 120], (t) => {
  const u = once(t);
  const lean = mix(76, 0, ease(0.2, 1, u));
  const body = upper(mixP([18.6, 90.4], STAND, ease(0, 0.95, u)), lean, lean * 0.75);
  return raise(withBar({ ...body, legs: [flat([38, FLAT])], arms: [{ hand: hangingBar(body.shoulder, 43), bend: LEFT }] }), 6);
}, { crate: [26, 112, 20], steps: 28 });

/** Olympic lifts: from the floor or the hang, caught at `depth`, ending overhead or on the shoulders. */
function olympic(id: string, { floor: fromFloor, depth, over, press: thenPress }: { floor?: boolean; depth: number; over: boolean; press?: boolean }) {
  make(id, thenPress ? 5.4 : 4, [-10, over || thenPress ? -6 : 8, 102, over || thenPress ? 132 : 118], (t0) => {
    // With a press at the end the lift takes only the first part of the loop.
    const t = thenPress ? keys(t0, [[0, 0], [0.45, 0.6], [0.7, 0.6], [1, 1]]) : t0;
    const low: P = fromFloor ? FLOOR_HIP : [20, 77];
    const lowLean = fromFloor ? FLOOR_LEAN : 66;
    const deep = squat(depth).hip;
    const hip = keysP(t, [[0, low], [0.05, low], [0.18, STAND], [0.28, deep], [0.34, deep], [0.48, STAND], [0.7, STAND], [0.93, low], [1, low]]);
    const tilt = (over ? 28 : 24) * depth;
    const lean = keys(t, [[0, lowLean], [0.05, lowLean], [0.18, -2], [0.28, tilt], [0.34, tilt], [0.48, 1], [0.7, 1], [0.93, lowLean], [1, lowLean]]);
    const body = upper(hip, lean, lean * 0.6);
    const hang = hangingBar(body.shoulder, 43.5);
    const up = ease(0.14, 0.28, t) - ease(0.58 + (thenPress ? 0.06 : 0), 0.76, t);
    const legs: [Leg] = [flat([38, FLAT])];
    if (over) {
      const [dx, dy] = keysP(up, [[0, [hang[0] - body.shoulder[0], hang[1] - body.shoulder[1]]], [0.4, [10, 6]], [0.7, [11, -12]], [1, [1, -27.4]]]);
      return withBar({ ...body, legs, arms: [{ hand: plus(body.shoulder, dx, dy), bend: [1, 0.35] }] });
    }
    const high = thenPress ? pulse(t0, 0.45, 0.55, 0.6, 0.7) : 0;
    const hand = plus(mixP(hang, press(body.shoulder, high).arms[0].hand, up), 4 * Math.sin(Math.PI * up));
    return withBar({ ...body, legs, arms: [{ hand, bend: [1, 0.35], length: mix(L.upper, 10.5, up * (1 - high)) }] });
  }, { still: [0, thenPress ? 0.58 : 0.31], steps: thenPress ? 72 : 56 });
}
olympic("barbell-clean-and-press", { floor: true, depth: 0.25, over: false, press: true });
olympic("hang-clean", { depth: 0.92, over: false });
olympic("hang-power-clean", { depth: 0.3, over: false });
olympic("hang-snatch", { depth: 0.92, over: true });
olympic("barbell-muscle-snatch", { depth: 0, over: true });
/** Pull from the floor up to the toes, `top` = how high the hands go in the end. */
const pullUp = (id: string, top: number) =>
  make(id, 3.4, [-10, 6, 102, 120], (t) => {
    const u = ease(0.05, 0.3, t) - ease(0.55, 0.95, t);
    const toes = pulse(t, 0.26, 0.36, 0.42, 0.55);
    const foot = onToes([44, 116.2], mix(90, 48, toes));
    const lean = mix(FLOOR_LEAN, 0, ease(0.2, 1, u)) - 4 * toes;
    const body = upper(mixP(FLOOR_HIP, plus(foot.ankle, 0, -45.6), ease(0, 0.95, u)), lean, lean * 0.75);
    const hand = mixP(hangingBar(body.shoulder, 43.5), plus(body.shoulder, 7.5, top), pulse(t, 0.24, 0.38, 0.41, 0.56));
    return withBar({ ...body, legs: [foot], arms: [{ hand, bend: [-0.6, -1] }] });
  }, { still: [0, 0.39], steps: 40 });
pullUp("snatch-pull", 22);
pullUp("snatch-grip-high-pull", 5);
make("press-sit-up", 3, [-16, 38, 108, 88], (t) => {
  const up = once(t);
  const body = upper([50, 112], mix(-90, -8, up), mix(-91, 0, up));
  return withBar({ ...body, legs: [{ ankle: [78, FLAT], foot: 90, bend: UP }], arms: [{ hand: plus(body.shoulder, ...mixP([11, -11], [2, -27.3], up)), bend: RIGHT }] });
}, { steps: 28 });
make("inverted-row", 2.8, [-6, 50, 128, 76], (t) => {
  const up = once(t);
  const heel: P = [104, 112.6];
  const shoulder: P = [heel[0] - Math.sqrt(73.5 ** 2 - (heel[1] - mix(98.5, 82, up)) ** 2), mix(98.5, 82, up)];
  const hip = mixP(shoulder, heel, L.torso / 73.5);
  return { hip, shoulder, head: plus(shoulder, -12.7, -2.5), legs: [straightLeg(hip, heel, 165)], arms: [{ hand: [35, 71], bend: [1, 0.2] }] };
}, { rig: [[[27, GROUND], [27, 60]], [[27, 71], [35, 71]]], grip: [35, 71] });
make("foot-assisted-pull-up", 3, [-8, 26, 92, 100], (t) => {
  const shoulder = mixP([30, 76], [32, 56], once(t));
  const hip = polar(shoulder, L.torso, -6);
  return { hip, shoulder, head: polar(shoulder, 13, 184), legs: [{ ankle: [50, FLAT], foot: 90 }], arms: [{ hand: [38, 50], bend: [0.6, 1] }] };
}, { rig: [[[64, GROUND], [64, 40]], [[38, 50], [64, 50]]], grip: [38, 50] });
/** Sitting, forearms on the thighs, only the wrists move: `from` and `to` = direction of the weight seen from the wrist. */
const wrists = (id: string, load: "bar" | "dumbbells" | "one", from: number, to: number, seconds = 2.2) =>
  make(id, seconds, [-4, 40, 92, 86], (t) => {
    const body = upper([30, 88.5], 34, 38);
    const hand: P = [58, 84.5];
    const angle = mix(from, to, once(t));
    const at = polar(hand, 4.2, angle);
    const pose: Pose = { ...body, legs: [{ ankle: [54, FLAT], foot: 90, bend: [1, -1] }], arms: [{ hand: polar(hand, 2, angle), elbow: [44.5, 82.5] }] };
    if (load === "bar") return withBar(pose, at);
    if (load === "dumbbells") return { ...pose, dumbbells: pair(at, angle + 90) };
    return { ...pose, arms: [pose.arms[0], { hand: plus(at, 3, -2), bend: [0, 1] }], dumbbells: [{ at, angle: angle + 90 }] };
  }, { crate: SEAT });
wrists("barbell-wrist-curl", "bar", 40, 150);
wrists("dumbbell-wrist-curl", "dumbbells", 40, 150);
wrists("dumbbell-wrist-extension", "dumbbells", 40, 145);
wrists("loaded-wrist-extensor-eccentric", "one", 145, 40, 5);
wrists("loaded-wrist-flexor-eccentric", "one", 150, 40, 5);

// Dumbbells
for (const [id, of] of [
  ["neutral-grip-dumbbell-bench-press", "dumbbell-bench-press"],
  ["dumbbell-hammer-preacher-curl", "dumbbell-preacher-curl"],
  ["dumbbell-incline-hammer-curl", "dumbbell-incline-curl"],
  ["dumbbell-standing-single-arm-hammer-curl", "dumbbell-standing-single-arm-curl"],
  ["standing-neutral-grip-dumbbell-overhead-press", "standing-dumbbell-overhead-press"],
  ["zottman-curl", "dumbbell-curl"],
] as const) like(id, of);
like("dumbbell-front-squat-tempo", "dumbbell-front-squat", (p) => p, { seconds: 5.5 });
like("hip-hinge-speed-romanian-deadlift", "barbell-romanian-deadlift", (p) => asDumbbells(p), { seconds: 2 });
likeFront("dumbbell-single-arm-neutral-overhead-press", "single-arm-dumbbell-overhead-press");
like("dumbbell-single-arm-chest-press", "single-arm-dumbbell-bench-press", (p) => ({ ...p, arms: [p.arms[0], { hand: [56, 92], bend: UP }] }));
like("dumbbell-cross-body-romanian-deadlift", "dumbbell-stiff-leg-deadlift", (p) => oneArm(p));
like("dumbbell-superman", "supermans", (p) => asDumbbells(p));
like("dumbbell-back-extension", "machine-45-degree-back-extension", (p) => ({ ...p, dumbbells: pair(p.arms[0].hand, leanOf(p.hip, p.shoulder) * -1) }));
like("back-extension", "machine-45-degree-back-extension", (p, t) => ({ ...p, arch: 5 * pulse(t, 0.06, 0.44, 0.52, 0.94) }));
like("single-leg-back-extension", "machine-45-degree-back-extension", (p) => ({ ...p, legs: [p.legs[0], { ...straightLeg(p.hip, polar(p.hip, 45.4, -66), 20) }] }));
like("dumbbell-decline-bench-press", "decline-barbell-bench-press", (p) => asDumbbells(p));
make("dumbbell-decline-skullcrusher", 2.8, [-10, 46, 112, 80], (t) => {
  const body = declined();
  const elbow = polar(body.shoulder, L.upper, 184);
  const angle = mix(180, 278, once(t));
  const hand = polar(elbow, L.fore, angle);
  return { ...body, arms: [{ hand, elbow }], dumbbells: pair(hand, angle + 90) };
}, DECLINE);
like("dumbbell-decline-crunch-behind-head", "decline-sit-up", (p, t) => {
  const lean = mix(-110, -90, once(t));
  const body = crunch(p.hip, lean);
  return { ...p, ...body, arch: 3 * once(t), dumbbells: [{ at: polar(body.head, 6.5, 180 - lean), angle: -lean + 90 }] };
});
like("decline-crunch", "decline-sit-up", (p, t) => ({ ...p, ...crunch(p.hip, mix(-110, -90, once(t))), arch: 3 * once(t) }));
like("dumbbell-incline-row", "chest-supported-dumbbell-row");
like("dumbbell-laying-reverse-fly", "chest-supported-dumbbell-row", (p, t) => {
  const up = pulse(t, 0.06, 0.38, 0.5, 0.92);
  const hand = mixP(polar(p.shoulder, ARM, 2), plus(p.shoulder, 0, 11), up);
  return asDumbbells({ ...p, arms: [{ hand, bend: LEFT, length: mix(L.upper, 9, up) }] });
});
like("anti-gravity-press", "spider-curl", (p, t) => {
  const hand = polar(plus(p.shoulder, 2, 5), mix(6, 24, once(t)), 122);
  return asDumbbells({ ...p, arms: [{ hand, bend: [0, 1] }] });
});
like("dumbbell-incline-front-raise", "dumbbell-incline-curl", (p, t) => asDumbbells({ ...p, arms: [{ hand: polar(p.shoulder, 27.2, mix(2, 128, once(t))), bend: DOWN }] }));
like("dumbbell-single-arm-incline-bench-preacher-curl", "dumbbell-preacher-curl", (p, t) => {
  const body = upper([33, 71.2], 16, 14);
  const elbow = polar(body.shoulder, L.upper, 46);
  const angle = mix(62, 158, pulse(t, 0.06, 0.4, 0.5, 0.92));
  const hand = polar(elbow, L.fore - 0.1, angle);
  return { ...body, legs: SPLIT, arms: [{ hand, elbow }, handsOnHips(body.hip)], dumbbells: [{ at: hand, angle: angle + 84 }] };
}, { crate: undefined, box: [-4, 14, 96, 112], rest: [[46, 53], [71, 84], [74, 86], [85, 86]], rig: [[[65, 78], [65, GROUND]], [[81, 86], [81, GROUND]]] });
like("tate-press", "dumbbell-bench-press", (p, t) => {
  const elbow = plus(p.shoulder, 2, -13.6);
  const hand = plus(elbow, ...mixP([-0.5, -13.8], [6.5, 4], once(t)));
  return { ...p, arms: [{ hand, elbow }], dumbbells: pair(hand, 90) };
});
like("single-arm-tricep-extension", "dumbbell-seated-overhead-tricep-extension", (p) => oneArm(p));
make("dumbbell-single-arm-row", 2.6, [-10, 40, 112, 86], (t) => {
  const body = upper([24, 74], 70, 58);
  const hand = mixP(polar(body.shoulder, ARM, -2), plus(body.hip, 14, 1), pulse(t, 0.06, 0.38, 0.5, 0.92));
  return { ...body, legs: [onToes([14, 116.2], 60), flat([40, FLAT])], arms: [{ hand, bend: LEFT }, { hand: [60, 88.5], bend: LEFT }], dumbbells: [{ at: hand, angle: 90 }] };
}, { crate: [54, 90, 42] });
like("kettlebell-row-single", "dumbbell-single-arm-row", (p) => ({ ...noLoad(p), bells: [plus(p.arms[0].hand, 0, 7.5)] }));
like("kettlebell-single-arm-row", "kettlebell-row", (p) => oneArm({ ...p, legs: [onToes([10, 116.2], 60), flat([36, FLAT])] }, { hand: plus(p.hip, 16, 13), bend: LEFT }));
likeFront("dumbbell-single-arm-upright-row", "dumbbell-upright-row", (p) => ({ ...p, arms: [{ hand: plus(p.hip, -8, -4), bend: LEFT }, p.arms[1]], dumbbells: [p.dumbbells![1]!] }));
likeFront("prone-lateral-raises", "dumbbell-rear-delt-fly", (p) => ({ ...p, legs: standing(11) }), { back: [32, 66, 16, 50] });
likeFront("dumbbell-lying-single-arm-rear-lateral-raise", "prone-lateral-raises", (p) => ({ ...p, arms: [sideArm(p, -1, -4), p.arms[1]], dumbbells: [p.dumbbells![1]!] }));
likeFront("dumbbell-seated-rear-delt-fly", "dumbbell-rear-delt-fly", (p) => {
  const body = { hip: [MID, 89] as P, shoulder: [MID, 78] as P, head: [MID, 76] as P };
  const arms = p.arms.map((a) => ({ ...a, hand: plus(a.hand, 0, 15) })) as FrontPose["arms"];
  return { ...body, legs: SEATED_FRONT, arms, dumbbells: inHands(arms) };
}, { crate: [31, 94, 18], box: [-6, 54, 92, 72] });
likeFront("dumbbell-halo", "kettlebell-halo", ({ bells: _, ...p }) => ({ ...p, dumbbells: [{ at: mixP(p.arms[0].hand, p.arms[1].hand, 0.5), angle: 0 }] }));
likeFront("leaning-single-arm-dumbbell-lateral-raise", "leaning-cable-lateral-raise", ({ cables: _, ...p }) => ({ ...p, dumbbells: [{ at: p.arms[1].hand }] }), { towers: undefined, pulleys: undefined, rig: [[[9.5, GROUND], [9.5, 16]]] });
make("overhead-hold-with-load", 4, [-6, -6, 92, 132], (t) => {
  const body = upper(plus(STAND, 0, 0.4 * Math.sin(2 * Math.PI * t)), 0.6 * Math.sin(2 * Math.PI * t), 0);
  return { ...body, legs: [flat([38, FLAT])], ...press(body.shoulder, 1) };
}, { still: [0, 0.5] });
make("single-leg-standing-calf-raise", 2.4, [-10, 6, 94, 120], (t) => {
  const leg = onToes([44, 116.2], mix(90, 42, once(t)));
  const body = upper(plus(leg.ankle, 0, -45.6), 1, 1);
  const knee = polar(body.hip, L.thigh, 10);
  return hanging({ ...body, legs: [leg, { ankle: polar(knee, L.shin, -62), foot: 10, knee }] });
});
make("front-raise-and-pullover", 3.6, [-18, 66, 122, 60], (t) => {
  const shoulder: P = [30, 111.5];
  const angle = mix(98, 262, once(t));
  const hand = polar(shoulder, 27, angle);
  return { shoulder, hip: [58, 111.5], head: [16.5, 111.5], legs: [{ ankle: [86, FLAT], foot: 90, bend: UP }], arms: [{ hand, bend: LEFT }], dumbbells: pair(hand, angle + 90) };
});
make("hamstring-curl", 3, [-2, 70, 120, 56], (t) => {
  const knee: P = [79, 114];
  const shin = mix(92, 172, once(t));
  const ankle = polar(knee, L.shin, shin);
  return { hip: [56, 112], shoulder: polar([56, 112], L.torso, -98), head: [16, 102], legs: [{ ankle, foot: mix(86, 130, once(t)), knee }], arms: [{ hand: [16, 115.4], elbow: [29, 115.4] }], dumbbells: [{ at: polar(ankle, 4, shin), angle: shin }] };
});
make("dumbbell-tibialis-raise", 2.4, [-4, 32, 92, 94], (t) => {
  const foot = mix(62, 112, once(t));
  const body = upper([30, 84.5], -4, 0);
  const ankle: P = [56, 107];
  return { ...body, legs: [{ ankle, foot, bend: [1, -1] }], arms: [{ hand: [42, 78], bend: LEFT }], dumbbells: [{ at: polar(plus(ankle, 0, 1.2), 7.5, foot), angle: foot + 90 }] };
}, { crate: [14, 90.5, 26] });
like("dumbbell-step-up-high", "step-up", (p) => hanging(p));
like("dumbbell-close-grip-push-up", "push-up", (p, t) => {
  const { shoulder, hip } = plank(TOES, LEG + L.torso, mix(79.5, 97, pulse(t, 0.05, 0.45, 0.52, 0.9)));
  return { hip, shoulder, head: plus(shoulder, 12, -5), legs: [straightLeg(hip, TOES, 28)], arms: [{ hand: [66.5, 106], bend: LEFT }], dumbbells: [{ at: [66.5, 110], angle: 0 }] };
}, { box: [-16, 58, 116, 68] });
make("dumbbell-single-arm-clean-and-press", 3.6, [-10, -6, 100, 132], (t) => {
  const h = 1 - ease(0.04, 0.24, t) + ease(0.8, 0.98, t);
  const body = hinge(h, 36, 17, 62);
  const racked = pulse(t, 0.14, 0.32, 0.72, 0.86);
  const up = pulse(t, 0.38, 0.52, 0.58, 0.7);
  const hand = plus(mixP(polar(body.shoulder, ARM, mix(2, -12, h)), press(body.shoulder, up).arms[0].hand, racked), 5 * Math.sin(Math.PI * racked));
  return { ...body, legs: [flat([36, FLAT])], arms: [{ hand, bend: [1, 0.35], length: mix(L.upper, 10.5, racked * (1 - up)) }, { hand: polar(body.shoulder, 26, mix(4, 14, h)), bend: LEFT }], dumbbells: [{ at: hand, angle: 90 }] };
}, { still: [0, 0.55], steps: 40 });
like("double-kettlebell-clean-and-press", "dumbbell-single-arm-clean-and-press", (p, t) => {
  const { arms: [arm] } = p;
  const drop = polar(arm.hand, 7, mix(mix(0, 50, pulse(t, 0.14, 0.32, 0.72, 0.86)), -50, pulse(t, 0.38, 0.52, 0.58, 0.7)));
  return { ...noLoad(p), arms: [arm], bells: [drop, plus(drop, 3, -1)] };
});
makeFront("controlled-forearm-pronation-supination", 3, [-4, 12, 88, 114], (t) => {
  const body = trunk([MID, 69.6]);
  const from = shoulderJoint(body, 1);
  const hand = plus(from, 3, 10);
  return { ...body, legs: standing(6), arms: [sideArm(body, -1, -7), { hand, elbow: plus(from, 2, 13.7) }], dumbbells: [{ at: hand, angle: mix(90, -90, once(t)) }] };
});
makeFront("cuban-press", 4.4, [-6, -4, 92, 130], (t) => {
  const body = trunk([MID, 69.6]);
  const row = pulse(t, 0.03, 0.2, 0.82, 0.97);
  const turn = pulse(t, 0.22, 0.36, 0.66, 0.8);
  const up = pulse(t, 0.38, 0.48, 0.54, 0.64);
  const arms = both((s): Arm => {
    const from = shoulderJoint(body, s);
    const rowed = plus(from, s * mix(2, 13.5, row), mix(13.6, 0, row));
    return { elbow: mixP(rowed, plus(from, s * 4, -13.2), up), hand: mixP(polar(rowed, 13.9, s * mix(2, 180, turn)), plus(from, s * 1, -27), up) };
  });
  return { ...body, legs: standing(6), arms, dumbbells: inHands(arms, 90) };
}, { still: [0.2, 0.5], steps: 40 });
/** Lying on the back, seen from behind the head: the arms open and close like a gate. */
const fly = (id: string, chest: number, hips: number, setup: Setup = {}) =>
  makeFront(id, 3.2, [-6, chest - 40, 92, 126 - chest + 40], (t) => {
    const body: Trunk = { hip: [MID, hips], shoulder: [MID, chest], head: [MID, chest + 1] };
    const open = once(t);
    const arms = both((s): Arm => {
      const from = shoulderJoint(body, s);
      return { hand: polar(from, mix(27.2, 26.4, open), s * mix(176, 92, open)), elbow: polar(from, 13.8, s * mix(166, 82, open)) };
    });
    return { ...body, legs: both((s) => ({ ankle: [MID + s * 12, FLAT], knee: [MID + s * 11, 96] })), arms, dumbbells: inHands(arms) };
  }, { crate: [31, 94, 18], ...setup });
fly("dumbbell-chest-fly", 86, 88);
fly("dumbbell-incline-chest-fly", 74, 88, { back: [31, 72, 18, 24] });
fly("incline-dumbbell-fly-with-twist", 74, 88, { back: [31, 72, 18, 24] });
fly("dumbbell-decline-chest-fly", 93, 95, { crate: [31, 101, 18] });
/** Lying on the right side, seen from the front, the upper arm lifts. */
const sideLying = (id: string, tilt: number, hip: P, legs: FrontPose["legs"], setup: Setup, box: Drawing["box"]) =>
  makeFront(id, 3, box, (t) => {
    const body = trunk(hip, tilt);
    const hand = polar(shoulderJoint(body, -1), ARM, mix(-tilt + 2, -178, once(t)) );
    const low = shoulderJoint(body, 1);
    return { ...body, legs, arms: [{ hand, bend: UP }, { hand: plus(body.head, 2, 4), elbow: plus(low, 10, -0.6) }], dumbbells: [{ at: hand }] };
  }, setup);
sideLying("lying-single-arm-lateral-raise", 89, [50, 106.3], [{ ankle: [5, 105], toe: [-1.5, 2.5] }, { ankle: [5, 113.6], toe: [-1.5, 2] }], {}, [-8, 66, 118, 60]);
sideLying("single-arm-incline-lateral-raise", 50, [34, 88], [{ ankle: [14, FLAT] }, { ankle: [26, FLAT] }], { rest: [[34, 101], [70, 71]], rig: [[[54, 86], [54, GROUND]]] }, [-8, 26, 102, 100]);
likeFront("dumbbell-side-plank", "side-plank-lateral-raise", (p, t) => {
  const shoulder: P = [70, 84 + 0.4 * Math.sin(2 * Math.PI * t)];
  const body: Trunk = { hip: polar(shoulder, L.torso, -69), shoulder, head: polar(shoulder, 13, 108) };
  const top = polar(shoulderJoint(body, -1), ARM, -179);
  return { ...p, ...body, arms: [{ hand: top, bend: LEFT }, { hand: [shoulderJoint(body, 1)[0], 115.4], bend: RIGHT }], dumbbells: [{ at: top, angle: 90 }] };
}, { box: [-8, 36, 108, 90] });

/** Hips up with the upper back on the bench: where the feet are and what the second leg does. */
function thrust(id: string, foot: P, second: "same" | "straight" | "crossed" | "ahead", setup: Setup = {}, load = true) {
  like(id, "barbell-hip-thrust", (p, t) => {
    const { bar: _, ...pose } = p;
    const up = pulse(t, 0.06, 0.4, 0.58, 0.94);
    const first: Leg = { ankle: foot, foot: 90, bend: UP };
    const knee = joint(p.hip, foot, L.thigh, L.shin, UP);
    const out = mix(112, 100, up);
    const other: Leg = second === "straight" ? straightLeg(p.hip, polar(p.hip, LEG, out), out + 80) : second === "crossed" ? { knee: mixP(p.hip, knee, 0.62), ankle: plus(knee, 1, -4), foot: 60 } : { ankle: plus(foot, 12), foot: 140, bend: UP };
    const at = plus(p.hip, mix(5, 1, up), -8);
    return { ...pose, legs: second === "same" ? [first] : [first, other], arms: [{ hand: reach(p.shoulder, load ? at : plus(p.hip, -4, 4), 27), bend: DOWN }], ...(load ? { dumbbells: [{ at, angle: 90 }] } : {}) };
  }, setup);
}
thrust("b-stance-hip-thrust", [70, FLAT], "ahead", {}, false);
thrust("dumbbell-single-leg-hip-thrust", [70, FLAT], "straight", { box: [-10, 62, 118, 64] });
thrust("dumbbell-heels-elevated-hip-thrust", [69, 104.5], "same", { rest: [[66, 111], [84, 111]] });
thrust("dumbbell-figure-four-heels-elevated-hip-thrust", [69, 104.5], "crossed", { rest: [[66, 111], [84, 111]] });
make("dumbbell-feet-elevated-glute-bridge", 3, [-6, 60, 104, 66], (t) => {
  const shoulder: P = [20, 112];
  const hip = polar(shoulder, L.torso, mix(90, 122, pulse(t, 0.06, 0.4, 0.58, 0.94)));
  const at = plus(hip, -1, -8);
  return { hip, shoulder, head: [6.5, 112.2], legs: [{ ankle: [69, 93], foot: 110, bend: UP }], arms: [{ hand: reach(shoulder, at, 27), bend: UP }], dumbbells: [{ at, angle: 90 }] };
}, { crate: [63, 97, 26] });

/** Lunge with one leg crossing behind the other, left and right in turn. */
const curtsy = (id: string, load: (b: Trunk) => Pick<FrontPose, "arms"> & Partial<FrontPose>) =>
  makeFront(id, 6, [-8, 12, 96, 114], (t) => {
    const s: Side = t < 0.5 ? 1 : -1;
    const u = (t * 2) % 1;
    const k = pulse(u, 0.05, 0.42, 0.52, 0.92);
    const hip: P = [MID - s * 5 * k, mix(69.6, 89, k)];
    const body = trunk(hip, -s * 4 * k, mix(L.torso, 26, k));
    const moving: FrontLeg = { ankle: [MID + s * mix(6, -20, k), mix(FLAT, 112, k) - 4 * Math.sin(Math.PI * k)], knee: undefined, out: -0.35 * k };
    const stand: FrontLeg = { ankle: [MID - s * 6, FLAT], out: 0.25 * k };
    return { ...body, legs: s === 1 ? [stand, moving] : [moving, stand], ...load(body) };
  }, { still: [0.24, 0.74], steps: 44 });
curtsy("dumbbell-goblet-alternating-curtsy-lunge", (b) => ({ arms: handsTogether(b), dumbbells: [{ at: plus(b.shoulder, 0, 10), angle: 0 }] }));
curtsy("kettlebell-alternating-curtsy-lunge", (b) => ({ arms: handsTogether(b), bells: [plus(b.shoulder, 0, 16)] }));

/** Turkish get-up: roll up, bridge, half kneeling, stand and back. The weight stays above the shoulder. */
function getUp(t: number): Pose {
  const u = t < 0.5 ? t * 2 : 2 - t * 2;
  const k: [number, P, P, P, P, P][] = [
    // time, hip, shoulder, near ankle, far ankle, far hand
    [0, [46, 112], [18, 112], [66, FLAT], [91, 113.6], [36, 111]],
    [0.1, [46, 112], [18, 112], [66, FLAT], [91, 113.6], [36, 111]],
    [0.2, [46, 112], [22, 101], [66, FLAT], [91, 113.6], [32, 106]],
    [0.32, [46, 112], [31, 88.4], [66, FLAT], [91, 113.6], [16, 115.4]],
    [0.46, [45, 97], [29, 88], [66, FLAT], [88, 113.8], [16, 115.4]],
    [0.62, [43, 91.6], [36, 64.6], [66, FLAT], [19, 114.6], [34, 86]],
    [0.76, [43, 91.6], [43, 63.6], [66, FLAT], [19, 114.6], [48, 86]],
    [0.94, [60, 69.6], [60, 41.6], [60, FLAT], [56, FLAT], [62, 67]],
    [1, [60, 69.6], [60, 41.6], [60, FLAT], [56, FLAT], [62, 67]],
  ];
  const at = (i: 1 | 2 | 3 | 4 | 5) => keysP(u, k.map((row) => [row[0], row[i]]));
  const hip = at(1);
  const aim = at(2);
  const shoulder = polar(hip, L.torso, (Math.atan2(aim[0] - hip[0], aim[1] - hip[1]) * 180) / Math.PI);
  const lean = leanOf(hip, shoulder);
  const hand = polar(shoulder, ARM, 180);
  return { hip, shoulder, head: polar(shoulder, 13, 180 - lean * 0.9), legs: [{ ankle: at(3), foot: 90, bend: [1, -1] }, { ankle: reach(hip, plus(at(4), 0, -9 * Math.sin(Math.PI * ease(0.76, 0.94, u))), LEG), foot: keys(u, [[0, 160], [0.46, 160], [0.62, 276], [0.76, 276], [0.94, 450], [1, 450]]), bend: [0.4, 1] }], arms: [{ hand, bend: LEFT }, { hand: reach(shoulder, at(5), 27), bend: [-1, -0.5] }] };
}
make("dumbbell-turkish-get-up", 9, [-4, -2, 106, 128], (t) => { const p = getUp(t); return { ...p, dumbbells: [{ at: p.arms[0].hand, angle: 90 }] }; }, { still: [0.3, 0.5], steps: 72 });
like("kettlebell-turkish-get-up", "dumbbell-turkish-get-up", (p) => ({ ...noLoad(p), bells: [plus(p.arms[0].hand, -5.5, 3)] }));

// Kettlebells, plates, backpack
like("goblet-squat-prying-hold", "prying-goblet-squat");
like("kettlebell-walking-lunges", "dumbbell-walking-lunges", (p) => asBells(p));
like("kettlebell-spinal-jefferson-curl", "dumbbell-spinal-jefferson-curl", (p) => ({ ...noLoad(p), bells: [plus(p.arms[0].hand, 0, 6.5)] }));
like("kettlebell-goblet-curl", "kettlebell-curl", (p, t) => {
  const elbow = polar(p.shoulder, L.upper, 4);
  const angle = mix(14, 138, pulse(t, 0.06, 0.4, 0.5, 0.92));
  const hand = polar(elbow, L.fore - 0.1, angle);
  return { ...noLoad(p), arms: [{ hand, elbow }], bells: [polar(hand, 6.5, mix(4, 60, pulse(t, 0.06, 0.4, 0.5, 0.92)))] };
});
const bellPress = (id: string, of: string) => like(id, of, (p, t) => {
  const { hand } = p.arms[0];
  const bell = plus(hand, -5.5, mix(1, 3, once(t)));
  return { ...noLoad(p), bells: [bell, plus(bell, 4)] };
});
bellPress("kettlebell-bench-press", "dumbbell-bench-press");
bellPress("kettlebell-incline-bench-press", "dumbbell-incline-bench-press");
like("kettlebell-seated-overhead-press", "dumbbell-seated-overhead-press", (p, t) => ({ ...noLoad(p), ...pressBells(p.shoulder, pulse(t, 0.06, 0.42, 0.54, 0.94)) }));
likeFront("kettlebell-shrug", "dumbbell-shrug", ({ dumbbells: _, ...p }) => ({ ...p, bells: p.arms.map((a) => plus(a.hand, 0, 7.5)) }));
like("kettlebell-assisted-bulgarian-split-squat", "bulgarian-split-squat", (p) => {
  const hand = polar(p.shoulder, ARM, 0);
  return { ...p, arms: [{ hand, bend: LEFT }, { hand: [49, 57], bend: DOWN }], bells: [plus(hand, 0, 7.5)] };
}, { rig: [[[49, GROUND], [49, 20]]] });
like("single-leg-kettlebell-romanian-deadlift-deficit", "single-leg-dumbbell-romanian-deadlift", (p) => raise(asBells(p), 8), { crate: [27, 110, 22], box: [-26, 4, 116, 122] });
make("plyometric-kettlebell-push-up", 2, [-16, 52, 124, 74], (t) => {
  const down = pulse(t, 0.02, 0.36, 0.4, 0.6);
  const fly = Math.max(0, Math.sin(Math.PI * ease(0.58, 0.96, t)));
  const { shoulder, hip } = plank(TOES, LEG + L.torso, mix(89, 103, down) - 5 * fly);
  return { hip, shoulder, head: plus(shoulder, 12, -5), legs: [straightLeg(hip, TOES, 28)], arms: [{ hand: [64, PALM - 7 * fly], bend: LEFT }, { hand: [70, 102 - 5 * fly], bend: LEFT }] };
}, { still: [0.38, 0.77], wheel: undefined, rig: [[[67, 111], [67, 104], [73, 104], [73, 111]]], grip: [70, 112] });
like("plate-forward-lunge", "forward-lunge", (p) => {
  const hand = plus(p.shoulder, 9, 9);
  return { ...p, arms: [{ hand, bend: DOWN }], sled: [plus(hand, 1.5, -8), plus(hand, 1.5, 8)] };
});
like("plate-front-raise", "barbell-front-raise", (p) => {
  const { hand } = p.arms[0];
  const angle = (Math.atan2(hand[0] - p.shoulder[0], hand[1] - p.shoulder[1]) * 180) / Math.PI;
  return { ...noLoad(p), sled: [polar(hand, 8, angle), polar(hand, -8, angle)] };
});
make("plate-pinch", 4, [-6, 12, 92, 114], (t) => {
  const body = upper(plus(STAND, 0, 0.3 * Math.sin(2 * Math.PI * t)), 0, 0);
  const hand = polar(body.shoulder, ARM, 2);
  return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: LEFT }, { hand: polar(body.shoulder, ARM, -3), bend: LEFT }], bar: plus(hand, 0, 11) };
}, { still: [0, 0.5] });
make("neck-curl", 2.4, [-12, 62, 112, 64], (t) => {
  const body = onBench();
  const head = polar(body.shoulder, 13, mix(266, 236, once(t)));
  return { ...body, shoulder: [26, 90], hip: [54, 90], head: plus(head, -4, 0), arms: [{ hand: plus(head, -2, -7), bend: [1, -1] }], sled: [plus(head, -11, -6.5), plus(head, 4, -6.5)] };
}, { crate: [14, 96, 48] });
make("neck-extension", 2.4, [-14, 58, 128, 68], (t) => ({ hip: [54, 84], shoulder: [26, 84], head: polar([26, 84], 13, mix(-52, -100, once(t))), legs: [straightLeg([54, 84], [99.5, 86], 20)], arms: [{ hand: [30, 100], bend: LEFT }] }), { crate: [22, 90, 70] });
/** A bag in the hand: a short thick cushion that hangs from it. */
const bag = (p: Pose): Pose => ({ ...noLoad(p), cushion: [plus(p.arms[0].hand, 1, 4), plus(p.arms[0].hand, 1, 15)] });
like("backpack-curls", "dumbbell-standing-single-arm-curl", (p) => bag(p));
like("backpack-row", "barbell-bent-over-row-overhand", (p) => bag(p));
make("wrist-roller", 4, [-6, 12, 92, 114], (t) => {
  const body = upper(STAND, 0, 2);
  const hand = plus(body.shoulder, 14, 4);
  const y = mix(FLAT - 6, 64, pulse(t, 0.04, 0.5, 0.56, 0.96));
  return { ...body, legs: [flat([38, FLAT])], arms: [{ hand, bend: DOWN }], cable: { path: [[hand[0], y], hand] }, sled: [[hand[0] - 5, y], [hand[0] + 5, y]] };
});
make("machine-goblet-sissy-squat", 3.2, [-14, 20, 104, 106], (t) => {
  const down = once(t);
  const ankle: P = [30, FLAT];
  const knee = polar(ankle, L.shin, mix(176, 142, down));
  const hip = polar(knee, L.thigh, mix(184, 244, down));
  const body = upper(hip, mix(0, -14, down), mix(0, -4, down));
  return { ...body, legs: [{ ankle, foot: 90, knee }], ...goblet(body.shoulder), pad: [24, 104] };
}, { rig: [[[14, 116.6], [44, 116.6]], [[18, 116], [18, 104], [24, 104]]] });
/** Supported on straight arms between two bars. */
const support = (id: string, seconds: number, legs: (hip: P, t: number) => Pose["legs"], change: (p: Pose) => Pose = (p) => p) =>
  make(id, seconds, [-10, 14, 114, 112], (t) => {
    const shoulder: P = [41, 37.4 + 0.3 * Math.sin(2 * Math.PI * t)];
    const hip = polar(shoulder, L.torso, 2);
    return change({ hip, shoulder, head: polar(shoulder, 13, 178), legs: legs(hip, t), arms: [{ hand: [41, 64.5], bend: LEFT }] });
  }, { rig: [[[6, GROUND], [6, 66], [76, 66], [76, GROUND]]] });
const kneesUp = (hip: P, t: number): Pose["legs"] => {
  const up = once(t);
  const knee = polar(hip, L.thigh, mix(4, 104, up));
  return [{ ankle: polar(knee, L.shin, mix(-4, 4, up)), foot: mix(40, 72, up), knee }];
};
const straightUp = (hip: P, t: number): Pose["legs"] => { const a = mix(1, 92, once(t)); return [straightLeg(hip, polar(hip, LEG, a), a + 40)]; };
support("weighted-parallel-bar-straight-leg-raise", 3, straightUp, (p) => ({ ...p, dumbbells: [{ at: plus(p.legs[0].ankle, 0, 2), angle: 90 }] }));
support("dip-bar-knee-raise", 2.8, kneesUp);
support("captains-chair-knee-raise", 2.8, kneesUp);
support("l-sit-hold-parallel-bars", 4, (hip) => [straightLeg(hip, polar(hip, LEG, 90), 130)]);
support("parallel-bar-support-hold", 4, (hip) => [straightLeg(hip, polar(hip, LEG, 0), 60)]);

const n = (v: number) => String(Math.round(v * 10) / 10);
const line = (...ps: P[]) => ps.map((p, i) => `${i ? "L" : "M"}${n(p[0])} ${n(p[1])}`).join("");
/** Soft bend through the middle joint instead of a corner. */
const bend = (a: P, m: P, b: P) => {
  const [p, q] = [mixP(a, m, 0.8), mixP(b, m, 0.8)];
  return `M${n(a[0])} ${n(a[1])}L${n(p[0])} ${n(p[1])}Q${n(m[0])} ${n(m[1])} ${n(q[0])} ${n(q[1])}L${n(b[0])} ${n(b[1])}`;
};

const PEN = 1.05;
/** Radius of a barbell plate: on the floor the bar is this high. */
const PLATE = 11;

/** All points of a pose, with the far side filled in and the joints solved. */
function solve(p: Pose) {
  const far = p.legs.length === 1;
  const legs = [p.legs[0], p.legs[1] ?? { ...p.legs[0], ankle: plus(p.legs[0].ankle, 3), knee: p.legs[0].knee && plus(p.legs[0].knee, 3) }].map((l, i) => {
    const hip = i === 1 && far ? plus(p.hip, 1.5) : p.hip;
    const solved = l.knee ?? joint(hip, l.ankle, L.thigh, L.shin, l.bend ?? RIGHT);
    const knee: P = [solved[0], Math.min(solved[1], 114.8)]; // a knee rests on the floor, it does not sink in
    return { hip, knee, ankle: l.ankle, foot: l.foot, fixed: !!l.knee };
  });
  const arms = [p.arms[0], p.arms[1] ?? { ...p.arms[0], hand: plus(p.arms[0].hand, 2.5), elbow: p.arms[0].elbow && plus(p.arms[0].elbow, 2) }].map((a, i) => {
    const shoulder = i === 1 ? plus(p.shoulder, 1.2) : p.shoulder;
    const part = a.length ?? L.upper;
    return { shoulder, elbow: a.elbow ?? joint(shoulder, a.hand, part, part, a.bend ?? LEFT), hand: a.hand };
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
      if (long > L.thigh + L.shin + (p.legs[k]!.fixed ? 1.6 : 0.6)) at(`Bein ${k} zu lang`, long);
      const toe = polar(plus(l.ankle, 0, 1.2), 6, l.foot);
      if (toe[1] > 117.2 || l.ankle[1] > 115.4) at(`Fuß ${k} im Boden`, Math.max(toe[1], l.ankle[1]));
    });
    p.arms.forEach((a, k) => {
      const long = dist(a.shoulder, a.hand);
      if (long > L.upper + L.fore + 0.9) at(`Arm ${k} zu lang`, long);
      if (a.elbow[1] > 116.6) at(`Ellbogen ${k} im Boden`, a.elbow[1]);
    });
    if (Math.abs(dist(p.hip, p.shoulder) - L.torso) > 0.8) at("Rumpf falsch lang", dist(p.hip, p.shoulder));
    if (p.bar && p.bar[1] > 106.8) at("Langhantel im Boden", p.bar[1]);
    if (p.rope && p.rope[1] > 118.4) at("Seil im Boden", p.rope[1]);
    if (p.head[1] > 112.8) at("Kopf im Boden", p.head[1]);
  }
  const [a, b] = [solve(d.pose(0)), solve(d.pose(1))];
  if (dist(a.hip, b.hip) + dist(a.shoulder, b.shoulder) + dist(a.arms[0]!.hand, b.arms[0]!.hand) + dist(a.legs[1]!.ankle, b.legs[1]!.ankle) > 0.5) found.push(`${d.id}: Schleife springt`);
  return found;
}

/** Drawing tools for one or more moments; more than one makes it move. */
function brush<T>(poses: T[], seconds: number) {
  const timing = `dur="${seconds}s" repeatCount="indefinite"`;
  const animate = (attribute: string, list: string[]) => (new Set(list).size === 1 ? "" : `<animate attributeName="${attribute}" values="${list.join(";")}" ${timing}/>`);
  /** A limb: a wide ink line with a narrower line in the fill colour on top. */
  const limb = (f: (p: T) => string, width: number, fill: string, edge = INK) => {
    const list = poses.map(f);
    const path = (stroke: string, w: number) => `<path d="${list[0]}" stroke="${stroke}" stroke-width="${n(w)}">${animate("d", list)}</path>`;
    return path(edge, width) + (fill === edge ? "" : path(fill, width - 2 * PEN));
  };
  const circle = (f: (p: T) => P, r: number, fill: string, rim = INK) => {
    const xs = poses.map((p) => n(f(p)[0]));
    const ys = poses.map((p) => n(f(p)[1]));
    return `<circle cx="${xs[0]}" cy="${ys[0]}" r="${r}" fill="${fill}" stroke="${rim}" stroke-width="${PEN}">${animate("cx", xs)}${animate("cy", ys)}</circle>`;
  };
  const disc = (f: (p: T) => P, r: number) => circle(f, r, INK).replace("<circle ", '<circle fill-opacity=".14" ').replace(`stroke-width="${PEN}"`, 'stroke-width="2"');
  const dumbbell = (f: (p: T) => { at: P; angle: number }) => {
    const end = (side: number) => (p: T) => polar(f(p).at, 5.4 * side, f(p).angle);
    // Plates: short thick strokes across the bar, with a light rim like the kettlebell.
    const plate = (side: number) => (p: T) => line(polar(end(side)(p), 2.3, f(p).angle + 90), polar(end(side)(p), -2.3, f(p).angle + 90));
    const rim = (side: number) => limb(plate(side), 4.9, PAPER, PAPER) + limb(plate(side), 3.6, INK);
    return limb((p) => line(end(-1)(p), end(1)(p)), 2, INK) + rim(-1) + rim(1);
  };
  return { animate, limb, circle, disc, dumbbell };
}

function figure(poses: Solved[], seconds: number): string {
  const { limb, circle, disc, dumbbell: weight } = brush(poses, seconds);
  const leg = (i: 0 | 1) =>
    limb((p) => bend(p.legs[i]!.hip, p.legs[i]!.knee, p.legs[i]!.ankle), 6.4, PAPER) +
    limb((p) => { const l = p.legs[i]!; const s = plus(l.ankle, 0, 1.2); return line(polar(s, -1, l.foot), polar(s, 6, l.foot)); }, 3.2, INK) +
    limb((p) => { const l = p.legs[i]!; return line(l.hip, mixP(l.hip, l.knee, 0.55)); }, 8.6, INK); // shorts
  const arm = (i: 0 | 1) => limb((p) => bend(p.arms[i]!.shoulder, p.arms[i]!.elbow, p.arms[i]!.hand), 5, PAPER);
  const bells = poses[0]!.bells?.length ?? 0;
  // A light rim keeps the bell apart from the shorts and from the second bell.
  const bell = (i: number) => limb((p) => line(p.arms[i]!.hand, p.bells![i]!), 2.6, INK) + circle((p) => p.bells![i]!, 5, INK, PAPER);
  /** The rope trails a little behind the turning hands. */
  const rope = (p: Solved) => {
    const [a, b] = [p.arms[0]!.hand, p.rope!];
    const m = mixP(a, b, 0.55);
    return `M${n(a[0])} ${n(a[1])}Q${n(m[0] + (b[1] - a[1]) * -0.16)} ${n(m[1] + (b[0] - a[0]) * 0.16)} ${n(b[0])} ${n(b[1])}`;
  };
  const back = (p: Solved) => {
    if (p.arch === undefined) return line(p.hip, p.shoulder);
    const [m, long] = [mixP(p.hip, p.shoulder, 0.5), dist(p.hip, p.shoulder)];
    const [dx, dy] = [(p.shoulder[0] - p.hip[0]) / long, (p.shoulder[1] - p.hip[1]) / long];
    return `M${n(p.hip[0])} ${n(p.hip[1])}Q${n(m[0] + 2 * p.arch * dy)} ${n(m[1] - 2 * p.arch * dx)} ${n(p.shoulder[0])} ${n(p.shoulder[1])}`;
  };
  const cable = (under: boolean) => (poses[0]!.cable && !!poses[0]!.cable.under === under ? (poses[0]!.cable.band ? limb((p) => line(...p.cable!.path), 2, BAND, BAND) : limb((p) => line(...p.cable!.path), 1.2, INK)) : "");
  const dumbbells = poses[0]!.dumbbells?.length ?? 0;
  const dumbbell = (i: number) => weight((p) => p.dumbbells![i]!);
  return [
    dumbbells > 1 ? dumbbell(1) : "",
    bells > 1 ? bell(1) : "",
    poses[0]!.sled ? limb((p) => line(...p.sled!), 3.4, INK) : "",
    poses[0]!.lever ? limb((p) => line(...p.lever!), 2, INK) : "",
    poses[0]!.cushion ? limb((p) => line(...p.cushion!), 6.4, WOOD) : "",
    arm(1),
    leg(1),
    cable(true),
    leg(0),
    limb((p) => line(p.shoulder, mixP(p.shoulder, p.head, 0.6)), 4.2, PAPER),
    limb(back, 11, SHIRT),
    circle((p) => p.head, 5.4, PAPER),
    bells > 0 ? bell(0) : "",
    dumbbells > 0 ? dumbbell(0) : "",
    poses[0]!.rope ? limb(rope, 1.4, INK) : "",
    poses[0]!.pad ? circle((p) => p.pad!, 3.4, WOOD) : "",
    cable(false),
    poses[0]!.band ? limb((p) => line(...p.band!), 2, BAND, BAND) : "",
    arm(0),
    poses[0]!.cable && !poses[0]!.cable.band ? circle((p) => p.cable!.path.at(-1)!, 1.8, INK) : "",
    // The plate is see-through, otherwise it would hide the hands and half of the body.
    poses[0]!.bar ? disc((p) => p.bar!, PLATE) + circle((p) => p.bar!, 2.4, INK) : "",
  ].join("");
}

/** All points of a figure seen from the front, joints solved. */
function solveFront(p: FrontPose) {
  const legs = ([-1, 1] as const).map((s, i) => {
    const l = p.legs[i]!;
    const hip = hipJoint(p, s);
    const straight = mixP(hip, l.ankle, 0.5);
    return { hip, knee: l.knee ?? mixP(straight, joint(hip, l.ankle, L.thigh, L.shin, [s, 0]), l.out ?? 0), ankle: l.ankle, toe: plus(l.ankle, ...(l.toe ?? ([s * 2.5, 1.2] as P))) };
  });
  const arms = ([-1, 1] as const).map((s, i) => {
    const a = p.arms[i]!;
    const shoulder = shoulderJoint(p, s);
    const part = a.length ?? L.upper;
    return { shoulder, elbow: a.elbow ?? joint(shoulder, a.hand, part, part, a.bend ?? [s, 0]), hand: a.hand };
  });
  return { ...p, legs, arms };
}
type SolvedFront = ReturnType<typeof solveFront>;

function frontMistakes(d: FrontDrawing): string[] {
  const found: string[] = [];
  for (let i = 0; i <= 200; i++) {
    const t = i / 200;
    const p = solveFront(d.front(t));
    const at = (what: string, v: number) => found.push(`${d.id} t=${t.toFixed(2)}: ${what} ${v.toFixed(1)}`);
    p.legs.forEach((l, k) => {
      if (dist(l.hip, l.ankle) > L.thigh + L.shin + 0.6) at(`Bein ${k} zu lang`, dist(l.hip, l.ankle));
      if (Math.max(l.ankle[1], l.toe[1]) > 116.4) at(`Fuß ${k} im Boden`, Math.max(l.ankle[1], l.toe[1]));
    });
    p.arms.forEach((a, k) => {
      for (const [what, long] of [["Oberarm", dist(a.shoulder, a.elbow)], ["Unterarm", dist(a.elbow, a.hand)]] as const) if (long > L.upper + 0.9) at(`${what} ${k} zu lang`, long);
      if (Math.max(a.elbow[1], a.hand[1]) > 116.6) at(`Arm ${k} im Boden`, Math.max(a.elbow[1], a.hand[1]));
    });
    if (dist(p.hip, p.shoulder) > L.torso + 0.1) at("Rumpf zu lang", dist(p.hip, p.shoulder));
    if (p.head[1] > 112.8) at("Kopf im Boden", p.head[1]);
    if (p.bar && p.bar[1] > 106.8) at("Langhantel im Boden", p.bar[1]);
    for (const b of p.bells ?? []) if (b[1] > 113.8) at("Kettlebell im Boden", b[1]);
  }
  const [a, b] = [solveFront(d.front(0)), solveFront(d.front(1))];
  if (dist(a.hip, b.hip) + dist(a.shoulder, b.shoulder) + dist(a.arms[0]!.hand, b.arms[0]!.hand) + dist(a.arms[1]!.hand, b.arms[1]!.hand) + dist(a.legs[1]!.ankle, b.legs[1]!.ankle) > 0.5) found.push(`${d.id}: Schleife springt`);
  return found;
}

function frontFigure(poses: SolvedFront[], seconds: number): string {
  const { limb, circle, animate, dumbbell } = brush(poses, seconds);
  const area = (f: (p: SolvedFront) => P[], round: number, fill: string) => {
    const list = poses.map((p) => `${line(...f(p))}Z`);
    const path = (color: string, w: number) => `<path d="${list[0]}" fill="${color}" stroke="${color}" stroke-width="${n(w)}">${animate("d", list)}</path>`;
    return path(INK, round) + (fill === INK ? "" : path(fill, round - 2 * PEN));
  };
  const leg = (i: 0 | 1) =>
    limb((p) => bend(p.legs[i]!.hip, p.legs[i]!.knee, p.legs[i]!.ankle), 6.4, PAPER) +
    limb((p) => line(p.legs[i]!.ankle, p.legs[i]!.toe), 4.4, INK) +
    limb((p) => line(p.legs[i]!.hip, mixP(p.legs[i]!.hip, p.legs[i]!.knee, 0.6)), 8.6, INK); // shorts
  /** Knee drawn up towards the viewer: the shin hides most of the thigh. */
  const shinInFront = (i: 0 | 1) =>
    limb((p) => line(p.legs[i]!.hip, p.legs[i]!.knee), 8.6, INK) +
    limb((p) => line(p.legs[i]!.knee, p.legs[i]!.ankle), 6.4, PAPER) +
    limb((p) => line(p.legs[i]!.ankle, p.legs[i]!.toe), 4.4, INK);
  /** Corner of the shirt, a bit inside because the outline is round. */
  const corner = (p: SolvedFront, s: Side, top: boolean): P => (top ? mixP(p.shoulder, p.arms[s === 1 ? 1 : 0]!.shoulder, 0.68) : mixP(p.hip, p.legs[s === 1 ? 1 : 0]!.hip, 0.75));
  const arms =
    ([0, 1] as const).map((i) => limb((p) => bend(p.arms[i]!.shoulder, p.arms[i]!.elbow, p.arms[i]!.hand), 5, PAPER)).join("");
  const bells = (poses[0]!.bells ?? []).map((_, i) => limb((p) => line(p.arms.length > 1 && p.bells!.length === 1 ? nearest(p, p.bells![i]!) : p.arms[i]!.hand, p.bells![i]!), 2.6, INK) + circle((p) => p.bells![i]!, 5, INK, PAPER)).join("");
  const weights = (poses[0]!.dumbbells ?? []).map((w, i) => (w.angle === undefined ? "" : dumbbell((p) => ({ at: p.dumbbells![i]!.at, angle: p.dumbbells![i]!.angle! })))).join("");
  // Pointing at the viewer: only the plate is visible, and it covers the hand.
  const plates = (poses[0]!.dumbbells ?? []).map((w, i) => (w.angle === undefined ? circle((p) => p.dumbbells![i]!.at, 4.4, INK, PAPER) + circle((p) => p.dumbbells![i]!.at, 1.3, PAPER, PAPER) : "")).join("");
  const rod = (from: number, to: number) => (p: SolvedFront) => line(plus(p.bar!, from), plus(p.bar!, to));
  const disk = (x: number) => limb((p) => line(plus(p.bar!, x, 2.2 - PLATE), plus(p.bar!, x, PLATE - 2.2)), 4.4, INK);
  const barbell = poses[0]!.bar ? limb(rod(-40, 40), 1.8, INK) + disk(-34) + disk(34) : "";
  const cables = (poses[0]!.cables ?? []).map((_, i) => limb((p) => line(...p.cables![i]!), 1.2, INK)).join("");
  const rodInHands = poses[0]!.rod ? limb((p) => line(...p.rod!), 2.2, INK) : "";
  const bands = (poses[0]!.bands ?? []).map((_, i) => limb((p) => line(...p.bands![i]!), 2, BAND, BAND)).join("");
  const held = bands + cables + rodInHands + barbell + bells + (poses[0]!.legsInFront ? arms + weights : weights + arms) + plates;
  // Once behind the head and once in front, only one of them visible at a time.
  const shown = (behind: number) => {
    const list = poses.map((p) => ((p.behind ?? 0) === behind ? "1" : "0"));
    return new Set(list).size === 1 ? (list[0] === "1" ? held : "") : `<g opacity="${list[0]}">${animate("opacity", list)}${held}</g>`;
  };
  const levers = (poses[0]!.levers ?? []).map((_, i) => limb((p) => line(...p.levers![i]!), 2, INK)).join("");
  const pads = (poses[0]!.pads ?? []).map((_, i) => circle((p) => p.pads![i]!, 3.4, WOOD)).join("");
  return [
    levers,
    shown(1),
    poses[0]!.legsInFront ? "" : leg(0) + leg(1),
    limb((p) => line(p.legs[0]!.hip, p.legs[1]!.hip), 8.6, INK),
    limb((p) => line(p.shoulder, mixP(p.shoulder, p.head, 0.6)), 4.2, PAPER),
    area((p) => [corner(p, -1, true), corner(p, 1, true), corner(p, 1, false), corner(p, -1, false)], 7, SHIRT),
    circle((p) => p.head, 5.4, PAPER),
    poses[0]!.legsInFront ? shinInFront(0) + shinInFront(1) : "",
    pads,
    shown(0),
  ].join("");
}
/** The hand that holds a single kettlebell; the middle of both when they share it. */
const nearest = (p: SolvedFront, bell: P): P => {
  const [a, b] = [p.arms[0]!.hand, p.arms[1]!.hand];
  return dist(a, b) < 6 ? mixP(a, b, 0.5) : dist(a, bell) < dist(b, bell) ? a : b;
};

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
/** Tower with weight stack and the arm that holds its pulley. */
const machinery = ({ towers = [], pulleys = [] }: Pick<Drawing, "towers" | "pulleys">) =>
  pulleys.map(([px, py], i) => (towers[i] ? `<path d="M${n(px)} ${n(py)}H${towers[i][0] + 4}" stroke="${INK}" stroke-width="2"/>` : "")).join("") +
  towers.map(([x, top]) => `<rect x="${x}" y="${top}" width="8" height="${n(GROUND + 0.6 - top)}" rx="1" fill="${PAPER}" stroke="${INK}" stroke-width="${PEN}"/><path d="${[88, 93, 98, 103, 108, 113].map((y) => `M${x + 2.4} ${y}h3.2`).join("")}" stroke="${INK}" stroke-width="3"/>`).join("") +
  pulleys.map(([px, py]) => `<circle cx="${px}" cy="${py}" r="3" fill="${PAPER}" stroke="${INK}" stroke-width="1.4"/>`).join("");
const cushion = (ps: P[]) => [[INK, 6.4], [WOOD, 6.4 - 2 * PEN]].map(([color, w]) => `<path d="${line(...ps)}" stroke="${color}" stroke-width="${w}"/>`).join("");
const floor = ({ box: [x, , w], crate, back, rig, grip, towers, pulleys, rest, wheel }: Omit<Drawing, "pose">) =>
  machinery({ towers, pulleys }) +
  (rig ?? []).map((ps) => `<path d="${line(...ps)}" stroke="${INK}" stroke-width="2"/>`).join("") +
  (grip ? `<circle cx="${grip[0]}" cy="${grip[1]}" r="2.6" fill="${INK}"/>` : "") +
  (wheel ? `<circle cx="${wheel[0]}" cy="${wheel[1]}" r="10" fill="${PAPER}" stroke="${INK}" stroke-width="2"/><circle cx="${wheel[0]}" cy="${wheel[1]}" r="2" fill="${INK}"/>` : "") +
  (rest ? cushion(rest) : "") +
  (back ? `<rect x="${back[0]}" y="${back[1]}" width="${back[2]}" height="${back[3]}" rx="1" fill="${WOOD}" stroke="${INK}" stroke-width="${PEN}"/>` : "") +
  (crate ? `<rect x="${crate[0]}" y="${crate[1]}" width="${crate[2]}" height="${n(GROUND + 0.6 - crate[1])}" rx="1" fill="${WOOD}" stroke="${INK}" stroke-width="${PEN}"/>` : "") +
  `<path d="M${x + 6} ${GROUND + 0.6}H${x + w - 6}" stroke="${INK}" stroke-width=".8"/>`;
const page = (title: string, [x, y, w, h]: Drawing["box"], inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" role="img" aria-label="${escape(title)}"><title>${escape(title)}</title>` +
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${PAPER}"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>\n`;

const draw = (d: Drawing | FrontDrawing, times: number[], seconds: number) =>
  "front" in d ? frontFigure(times.map((t) => solveFront(d.front(t))), seconds) : figure(times.map((t) => solve(d.pose(t))), seconds);

function moving(d: Drawing | FrontDrawing, title: string): string {
  const steps = d.steps ?? 20;
  return page(title, d.box, floor(d) + draw(d, Array.from({ length: steps + 1 }, (_, i) => i / steps), d.seconds));
}

function still(d: Drawing | FrontDrawing, title: string): string {
  const [x, y, w, h] = d.box;
  const one = (t: number) => floor(d) + draw(d, [t], 1);
  return page(title, [x, y, 2 * w, h], `${one(d.still[0])}<g transform="translate(${w} 0)">${one(d.still[1])}</g>`);
}

const root = resolve(import.meta.dirname, "..");
const out = resolve(root, "data/zeichnungen");
const catalog = JSON.parse(readFileSync(resolve(root, "data/uebungen/uebungen.json"), "utf8")) as { exercises: { id: string; nameDe: string }[] };
const names = new Map(catalog.exercises.map((e) => [e.id, e.nameDe]));

const all = [...drawings, ...frontDrawings];
const problems = [...drawings.flatMap(mistakes), ...frontDrawings.flatMap(frontMistakes)];
const files = new Map<string, string>();
for (const d of all) {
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
  } else console.log(`${all.length} Zeichnungen sind aktuell.`);
} else {
  mkdirSync(out, { recursive: true });
  for (const [f, svg] of files) writeFileSync(resolve(out, f), svg);
  const bytes = [...files.values()].join("");
  console.log(`${all.length} Zeichnungen, ${files.size} Dateien, ${Math.round(bytes.length / 1024)} KB (gepackt etwa ${Math.round(gzipSync(bytes).length / 1024)} KB)`);
}
