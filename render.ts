/**
 * Turns drawing data into SVG. Only known shapes, numbers and #rrggbb colours reach the output,
 * so text from a script or an imported file can never become markup.
 */
import { ACCESSORIES, PROPS, type CharacterDrawing, type EnvironmentDrawing, type Expression, type Item, type Layer, type Part, type Pose, type PropName } from "./drawing.ts";

const INK = "#2b1b16";
const num = (v: unknown, fallback = 0, min = -4000, max = 4000) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v * 100) / 100)) : fallback);
const col = (v: unknown, fallback = "#888888") => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const shade = (hex: string, t: number) => "#" + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t)).toString(16).padStart(2, "0")).join("");

const path = (d: string, fill: string, width = 5) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
const line = (d: string, stroke = INK, width = 5) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0, width = 5) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${INK}" stroke-width="${width}"/>`;
const oval = (x: number, y: number, rx: number, ry: number, fill: string, width = 5) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${INK}" stroke-width="${width}"/>`;
/** A rounded limb segment with an outline. */
const limb = (len: number, width: number, fill: string) => line(`M0 0 L0 ${len}`, INK, width + 6) + line(`M0 0 L0 ${len}`, fill, width);

/* ---------- characters. Local space: feet at 0,0; y goes up as negative. ---------- */
const BUILD = { child: { scale: .82, head: 88, shoulder: 52, leg: 1, lean: 0 }, adult: { scale: 1, head: 76, shoulder: 66, leg: 1.12, lean: 0 }, elder: { scale: .95, head: 76, shoulder: 56, leg: 1.04, lean: 5 } };
/** Joint angles in degrees: [shoulder, elbow] for each arm, [hip, knee] for each leg, how far the hips drop. */
const POSE: Record<Pose, { la: number[]; ra: number[]; ll: number[]; rl: number[]; drop: number }> = {
  standing: { la: [12, -4], ra: [-12, 4], ll: [2, 0], rl: [-2, 0], drop: 0 },
  walking: { la: [34, -12], ra: [8, -30], ll: [20, -4], rl: [-6, 22], drop: 4 },
  sitting: { la: [16, -42], ra: [-16, 42], ll: [72, -70], rl: [-72, 70], drop: 74 },
  holding: { la: [6, -108], ra: [-6, 108], ll: [2, 0], rl: [-2, 0], drop: 0 },
  offering: { la: [14, -8], ra: [-68, -18], ll: [2, 0], rl: [-2, 0], drop: 0 },
  "hand on stomach": { la: [8, -104], ra: [-12, 4], ll: [2, 0], rl: [-2, 0], drop: 0 },
  waving: { la: [12, -4], ra: [-122, -42], ll: [2, 0], rl: [-2, 0], drop: 0 },
};

