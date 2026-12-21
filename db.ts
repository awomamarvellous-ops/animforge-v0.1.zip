import type { Project } from "./core.ts";
export interface Character { name: string; notes: string }
type Store = "projects" | "characters";
const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open("animforge", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("projects", { keyPath: "id" }); r.result.createObjectStore("characters", { keyPath: "name" }); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function run<T>(store: Store, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, mode), req = op(tx.objectStore(store));
    tx.oncomplete = () => { db.close(); res(req.result as T); };
    tx.onabort = () => { db.close(); rej(tx.error); };
  });
}
export const db = {
  projects: () => run<Project[]>("projects", "readonly", s => s.getAll()),
  save: (p: Project) => run("projects", "readwrite", s => s.put(p)),
  remove: (id: string) => run("projects", "readwrite", s => s.delete(id)),
  characters: () => run<Character[]>("characters", "readonly", s => s.getAll()),
  saveCharacter: (c: Character) => run("characters", "readwrite", s => s.put(c)),
};
