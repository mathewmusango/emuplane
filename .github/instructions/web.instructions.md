---
applyTo: "web/**/*.js,web/**/*.jsx,web/**/*.ts,web/**/*.tsx,web/**/*.css"
---

# Console (React + Cloudscape)

- Every menu entry needs an official service mark and a page behind it. If it cannot run, it is not in the menu.
- Account and About sit under every service list, on every page (`accountItems()` in `Shell.jsx`).
- A console route also needs a server-side entry in `SPA_ROUTES`; otherwise a full page load is a 404.
- Home is the account's work; the instance's own readings belong on About.
- `window.open(url, '_blank', 'noopener')` returns `null` by specification. Never branch on the return value; null the opener afterwards.
- A closed Cloudscape modal stays in the DOM, so a query can match the page's button as well as the dialog's. Use `user-event` for `Select`.
- Tests are vitest; run `npm --prefix web test`.
- Add no dependency without a reason; the lockfile is audited.