export function character(d: CharacterDrawing, pose: Pose = "standing", expression: Expression = "neutral", key = "c"): string {
  const b = BUILD[d.body] ?? BUILD.adult, p = POSE[pose] ?? POSE.standing;
  const skin = col(d.colours?.skin, "#8a5232"), hair = col(d.colours?.hair, "#1d1718"), top = col(d.colours?.top), bottom = col(d.colours?.bottom), feet = col(d.colours?.feet), eyes = col(d.colours?.eyes, INK), acc = col(d.colours?.accessory, "#f4f1ea");
  const id = key.replace(/[^\w-]/g, "");
  /** Every component is its own group, so it can be hidden, resized and, later, animated. */
  const part = (name: Part, svg: string, px = 0, py = 0) => {
    const set = d.parts?.[name];
    if (set?.hidden) return "";
    const s = num(set?.scale, 1, .5, 1.6);
    return `<g id="${id}-${name}" data-part="${name}" data-pivot="${px},${py}"${s === 1 ? "" : ` transform="translate(${px} ${py}) scale(${s}) translate(${-px} ${-py})"`}>${svg}</g>`;
  };
  const joint = (x: number, y: number, angle: number, svg: string) => `<g transform="translate(${x} ${y}) rotate(${angle})">${svg}</g>`;

  const thigh = Math.round(92 * b.leg), shin = Math.round(96 * b.leg), hip = -(thigh + shin + 14), shoulder = hip - 150, headY = shoulder - b.head - 8;
  const loose = d.top === "oversized shirt" ? 14 : 0, w = b.shoulder + loose;

  const shoe = d.footwear === "sandals"
    ? path("M-24 2 Q-26 -16 0 -16 Q28 -16 27 2 Z", skin, 4) + rect(-28, 0, 58, 12, feet, 6, 4) + line("M-16 -14 L4 -2 L20 -13", feet, 7) + line("M-12 6 l8 0 M10 7 l7 0", shade(feet, .4), 3)
    : d.footwear === "shoes" ? path("M-24 10 Q-28 -20 2 -18 Q32 -14 30 10 Z", feet) : path("M-22 10 Q-26 -16 0 -16 Q28 -16 27 10 Z", skin);
  const leg = (side: number, a: number[]) => joint(side * 26, hip, a[0],
    part("legs", limb(thigh, 34, skin)) + (d.bottom === "trousers" ? part("clothing", limb(thigh, 42, bottom)) : d.bottom === "shorts" ? part("clothing", limb(thigh * .78, 46, bottom)) : "")
    + joint(0, thigh, a[1], part("legs", limb(shin, 30, skin)) + (d.bottom === "trousers" ? part("clothing", limb(shin - 8, 38, bottom)) : "") + joint(0, shin, -a[0] - a[1], part("feet", shoe))));

  const longSleeve = d.top === "long sleeves" || d.top === "oversized shirt";
  const arm = (side: number, a: number[]) => joint(side * (w - 10), shoulder + 18, a[0],
    part("arms", limb(74, 27, skin)) + part("clothing", limb(longSleeve ? 74 : 42, 36 + loose / 2, top))
    + joint(0, 74, a[1], part("arms", limb(68, 24, skin)) + (longSleeve ? part("clothing", limb(52, 31 + loose / 2, top)) : "") + part("hands", oval(0, 78, 17, 19, skin, 4) + line(`M${side * -12} 70 q${side * -10} 6 ${side * -2} 16`, INK, 4))));

  const hem = d.top === "oversized shirt" ? hip + 46 : d.top === "dress" ? hip + 80 : hip + 16;
  const torso = part("torso", path(`M${-b.shoulder + 8} ${shoulder} L${b.shoulder - 8} ${shoulder} L${b.shoulder - 12} ${hip + 4} L${-b.shoulder + 12} ${hip + 4} Z`, skin), 0, shoulder)
    + part("clothing",
      (d.bottom === "skirt" && d.top !== "dress" ? path(`M-44 ${hip - 12} L44 ${hip - 12} L68 ${hip + 84} L-68 ${hip + 84} Z`, bottom) : "")
      + (d.bottom !== "skirt" && d.top !== "dress" ? path(`M${-b.shoulder + 10} ${hip - 18} L${b.shoulder - 10} ${hip - 18} L${b.shoulder - 8} ${hip + 24} L-6 ${hip + 24} L0 ${hip + 8} L6 ${hip + 24} L${-b.shoulder + 8} ${hip + 24} Z`, bottom) : "")
      + path(`M${-w} ${shoulder + 12} Q${-w + 14} ${shoulder - 8} -22 ${shoulder - 6} Q0 ${shoulder + 18} 22 ${shoulder - 6} Q${w - 14} ${shoulder - 8} ${w} ${shoulder + 12} L${w - 8 + (d.top === "dress" ? 24 : 0)} ${hem} Q0 ${hem + 12} ${-w + 8 - (d.top === "dress" ? 24 : 0)} ${hem} Z`, top)
      + line(`M0 ${shoulder + 20} L0 ${hem - 6}`, shade(top, .35), 4) + [50, 82, 114].map(y => oval(9, shoulder + y, 4, 4, shade(top, .45), 2)).join("")
      + line(`M${-w + 22} ${hem - 30} q14 10 28 4`, shade(top, .25), 4), 0, shoulder);

  const R = b.head, hy = headY;
  const ears = oval(-R + 2, hy + 8, 15, 20, skin) + oval(R - 2, hy + 8, 15, 20, skin);
  const head = part("head", rect(-19, shoulder - 34, 38, 40, shade(skin, .12), 8, 4) + ears
    + path(`M${-R} ${hy - 8} C${-R} ${hy - R - 24} ${R} ${hy - R - 24} ${R} ${hy - 8} C${R} ${hy + R * .72} ${R * .42} ${hy + R} 0 ${hy + R} C${-R * .42} ${hy + R} ${-R} ${hy + R * .72} ${-R} ${hy - 8} Z`, skin)
    + line(`M-5 ${hy + 8} Q-14 ${hy + 30} 3 ${hy + 31}`, shade(skin, .42), 5) + `<ellipse cx="${-R * .58}" cy="${hy + 34}" rx="15" ry="9" fill="#c2553f" opacity=".22"/><ellipse cx="${R * .58}" cy="${hy + 34}" rx="15" ry="9" fill="#c2553f" opacity=".22"/>`
    + (d.body === "elder" ? line(`M-30 ${hy - 48} q30 -8 60 0 M${-R + 16} ${hy + 22} q10 8 12 20 M${R - 16} ${hy + 22} q-10 8 -12 20`, shade(skin, .35), 3) : ""), 0, shoulder);

  const open = expression === "surprised" ? 17 : expression === "tired" ? 7 : expression === "happy" ? 11 : 13;
  const eye = (side: number) => oval(side * 30, hy - 4, 16, open, "#fdfaf5", 4)
    + `<circle cx="${side * 29}" cy="${hy - 3}" r="${Math.min(9, open)}" fill="${eyes}"/><circle cx="${side * 29 + 3}" cy="${hy - 7}" r="3" fill="#fff"/>`
    + (expression === "tired" ? line(`M${side * 30 - 17} ${hy - 9} h34`, shade(skin, .25), 7) + line(`M${side * 30 - 12} ${hy + 14} q12 6 24 0`, shade(skin, .3), 3) : "")
    + (expression === "teary" ? `<path d="M${side * 38} ${hy + 10} q-9 16 0 22 q9 -6 0 -22Z" fill="#9fd8ff" stroke="#3f74b5" stroke-width="2"/>` : "");
  const brow = (side: number) => {
    const inner = expression === "sad" || expression === "worried" || expression === "teary" ? -12 : expression === "surprised" ? -10 : 0;
    const outer = expression === "surprised" ? -10 : expression === "sad" || expression === "teary" ? 4 : 0;
    return line(`M${side * 14} ${hy - 28 + inner} Q${side * 30} ${hy - 36 + (inner + outer) / 2} ${side * 47} ${hy - 28 + outer}`, d.body === "elder" ? hair : shade(hair, 0), 7);
  };
  const my = hy + 50;
  const mouth = expression === "happy" ? path(`M-28 ${my - 6} Q0 ${my + 30} 28 ${my - 6} Q0 ${my + 4} -28 ${my - 6} Z`, "#7a2630", 4)
    : expression === "surprised" ? oval(0, my + 4, 12, 16, "#7a2630", 4)
    : expression === "sad" || expression === "teary" ? line(`M-20 ${my + 10} Q0 ${my - 8} 20 ${my + 10}`)
    : expression === "worried" ? line(`M-20 ${my + 4} q10 -9 20 0 t20 0`)
    : expression === "tired" ? line(`M-16 ${my + 6} Q0 ${my} 16 ${my + 6}`) : line(`M-18 ${my} Q0 ${my + 12} 18 ${my}`);
  const beard = d.beard === "beard" ? path(`M${-R * .82} ${hy + 22} Q${-R * .7} ${hy + R + 30} 0 ${hy + R + 34} Q${R * .7} ${hy + R + 30} ${R * .82} ${hy + 22} Q34 ${my + 26} 20 ${my - 8} Q0 ${my - 18} -20 ${my - 8} Q-34 ${my + 26} ${-R * .82} ${hy + 22} Z`, hair)
    : d.beard === "moustache" ? path(`M-30 ${my - 4} Q-12 ${my - 24} 0 ${my - 12} Q12 ${my - 24} 30 ${my - 4} Q10 ${my - 8} 0 ${my - 8} Q-10 ${my - 8} -30 ${my - 4} Z`, hair, 3) : "";

  const cap = `M${-R - 3} ${hy - 6} C${-R - 6} ${hy - R - 36} ${R + 6} ${hy - R - 36} ${R + 3} ${hy - 6} Q${R - 12} ${hy - R * .55} ${R * .45} ${hy - R * .62} Q0 ${hy - R * .5} ${-R * .45} ${hy - R * .62} Q${-R + 12} ${hy - R * .55} ${-R - 3} ${hy - 6} Z`;
  const behind = d.hairStyle === "long" ? path(`M${-R - 8} ${hy - 20} Q${-R - 34} ${hy + R + 40} ${-R + 24} ${hy + R + 34} L${R - 24} ${hy + R + 34} Q${R + 34} ${hy + R + 40} ${R + 8} ${hy - 20} Z`, hair)
    : d.hairStyle === "bun" ? oval(0, hy - R - 24, 34, 30, hair) : d.hairStyle === "braids" ? [-1, 1].map(s => [0, 1, 2, 3].map(i => oval(s * (R + 4), hy + 14 + i * 27, 14, 17, hair, 4)).join("")).join("") : "";
  const front = d.hairStyle === "bald" ? line(`M${-R + 6} ${hy - 20} q6 -18 20 -26 M${R - 6} ${hy - 20} q-6 -18 -20 -26`, hair, 9)
    : d.hairStyle === "curly" ? [-70, -46, -18, 14, 44, 68].map((x, i) => oval(x * R / 76, hy - R + 4 + Math.abs(i - 2.5) * 11, 24, 22, hair, 4)).join("") + path(cap, hair, 3)
    : path(cap, hair) + line(`M-36 ${hy - R - 8} q18 -10 36 -4`, shade(hair, -.0), 3);

  const hat = d.accessory === "apron and baker’s hat" ? path(`M-52 ${hy - R + 2} L-56 ${hy - R - 36} C-96 ${hy - R - 74} -44 ${hy - R - 116} -16 ${hy - R - 88} C0 ${hy - R - 126} 48 ${hy - R - 112} 46 ${hy - R - 84} C92 ${hy - R - 100} 92 ${hy - R - 44} 56 ${hy - R - 34} L52 ${hy - R + 2} Z`, acc)
    : d.accessory === "cap" ? path(`M${-R} ${hy - R * .55} C${-R} ${hy - R - 40} ${R} ${hy - R - 40} ${R} ${hy - R * .55} Z`, acc) + path(`M${R - 14} ${hy - R * .55} q44 0 56 16 q-30 6 -62 -4 Z`, acc) : "";
  const glasses = d.accessory === "glasses" ? [-30, 30].map(x => `<circle cx="${x}" cy="${hy - 4}" r="22" fill="none" stroke="${INK}" stroke-width="5"/>`).join("") + line(`M-8 ${hy - 6} q8 -5 16 0`) : "";
  const apron = d.accessory.startsWith("apron") ? path(`M-34 ${shoulder + 42} L34 ${shoulder + 42} L${b.shoulder - 6} ${hip + 70} L${-b.shoulder + 6} ${hip + 70} Z`, acc) + line(`M-34 ${shoulder + 42} L-30 ${shoulder} M34 ${shoulder + 42} L30 ${shoulder}`, acc, 9) + rect(-24, hip - 24, 48, 30, shade(acc, .08), 6, 3) : "";
  const accessory = ACCESSORIES.includes(d.accessory) ? d.accessory : "none";

  const upper = part("hair", behind, 0, hy) + torso + (apron ? part("accessory", apron, 0, shoulder) : "") + arm(-1, p.la) + arm(1, p.ra)
    + head + part("eyebrows", brow(-1) + brow(1), 0, hy - 30) + part("eyes", eye(-1) + eye(1), 0, hy) + part("mouth", mouth, 0, my) + (beard ? part("hair", beard, 0, my) : "")
    + part("hair", front, 0, hy - R) + (accessory !== "none" && (hat || glasses) ? part("accessory", hat + glasses, 0, hy) : "");
  // The drop lowers the whole figure when sitting.
  return `<g transform="scale(${b.scale}) translate(0 ${p.drop})">${leg(-1, p.ll)}${leg(1, p.rl)}<g transform="rotate(${b.lean} 0 ${hip})">${upper}</g></g>`;
}
/** Head height above the feet, used to frame close shots. */
export function headHeight(d: CharacterDrawing, pose: Pose = "standing") {
  const b = BUILD[d.body] ?? BUILD.adult;
  return (Math.round(92 * b.leg) + Math.round(96 * b.leg) + 14 + 150 + b.head + 8 - (POSE[pose] ?? POSE.standing).drop) * b.scale;
}

