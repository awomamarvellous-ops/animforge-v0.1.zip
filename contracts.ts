import type { Breakdown, Version } from "./core.ts";
export interface Role<I, O> { name: string; duty: string; engine: "rules" | "model" | "unavailable"; run?: (input: I) => Promise<O> }
export interface Shot { sceneLine: number; description: string; durationSec: number }
export interface Asset { name: string; uri: string }
export interface Issue { sourceLine?: number; message: string }
/** Future animation engines implement this. None exists yet. */
export interface AnimationEngine { render(input: { breakdown: Breakdown; shots: Shot[]; assets: Asset[] }, signal?: AbortSignal): Promise<{ videoUri: string }> }
const planned = <I, O>(name: string, duty: string): Role<I, O> => ({ name, duty, engine: "unavailable" });
export const roles = {
  interpreter: { name: "Script Interpreter", duty: "Structure the script without changing it", engine: "rules" } as Role<Version, Breakdown>,
  manager: planned<Breakdown, string[]>("Production Manager", "Order and track production tasks"),
  storyboard: planned<Breakdown, Shot[]>("Storyboard Artist", "Turn scenes into shots"),
  character: planned<string[], Asset[]>("Character Designer", "Design character assets"),
  scene: planned<Breakdown, Asset[]>("Scene Designer", "Design backgrounds"),
  animation: planned<Shot[], string[]>("Animation Director", "Write animation instructions"),
  voice: planned<Breakdown, Asset[]>("Voice Director", "Manage voice recordings"),
  sound: planned<Shot[], Asset[]>("Sound Engineer", "Mix sound and time subtitles"),
  continuity: planned<Shot[], Issue[]>("Continuity Supervisor", "Flag inconsistencies"),
  rendering: planned<Shot[], Asset>("Rendering Engineer", "Run the animation engine"),
  quality: planned<Asset, Issue[]>("Quality Inspector", "Check finished output"),
};
