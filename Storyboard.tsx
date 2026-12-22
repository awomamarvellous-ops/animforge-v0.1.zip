"use client";
import { nameKey, type Project, type Shot, type Status } from "./core.ts";
import * as sb from "./storyboard.ts";
import { shotWarnings } from "./continuity.ts";
import { mmss, sceneTime } from "./timing.ts";
import { Field } from "./fields.tsx";
import { Picture, Pictures } from "./Pictures.tsx";
import { setupDrawings, shotPicture } from "./compose.ts";
import VideoMaker from "./VideoMaker.tsx";
import { svgUrl } from "./render.ts";
import { ShotComposer } from "./Composer.tsx";

const STATUS: Record<Status, string> = { "not-started": "Not started", "in-progress": "In progress", "needs-review": "Needs review", approved: "Approved" };
const TEXT = [["description", "Visual description"], ["actions", "Actions"], ["expressions", "Expressions"], ["gestures", "Body position and gestures"], ["sound", "Sound and music"], ["continuity", "Continuity notes"]] as const;

export default function Storyboard({ project: p, save, guard, wpm }: { project: Project; save: (p: Project) => void; guard: (f: () => unknown) => void; wpm: number }) {
  const apply = (f: () => Project) => guard(() => save(f()));
  const scenes = p.breakdown?.scenes ?? [];
  const ready = !!p.breakdown?.approvedAt;
  const orphans = p.shots.filter(s => !scenes.some(x => x.id === s.sceneId));
  let number = 0;

  const card = (s: Shot, sceneNo: number, i: number, count: number) => {
    const speech = sb.speechOf(p, s), warnings = shotWarnings(p, s);
    const people = s.characterIds.flatMap(id => p.characters.filter(c => c.id === id));
    const place = p.environments.find(e => e.id === s.environmentId);
    const edit = (patch: Partial<Shot>) => apply(() => sb.editShot(p, s.id, patch));
    const choice = (key: "framing" | "angle" | "movement", label: string, options: readonly string[]) =>
      <label>{label}<select value={s[key]} onChange={e => edit({ [key]: e.target.value })}>{options.map(o => <option key={o}>{o}</option>)}</select></label>;
    number += 1;
    const drawn = shotPicture(p, s);
    const lines = (scenes.find(x => x.id === s.sceneId)?.lines ?? p.breakdown?.scenes.flatMap(x => x.lines) ?? []);
    const of = (ids: string[], ...kinds: string[]) => lines.filter(l => ids.includes(l.id) && kinds.includes(l.kind));
    const sections = [["Narration (voice only)", speech.filter(l => l.kind === "narration").map(l => l.text)], ["Scene sound", of(s.soundIds ?? [], "sound", "music").map(l => l.text)],
      [s.edited?.includes("sound") || s.origin === "user" ? "My sound notes" : "Sound", s.sound ? [s.sound] : []], ["On-screen text", of(s.lineIds, "onscreen").map(l => l.text)], ["Pause", of(s.lineIds, "pause").map(l => l.text)], ["Transition", of(s.lineIds, "transition").map(l => l.text)]] as const;
    return <div className="card shot" key={s.id}>
      <div className="frame">{s.imageIds[0] ? <Picture id={s.imageIds[0]} alt={s.title} />
        : drawn.svg ? <img src={svgUrl(drawn.svg)} alt={`Drawing: ${s.title}`} loading="lazy" decoding="async" />
        : <span className="placeholder">Placeholder · no drawing yet<br />{s.framing}</span>}<span className="badge">{number}{sceneNo ? ` · ${sceneNo}.${i + 1}` : ""}</span></div>
      <h4>{s.title}</h4>
      <p className="tags"><span>{s.framing}</span><span>{s.angle}</span><span>{s.movement}</span><span>{s.durationSec} s{s.timing === "user" ? " (set by me)" : " (estimated)"}</span></p>
      <small>{s.origin === "user" ? "Added by me" : `Draft made by fixed rules${s.edited?.length ? " · changed by me" : ""}`} · {STATUS[s.status]}</small>
      {!s.imageIds[0] && !!drawn.svg && !!drawn.missing.length && <p role="alert">Picture is incomplete. Missing: {drawn.missing.join(", ")}.</p>}
      {s.description && <p><b>Visual: </b>{s.description}</p>}
      {speech.filter(l => l.kind === "dialogue").map(l => <p className="speech" key={l.id}><b>{l.speaker} </b>{l.text}<small>from script{l.scriptText !== undefined || l.origin === "user" ? " (changed by me)" : ""}{people.some(c => nameKey(c.name) === l.speaker) ? "" : " · speaker not in picture"}</small></p>)}
      {sections.map(([label, texts]) => !!texts.length && <p className="track" key={label}><b>{label}: </b>{texts.join(" · ")}</p>)}
      {warnings.map(w => <p role="alert" key={w}>{w}</p>)}
      {!!people.some(c => c.imageIds.length) && <div className="refs">{people.filter(c => c.imageIds.length).map(c => <figure key={c.id}><Picture id={c.imageIds[0]} alt={c.name} /><figcaption>{c.name} reference</figcaption></figure>)}</div>}
      <ShotComposer project={p} shot={s} save={c => edit({ composition: c })} />
      <details><summary>Edit shot</summary>
        <Field label="Title" value={s.title} onSave={title => edit({ title })} />
        {choice("framing", "Framing", sb.FRAMINGS)}{choice("angle", "Angle", sb.ANGLES)}{choice("movement", "Camera movement (plan only)", sb.MOVEMENTS)}
        <Field label="Length in seconds" value={String(s.durationSec)} onSave={v => edit({ durationSec: Number(v) })} />
        <label>Status<select value={s.status} onChange={e => edit({ status: e.target.value as Status })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Place<select value={place?.id ?? ""} onChange={e => edit({ environmentId: e.target.value || undefined })}><option value="">Not chosen</option>{p.environments.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
        <fieldset><legend>Characters</legend>{sb_cast(p).map(c => <label className="check" key={c.id}><input type="checkbox" checked={s.characterIds.includes(c.id)}
          onChange={e => edit({ characterIds: e.target.checked ? [...s.characterIds, c.id] : s.characterIds.filter(x => x !== c.id) })} />{c.name}</label>)}</fieldset>
        {TEXT.map(([key, label]) => <Field long key={key} label={label} value={s[key]} onSave={v => edit({ [key]: v })} />)}
        <Pictures ids={s.imageIds} label="shot picture" guard={guard} onChange={imageIds => edit({ imageIds })} />
        <label>Move to scene<select value={s.sceneId} onChange={e => apply(() => sb.moveShotToScene(p, s.id, e.target.value))}>
          {!scenes.some(x => x.id === s.sceneId) && <option value={s.sceneId}>Removed scene</option>}{scenes.map((x, n) => <option key={x.id} value={x.id}>{n + 1}. {x.heading}</option>)}</select></label>
      </details>
      <div className="row">
        <button aria-label={`Move shot ${number} up`} disabled={i === 0} onClick={() => save(sb.moveShot(p, s.id, -1))}>↑ Up</button>
        <button aria-label={`Move shot ${number} down`} disabled={i === count - 1} onClick={() => save(sb.moveShot(p, s.id, 1))}>↓ Down</button>
        <button onClick={() => save(sb.duplicateShot(p, s.id))}>Duplicate</button>
        <button onClick={() => { if (confirm("Delete this shot?")) save(sb.deleteShot(p, s.id)); }}>Delete</button>
      </div>
    </div>;
  };

  return <section><h2>Storyboard</h2>
    {ready && !!p.shots.length && <div className="setup"><button onClick={() => apply(() => setupDrawings(p))}>Build drawings from the script</button>
      <small>Makes a drawing for each character and a place for each scene, by fixed rules (no AI). Check them in Characters and Places. Drawings you already have are not replaced.</small></div>}
    <p>Status: <b>{STATUS[sb.storyboardStatus(p)]}</b></p>
    {!ready && <p role="status">Approve the breakdown first. {p.shots.length ? "Your existing shots are kept below." : ""}</p>}
    <button className={p.shots.length ? "" : "main"} disabled={!ready} onClick={() => { if (!p.shots.length || confirm("Draft again? Shots you added, changed or gave a picture are kept. Other drafts are replaced.")) apply(() => sb.generateStoryboard(p, wpm)); }}>{p.shots.length ? "Draft again" : "Draft storyboard"}</button>
    <p><small>Drafts come from fixed rules, not AI. Check every shot.</small></p>
    <VideoMaker project={p} />
    {!!p.shots.length && scenes.map((scene, n) => {
      const shots = p.shots.filter(s => s.sceneId === scene.id), total = shots.reduce((t, s) => t + s.durationSec, 0), time = sceneTime(scene, wpm).sec;
      return <article key={scene.id}><h3>{n + 1}. {scene.heading}<small>{shots.length} {shots.length === 1 ? "shot" : "shots"} · {mmss(total)} of {mmss(time)}</small></h3>
        {Math.abs(total - time) > 0.5 && <p role="alert">The shots add up to {total} s but the scene is {time} s. Nothing has been cut.</p>}
        <div className="board">{shots.map((s, i) => card(s, n + 1, i, shots.length))}</div>
        <button onClick={() => save(sb.addShot(p, scene.id))}>Add a shot</button></article>;
    })}
    {!!orphans.length && <article><h3>Shots from removed scenes</h3><div className="board">{orphans.map((s, i) => card(s, 0, i, orphans.length))}</div></article>}
    {!!p.shots.length && <p><button className="main" disabled={!ready || !!p.storyboardApprovedAt} onClick={() => apply(() => sb.approveStoryboard(p))}>{p.storyboardApprovedAt ? "Storyboard approved" : "Approve storyboard"}</button></p>}
  </section>;
}

/** Profiles that can appear on screen. */
const sb_cast = (p: Project) => p.characters.filter(c => nameKey(c.name) !== "NARRATOR");