/* ---------- props. Local space: bottom centre at 0,0. ---------- */
const loaf = (fill: string) => path("M-52 0 Q-66 -44 -28 -50 Q0 -62 30 -50 Q66 -44 52 0 Z", fill) + line("M-26 -44 l-8 20 M2 -50 l-8 22 M30 -44 l-8 20", shade(fill, .35), 5);
const PROP: Record<PropName, (c: string | undefined) => string> = {
  bread: c => loaf(c ?? "#d99a4e"),
  "bread piece": c => path("M-32 0 Q-38 -38 -4 -42 Q24 -46 32 -28 L18 -18 L28 -6 L16 0 Z", c ?? "#e5b36b"),
  "food package": c => rect(-44, -62, 88, 62, c ?? "#c8a070", 8) + line("M0 -62 V0 M-44 -38 H44", "#8a3f32", 7) + path("M0 -62 q-26 -26 -26 -4 Z M0 -62 q26 -26 26 -4 Z", "#b8433a", 3),
  plate: c => oval(0, -9, 68, 14, c ?? "#eeeae2") + oval(0, -11, 42, 7, "#d9d4c8", 3),
  cup: c => rect(-18, -40, 36, 40, c ?? "#5f8f8a", 6) + line("M18 -30 q20 6 0 18"),
  pot: c => path("M-46 -54 H46 L38 0 H-38 Z", c ?? "#4c4a52") + oval(0, -54, 48, 9, "#6b6972") + line("M-46 -40 h-14 M46 -40 h14", INK, 8),
  lamp: c => rect(-22, -14, 44, 14, c ?? "#8a6a3a", 4) + path("M-16 -14 Q-28 -46 0 -62 Q28 -46 16 -14 Z", "#ffe7a0") + oval(0, -34, 6, 14, "#ff9d3a", 0) + line("M-18 -64 H18"),
  coins: c => [-22, 4, 24].map((x, i) => oval(x, -7 - (i === 1 ? 7 : 0), 15, 8, c ?? "#d9b13b", 3)).join(""),
  table: c => rect(-190, -156, 380, 30, c ?? "#a86b3f", 8) + rect(-160, -126, 26, 126, shade(c ?? "#a86b3f", .15)) + rect(134, -126, 26, 126, shade(c ?? "#a86b3f", .15)),
  chair: c => rect(-52, -190, 104, 100, c ?? "#94603a", 10) + rect(-58, -96, 116, 22, c ?? "#94603a", 6) + rect(-52, -74, 16, 74, shade(c ?? "#94603a", .2)) + rect(36, -74, 16, 74, shade(c ?? "#94603a", .2)),
  stool: c => rect(-56, -92, 112, 22, c ?? "#94603a", 8) + line("M-40 -70 L-52 0 M40 -70 L52 0", shade(c ?? "#94603a", .2), 18),
  bed: c => rect(-200, -170, 30, 170, "#7a4a2c", 8) + rect(-176, -92, 376, 62, c ?? "#5d7fa8", 14) + rect(-160, -124, 100, 40, "#f1eee6", 18) + rect(-176, -34, 376, 20, "#7a4a2c") + rect(174, -34, 22, 34, "#7a4a2c"),
  shelf: c => rect(-170, -18, 340, 18, c ?? "#8a5a3b", 4) + line("M-130 0 l24 34 M130 0 l-24 34", INK, 8),
  window: c => rect(-112, -212, 224, 212, "#7a4a2c", 8) + rect(-94, -194, 188, 176, c ?? "#a9d4f0") + line("M0 -194 V-18 M-94 -106 H94", "#7a4a2c", 12) + rect(-124, -6, 248, 18, "#8f5a35", 4),
  door: c => rect(-98, -390, 196, 390, "#5f3a24", 8) + rect(-80, -372, 160, 372, c ?? "#8f5a35") + rect(-58, -348, 116, 130, shade(c ?? "#8f5a35", .12), 4, 3) + rect(-58, -190, 116, 150, shade(c ?? "#8f5a35", .12), 4, 3) + oval(52, -200, 11, 11, "#d9b13b", 3),
  counter: c => rect(-300, -230, 600, 40, "#d7a46b", 8) + rect(-284, -190, 568, 190, c ?? "#8f5a35", 4) + [-270, -86, 98].map(x => rect(x, -168, 170, 146, shade(c ?? "#8f5a35", .14), 6, 3)).join(""),
  "bread basket": c => `<g transform="translate(-42 -40)">${loaf("#d99a4e")}</g><g transform="translate(40 -46) rotate(12)">${loaf("#c9853c")}</g>` + path("M-92 -50 H92 L70 0 H-70 Z", c ?? "#a77a45") + line("M-80 -34 H80 M-74 -17 H74", "#6e4b28", 4),
  oven: c => path("M-160 0 V-230 Q0 -370 160 -230 V0 Z", c ?? "#b56a4c") + path("M-92 0 V-130 Q0 -210 92 -130 V0 Z", "#2b1b16") + path("M-56 -6 Q-70 -80 -20 -66 Q-12 -130 20 -72 Q74 -98 54 -6 Z", "#ff8a2a", 3) + path("M-28 -6 Q-30 -60 4 -44 Q34 -64 26 -6 Z", "#ffd24a", 0),
  "shop sign": c => rect(-190, -96, 380, 96, c ?? "#7a3b2c", 16) + `<g transform="translate(0 -24)">${loaf("#e9b063")}</g>` + [-135, 135].map(x => oval(x, -48, 20, 20, "#f0c98a", 3)).join(""),
  "broken shelter": c => line("M-170 0 V-330 M160 0 L172 -262", "#6b4a30", 24) + path("M-236 -312 L-10 -384 L236 -270 L222 -236 L150 -262 L128 -236 L96 -276 L40 -300 L56 -318 L22 -334 L-220 -270 Z", c ?? "#8a8f98") + line("M-170 -205 L-100 -298 M168 -212 L120 -258", "#6b4a30", 9) + rect(-150, -62, 260, 20, "#94603a", 6) + line("M-120 -42 V0 M80 -42 V0", "#6b4a30", 14),
  bench: c => rect(-150, -88, 300, 24, c ?? "#94603a", 8) + rect(-150, -150, 300, 22, c ?? "#94603a", 8) + line("M-120 -64 V0 M120 -64 V0 M-130 -130 V-88 M130 -130 V-88", "#5f3a24", 14),
  tree: c => path("M-30 0 Q-16 -130 -34 -220 H30 Q14 -120 34 0 Z", "#7a5236") + [[-90, -250, 80], [70, -260, 90], [-20, -350, 105], [-10, -240, 90]].map(([x, y, r]) => oval(x, y, r, r * .85, c ?? "#4f9150")).join(""),
  house: c => rect(-160, -250, 320, 250, c ?? "#d9a066") + path("M-200 -246 L0 -380 L200 -246 Z", "#9c4a38") + rect(-44, -130, 76, 130, "#6b4a30", 4) + rect(62, -176, 66, 66, "#a9d4f0", 4) + rect(-128, -176, 66, 66, "#a9d4f0", 4),
  "street lamp": c => line("M0 0 V-360 q0 -36 46 -36", c ?? "#4c4a52", 16) + path("M28 -396 h44 l-8 34 h-28 Z", "#ffe7a0"),
  puddle: c => `<ellipse cx="0" cy="-10" rx="130" ry="20" fill="${c ?? "#7fa9c9"}" opacity=".75"/>` + line("M-60 -12 h52 M20 -6 h40", "#d9ecf8", 4),
  cloud: c => path("M-130 0 Q-168 -52 -92 -58 Q-84 -118 -14 -96 Q34 -142 78 -82 Q150 -90 132 -28 Q150 4 100 0 Z", c ?? "#ffffff", 3),
  sun: c => `<circle cx="0" cy="-70" r="105" fill="#ffe08a" opacity=".45"/>` + oval(0, -70, 66, 66, c ?? "#ffd24a", 3),
  blackboard: c => rect(-270, -260, 540, 260, "#8a5a3b", 8) + rect(-250, -240, 500, 220, c ?? "#2f5a48") + line("M-200 -180 h150 M-200 -130 h250 M80 -180 h90", "#e8efe6", 6),
  "market stall": c => line("M-170 0 V-300 M170 0 V-300", "#6b4a30", 14) + path("M-210 -290 L-170 -370 H170 L210 -290 Z", c ?? "#b8433a") + rect(-190, -120, 380, 30, "#a86b3f", 6) + rect(-170, -90, 340, 90, "#8f5a35") + [-130, -80, -30, 40, 90, 140].map(x => oval(x, -138, 26, 22, "#d9533b", 3)).join(""),
  river: c => path("M-830 -90 Q-400 -130 0 -90 Q420 -50 830 -100 V60 Q400 100 0 62 Q-420 30 -830 70 Z", c ?? "#4f8fc0") + line("M-520 -30 h90 M-80 -5 h120 M360 -35 h80", "#cfe8fa", 6),
  bird: c => line("M-42 -16 Q-20 -40 0 -14 Q20 -40 42 -16", c ?? INK, 8),
};
export const prop = (name: PropName, colour?: string) => (PROPS.includes(name) ? PROP[name](colour ? col(colour) : undefined) : "");

