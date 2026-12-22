# Architecture
UI (`Studio.tsx`, `Workspace.tsx`) calls domain rules (`core.ts`) and storage (`db.ts`). `contracts.ts` holds role and animation engine contracts. `app/` holds only the two files Next.js requires there. Static export, no server, no keys.

Flow: draft → saved version (never edited) → breakdown (linked to version and source lines) → user corrections → approval. Any edit or correction removes approval. Rendering must require approval.

Screens: `Studio.tsx`, `Workspace.tsx`, `BreakdownView.tsx`, `Characters.tsx`, `Places.tsx`, `Storyboard.tsx`, `Pictures.tsx`, `fields.tsx`. Storyboard rules: `storyboard.ts`, `continuity.ts`; pictures: `images.ts`. Code: `interpret.ts` (rules), `breakdown.ts` (keeping your work and editing it), `timing.ts`, `migrate.ts` (schema 2 and imports), `db.ts` (database version 2). A model-based interpreter can replace `interpret()` if it returns the same shape and copies text from the source.

## Script format
Headings start with INT., EXT. or SCENE plus a number. Speech is `NAME: words`, `NAME:` with the words below, or a screenplay cue in capitals. Labels such as CAMERA:, SOUND:, MUSIC: and ON-SCREEN TEXT: are not characters. A CHARACTERS list and a PRODUCTION REQUIREMENTS list are kept apart from scenes. `Duration: 0:00–0:25` sets a scene's time. Other lines are action.

## Next milestones
1. Build and device testing, browser tests.
2. Storyboard and shot list editor.
3. Voice recording upload and subtitle timing.
4. First 2D engine (cut-out characters on canvas), short scenes.
5. Long-form rendering, likely outside the browser.

## Stage 4 correction: vector drawings and composition
- `drawing.ts` data (versioned characters, places, props, layers); `render.ts` turns data into SVG using only known shapes, numbers and colours; `compose.ts` builds a shot picture by fixed rules until you change it.
- Data: `Profile.drawing`, `Environment.drawing`, `Shot.composition`. Shots reference drawings by id; no artwork is copied. All optional, so older data opens unchanged (schema 2, database version 2).
- Body parts are separate groups with pivot points so rigging can be added later. There is no rigging or animation.
- Scene order is `Scene.n` (script position). Timeline checks use it, not screen position.
