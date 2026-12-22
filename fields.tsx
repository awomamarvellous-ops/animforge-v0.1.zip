"use client";
import { useState } from "react";

/** Saves when you leave the box. */
export function Field({ label, value, onSave, long }: { label: string; value: string; onSave: (v: string) => void; long?: boolean }) {
  const done = (v: string) => { if (v !== value) onSave(v); };
  return <label key={value}>{label}{long
    ? <textarea rows={3} defaultValue={value} onBlur={e => done(e.target.value)} />
    : <input defaultValue={value} onBlur={e => done(e.target.value)} />}</label>;
}

/** A button that opens a text box. Nothing changes until Save. */
export function TextEditor({ button, value = "", label, onSave }: { button: string; value?: string; label: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) return <button onClick={() => setDraft(value)}>{button}</button>;
  return <div className="editor"><textarea aria-label={label} rows={3} value={draft} onChange={e => setDraft(e.target.value)} autoFocus />
    <div className="row"><button className="main" onClick={() => { if (draft.trim()) { onSave(draft); setDraft(null); } }}>Save</button><button onClick={() => setDraft(null)}>Cancel</button></div></div>;
}