const placed = (i: { x: number; y: number; scale: number; rotate: number; flip?: boolean }, svg: string, id: string) => {
  const s = num(i.scale, 1, .1, 6);
  return `<g id="${id.replace(/[^\w-]/g, "")}" transform="translate(${num(i.x)} ${num(i.y)}) rotate(${num(i.rotate, 0, -360, 360)}) scale(${i.flip ? -s : s} ${s})">${svg}</g>`;
};

/* ---------- places ---------- */
const SKY = { day: ["#6db3e8", "#d5efff"], morning: ["#f7b267", "#ffe9bd"], evening: ["#6a5a9c", "#f29e75"], night: ["#0f1530", "#2b3a66"] };
function backdrop(e: EnvironmentDrawing): string {
  const back = col(e.back, "#8fa3c0"), ground = col(e.ground, "#6d5a4a"), indoor = ["room", "bakery inside", "classroom"].includes(e.template);
  const [top, low] = e.rain && e.time !== "night" ? ["#56657c", "#9aa9bd"] : SKY[e.time] ?? SKY.day;
  if (indoor) return `<rect width="1600" height="900" fill="${back}"/><rect y="660" width="1600" height="240" fill="${ground}"/>` + line("M0 660 H1600", INK, 6)
    + [700, 752, 820].map(y => line(`M0 ${y} H1600`, shade(ground, .18), 3)).join("") + (e.template === "room" ? line("M120 90 l40 26 l-14 30 M1180 560 l30 -12 l24 22", shade(back, .2), 4) : line("M0 560 H1600", shade(back, .12), 8));
  return `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${low}"/></linearGradient></defs><rect width="1600" height="900" fill="url(#sky)"/>`
    + path("M-20 640 Q300 520 640 610 Q980 500 1620 610 V700 H-20 Z", e.time === "night" ? "#1f3138" : "#6fa268", 0)
    + `<rect y="640" width="1600" height="260" fill="${ground}"/>` + line("M0 640 H1600", INK, 5) + path("M0 760 H1600 V862 H0 Z", shade(ground, .16), 0);
}
const rainOver = (indoor: boolean, items: Item[]) => {
  const drops = (x0: number, y0: number, w: number, h: number, n: number) => Array.from({ length: n }, (_, i) => { const x = x0 + (i * 137) % w, y = y0 + (i * 89) % h; return `M${x} ${y} l-9 26`; }).join(" ");
  if (!indoor) return `<g opacity=".55">${line(drops(20, 0, 1580, 860, 150), "#dcebff", 3)}</g>`;
  return items.filter(i => i.prop === "window" && !i.hidden).map(i => { const s = num(i.scale, 1, .1, 6); return `<g opacity=".8">${line(drops(num(i.x) - 85 * s, num(i.y) - 190 * s, 170 * s, 145 * s, 16), "#4f7fae", 3)}</g>`; }).join("");
};

