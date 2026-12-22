import { uid, type Project } from "./core.ts";
import { migrateProject, type LibraryEntry } from "./migrate.ts";

const NAME = "animforge", VERSION = 2;
type Store = "projects" | "library" | "images";
type OldCharacter = { name: string; notes: string };

const friendly = (e: DOMException | null) =>
  e?.name === "QuotaExceededError" ? new Error("Storage is full, so this was not saved. Download a backup, then free some space on your device.")
  : e?.name === "VersionError" ? new Error("Your data was saved by a newer version of AnimForge. Reload the page to get the latest version.")
  : new Error(e?.message || "The browser could not access storage.");

const createV1Stores = (db: IDBDatabase) => {
  if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects", { keyPath: "id" });
  if (!db.objectStoreNames.contains("characters")) db.createObjectStore("characters", { keyPath: "name" });
};

/** Runs inside the upgrade transaction: if anything fails, the database stays as it was. */
function upgradeToV2(db: IDBDatabase, tx: IDBTransaction) {
  createV1Stores(db);
  const library = db.createObjectStore("library", { keyPath: "id" });
  db.createObjectStore("images", { keyPath: "id" });
  // The old "characters" store is left untouched as a safety copy.
  const old = tx.objectStore("characters").getAll();
  old.onsuccess = () => (old.result as OldCharacter[]).forEach(c => library.put({ id: uid(), name: c.name, notes: c.notes }));
  const projects = tx.objectStore("projects"), all = projects.getAll();
  all.onsuccess = () => all.result.forEach(record => {
    let next: Project;
    try { next = migrateProject(record); } catch { return; } // unreadable records stay exactly as they are
    projects.put(next);
  });
}

function openAt(version: number | undefined, onUpgrade: (r: IDBOpenDBRequest, oldVersion: number) => void) {
  return new Promise<IDBDatabase>((res, rej) => {
    let gaveUp = false, wait: ReturnType<typeof setTimeout> | undefined;
    const r = indexedDB.open(NAME, version);
    r.onupgradeneeded = e => { clearTimeout(wait); onUpgrade(r, e.oldVersion); };
    // "blocked" also fires for a moment while our own last connection closes, so wait before giving up.
    r.onblocked = () => { wait = setTimeout(() => { gaveUp = true; rej(new Error("Close other AnimForge tabs, then reload this page.")); }, 4000); };
    r.onsuccess = () => { clearTimeout(wait); r.result.onversionchange = () => r.result.close(); if (gaveUp) r.result.close(); else res(r.result); };
    r.onerror = () => { clearTimeout(wait); rej(r.error?.name === "AbortError" ? new Error("The update did not finish, so your data was left as it was. Check the free space on your device, then reload.") : friendly(r.error)); };
  });
}
const open = () => openAt(VERSION, (r, oldVersion) => { if (oldVersion < 2) upgradeToV2(r.result, r.transaction!); });

const getAll = <T>(db: IDBDatabase, store: string) => new Promise<T[]>((res, rej) => {
  const r = db.transaction(store).objectStore(store).getAll();
  r.onsuccess = () => res(r.result as T[]);
  r.onerror = () => rej(friendly(r.error));
});

/** Looks at the database without upgrading it, so a backup can be offered first. */
export async function inspect() {
  const db = await openAt(undefined, r => createV1Stores(r.result));
  try {
    if (db.version >= VERSION) return { needsUpgrade: false as const };
    const projects = await getAll<unknown>(db, "projects"), characters = await getAll<OldCharacter>(db, "characters");
    return projects.length || characters.length ? { needsUpgrade: true as const, projects, characters } : { needsUpgrade: false as const };
  } finally { db.close(); }
}

async function run<T>(store: Store, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, mode), req = op(tx.objectStore(store));
    tx.oncomplete = () => { db.close(); res(req.result as T); };
    tx.onabort = () => { db.close(); rej(friendly(tx.error)); };
  });
}
/** Every image id mentioned anywhere in these records. */
export function usedImageIds(value: unknown, found = new Set<string>()): Set<string> {
  if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) {
    if (k === "imageIds" && Array.isArray(v)) v.forEach(id => found.add(id));
    else usedImageIds(v, found);
  }
  return found;
}
export interface StoredImage { id: string; blob: Blob }

export const db = {
  image: (id: string) => run<StoredImage | undefined>("images", "readonly", s => s.get(id)),
  saveImage: (i: StoredImage) => run("images", "readwrite", s => s.put(i)),
  /** Deletes pictures nothing points to any more. Run only when the app starts. */
  async cleanImages() {
    const used = usedImageIds([await db.projects(), await db.library()]);
    for (const id of await run<string[]>("images", "readonly", s => s.getAllKeys())) if (!used.has(id)) await run("images", "readwrite", s => s.delete(id));
  },
  /** All records, including any that could not be upgraded. */
  projects: () => run<Project[]>("projects", "readonly", s => s.getAll()),
  save: (p: Project) => run("projects", "readwrite", s => s.put(p)),
  remove: (id: string) => run("projects", "readwrite", s => s.delete(id)),
  library: () => run<LibraryEntry[]>("library", "readonly", s => s.getAll()),
  removeEntry: (id: string) => run("library", "readwrite", s => s.delete(id)),
  saveEntry: (c: LibraryEntry) => run("library", "readwrite", s => s.put(c)),
};
