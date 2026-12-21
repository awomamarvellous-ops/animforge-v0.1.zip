# AnimForge 2D Studio (foundation)
Does not produce video yet.

    npm install
    npm run dev        # local
    npm test           # Node 22.6+
    npm run typecheck
    npm run build      # static site in out/

## Cloudflare Pages
Connect the repo, preset "Next.js (Static HTML Export)", build `npm run build`, output `out`, set NODE_VERSION=22. Cloudflare now steers new projects to Workers; `out/` also works with Workers Static Assets.

## Limitations
Data stays in one browser, so download full backups. Saved data uses schema 2 (database version 2); v0.1 cannot open it after the upgrade. Interpretation is rule-based and needs review. Locations come only from headings. Actions are not linked to characters. No PDF or Word upload. No offline install.
Commit the lockfile after the first install.
