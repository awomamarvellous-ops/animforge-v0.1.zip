"use client";
import type { Environment, Project } from "./core.ts";
import * as edit from "./breakdown.ts";
import { Field } from "./fields.tsx";
import { Pictures } from "./Pictures.tsx";
import { PlaceEditor } from "./Composer.tsx";

const FIELDS = [["description", "Description"], ["timeOfDay", "Time of day"], ["weather", "Weather"], ["lighting", "Lighting"], ["elements", "Main things you see"]] as const;

export default function Places({ project: p, save, guard }: { project: Project; save: (p: Project) => void; guard: (f: () => unknown) => void }) {
  return <section><h2>Places ({p.environments.length})</h2>
    {!p.environments.length && <p>No places yet. Add one here, or choose “New place” on a scene in Breakdown.</p>}
    {p.environments.map(e => {
      const scenes = p.breakdown?.scenes.flatMap((s, i) => (s.environmentId === e.id ? [i + 1] : [])) ?? [];
      const update = (patch: Partial<Environment>) => save(edit.updateEnvironment(p, e.id, patch));
      return <details className="sheet" key={e.id}><summary>{e.name}<small>{scenes.length ? `scenes ${scenes.join(", ")}` : "not used in a scene yet"}</small></summary>
        <PlaceEditor name={e.name} drawing={e.drawing} save={drawing => update({ drawing })} />
        <Field label="Name" value={e.name} onSave={v => { if (v.trim()) update({ name: v.trim() }); }} />
        <label>Inside or outside<select value={e.setting ?? ""} onChange={x => update({ setting: (x.target.value || undefined) as Environment["setting"] })}>
          <option value="">Not set</option><option value="interior">Inside</option><option value="exterior">Outside</option></select></label>
        {FIELDS.map(([field, label]) => <Field key={field} long={field === "description" || field === "elements"} label={label} value={e[field]} onSave={v => update({ [field]: v })} />)}
        <Pictures ids={e.imageIds} label="reference picture" guard={guard} onChange={imageIds => update({ imageIds })} />
        <button onClick={() => { if (confirm(`Delete ${e.name}?`)) guard(() => save(edit.deleteEnvironment(p, e.id))); }}>Delete place</button>
      </details>;
    })}
    <p><button onClick={() => { const n = prompt("Name of the place"); if (n) guard(() => save(edit.addEnvironment(p, n))); }}>Add a place</button></p>
  </section>;
}
