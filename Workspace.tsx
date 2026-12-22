"use client";
import { approve, KINDS, nameKey, saveVersion, type Kind, type Line, type Project } from "./core.ts";
import { cast, confirmLine, reinterpret, renameCharacter, setLine, setSceneTime, useNewReading as takeNewReading } from "./breakdown.ts";
import { mmss, sceneTime, SOURCE_LABEL, timing } from "./timing.ts";
import { downloadJson } from "./export.ts";

const KIND_LABEL: Record<Kind, string> = { action: "action", dialogue: "dialogue", narration: "narration", direction: "acting note", camera: "camera", sound: "sound", music: "music", onscreen: "on-screen text", pause: "pause", transition: "transition", note: "note" };
const reading = (l: { kind: Kind; speaker?: string }) => `${KIND_LABEL[l.kind]}${l.speaker ? ` (${l.speaker})` : ""}`;

interface Props { project: Project; save: (p: Project) => void; guard: (f: () => unknown) => void; wpm: number; addCharacter: (name: string, notes: string) => void }
export default function Workspace({ project: p, save, guard, wpm, addCharacter }: Props) {
  const b = p.breakdown, latest = p.versions.at(-1);
  const stale = !!b && (p.draft !== latest?.text || b.versionId !== latest?.id);
  const edit = (draft: string) => save({ ...p, draft, breakdown: b && { ...b, approvedAt: undefined } });
  const download = () => downloadJson(`${p.name}.animforge`, p);
  const t = b && timing(p, wpm);
  const speeches = (name: string) => b?.scenes.flatMap(s => s.lines).filter(l => l.speaker === name && (l.kind === "dialogue" || l.kind === "narration")).length ?? 0;
  const changeKind = (l: Line, kind: Kind) => guard(() => {
    const who = kind === "dialogue" ? prompt("Who says this?", l.speaker ?? "") ?? "" : l.speaker;
    save(setLine(p, l.id, kind, who));
  });
  return <>
    <section><h2>{p.name}</h2>
      <textarea aria-label="Script" rows={14} value={p.draft} onChange={e => edit(e.target.value)} placeholder={"INT. KITCHEN - DAY\n\nMAYA: Where did it go?"} />
      <label className="file">Upload .txt, .md or .fountain<input type="file" accept=".txt,.md,.fountain" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) guard(async () => { if (f.size > 1e6) throw new Error("Choose a file under 1 MB."); const t = await f.text(); if (!p.draft || confirm("Replace the current draft?")) edit(t); }); }} /></label>
      <div className="row"><button onClick={() => guard(() => save(saveVersion(p)))}>Save version</button>
        <button className="main" onClick={() => guard(() => save(reinterpret(saveVersion(p))))}>{b ? "Interpret again (keeps corrections)" : "Interpret script"}</button>
        <button onClick={download}>Export project</button></div>
      {p.versions.map((v, i) => <details key={v.id}><summary>Version {i + 1}, {new Date(v.createdAt).toLocaleString()}</summary><pre>{v.text}</pre>
        <button onClick={() => { if (confirm("Replace the draft with this version?")) edit(v.text); }}>Restore to draft</button></details>)}
    </section>
    {b && t && <section><h2>Breakdown and preview</h2>
      {stale && <p role="alert">The script has changed. Interpret it again before approving.</p>}
      {!b.rules && <p role="status">This breakdown was made by the earlier rules. Tap “Interpret again” to use the new ones.</p>}
      {!b.approvedAt && b.previousApprovalAt && <p role="status">Needs review: this changed after it was approved. Check it and approve again.</p>}
      {!!Object.keys(p.metadata).length && <details><summary>Script details</summary>{Object.entries(p.metadata).map(([k, v]) => <p key={k}><b>{k}: </b>{v}</p>)}</details>}

      <h3>Time</h3>
      <p>Total {mmss(t.total)}{t.range && <> · Target {t.range[0] === t.range[1] ? mmss(t.range[0]) : `${mmss(t.range[0])} to ${mmss(t.range[1])}`} · {t.difference === 0 ? "within target" : `${mmss(Math.abs(t.difference!))} ${t.difference! > 0 ? "over" : "under"}`}</>}</p>
      {t.warnings.map(w => <p role="alert" key={w}>{w}</p>)}

      <h3>Characters ({cast(p).length})</h3>
      {cast(p).map(c => { const profile = p.characters.find(x => nameKey(x.name) === c); return <div className="row sheet" key={c}>
        <span className="grow">{profile?.name ?? c}<small>{speeches(c)} {speeches(c) === 1 ? "speech" : "speeches"}{profile?.physical && ` · ${profile.physical}`}</small></span>
        <button onClick={() => guard(() => { const n = prompt("Rename or merge into", profile?.name ?? c); if (n) save(renameCharacter(p, c, n)); })}>Rename</button>
        <button onClick={() => addCharacter(profile?.name ?? c, profile?.physical ?? "")}>Add to library</button></div>; })}

      {!!b.lost?.length && <details><summary>Corrections whose lines are no longer in the script ({b.lost.length})</summary>{b.lost.map((l, i) => <p key={i}>{reading(l)}: {l.text}</p>)}</details>}

      {b.scenes.map((s, i) => { const time = sceneTime(s, wpm); return <article key={s.id}><h3>{i + 1}. {s.heading}<small>{time.sec} s ({SOURCE_LABEL[time.source]}){s.start !== undefined && ` · script times ${mmss(s.start)} to ${mmss(s.end!)}`}</small></h3>
        <div className="row"><button onClick={() => guard(() => { const n = prompt("Scene length in seconds", String(time.sec)); if (n) save(setSceneTime(p, s.id, Number(n))); })}>Set scene time</button>
          {s.userSec !== undefined && <button onClick={() => guard(() => save(setSceneTime(p, s.id)))}>Remove my time</button>}</div>
        {s.lines.map(l => <div className="sheet line" key={l.id}><span>{l.n}</span><div><p>{l.speaker && <b>{l.speaker} </b>}{l.text}</p>
          {l.conflict && <><p role="alert">Your correction is kept. The rules now read this as {reading(l.conflict)}.</p>
            <div className="row"><button onClick={() => save(confirmLine(p, l.id))}>Keep mine</button><button onClick={() => save(takeNewReading(p, l.id))}>Use new reading</button></div></>}
          {l.flag && <><p role="alert">Check: {l.flag}</p><button onClick={() => save(confirmLine(p, l.id))}>This is right</button></>}</div>
          <select aria-label={`Type of line ${l.n}`} value={l.kind} onChange={e => changeKind(l, e.target.value as Kind)}>
            {KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></div>)}
      </article>; })}

      {!!p.notes.length && <details><summary>Production notes ({p.notes.length})</summary>{p.notes.map(n => <p key={n.id}>{n.text}</p>)}</details>}
      <button className="main" disabled={stale || !!b.approvedAt} onClick={() => guard(() => save(approve(p)))}>{b.approvedAt ? "Breakdown approved" : "Approve breakdown"}</button>
      <button disabled>Render video (not available yet)</button>
    </section>}
  </>;
}
