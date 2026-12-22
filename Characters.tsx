"use client";
import { nameKey, type Profile, type Project } from "./core.ts";
import * as edit from "./breakdown.ts";
import type { LibraryEntry } from "./migrate.ts";
import { Field } from "./fields.tsx";
import { Pictures } from "./Pictures.tsx";
import { CharacterEditor } from "./Composer.tsx";

const FIELDS = [["physical", "Physical description"], ["clothing", "Clothing"], ["hair", "Hair and appearance"], ["colours", "Main colours"], ["distinguishing", "Distinguishing features"], ["performance", "Performance notes"]] as const;
interface Props { project: Project; save: (p: Project) => void; guard: (f: () => unknown) => void; library: LibraryEntry[]; saveToLibrary: (name: string, details: Omit<LibraryEntry, "id" | "name">) => void }

export default function Characters({ project: p, save, guard, library, saveToLibrary }: Props) {
  const apply = (f: () => Project) => guard(() => save(f()));
  const all = edit.cast(p);
  return <section><h2>Characters ({all.length})</h2>
    {all.map(key => {
      const c: Partial<Profile> = p.characters.find(x => nameKey(x.name) === key) ?? {};
      const name = c.name ?? key;
      const speeches = p.breakdown?.scenes.flatMap(s => s.lines).filter(l => l.speaker === key && (l.kind === "dialogue" || l.kind === "narration")).length ?? 0;
      const scenes = p.breakdown?.scenes.flatMap((s, i) => (edit.sceneCharacters(p, s).includes(key) || s.lines.some(l => l.speaker === key) ? [i + 1] : [])) ?? [];
      return <details className="sheet" key={key}><summary>{name}<small>{speeches} {speeches === 1 ? "speech" : "speeches"}{scenes.length ? ` · scenes ${scenes.join(", ")}` : ""}</small></summary>
        <CharacterEditor name={name} drawing={c.drawing} description={`${c.physical ?? ""} ${c.clothing ?? ""} ${c.hair ?? ""} ${name}`} save={drawing => apply(() => edit.updateProfile(p, key, { drawing }))} />
        {FIELDS.map(([field, label]) => <Field key={field} long label={label} value={c[field] ?? ""} onSave={v => apply(() => edit.updateProfile(p, key, { [field]: v }))} />)}
        <Pictures ids={c.imageIds ?? []} label="reference picture" guard={guard} onChange={imageIds => apply(() => edit.updateProfile(p, key, { imageIds }))} />
        <div className="row">
          <button onClick={() => { const n = prompt("Rename, or type another character’s name to merge", name); if (n) apply(() => edit.renameCharacter(p, key, n)); }}>Rename or merge</button>
          <button onClick={() => saveToLibrary(name, { notes: c.physical ?? "", clothing: c.clothing, hair: c.hair, colours: c.colours, distinguishing: c.distinguishing, performance: c.performance, imageIds: c.imageIds, drawing: c.drawing })}>Save to library</button>
          <button onClick={() => { if (confirm(`Remove ${name} from this project?`)) apply(() => edit.removeCharacter(p, key)); }}>Remove</button>
        </div></details>;
    })}
    <p><button onClick={() => { const n = prompt("New character’s name"); if (n) apply(() => edit.addCharacter(p, n)); }}>Add a character</button></p>
    {!!library.length && <label>Add from your library<select value="" onChange={e => {
      const entry = library.find(x => x.id === e.target.value);
      if (entry) apply(() => { const { id, name, notes, ...details } = entry; return edit.addCharacter(p, name, { ...details, physical: notes }); });
    }}><option value="">Choose…</option>{library.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
  </section>;
}
