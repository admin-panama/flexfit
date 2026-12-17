# Flexfit standalone

- Read `docs/working-memory.md`, `docs/decision-log.md`, and `docs/session-handoff.md` before substantial changes; update them as the project evolves.
- This is a local Flexfit extraction, not the upstream JEGA production checkout. Do not deploy or push upstream without a new request.
- Keep Vietnamese text UTF-8. Check source strings for mojibake before changing fonts and re-read edited strings before testing.
- Start with `npm start`; the default URL is http://127.0.0.1:4321.
- Keep the app scoped to Flexfit. Do not import production accounts, leads, secrets, or database credentials.
- `.source/` is the unmodified upstream reference. Runtime must not depend on that directory.
