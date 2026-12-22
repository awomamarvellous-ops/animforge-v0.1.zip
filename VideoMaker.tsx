"use client";
import { useRef, useState } from "react";
import type { Project } from "./core.ts";
import { db } from "./db.ts";
import { svgUrl } from "./render.ts";
import { W, H, plan, lineAt, camera, picture, prepare, type Clip } from "./video.ts";

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("A picture could not be loaded.")); i.src = src; });

function caption(g: CanvasRenderingContext2D, text: string) {
  g.font = "600 34px sans-serif"; g.textAlign = "center";
  const rows: string[] = [""];
  for (const w of text.split(/\s+/)) {
    const next = `${rows.at(-1)} ${w}`.trim();
    if (g.measureText(next).width > W - 120 && rows.at(-1)) rows.push(w); else rows[rows.length - 1] = next;
  }
  // long speeches show two rows at a time
  rows.forEach((r, i) => { const y = H - 30 - (rows.length - 1 - i) * 42; g.lineWidth = 7; g.strokeStyle = "#000"; g.strokeText(r, W / 2, y); g.fillStyle = "#fff"; g.fillText(r, W / 2, y); });
}

export default function VideoMaker({ project }: { project: Project }) {
  const canvas = useRef<HTMLCanvasElement>(null), stop = useRef(false);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [url, setUrl] = useState(""), [ext, setExt] = useState("webm"), [audio, setAudio] = useState<File>();

  async function make() {
    let ac: AudioContext | undefined;
    try {
      stop.current = false; setBusy(true); setUrl(""); setMsg("Preparing pictures…");
      if (audio) ac = new AudioContext(); // created during the tap so the browser allows sound
      const p = prepare(project), clips = plan(p);
      if (!clips.length) throw new Error("Draft the storyboard first.");
      const g = canvas.current!.getContext("2d")!;
      const stream = canvas.current!.captureStream(30);
      let source: AudioBufferSourceNode | undefined;
      if (ac && audio) {
        const out = ac.createMediaStreamDestination();
        source = ac.createBufferSource(); source.buffer = await ac.decodeAudioData(await audio.arrayBuffer()); source.connect(out);
        stream.addTrack(out.stream.getAudioTracks()[0]);
      }
      const type = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find(t => MediaRecorder.isTypeSupported(t));
      if (!type) throw new Error("This browser cannot record video. Try Chrome.");

      const cache = new Map<string, Promise<HTMLImageElement | undefined>>();
      const image = (c: Clip, speaker?: string) => {
        const key = `${c.shot.id}|${speaker ?? ""}`;
        if (!cache.has(key)) cache.set(key, (async () => {
          const own = c.shot.imageIds[0] && await db.image(c.shot.imageIds[0]);
          if (own) { const u = URL.createObjectURL(own.blob); try { return await load(u); } finally { URL.revokeObjectURL(u); } }
          const svg = picture(p, c.shot, speaker);
          return svg ? load(svgUrl(svg)) : undefined;
        })());
        return cache.get(key)!;
      };
      // load everything first so recording does not stutter
      const ready = new Map<string, HTMLImageElement | undefined>();
      for (const c of clips) for (const s of [undefined, ...c.lines.filter(l => l.kind === "dialogue").map(l => l.speaker)]) ready.set(`${c.shot.id}|${s ?? ""}`, await image(c, s));

      const total = clips.at(-1)!.start + clips.at(-1)!.sec;
      const draw = (t: number) => {
        const c = [...clips].reverse().find(x => x.start <= t)!, local = t - c.start, line = lineAt(c, local);
        const open = line?.kind === "dialogue" && Math.floor(t * 7) % 2 === 0;
        const img = ready.get(`${c.shot.id}|${open ? line!.speaker ?? "" : ""}`);
        const m = camera(c.shot.movement, Math.min(1, local / c.sec));
        g.fillStyle = "#171a21"; g.fillRect(0, 0, W, H);
        if (img) {
          const fit = Math.max(W / img.width, H / img.height) * m.zoom, w = img.width * fit, h = img.height * fit;
          g.drawImage(img, (W - w) / 2 - m.x, (H - h) / 2 - m.y, w, h);
        } else caption(g, c.heading);
        if (line) caption(g, line.kind === "dialogue" ? `${line.speaker}: ${line.text}` : line.text);
      };
      draw(0);
      const chunks: Blob[] = [], rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4_000_000 });
      rec.ondataavailable = e => chunks.push(e.data);
      const done = new Promise<void>(ok => { rec.onstop = () => ok(); });
      rec.start(1000); source?.start();
      const began = performance.now();
      let hidden = false;
      await new Promise<void>(ok => {
        const tick = () => {
          const t = (performance.now() - began) / 1000;
          hidden ||= document.hidden;
          if (t >= total || stop.current || hidden) return ok();
          draw(t); setMsg(`Recording ${Math.floor(t)} of ${Math.round(total)} seconds. Keep this screen open.`);
          requestAnimationFrame(tick);
        };
        tick();
      });
      rec.stop(); await done;
      stream.getTracks().forEach(t => t.stop());
      if (hidden) throw new Error("Recording stopped because you left the screen. Please try again.");
      if (stop.current) return setMsg("Cancelled.");
      setExt(type.startsWith("video/mp4") ? "mp4" : "webm"); setUrl(URL.createObjectURL(new Blob(chunks, { type })));
      setMsg("Your video is ready.");
    } catch (e) { setMsg(e instanceof Error ? e.message : "The video could not be made."); }
    finally { setBusy(false); ac?.close(); }
  }

  return <div className="setup">
    <h3>Make video</h3>
    <label>Voice or music track (optional)<input type="file" accept="audio/*" disabled={busy} onChange={e => setAudio(e.target.files?.[0])} /></label>
    <button className="main" disabled={busy || !project.shots.length} onClick={make}>Make video</button>
    {busy && <button onClick={() => { stop.current = true; }}>Cancel</button>}
    <p role="status">{msg}</p>
    <canvas ref={canvas} width={W} height={H} style={{ width: "100%", display: busy ? "block" : "none" }} />
    {url && <><video src={url} controls playsInline style={{ width: "100%" }} /><a href={url} download={`${project.name}.${ext}`}>Download video</a></>}
  </div>;
}
