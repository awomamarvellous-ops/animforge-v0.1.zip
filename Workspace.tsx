"use client";
import { approve, characters, interpret, renameCharacter, saveVersion, seconds, setLine, type Kind, type Project } from "./core.ts";

interface Props { project: Project; save: (p: Project) => void; guard: (f: () => unknown) => void; wpm: number; addCharacter: (n: string) => void }
export default function Workspace({ project: p, save, guard, wpm, addCharacter }: Props) {
  const b = p.breakdown, latest = p.versions.at(-1);
  const stale = !!b && (p.draft !== latest?.text || b.versionId !== latest?.id);
  const edit = (draft: string) => save({ ...p, draft, breakdown: b && { ...b, approvedAt: undefined } });
  const download = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(p)], { type: "application/json" })); a.download = `${p.name}.animforge.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  return <>
    <section><h2>{p.name}</h2>
      <textarea aria-label="Script" rows={14} value={p.draft} onChange={e => edit(e.target.value)} placeholder={"INT. KITCHEN - DAY\n\nMAYA: Where did it go?"} />
      <label className="file">Upload .txt, .md or .fountain<input type="file" accept=".txt,.md,.fountain" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) guard(async () => { if (f.size > 1e6) throw new Error("Choose a file under 1 MB."); const t = await f.text(); if (!p.draft || confirm("Replace the current draft?")) edit(t); }); }} /></label>
      <div className="row"><button onClick={() => guard(() => save(saveVersion(p)))}>Save version</button>
        <button className="main" onClick={() => guard(() => { if (b && !confirm("Interpreting again discards your corrections. Continue?")) return; const s = saveVersion(p); save({ ...s, breakdown: interpret(s.versions.at(-1)!) }); })}>Interpret script</button>
        <button onClick={download}>Export project</button></div>
      {p.versions.map((v, i) => <details key={v.id}><summary>Version {i + 1}, {new Date(v.createdAt).toLocaleString()}</summary><pre>{v.text}</pre>
        <button onClick={() => { if (confirm("Replace the draft with this version?")) edit(v.text); }}>Restore to draft</button></details>)}
    </section>
    {b && <section><h2>Breakdown and preview</h2>
      {stale && <p role="alert">The script has changed. Interpret it again before approving.</p>}
      {characters(b).map(c => <div className="row" key={c}><span className="grow">{c}</span>
        <button onClick={() => { const n = prompt("Rename or merge into", c); if (n) save({ ...p, breakdown: renameCharacter(b, c, n) }); }}>Rename</button>
        <button onClick={() => addCharacter(c)}>Add to library</button></div>)}
      {b.scenes.map((s, i) => <article key={s.n}><h3>{i + 1}. {s.heading}<small>about {seconds(s, wpm)} s</small></h3>
        {s.lines.map(l => <div className="sheet line" key={l.n}><span>{l.n}</span><p>{l.speaker && <b>{l.speaker} </b>}{l.text}</p>
          <select aria-label={`Type of line ${l.n}`} value={l.kind} onChange={e => guard(() => { const k = e.target.value as Kind; const who = k === "dialogue" ? prompt("Who says this?", l.speaker ?? "") ?? "" : l.speaker; save({ ...p, breakdown: setLine(b, l.n, k, who) }); })}>
            <option>action</option><option>dialogue</option><option>direction</option><option>transition</option></select></div>)}
      </article>)}
      <button className="main" disabled={stale || !!b.approvedAt} onClick={() => guard(() => save(approve(p)))}>{b.approvedAt ? "Breakdown approved" : "Approve breakdown"}</button>
      <button disabled>Render video (not available yet)</button>
    </section>}
  </>;
}
