"use client";
import { useEffect, useState } from "react";
import { createProject, parseImport, type Project } from "./core.ts";
import { db, type Character } from "./db.ts";
import { roles } from "./contracts.ts";
import Workspace from "./Workspace.tsx";

export default function Studio() {
  const [list, setList] = useState<Project[]>([]), [cast, setCast] = useState<Character[]>([]);
  const [id, setId] = useState(""), [name, setName] = useState(""), [error, setError] = useState(""), [wpm, setWpm] = useState(150);
  const guard = async (f: () => unknown) => { try { setError(""); await f(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); } };
  const reload = async () => { setList((await db.projects()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); setCast(await db.characters()); };
  useEffect(() => { guard(async () => { setWpm(Number(localStorage.getItem("wpm")) || 150); await reload(); }); }, []);
  const save = (p: Project) => { const next = { ...p, updatedAt: new Date().toISOString() }; setList(l => [next, ...l.filter(x => x.id !== p.id)]); guard(() => db.save(next)); };
  const current = list.find(p => p.id === id);
  return <main>
    <header><h1>AnimForge 2D Studio</h1>{current && <button onClick={() => setId("")}>All projects</button>}</header>
    {error && <p role="alert">{error}</p>}
    {current ? <Workspace key={current.id} project={current} save={save} guard={guard} wpm={wpm}
      addCharacter={n => guard(async () => { if (!cast.some(c => c.name === n)) await db.saveCharacter({ name: n, notes: "" }); await reload(); })} /> : <>
      <section><h2>Projects</h2>
        <div className="row"><input aria-label="Project name" placeholder="Project name" value={name} onChange={e => setName(e.target.value)} />
          <button className="main" onClick={() => guard(() => { const p = createProject(name); save(p); setName(""); setId(p.id); })}>Create project</button></div>
        <label className="file">Import project<input type="file" accept=".json" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) guard(async () => save(parseImport(await f.text()))); }} /></label>
        {!list.length && <p>No projects yet. Name one above to start.</p>}
        {list.map(p => <div className="row sheet" key={p.id}>
          <button className="grow" onClick={() => setId(p.id)}>{p.name}<small>{p.breakdown?.approvedAt ? "Breakdown approved" : p.versions.length ? "In progress" : "No saved script"}</small></button>
          <button onClick={() => { const n = prompt("New name", p.name)?.trim(); if (n) save({ ...p, name: n }); }}>Rename</button>
          <button onClick={() => { if (confirm(`Delete ${p.name}? This cannot be undone.`)) guard(async () => { await db.remove(p.id); await reload(); }); }}>Delete</button>
        </div>)}
      </section>
      <section><h2>Character library</h2>
        {!cast.length && <p>Add characters from a project’s breakdown.</p>}
        {cast.map(c => <label key={c.name}>{c.name}<input defaultValue={c.notes} placeholder="Design notes" onBlur={e => guard(() => db.saveCharacter({ ...c, notes: e.target.value }))} /></label>)}
      </section>
      <section><h2>Settings</h2><label>Speaking speed for time estimates (words per minute)
        <input type="number" min={60} max={300} value={wpm} onChange={e => { const v = Number(e.target.value); setWpm(v); if (v >= 60 && v <= 300) localStorage.setItem("wpm", String(v)); }} /></label></section>
      <section><h2>Production team</h2><ul>{Object.values(roles).map(r => <li key={r.name}>{r.name}: {r.engine === "rules" ? "works, using fixed rules (no AI)" : "not available in this version"}</li>)}</ul></section>
    </>}
  </main>;
}
