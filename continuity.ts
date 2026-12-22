/** Simple word checks. They only warn; nothing is ever changed for you. */
import { nameKey, type Project, type Shot } from "./core.ts";
import { sceneCharacters } from "./breakdown.ts";

const COLOURS = "red|blue|green|yellow|black|white|brown|grey|gray|orange|purple|pink";
const GARMENTS = "shirt|shorts|trousers|dress|sandals|shoes|uniform|jacket|coat|cap|hat|skirt|wrapper|apron";
const LOOKS = [new RegExp(`\\b(${COLOURS})\\b(?:[ -][\\p{L}-]+){0,2}?[ -](${GARMENTS})\\b`, "giu"), new RegExp(`\\b(${COLOURS})\\b(?:[ -][\\p{L}-]+){0,1}?[ -](hair|beard)\\b`, "giu")];
const looks = (text: string) => LOOKS.flatMap(r => [...text.matchAll(r)].map(m => ({ colour: m[1].toLowerCase().replace("gray", "grey"), thing: m[2].toLowerCase() })));

export function shotWarnings(p: Project, shot: Shot): string[] {
  const out: string[] = [];
  const scene = p.breakdown?.scenes.find(s => s.id === shot.sceneId);
  if (p.breakdown && !scene) out.push("This shot’s scene is no longer in the breakdown.");
  const present = scene ? sceneCharacters(p, scene) : [];
  const text = [shot.description, shot.actions, shot.gestures, shot.continuity].join(" . ");
  for (const id of shot.characterIds) {
    const c = p.characters.find(x => x.id === id);
    if (!c) { out.push("A character in this shot was removed from the project."); continue; }
    if (scene && !present.includes(nameKey(c.name))) out.push(`${c.name} is not in this scene’s breakdown.`);
    const profile = looks(`${c.physical} . ${c.clothing} . ${c.hair}`);
    // Only compare when this is the only character in the shot, so the words can't mean someone else.
    if (shot.characterIds.length === 1) for (const seen of looks(text)) {
      const known = profile.filter(x => x.thing === seen.thing);
      if (known.length && !known.some(x => x.colour === seen.colour)) out.push(`Check ${c.name}: this shot says ${seen.colour} ${seen.thing}, the profile says ${known[0].colour} ${known[0].thing}.`);
    }
  }
  return [...new Set(out)];
}
