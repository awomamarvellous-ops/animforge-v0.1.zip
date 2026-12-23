"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { db } from "./db.ts";
import type { Project } from "./core.ts";
import { demo, frame, node, parseDoc, remove, setKey, setParent, valueAt, PROPS, type Doc, type Node, type Prop } from "./anim.ts";

const LABEL: Record<Prop, string> = { x: "Move across", y: "Move down", r: "Rotate", s: "Scale", o: "Opacity", v: "Visible (0 or 1)" };
const TAGS = new Set(["g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "image"]);
const ATTRS = /^(id|d|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|width|height|points|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|opacity|transform|href|fill-rule)$/;
/** Allow-list cleaning, so imported files cannot run code. */
function scrub(el: Element) {
  for (const c of [...el.children]) if (TAGS.has(c.localName)) scrub(c); else c.remove();
  for (const a of [...el.attributes]) if (!ATTRS.test(a.name) || /url\(/i.test(a.value) || (a.name === "href" && !a.value.startsWith("data:image/png"))) el.removeAttribute(a.name);
}
const parse = (markup: string) => new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`, "image/svg+xml").documentElement;
const clean = (markup: string) => { const root = parse(markup); scrub(root); return root.innerHTML; };
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open("animforge-anim", 1); r.onupgradeneeded = () => r.result.createObjectStore("docs"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function store(key: string, value?: Doc): Promise<Doc | undefined> {
  const d = await open();
  return new Promise((ok, no) => {
    const tx = d.transaction("docs", value ? "readwrite" : "readonly"), r = value ? tx.objectStore("docs").put(value, key) : tx.objectStore("docs").get(key);
    tx.oncomplete = () => { d.close(); ok(value ?? r.result as Doc | undefined); };
    tx.onabort = () => { d.close(); no(tx.error); };
  });
}
function download(name: string, text: string) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

export default function AnimStudio() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [state, setState] = useState<{ key: string; doc: Doc; past: Doc[]; next: Doc[] }>();
  const [sel, setSel] = useState(""), [t, setT] = useState(0), [playing, setPlaying] = useState(false), [tool, setTool] = useState("select"), [colour, setColour] = useState("#4a90d9"), [msg, setMsg] = useState("");
  const drag = useRef<{ x: number; y: number; base: Doc; id: string; d?: string }>(null);
  const fail = (e: unknown) => setMsg(e instanceof Error ? e.message : "Something went wrong.");
  const load = async (key: string) => { try { setPlaying(false); setState(undefined); setSel(""); setT(0); setState({ key, doc: await store(key) ?? { schema: 1, duration: 10, nodes: [] }, past: [], next: [] }); } catch (e) { fail(e); } };
  useEffect(() => { db.projects().then(setProjects, fail); }, []);
  useEffect(() => { if (state) store(state.key, state.doc).then(() => setMsg("Saved."), fail); }, [state?.key, state?.doc]);
  useEffect(() => {
    if (!playing || !state) return;
    let id = 0; const start = performance.now() - t * 1000;
    const tick = (now: number) => { setT(Math.max(0, (now - start) / 1000) % state.doc.duration); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing]);

  const pickProject = <label>Project<select value={state?.key ?? ""} onChange={e => e.target.value && load(e.target.value)}><option value="">Choose a project</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>;
  if (!state) return <main><h1>Animate</h1><a href="/">Back to projects</a>{pickProject}<p role="status">{msg}</p></main>;
  const { doc } = state, n = doc.nodes.find(x => x.id === sel);
  const commit = (next: Doc, base = doc) => setState({ ...state, doc: next, past: [...state.past, base].slice(-50), next: [] });
  const patch = (d: Doc, id: string, f: (n: Node) => Node): Doc => ({ ...d, nodes: d.nodes.map(x => x.id === id ? f(x) : x) });
  // a property with keys is edited at the current time; otherwise its base value changes
  const change = (x: Node, p: Prop, v: number) => x.tracks[p] ? setKey(x, p, t, v) : { ...x, [p]: v };
  const add = (art: string, name: string) => { const id = `${name}-${Date.now().toString(36)}`; commit({ ...doc, nodes: [...doc.nodes, node(id, art, { name })] }); setSel(id); };

  const at = (e: PointerEvent<SVGSVGElement>) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse()); return { x: Math.round(p.x), y: Math.round(p.y) }; };
  function down(e: PointerEvent<SVGSVGElement>) {
    setPlaying(false);
    const p = at(e), id = tool === "select" ? (e.target as Element).closest("[data-id]")?.getAttribute("data-id") ?? "" : "";
    if (tool === "select") setSel(id);
    if (tool === "select" && !id) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { ...p, base: doc, id, d: `M${p.x} ${p.y}` };
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const g = drag.current; if (!g) return;
    const p = at(e);
    if (tool === "draw") g.d += `L${p.x} ${p.y}`;
    if (tool === "select") setState({ ...state!, doc: patch(g.base, g.id, x => change(change(x, "x", valueAt(x, "x", t) + p.x - g.x), "y", valueAt(x, "y", t) + p.y - g.y)) });
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    const g = drag.current; drag.current = null; if (!g) return;
    const p = at(e), w = Math.abs(p.x - g.x), h = Math.abs(p.y - g.y);
    if (tool === "select") return commit(doc, g.base);
    if (tool === "draw") return add(`<path d="${g.d}" fill="none" stroke="${colour}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`, "line");
    if (w < 2 || h < 2) return;
    add(tool === "box" ? `<rect x="${Math.min(p.x, g.x)}" y="${Math.min(p.y, g.y)}" width="${w}" height="${h}" fill="${colour}"/>` : `<ellipse cx="${(p.x + g.x) / 2}" cy="${(p.y + g.y) / 2}" rx="${w / 2}" ry="${h / 2}" fill="${colour}"/>`, tool);
  }
  async function importFile(file: File) {
    try {
      if (file.size > 2e6) throw new Error("Choose a file under 2 MB.");
      if (file.name.endsWith(".json")) return commit(parseDoc(await file.text(), clean));
      if (file.type === "image/png") { const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(file); }); return add(`<image href="${url}" width="300" height="300"/>`, "picture"); }
      const root = parse((await file.text()).replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "")); scrub(root);
      const stamp = Date.now().toString(36);
      // each top-level group or shape becomes its own part
      const parts = [...root.children].map((c, i) => node(`part-${stamp}-${i}`, c.outerHTML, { name: c.id || `part ${i + 1}` }));
      if (!parts.length) throw new Error("No usable shapes were found in that SVG.");
      commit({ ...doc, nodes: [...doc.nodes, ...parts] });
    } catch (e) { fail(e); }
  }

  return <main><h1>Animate</h1><a href="/">Back to projects</a>{pickProject}
    <svg viewBox="0 0 640 360" style={{ width: "100%", background: "#f3eee2", touchAction: "none" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} dangerouslySetInnerHTML={{ __html: frame(doc, t) }} />
    <div className="row"><button className="main" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button>
      <input className="grow" aria-label="Time" type="range" min={0} max={doc.duration} step={.1} value={t} onChange={e => { setPlaying(false); setT(+e.target.value); }} /><span>{t.toFixed(1)} s</span></div>
    <div className="row">{["select", "draw", "box", "oval"].map(x => <button key={x} className={tool === x ? "main" : ""} onClick={() => setTool(x)}>{x}</button>)}
      <input aria-label="Colour" type="color" value={colour} onChange={e => setColour(e.target.value)} />
      <button disabled={!state.past.length} onClick={() => setState({ ...state, doc: state.past.at(-1)!, past: state.past.slice(0, -1), next: [doc, ...state.next] })}>Undo</button>
      <button disabled={!state.next.length} onClick={() => setState({ ...state, doc: state.next[0], past: [...state.past, doc], next: state.next.slice(1) })}>Redo</button></div>
    <label>Part<select value={sel} onChange={e => setSel(e.target.value)}><option value="">None selected</option>{doc.nodes.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    {n && <section>
      {PROPS.map(p => <div className="row" key={p}><label className="grow">{LABEL[p]}<input type="number" step={p === "s" || p === "o" ? .1 : 1} value={+valueAt(n, p, t).toFixed(2)} onChange={e => commit(patch(doc, n.id, x => change(x, p, +e.target.value)))} /></label>
        <button onClick={() => commit(patch(doc, n.id, x => setKey(x, p, +t.toFixed(1), valueAt(x, p, t))))}>Key ({n.tracks[p]?.length ?? 0})</button></div>)}
      <div className="row"><label>Pivot across<input type="number" value={n.px} onChange={e => commit(patch(doc, n.id, x => ({ ...x, px: +e.target.value })))} /></label><label>Pivot down<input type="number" value={n.py} onChange={e => commit(patch(doc, n.id, x => ({ ...x, py: +e.target.value })))} /></label></div>
      <label>Attached to<select value={n.parent ?? ""} onChange={e => { try { commit(setParent(doc, n.id, e.target.value || undefined)); } catch (x) { fail(x); } }}><option value="">Nothing</option>{doc.nodes.filter(x => x.id !== n.id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <div className="row"><button onClick={() => commit(patch(doc, n.id, x => ({ ...x, tracks: {} })))}>Clear keys</button><button onClick={() => commit({ ...doc, nodes: [...doc.nodes.filter(x => x.id !== n.id), n] })}>Bring to front</button><button onClick={() => { commit(remove(doc, n.id)); setSel(""); }}>Delete</button></div>
    </section>}
    <label>Length in seconds<input type="number" min={1} max={120} value={doc.duration} onChange={e => +e.target.value > 0 && commit({ ...doc, duration: Math.min(120, +e.target.value) })} /></label>
    <label>Import SVG, PNG or saved animation<input type="file" accept=".svg,.png,.json" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importFile(f); }} /></label>
    <div className="row"><button onClick={() => { if (!doc.nodes.length || confirm("Replace this animation with the demo? Undo can bring it back.")) { commit(demo()); setT(0); } }}>Load demo</button>
      <button onClick={() => download("animation.json", JSON.stringify(doc))}>Back up animation</button>
      <button onClick={() => download("frame.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">${frame(doc, t)}</svg>`)}>Export this frame</button></div>
    <p role="status">{msg}</p>
  </main>;
}
