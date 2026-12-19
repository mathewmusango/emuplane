---
applyTo: "site/**/*.md,site/**/*.js,site/**/*.ts,site/**/*.tsx,site/**/*.css,site/**/*.json"
---

# Docs site (Docusaurus)

- `site/docs/` is the `main` version and the place to edit between releases. `site/versioned_docs/` is frozen and never hand-edited.
- `site/versions.json` leads with the released version, so `/docs/…` serves that and `/docs/main/…` carries the working pages.
- `npm --prefix site run build` is the link gate (`onBrokenLinks: 'throw'`); `start` will happily serve a broken link.
- Generated pages are regenerated from source, never hand-written: `control-api.md` (`npm run api`), the release table in `compatibility.md`, and `s3-coverage.md`.
- Limitations go in `reference/limits.md`; anything Emuplane adds goes in `concepts/extensions.md`.
- `trailingSlash: true`; check a page in both URL forms before trusting a deploy.
- `my-docs/` is local working notes and must never be linked from `site/docs/`.
- Emuplane is not an emulator and does not replace AWS; the docs say so.
