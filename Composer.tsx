"use client";
import { useState } from "react";
import type { Project, Shot } from "./core.ts";
import * as d from "./drawing.ts";
import { character, stage, svgUrl } from "./render.ts";
import { compositionOf, shotPicture } from "./compose.ts";

const Choice = ({ label, value, options, onPick }: { label: string; value: string; options: readonly string[]; onPick: (v: string) => void }) =>
  <label>{label}<select value={value} onChange={e => onPick(e.target.value)}>{options.map(o => <option key={o}>{o}</option>)}</select></label>;
const Preview = ({ svg, alt, figure }: { svg: string; alt: string; figure?: boolean }) => <div className={figure ? "preview figure" : "preview"}><img src={svgUrl(svg)} alt={alt} /></div>;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v * 100) / 100));

type Placed = { x: number; y: number; scale: number; rotate: number; hidden?: boolean };
/** Buttons to move, size, turn and hide one thing. */
function Pad<T extends Placed>({ name, value: v, change }: { name: string; value: T; change: (patch: Partial<Placed>) => void }) {
  const button = (label: string, say: string, patch: Partial<Placed>) => <button type="button" aria-label={`${say} ${name}`} onClick={() => change(patch)}>{label}</button>;
  return <div className="pad">
    {button("← Left", "Move left", { x: clamp(v.x - 60, 0, 1600) })}{button("→ Right", "Move right", { x: clamp(v.x + 60, 0, 1600) })}
    {button("↑ Up", "Move up", { y: clamp(v.y - 40, 0, 1100) })}{button("↓ Down", "Move down", { y: clamp(v.y + 40, 0, 1100) })}
    {button("Bigger", "Bigger", { scale: clamp(v.scale * 1.12, .2, 5) })}{button("Smaller", "Smaller", { scale: clamp(v.scale / 1.12, .2, 5) })}
    {button("⟳ Turn", "Turn", { rotate: (v.rotate + 15) % 360 })}{button(v.hidden ? "Show" : "Hide", v.hidden ? "Show" : "Hide", { hidden: !v.hidden })}
  </div>;
}

