"use client";
import { useState } from "react";

/** Shown once, when v0.1 data is found. Nothing is changed until "Upgrade now". */
export default function Upgrade({ projects, onBackup, onUpgrade }: { projects: number; onBackup: () => void; onUpgrade: () => void }) {
  const [saved, setSaved] = useState(false), [busy, setBusy] = useState(false);
  return <section><h2>Update your saved data</h2>
    <p>Your saved data from the earlier version ({projects} {projects === 1 ? "project" : "projects"}) needs a one-time upgrade. Your scripts are not changed.</p>
    <p>Download a backup first and check that the file is in your Downloads. After the upgrade, the earlier version of AnimForge can no longer open this data.</p>
    <p>Approved breakdowns will be marked “Needs review”.</p>
    <div className="row">
      <button className={saved ? "" : "main"} onClick={() => { onBackup(); setSaved(true); }}>1. Download backup</button>
      <button className={saved ? "main" : ""} disabled={!saved || busy} onClick={() => { setBusy(true); onUpgrade(); setTimeout(() => setBusy(false), 3000); }}>{busy ? "Upgrading…" : "2. Upgrade now"}</button>
    </div>
  </section>;
}
