/** AnimForge's own artwork and animation document. No rendering library depends on it. */
export const PROPS = ["x", "y", "r", "s", "o", "v"] as const;
export type Prop = (typeof PROPS)[number];
export interface Key { t: number; v: number }
export interface Node { id: string; name: string; parent?: string; art: string; x: number; y: number; r: number; s: number; o: number; v: number; px: number; py: number; tracks: Partial<Record<Prop, Key[]>> }
export interface Doc { schema: 1; duration: number; nodes: Node[] }

export const node = (id: string, art = "", more: Partial<Node> = {}): Node => ({ id, name: id, art, x: 0, y: 0, r: 0, s: 1, o: 1, v: 1, px: 0, py: 0, tracks: {}, ...more });
/** Value at any time: smooth between keys; visibility switches instantly. */
export function valueAt(n: Node, p: Prop, t: number): number {
  const k = n.tracks[p];
  if (!k?.length) return n[p];
  const i = k.findIndex(key => key.t > t);
  if (i === 0) return k[0].v;
  if (i < 0) return k[k.length - 1].v;
  const a = k[i - 1], b = k[i], u = (t - a.t) / (b.t - a.t);
  return p === "v" ? a.v : a.v + (b.v - a.v) * u * u * (3 - 2 * u);
}
export const setKey = (n: Node, p: Prop, t: number, v: number): Node =>
  ({ ...n, tracks: { ...n.tracks, [p]: [...(n.tracks[p] ?? []).filter(k => Math.abs(k.t - t) > .01), { t, v }].sort((a, b) => a.t - b.t) } });
export function setParent(d: Doc, id: string, parent?: string): Doc {
  for (let up = parent; up; up = d.nodes.find(n => n.id === up)?.parent) if (up === id) throw new Error("A part cannot be inside itself.");
  return { ...d, nodes: d.nodes.map(n => n.id === id ? { ...n, parent } : n) };
}
export const remove = (d: Doc, id: string): Doc => {
  const parent = d.nodes.find(n => n.id === id)?.parent;
  return { ...d, nodes: d.nodes.filter(n => n.id !== id).map(n => n.parent === id ? { ...n, parent } : n) };
};
const safe = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** The single evaluator used by playback and, later, export. Children move with parents. */
export function frame(d: Doc, t: number): string {
  const draw = (parent?: string): string => d.nodes.filter(n => n.parent === parent).map(n => {
    const at = (p: Prop) => +valueAt(n, p, t).toFixed(3);
    if (!at("v")) return "";
    return `<g data-id="${safe(n.id)}" opacity="${at("o")}" transform="translate(${at("x") + n.px} ${at("y") + n.py}) rotate(${at("r")}) scale(${at("s")}) translate(${-n.px} ${-n.py})">${n.art}${draw(n.id)}</g>`;
  }).join("");
  return draw();
}
export function parseDoc(json: string, clean: (art: string) => string): Doc {
  const d = JSON.parse(json);
  if (d?.schema !== 1 || !(d.duration > 0) || !Array.isArray(d.nodes) || !d.nodes.every((n: any) => typeof n?.id === "string" && typeof n.art === "string" && PROPS.every(p => Number.isFinite(n[p])))) throw new Error("That is not an AnimForge animation file.");
  return { ...d, nodes: d.nodes.map((n: Node) => ({ ...n, art: clean(n.art), tracks: n.tracks ?? {} })) };
}
/** Technical demonstration built only from ordinary parts and keys. */
export function demo(): Doc {
  const line = (x1: number, y1: number, x2: number, y2: number, c: string) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="18" stroke-linecap="round" fill="none"/>`;
  const keys = (n: Node, p: Prop, list: number[][]) => list.reduce((m, [t, v]) => setKey(m, p, t, v), n);
  const swing = (n: Node, sign: number) => keys(n, "r", [0, 1, 2, 3, 4].map(i => [i, i === 0 || i === 4 ? 0 : (i % 2 ? 28 : -28) * sign]));
  const body = keys(node("body"), "x", [[0, -120], [4, 250]]);
  const part = (id: string, art: string, px: number, py: number) => node(id, art, { parent: "body", px, py });
  const arm = keys(part("near-arm", line(100, 165, 120, 235, "#e8a13a"), 100, 165), "r", [[0, 0], [4, 0], [5, -130], [6, -160], [7, -120], [8, -160], [9, 0]]);
  return { schema: 1, duration: 10, nodes: [body,
    swing(part("far-leg", line(100, 240, 100, 320, "#33415c"), 100, 240), -1),
    swing(part("far-arm", line(100, 165, 80, 235, "#b97d25"), 100, 165), 1),
    part("torso", line(100, 165, 100, 235, "#e8a13a"), 100, 235),
    swing(part("near-leg", line(100, 240, 100, 320, "#46598a"), 100, 240), 1),
    part("head", `<circle cx="100" cy="115" r="35" fill="#c98d65"/><circle cx="112" cy="108" r="4" fill="#222"/>`, 100, 150),
    keys(node("mouth", `<ellipse cx="114" cy="130" rx="8" ry="6" fill="#4a1c1c"/>`, { parent: "head", px: 114, py: 130, s: .4 }), "s", [[5, .4], [5.3, 1], [5.6, .4], [5.9, 1], [6.2, .4], [6.5, 1], [7, .4]]),
    arm,
    keys(node("lamp", `<path d="M500 0V90" stroke="#888" stroke-width="3"/><path d="M475 115L490 90H510L525 115Z" fill="#f4d35e"/>`, { px: 500 }), "r", [0, 1.7, 3.4, 5, 6.7, 8.4, 10].map((t, i) => [t, i % 2 ? -14 : 14])),
  ] };
}