export function ShotComposer({ project: p, shot, save }: { project: Project; shot: Shot; save: (c: d.Composition | undefined) => void }) {
  const [open, setOpen] = useState(false);
  const layers = open ? compositionOf(p, shot).layers : [];
  const set = (next: d.Layer[]) => save({ version: 1, layers: next });
  const change = (id: string, patch: Partial<d.Layer>) => set(layers.map(l => (l.id === id ? { ...l, ...patch } : l)));
  const order = (i: number, by: number) => { const next = [...layers]; [next[i], next[i + by]] = [next[i + by], next[i]]; set(next); };
  const add = (ref: string, type: d.Layer["type"]) => set([...layers, { id: crypto.randomUUID(), type, ref, x: 800, y: type === "prop" ? 780 : 850, scale: type === "prop" ? 1 : 1.3, rotate: 0, pose: "standing", expression: "neutral" }]);
  const nameOf = (l: d.Layer) => (l.type === "prop" ? l.ref : p.characters.find(c => c.id === l.ref)?.name ?? "Removed character");
  const drawn = open ? shotPicture(p, shot).svg : undefined;
  return <details onToggle={e => setOpen(e.currentTarget.open)}><summary>Arrange picture {shot.composition ? "(changed by me)" : "(automatic)"}</summary>
    {open && <>
      {drawn ? <Preview svg={drawn} alt="Picture being arranged" /> : <p>No drawing yet. Use “Build drawings from the script” above.</p>}
      {!!shot.imageIds.length && <p>This shot shows your own picture. Remove it under “Edit shot” to show the drawing instead.</p>}
      <small>Listed from back to front. This is a planning picture, not animation.</small>
      {layers.map((l, i) => <div className="layer" key={l.id}><b>{nameOf(l)}</b>
        <Pad name={nameOf(l)} value={l} change={patch => change(l.id, patch)} />
        <div className="pad">
          <button type="button" disabled={!i} onClick={() => order(i, -1)}>Send back</button>
          <button type="button" disabled={i === layers.length - 1} onClick={() => order(i, 1)}>Bring front</button>
          <button type="button" onClick={() => change(l.id, { flip: !l.flip })}>Flip</button>
          <button type="button" onClick={() => set(layers.filter(x => x.id !== l.id))}>Remove</button>
        </div>
        {l.type === "character" && <><Choice label="Pose" value={l.pose ?? "standing"} options={d.POSES} onPick={v => change(l.id, { pose: v as d.Pose })} />
          <Choice label="Face" value={l.expression ?? "neutral"} options={d.EXPRESSIONS} onPick={v => change(l.id, { expression: v as d.Expression })} /></>}
      </div>)}
      <label>Add a character<select value="" onChange={e => e.target.value && add(e.target.value, "character")}><option value="">Choose…</option>{p.characters.filter(c => c.drawing).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Add an object<select value="" onChange={e => e.target.value && add(e.target.value, "prop")}><option value="">Choose…</option>{d.PROPS.map(x => <option key={x}>{x}</option>)}</select></label>
      {shot.composition && <button type="button" onClick={() => { if (confirm("Go back to the automatic picture? Your arrangement will be lost.")) save(undefined); }}>Reset to automatic</button>}
    </>}
  </details>;
}

export function CharacterEditor({ name, drawing: c, description, save }: { name: string; drawing?: d.CharacterDrawing; description: string; save: (c: d.CharacterDrawing) => void }) {
  const [pose, setPose] = useState<d.Pose>("standing"), [face, setFace] = useState<d.Expression>("neutral"), [part, setPart] = useState<d.Part>("hair");
  if (!c) return <p><button type="button" className="main" onClick={() => save(d.characterFrom(description))}>Draw {name} from the description</button></p>;
  const set = (patch: Partial<d.CharacterDrawing>) => save({ ...c, ...patch });
  const piece = c.parts[part] ?? {};
  const setPiece = (patch: { hidden?: boolean; scale?: number }) => set({ parts: { ...c.parts, [part]: { ...piece, ...patch } } });
  return <details className="drawing"><summary>Edit drawing of {name}</summary>
    <Preview figure alt={`Drawing of ${name}`} svg={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-240 -620 480 640" width="360" height="480">${character(c, pose, face, "edit")}</svg>`} />
    {!!c.assumed.length && <p>Not in your description, so a default was used: {c.assumed.join(", ")}.</p>}
    <Choice label="Try a pose" value={pose} options={d.POSES} onPick={v => setPose(v as d.Pose)} />
    <Choice label="Try a face" value={face} options={d.EXPRESSIONS} onPick={v => setFace(v as d.Expression)} />
    <Choice label="Age group" value={c.body} options={d.BODIES} onPick={v => set({ body: v as d.CharacterDrawing["body"] })} />
    <Choice label="Hair style" value={c.hairStyle} options={d.HAIR} onPick={v => set({ hairStyle: v as d.CharacterDrawing["hairStyle"] })} />
    <Choice label="Beard" value={c.beard} options={d.BEARDS} onPick={v => set({ beard: v as d.CharacterDrawing["beard"] })} />
    <Choice label="Top" value={c.top} options={d.TOPS} onPick={v => set({ top: v as d.CharacterDrawing["top"] })} />
    <Choice label="Bottom" value={c.bottom} options={d.BOTTOMS} onPick={v => set({ bottom: v as d.CharacterDrawing["bottom"] })} />
    <Choice label="Footwear" value={c.footwear} options={d.FOOTWEAR} onPick={v => set({ footwear: v as d.CharacterDrawing["footwear"] })} />
    <Choice label="Extra" value={c.accessory} options={d.ACCESSORIES} onPick={v => set({ accessory: v as d.CharacterDrawing["accessory"] })} />
    <div className="pad">{d.COLOURS.map(k => <label key={k}>{k}<input type="color" value={c.colours[k]} onChange={e => set({ colours: { ...c.colours, [k]: e.target.value } })} /></label>)}</div>
    <Choice label="One body part" value={part} options={d.PARTS} onPick={v => setPart(v as d.Part)} />
    <div className="pad">
      <button type="button" onClick={() => setPiece({ scale: clamp((piece.scale ?? 1) + .1, .5, 1.6) })}>Bigger</button>
      <button type="button" onClick={() => setPiece({ scale: clamp((piece.scale ?? 1) - .1, .5, 1.6) })}>Smaller</button>
      <button type="button" onClick={() => setPiece({ hidden: !piece.hidden })}>{piece.hidden ? "Show" : "Hide"}</button>
      <button type="button" onClick={() => set({ parts: {} })}>Reset parts</button>
    </div>
  </details>;
}

export function PlaceEditor({ name, drawing: e, save }: { name: string; drawing?: d.EnvironmentDrawing; save: (e: d.EnvironmentDrawing) => void }) {
  const [pick, setPick] = useState("");
  if (!e) return <label>Draw this place<select value="" onChange={x => x.target.value && save(d.environmentFrom(x.target.value as d.EnvironmentDrawing["template"]))}><option value="">Choose a starting point…</option>{d.TEMPLATES.map(t => <option key={t}>{t}</option>)}</select></label>;
  const set = (patch: Partial<d.EnvironmentDrawing>) => save({ ...e, ...patch });
  const item = e.items.find(i => i.id === pick);
  const change = (patch: Partial<d.Item>) => set({ items: e.items.map(i => (i.id === pick ? { ...i, ...patch } : i)) });
  return <details className="drawing"><summary>Edit drawing of {name}</summary>
    <Preview alt={`Drawing of ${name}`} svg={stage({ environment: e, layers: [], actors: {} })} />
    <Choice label="Time of day" value={e.time} options={d.TIMES} onPick={v => set({ time: v as d.EnvironmentDrawing["time"] })} />
    <label className="check"><input type="checkbox" checked={e.rain} onChange={x => set({ rain: x.target.checked })} />Rain</label>
    <div className="pad"><label>Wall or far<input type="color" value={e.back} onChange={x => set({ back: x.target.value })} /></label><label>Ground<input type="color" value={e.ground} onChange={x => set({ ground: x.target.value })} /></label></div>
    <label>Change one object<select value={pick} onChange={x => setPick(x.target.value)}><option value="">Choose…</option>{e.items.map((i, n) => <option key={i.id} value={i.id}>{n + 1}. {i.prop}{i.hidden ? " (hidden)" : ""}</option>)}</select></label>
    {item && <><Pad name={item.prop} value={item} change={change} />
      <label className="check"><input type="checkbox" checked={!!item.front} onChange={x => change({ front: x.target.checked })} />In front of people</label>
      <button type="button" onClick={() => { set({ items: e.items.filter(i => i.id !== pick) }); setPick(""); }}>Remove object</button></>}
    <label>Add an object<select value="" onChange={x => { if (!x.target.value) return; const added = d.newItem(x.target.value as d.PropName); set({ items: [...e.items, added] }); setPick(added.id); }}><option value="">Choose…</option>{d.PROPS.map(x => <option key={x}>{x}</option>)}</select></label>
  </details>;
}