export interface Actor { key: string; drawing: CharacterDrawing }
export interface Stage { environment?: EnvironmentDrawing; layers: Layer[]; actors: Record<string, Actor>; view?: [number, number, number, number]; caption?: string }

/** The whole picture for one shot: the place, then the layers from back to front. */
export function stage({ environment: e, layers, actors, view = [0, 0, 1600, 900], caption }: Stage): string {
  const v = view.map(n => num(n, 0));
  const indoor = ["room", "bakery inside", "classroom"].includes(e?.template ?? "");
  const scenery = e ? backdrop(e) + e.items.filter(i => !i.hidden && !i.front).map(i => placed(i, prop(i.prop, i.colour), `item-${i.id}`)).join("") : `<rect width="1600" height="900" fill="#3a4154"/><rect y="660" width="1600" height="240" fill="#2f3545"/>`;
  const front = e ? e.items.filter(i => i.front && !i.hidden).map(i => placed(i, prop(i.prop, i.colour), `item-${i.id}`)).join("") : "";
  const people = layers.filter(l => !l.hidden).map(l => {
    if (l.type === "prop") return placed(l, prop(l.ref as PropName, l.colour), `layer-${l.id}`);
    const a = actors[l.ref];
    return a ? placed(l, character(a.drawing, l.pose, l.expression, a.key), `layer-${l.id}`) : "";
  }).join("");
  const night = e?.time === "night" ? `<rect width="1600" height="900" fill="#0b1440" opacity=".35"/>` : "";
  const text = caption ? `<rect x="${v[0]}" y="${v[1]}" width="${v[2]}" height="${v[3]}" fill="#0a0d14" opacity=".62"/><text x="${v[0] + v[2] / 2}" y="${v[1] + v[3] / 2}" fill="#fff" font-family="sans-serif" font-weight="700" font-size="${Math.min(64, v[2] / Math.max(12, caption.length * .62))}" text-anchor="middle">${caption.replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`)}</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.join(" ")}" width="640" height="360" preserveAspectRatio="xMidYMid slice">${scenery}${people}${front}${e?.rain ? rainOver(indoor, e.items) : ""}${night}${text}</svg>`;
}
export const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
