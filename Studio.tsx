"use client";
import { useEffect, useState } from "react";
import { breakdownStatus, createProject, nameKey, uid, type Project, type Status } from "./core.ts";
import { db, inspect } from "./db.ts";
import { makeBackup, parseImport, type LibraryEntry } from "./migrate.ts";
import { downloadJson } from "./export.ts";
import Upgrade from "./Upgrade.tsx";
import { imagesFor, restoreImages } from "./images.ts";
import { Picture } from "./Pictures.tsx";
import { roles } from "./contracts.ts";
import Workspace from "./Workspace.tsx";

const STATUS: Record<Status, string> = { "not-started": "No saved script", "in-progress": "In progress", "needs-review": "Needs review", approved: "Breakdown approved" };
type Found = Extract<Awaited<ReturnType<typeof inspect>>, { needsUpgrade: true }>;

export default function Studio() {
  const [list, setList] = useState<Project[]>([]), [cast, setCast] = useState<LibraryEntry[]>([]);
  const [old, setOld] = useState<Found>(), [ready, setReady] = useState(false), [unread, setUnread] = useState<unknown[]>([]), [notice, setNotice] = useState("");
  const [id, setId] = useState(""), [name, setName] = useState(""), [error, setError] = useState(""), [saving, setSaving] = useState<"" | "Saving…" | "Saved on this device" | "NOT saved">(""), [wpm, setWpm] = useState(150);
  const guard = async (f: () => unknown) => { try { setError(""); await f(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); } };
  const reload = async () => {
    const all = await db.projects();
    setList(all.filter(p => p.schema === 2).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    setUnread(all.filter(p => p.schema !== 2));
    setCast(await db.library());
    setOld(undefined); setReady(true);
  };
  useEffect(() => { guard(async () => { setWpm(Number(localStorage.getItem("wpm")) || 150); const found = await inspect(); if (found.needsUpgrade) setOld(found); else { await db.cleanImages(); await reload(); } }); }, []);
  const stamp = () => new Date().toLocaleDateString("en-CA");
  const backup = (projects: unknown[], library: { name: string; notes: string }[]) => guard(async () => downloadJson(`animforge-backup-${stamp()}`, makeBackup(projects, library, wpm, await imagesFor([projects, library]))));
  const restore = async (file: File) => {
    const data = parseImport(await file.text());
    await restoreImages(data.images);
    for (const p of data.projects) await db.save(p);
    const have = new Set((await db.library()).map(c => c.name));
    for (const c of data.library) if (!have.has(c.name)) await db.saveEntry(c);
    if (data.wpm) { setWpm(data.wpm); localStorage.setItem("wpm", String(data.wpm)); }
    await reload();
    setNotice(`Imported ${data.projects.length} ${data.projects.length === 1 ? "project" : "projects"}. Existing projects were not replaced.`);
  };
  const save = (p: Project) => { const next = { ...p, updatedAt: new Date().toISOString() }; setList(l => [next, ...l.filter(x => x.id !== p.id)]); setSaving("Saving…"); guard(async () => { try { await db.save(next); setSaving("Saved on this device"); } catch (e) { setSaving("NOT saved"); throw e; } }); };
  const current = list.find(p => p.id === id);
  return <main>
    <header><span className="logo" aria-hidden="true" /><h1>AnimForge 2D Studio</h1><a href="/animate">Animate (v0.3)</a>{current && saving && <small className="savestate" role="status">{saving}</small>}{current && <button onClick={() => setId("")}>All projects</button>}</header>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {old ? <Upgrade projects={old.projects.length} onBackup={() => backup(old.projects, old.characters)} onUpgrade={() => guard(async () => { const n = old.projects.length; await reload(); setNotice(`Upgrade complete. Your saved data is ready (${n} ${n === 1 ? "project" : "projects"}).`); })} />
    : !ready ? <p>{error ? "Your data was not changed. Reload the page to try again." : "Loading…"}</p>
    : current ? <Workspace key={current.id} project={current} save={save} guard={guard} wpm={wpm}
      library={cast} saveToLibrary={(n, details) => guard(async () => {
      setNotice("");
      const old = cast.find(c => nameKey(c.name) === nameKey(n));
      if (old && !confirm(`Update ${old.name} in the library?`)) return;
      await db.saveEntry({ ...details, id: old?.id ?? uid(), name: n }); await reload(); setNotice(`${n} saved to the library.`);
    })} /> : <>
      <section><h2>Projects</h2>
        <div className="row"><input aria-label="Project name" placeholder="Project name" value={name} onChange={e => setName(e.target.value)} />
          <button className="main" onClick={() => guard(() => { const p = createProject(name); save(p); setName(""); setId(p.id); })}>Create project</button></div>
        <label className="file">Import a project or backup<input type="file" accept=".json" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; setNotice(""); if (f) guard(() => restore(f)); }} /></label>
        <button onClick={() => backup([...list, ...unread], cast)}>Download full backup</button>
        {!!unread.length && <p role="alert">{unread.length} saved {unread.length === 1 ? "project" : "projects"} could not be read. The data is still stored and is included in the full backup.</p>}
        {!list.length && <p>No projects yet. Name one above to start.</p>}
        {list.map(p => <div className="row card" key={p.id}>
          <button className="grow" onClick={() => setId(p.id)}>{p.name}<small>{STATUS[breakdownStatus(p)]}</small></button>
          <button onClick={() => { const n = prompt("New name", p.name)?.trim(); if (n) save({ ...p, name: n }); }}>Rename</button>
          <button onClick={() => { if (confirm(`Delete ${p.name}? This cannot be undone.`)) guard(async () => { await db.remove(p.id); await reload(); }); }}>Delete</button>
        </div>)}
      </section>
      <section><h2>Character library</h2>
        {!cast.length && <p>Save characters here from a project’s Characters section.</p>}
        {cast.map(c => <div className="sheet" key={c.id}>{c.imageIds?.[0] && <div className="thumb"><Picture id={c.imageIds[0]} alt={c.name} /></div>}<label>{c.name}<input defaultValue={c.notes} placeholder="Design notes" onBlur={e => guard(async () => { await db.saveEntry({ ...c, notes: e.target.value }); await reload(); })} /></label>
          <button onClick={() => { if (confirm(`Delete ${c.name} from the library? Projects keep their own copy.`)) guard(async () => { await db.removeEntry(c.id); await reload(); }); }}>Delete</button></div>)}
      </section>
      <section><h2>Settings</h2><label>Speaking speed for time estimates (words per minute)
        <input type="number" min={60} max={300} value={wpm} onChange={e => { const v = Number(e.target.value); setWpm(v); if (v >= 60 && v <= 300) localStorage.setItem("wpm", String(v)); }} /></label></section>
      <section><h2>Production team</h2><ul>{Object.values(roles).map(r => <li key={r.name}>{r.name}: {r.engine === "rules" ? "works, using fixed rules (no AI)" : "not available in this version"}</li>)}</ul></section>
    </>}
  </main>;
}
