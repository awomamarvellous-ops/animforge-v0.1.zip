"use client";
import { approve, KINDS, nameKey, type Kind, type Line, type Project, type Scene } from "./core.ts";
import * as edit from "./breakdown.ts";
import { mmss, sceneTime, SOURCE_LABEL, timing } from "./timing.ts";
import { TextEditor } from "./fields.tsx";

const KIND_LABEL: Record<Kind, string> = { action: "action", dialogue: "dialogue", narration: "narration", direction: "acting note", camera: "camera", sound: "sound", music: "music", onscreen: "on-screen text", pause: "pause", transition: "transition", note: "note" };
const reading = (l: { kind: Kind; speaker?: string }) => `${KIND_LABEL[l.kind]}${l.speaker ? ` (${l.speaker})` : ""}`;

interface Props { project: Project; save: (p: Project) => void; guard: (f: () => unknown) => void; wpm: number; stale: boolean }
export default function BreakdownView({ project: p, save, guard, wpm, stale }: Props) {
  const b = p.breakdown!, t = timing(p, wpm);
  const apply = (f: () => Project) => guard(() => save(f()));
  const who = (kind: Kind, current?: string) => (kind === "dialogue" ? prompt("Who says this?", current ?? "") ?? "" : current);
  const displayName = (key: string) => p.characters.find(c => nameKey(c.name) === key)?.name ?? key;
  const removed = b.removed ? b.removed.scenes.length + b.removed.lines.length + b.removed.characters.length : 0;

  const line = (l: Line) => <div className="sheet line" key={l.id}><span>{l.origin === "user" ? "+" : l.n}</span>
    <div><p>{l.speaker && <b>{l.speaker} </b>}{l.text}</p>
      {l.origin === "user" && <small>added by me</small>}
      {l.scriptText !== undefined && <small>edited by me · script says: {l.scriptText}</small>}
      {l.textConflict && <><p role="alert">Your wording is kept, but this script line has changed.</p>
        <div className="row"><button onClick={() => save(edit.confirmLine(p, l.id))}>Keep mine</button><button onClick={() => save(edit.restoreText(p, l.id))}>Use script’s words</button></div></>}
      {l.conflict && <><p role="alert">Your correction is kept. The rules now read this as {reading(l.conflict)}.</p>
        <div className="row"><button onClick={() => save(edit.confirmLine(p, l.id))}>Keep mine</button><button onClick={() => save(edit.useNewReading(p, l.id))}>Use new reading</button></div></>}
      {l.flag && <><p role="alert">Check: {l.flag}</p><button onClick={() => save(edit.confirmLine(p, l.id))}>This is right</button></>}</div>
    <div className="row tools">
      <select aria-label={`Type of line ${l.n}`} value={l.kind} onChange={e => { const k = e.target.value as Kind; apply(() => edit.setLine(p, l.id, k, who(k, l.speaker))); }}>
        {KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
      <TextEditor button="Edit" label="Line text" value={l.text} onSave={v => apply(() => edit.editText(p, l.id, v))} />
      {l.scriptText !== undefined && !l.textConflict && <button onClick={() => save(edit.restoreText(p, l.id))}>Undo edit</button>}
      <button onClick={() => { if (confirm("Remove this line from the breakdown? Your script is not changed.")) apply(() => edit.deleteLine(p, l.id)); }}>Delete</button>
    </div></div>;

  const scene = (s: Scene, i: number) => { const time = sceneTime(s, wpm), inScene = edit.sceneCharacters(p, s); return <article key={s.id}>
    <h3>{i + 1}. {s.heading}<small>{time.sec} s ({SOURCE_LABEL[time.source]}){s.start !== undefined && ` · script times ${mmss(s.start)} to ${mmss(s.end!)}`}{s.origin === "user" && " · added by me"}</small></h3>
    <div className="row">
      <button aria-label={`Move scene ${i + 1} up`} disabled={i === 0} onClick={() => { if (confirm(`Move scene ${i + 1} up? This changes the order in your storyboard.`)) save(edit.moveScene(p, s.id, -1)); }}>↑ Up</button>
      <button aria-label={`Move scene ${i + 1} down`} disabled={i === b.scenes.length - 1} onClick={() => { if (confirm(`Move scene ${i + 1} down? This changes the order in your storyboard.`)) save(edit.moveScene(p, s.id, 1)); }}>↓ Down</button>
      <button onClick={() => { const n = prompt("Scene name", s.heading); if (n) apply(() => edit.renameScene(p, s.id, n)); }}>Rename scene</button>
      <button onClick={() => { const n = prompt("Scene length in seconds", String(time.sec)); if (n) apply(() => edit.setSceneTime(p, s.id, Number(n))); }}>Set scene time</button>
      {s.userSec !== undefined && <button onClick={() => apply(() => edit.setSceneTime(p, s.id))}>Remove my time</button>}
      <button onClick={() => { if (confirm(`Remove scene ${i + 1} from the breakdown? Your script is not changed.`)) save(edit.deleteScene(p, s.id)); }}>Delete scene</button>
    </div>
    <label>Place<select value={s.environmentId ?? ""} onChange={e => {
      const v = e.target.value;
      if (v !== "new") return apply(() => edit.setSceneEnvironment(p, s.id, v || undefined));
      const n = prompt("Name of the place"); if (n) apply(() => edit.addEnvironment(p, n, s.id));
    }}><option value="">Not chosen</option>{p.environments.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}<option value="new">New place…</option></select></label>
    <p><b>In this scene: </b>{inScene.length ? inScene.map(displayName).join(", ") : "no characters found"}</p>
    {s.lines.map(line)}
    <div className="row"><TextEditor button="Add action" label="New action" onSave={v => apply(() => edit.addLine(p, s.id, "action", v))} />
      <TextEditor button="Add speech" label="New speech" onSave={v => { const n = prompt("Who says this? (NARRATOR for narration)"); if (n) apply(() => edit.addLine(p, s.id, nameKey(n) === "NARRATOR" ? "narration" : "dialogue", v, n)); }} /></div>
  </article>; };

  return <section><h2>Breakdown</h2>
    {stale && <p role="alert">The script has changed. Interpret it again before approving.</p>}
    {!b.rules && <p role="status">This breakdown was made by the earlier rules. Interpret the script again to use the new ones.</p>}
    {!b.approvedAt && b.previousApprovalAt && <p role="status">Needs review: this changed after it was approved. Check it and approve again.</p>}
    {!!Object.keys(p.metadata).length && <details><summary>Script details</summary>{Object.entries(p.metadata).map(([k, v]) => <p key={k}><b>{k}: </b>{v}</p>)}</details>}
    {edit.outOfScriptOrder(p) && <div role="alert"><p>Your scenes are not in the script’s order. This happens when a scene is moved with ↑ or ↓. Script times are unchanged.</p>
      <button className="main" onClick={() => apply(() => edit.restoreScriptOrder(p))}>Put scenes back in script order</button></div>}
    <h3>Time</h3>
    <p>Total {mmss(t.total)}{t.range && <> · Target {t.range[0] === t.range[1] ? mmss(t.range[0]) : `${mmss(t.range[0])} to ${mmss(t.range[1])}`} · {t.difference === 0 ? "within target" : `${mmss(Math.abs(t.difference!))} ${t.difference! > 0 ? "over" : "under"}`}</>}</p>
    {t.warnings.map(w => <p role="alert" key={w}>{w}</p>)}
    {!!b.lost?.length && <details><summary>Your changes to lines no longer in the script ({b.lost.length})</summary>{b.lost.map((l, i) => <p key={i}>{reading(l)}: {l.text}</p>)}</details>}
    {!!removed && <p><button onClick={() => apply(() => edit.restoreRemoved(p))}>Bring back removed items ({removed})</button></p>}
    {b.scenes.map(scene)}
    <p><button onClick={() => { const n = prompt("Name of the new scene"); if (n) apply(() => edit.addScene(p, n)); }}>Add a scene</button></p>
    <button className="main" disabled={stale || !!b.approvedAt} onClick={() => apply(() => approve(p))}>{b.approvedAt ? "Breakdown approved" : "Approve breakdown"}</button>
    <button disabled>Render video (not available yet)</button>
  </section>;
}
