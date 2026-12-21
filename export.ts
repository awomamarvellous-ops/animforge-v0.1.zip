/** Saves data as a JSON file through the browser's download. */
export function downloadJson(name: string, data: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  a.download = `${name.replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim() || "animforge"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
