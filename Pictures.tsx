"use client";
import { useEffect, useState } from "react";
import { db } from "./db.ts";
import { addImage } from "./images.ts";

export function Picture({ id, alt }: { id: string; alt: string }) {
  const [url, setUrl] = useState(""), [missing, setMissing] = useState(false);
  useEffect(() => {
    let made = "", gone = false;
    db.image(id).then(i => { if (gone) return; if (!i) return setMissing(true); made = URL.createObjectURL(i.blob); setUrl(made); }).catch(() => setMissing(true));
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [id]);
  if (missing) return <span className="placeholder">Picture missing</span>;
  return url ? <img src={url} alt={alt} /> : <span className="placeholder">Loading…</span>;
}

/** Your own reference pictures. They stay on this device and in your backups. */
export function Pictures({ ids, label, guard, onChange }: { ids: string[]; label: string; guard: (f: () => unknown) => void; onChange: (ids: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = (text: string, use: (id: string) => string[]) => <label className="pick">{busy ? "Saving picture…" : text}
    <input type="file" accept="image/*" disabled={busy} onChange={e => {
      const file = e.target.files?.[0]; e.target.value = "";
      if (file) guard(async () => { setBusy(true); try { onChange(use(await addImage(file))); } finally { setBusy(false); } });
    }} /></label>;
  return <div className="pictures">
    {ids.map(id => <figure key={id}><Picture id={id} alt={label} />
      <div className="row">{pick("Replace", fresh => ids.map(x => (x === id ? fresh : x)))}
        <button onClick={() => { if (confirm("Remove this picture?")) onChange(ids.filter(x => x !== id)); }}>Remove</button></div></figure>)}
    {pick(`Add ${label}`, fresh => [...ids, fresh])}
  </div>;
}
