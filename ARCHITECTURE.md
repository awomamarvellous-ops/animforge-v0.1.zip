# Architecture
UI (`Studio.tsx`, `Workspace.tsx`) calls domain rules (`core.ts`) and storage (`db.ts`). `contracts.ts` holds role and animation engine contracts. `app/` holds only the two files Next.js requires there. Static export, no server, no keys.

Flow: draft → saved version (never edited) → breakdown (linked to version and source lines) → user corrections → approval. Any edit or correction removes approval. Rendering must require approval.

A model-based interpreter can replace `interpret()` if it returns the same `Breakdown` and copies line text from the source.

## Script format
Headings start with INT., EXT. or SCENE. Dialogue is `NAME: words`, or an uppercase name with the words on the next line. Other lines are action.

## Next milestones
1. Build and device testing, browser tests.
2. Storyboard and shot list editor.
3. Voice recording upload and subtitle timing.
4. First 2D engine (cut-out characters on canvas), short scenes.
5. Long-form rendering, likely outside the browser.
