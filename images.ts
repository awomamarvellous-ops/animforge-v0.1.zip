/** Reference pictures: shrunk on your device, stored as files (Blobs), never uploaded anywhere. */
import { uid } from "./core.ts";
import { db, usedImageIds } from "./db.ts";
import type { BackupImage } from "./migrate.ts";

const MAX = 1280;

export async function addImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose a picture file.");
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error("This picture could not be opened. Try a JPG or PNG."); }
  const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/webp", 0.85));
  if (!blob) throw new Error("This picture could not be processed.");
  const id = uid();
  await db.saveImage({ id, blob });
  return id;
}

const toDataUrl = (blob: Blob) => new Promise<string>((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(r.result as string);
  r.onerror = () => fail(new Error("A picture could not be read for the backup."));
  r.readAsDataURL(blob);
});

/** The pictures used by these projects and library entries, ready to put in a backup. */
export async function imagesFor(records: unknown): Promise<BackupImage[]> {
  const out: BackupImage[] = [];
  for (const id of usedImageIds(records)) {
    const image = await db.image(id);
    if (image) out.push({ id, data: await toDataUrl(image.blob) });
  }
  return out;
}
export async function restoreImages(images: BackupImage[]) {
  for (const i of images) await db.saveImage({ id: i.id, blob: await (await fetch(i.data)).blob() });
}
