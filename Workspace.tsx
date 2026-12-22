"use client";
import { useState } from "react";
import { breakdownStatus, saveVersion, unapproveStoryboard, type Project } from "./core.ts";
import { addNote, deleteNote, reinterpret } from "./breakdown.ts";
import { downloadJson } from "./export.ts";
import type { LibraryEntry } from "./migrate.ts";
import BreakdownView from "./BreakdownView.tsx";
import Characters from "./Characters.tsx";
import Places from "./Places.tsx";
import Storyboard from "./Storyboard.tsx";
import { imagesFor } from "./images.ts";
import { makeBackup } from "./migrate.ts";
import { TextEditor } from "./fields.tsx";

const TABS = ["Script", "Breakdown", "Characters", "Places", "Storyboard", "Notes"] as const;
interface Props { project: Project; save: (p: Project) => void; guard: (f: () => unknown) => void; wpm: number; library: LibraryEntry[]; saveToLibrary: (name: string, details: Omit<LibraryEntry, "id" | "name">) => void }

export default function Workspace({ project: p, save, guard, wpm, library, saveToLibrary }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Script");
  const b = p.breakdown, latest = p.versions.at(-1);
  const stale = !!b && (p.draft !== latest?.text || b.versionId !== latest?.id);
  const edit = (draft: string) => save({ ...unapproveStoryboard(p), draft, breakdown: b && { ...b, approvedAt: undefined, previousApprovalAt: b.approvedAt ?? b.previousApprovalAt } });
  return <>
    <h2>{p.name}<small>Breakdown: {breakdownStatus(p).replace("-", " ").replace("-", " ")}</small></h2>
    <nav className="row">{TABS.map(t => <button key={t} className={t === tab ? "main" : ""} aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t}</button>)}</nav>

    {tab === "Script" && <section>
      <textarea aria-label="Script" rows={14} value={p.draft} onChange={e => edit(e.target.value)} placeholder={"INT. KITCHEN - DAY\n\nMAYA: Where did it go?"} />
      <label className="file">Upload .txt, .md or .fountain<input type="file" accept=".txt,.md,.fountain" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) guard(async () => { if (f.size > 1e6) throw new Error("Choose a file under 1 MB."); const t = await f.text(); if (!p.draft || confirm("Replace the current draft?")) edit(t); }); }} /></label>
      <div className="row"><button onClick={() => guard(() => save(saveVersion(p)))}>Save version</button>
        <button className="main" onClick={() => guard(() => { save(reinterpret(saveVersion(p))); setTab("Breakdown"); })}>{b ? "Interpret again (keeps corrections)" : "Interpret script"}</button>
        <button onClick={() => guard(async () => downloadJson(`${p.name}.animforge`, makeBackup([p], [], 0, await imagesFor(p))))}>Export project</button></div>
      {p.versions.map((v, i) => <details key={v.id}><summary>Version {i + 1}, {new Date(v.createdAt).toLocaleString()}</summary><pre>{v.text}</pre>
        <button onClick={() => { if (confirm("Replace the draft with this version?")) edit(v.text); }}>Restore to draft</button></details>)}
    </section>}

    {tab === "Breakdown" && (b ? <BreakdownView project={p} save={save} guard={guard} wpm={wpm} stale={stale} /> : <p>Paste your script in Script and tap “Interpret script” first.</p>)}
    {tab === "Characters" && <Characters project={p} save={save} guard={guard} library={library} saveToLibrary={saveToLibrary} />}
    {tab === "Places" && <Places project={p} save={save} guard={guard} />}
    {tab === "Storyboard" && <Storyboard project={p} save={save} guard={guard} wpm={wpm} />}
    {tab === "Notes" && <section><h2>Production notes</h2>
      {!p.notes.length && <p>No notes yet.</p>}
      {p.notes.map(n => <div className="sheet" key={n.id}><p>{n.text}</p><small>{n.origin === "script" ? `from script, line ${n.n}` : "added by me"}</small>
        {n.origin === "user" && <button onClick={() => { if (confirm("Delete this note?")) save(deleteNote(p, n.id)); }}>Delete</button>}</div>)}
      <p><TextEditor button="Add a note" label="New note" onSave={v => guard(() => save(addNote(p, v)))} /></p>
    </section>}
  </>;
}
