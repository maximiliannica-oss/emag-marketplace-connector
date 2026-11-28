# CLAUDE.md – Rezi (public)

Practice app for the Romanian residency exam (Rezidențiat, Medicine). Static PWA, no build, no dependencies.
This is the public repository: code, validator, data format and original sample questions only.

## Rules

- Chat in the user's language (usually English). Repo content (UI, questions, code comments, validator messages) is Romanian, with comma-below ș/ț.
- **Never add copyrighted material**: no textbook text, no questions from commercial question books or platforms, no scans. Sample questions must be original (`origine: "exemplu"`) and must not cite invented page numbers.
- Never commit secrets, `.env` files, hosting account IDs or personal data.
- Develop on a branch, open a draft PR; merge only when the user asks.

## Commands

```bash
npm start                         # http://localhost:5173
npm test                          # node --test: js/scor.js + validator
npm run valideaza                 # node tools/valideaza.js --strict
node tools/valideaza.js --acoperire   # questions per chapter
```

## Layout

- `js/scor.js` – official scoring (CS 4 p; CM 1 p per correct option, 0 if <2 or >4 marked) and Leitner boxes (1/3/7/14/30 days). Pure functions, globals in the browser, `module.exports` in Node.
- `js/app.js` – UI (hash routes `#/acasa`, `#/tematica`, `#/exerseaza`, `#/fise`, `#/intrebari`, `#/setari`), progress in `localStorage` (`rezi.progres`, `rezi.setari`, `rezi.sesiune`).
- `sw.js` – precaches the shell and every file in `data/index.json`; network-first with a 4 s fallback. Bump `CACHE` (`rezi-vN`) when app code changes.
- `data/tematica.json` – official 2026 syllabus (books → chapters → subchapters, page ranges). `data/index.json` lists question files (`fisiere`), topic cards (`fise`), origins (`origini`).
- `tools/valideaza.js` – validator; `REZI_DATA=<dir>` validates another folder (used by `tests/valideaza.test.js`).

Question format and validator rules: README.
