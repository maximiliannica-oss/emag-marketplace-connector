# Rezi – grile pentru Rezidențiat

**[Română](#română) · [English](#english)**

**Demo live / Live demo: https://maximiliannica-oss.github.io/rezi-grile/**

![Întrebare cu explicații după răspuns](docs/img/explicatie.png)

## Română

Aplicație de exersare pentru concursul național de Rezidențiat (domeniul Medicină). Este un site static, fără build și fără dependențe: merge pe telefon și pe calculator, se instalează ca aplicație (PWA) și funcționează complet offline după prima deschidere.

Am construit-o pentru pregătirea mea. Acest repo conține **aplicația, validatorul și formatul datelor**, cu un set mic de întrebări-exemplu originale. Banca mea de întrebări rămâne privată, pentru că este construită din materiale protejate de drepturi de autor (manuale, culegeri), care nu pot fi publicate.

### Ce face

- **Punctaj oficial:** CS = 4 puncte; CM = 1 punct pentru fiecare variantă tratată corect (maxim 5), 0 dacă marchezi sub 2 sau peste 4 variante.
- **Simulare de examen:** 200 de întrebări (50 CS + 150 CM), 4 ore, cronometru (72 s pe întrebare).
- **Repetare spațiată (Leitner):** o întrebare greșită revine imediat, una rezolvată perfect revine după 1, 3, 7, 14, 30 de zile.
- **Explicații pe straturi:** o explicație scurtă pentru fiecare variantă („Adevărat”/„Fals” + capcana), apoi explicația pe larg, contextul, ideile de reținut și un glosar român–englez.
- **Tematica oficială:** capitolele și paginile din bibliografie (`data/tematica.json`); exersezi pe carte, capitol sau subcapitol.
- **Fișe pe entități** (medicament, boală, semn): afirmațiile pe care examenul le întreabă des, cu legături automate din explicații.
- **Progresul rămâne în browser** (`localStorage`), fără cont și fără server.
- **Validator** pentru banca de întrebări, rulat în CI la fiecare modificare.

| Acasă | Pe telefon |
|---|---|
| ![Acasă](docs/img/acasa.png) | <img src="docs/img/telefon.png" width="260" alt="Pe telefon"> |

### Pornire

Ai nevoie doar de Node.js ≥ 20 (pentru serverul local și teste; aplicația în sine este HTML + JS).

```bash
npm start          # http://localhost:5173
npm test           # teste: punctaj, Leitner, validator
npm run valideaza  # validează data/ (avertismentele contează ca erori)
```

### Banca proprie de întrebări

1. Pune întrebările în `data/intrebari/<capitol>.json` (formatul este mai jos).
2. Adaugă fișierul în `data/index.json` → `fisiere`.
3. Rulează `npm run valideaza` și corectează ce semnalează.

```json
{
  "id": "kumar-30-3-001",
  "capitol": "kumar-30",
  "sub": "kumar-30-3",
  "tip": "CM",
  "enunt": "…",
  "variante": [{ "text": "…", "corect": true, "explicatie": "Adevărat. …" }],
  "explicatie": "explicația pe larg; paragrafele se separă cu o linie goală",
  "context": "fiziopatologie, logică clinică",
  "retine": ["idei scurte de ținut minte"],
  "glosar": [{ "ro": "termen", "en": "term", "def": "ce înseamnă" }],
  "sursa": { "carte": "kumar", "pagini": "1069–1079" },
  "origine": "manual"
}
```

Reguli verificate de validator: exact 5 variante; `CS` = exact un răspuns corect, `CM` = 2–4; `capitol`/`sub` există în tematică; `id` unic (`[a-z0-9-]`); `sursa.carte` este cartea capitolului. Valorile `origine` se definesc în `data/index.json` → `origini`. Nu schimba `id`-ul unei întrebări publicate: progresul utilizatorului este legat de el.

> **Nu adăuga întrebări copiate din culegeri sau platforme comerciale.** Contribuțiile de date trebuie să fie originale sau cu o licență care permite publicarea.

### Structură

| Cale | Ce conține |
|---|---|
| `index.html`, `css/`, `js/app.js` | interfața |
| `js/scor.js` | punctajul oficial și repetarea spațiată (fără DOM, testat în Node) |
| `sw.js`, `manifest.webmanifest`, `icons/` | instalare și funcționare offline |
| `data/tematica.json` | tematica oficială 2026: cărți, capitole, subcapitole, pagini |
| `data/intrebari/`, `data/fise/` | întrebări și fișe (aici doar exemple) |
| `tools/valideaza.js` | validatorul băncii (`--acoperire` = întrebări pe capitol) |
| `tools/server.js`, `tools/build.sh` | server local; build pentru o gazdă statică (copiază aplicația în `dist/`) |
| `tests/` | teste `node --test` |

### Găzduire

Orice gazdă statică merge (GitHub Pages, Cloudflare Pages, Netlify). Pentru Cloudflare Pages: comanda de build `sh tools/build.sh`, directorul `dist`. Dacă pui site-ul în spatele unui login (de ex. Cloudflare Access), păstrează `crossorigin="use-credentials"` pe link-ul manifestului, altfel instalarea PWA eșuează.

### Stadiu

Proiect personal, la început, cu un singur autor. Ce ar urma: tematica 2027 când apare, mai multe întrebări-exemplu originale, import/export al progresului între dispozitive, verificare de accesibilitate.

---

## English

A practice app for the Romanian national residency exam (*Rezidențiat*, Medicine track). A static site with no build step and no dependencies: it runs on phone and desktop, installs as a PWA and works fully offline after the first visit. The interface and content are in Romanian, the language of the exam.

I built it for my own preparation. This repository contains **the app, the validator and the data format**, with a small set of original sample questions. My own question bank stays private because it is built from copyrighted material (textbooks and commercial question books) that cannot be redistributed.

### Features

- **Official scoring:** single-answer (CS) = 4 points; multiple-answer (CM) = 1 point per option handled correctly (max 5), 0 if fewer than 2 or more than 4 options are marked.
- **Exam simulation:** 200 questions (50 CS + 150 CM) in 4 hours with a timer.
- **Spaced repetition (Leitner boxes):** wrong answers come back immediately; perfect ones after 1, 3, 7, 14 and 30 days.
- **Layered explanations:** a one-line verdict per option, then a full explanation, background, key points and a Romanian–English glossary (useful for students who studied medicine in English).
- **Official syllabus** (`data/tematica.json`): practise by book, chapter or subchapter.
- **Topic cards** for drugs, diseases and signs, auto-linked from explanations.
- **Progress stays in the browser** (`localStorage`): no account, no backend.
- **Data validator** run in CI on every change.

### Quick start

```bash
npm start          # http://localhost:5173
npm test           # scoring, Leitner and validator tests
npm run valideaza  # validate data/ (warnings fail too)
```

Node.js ≥ 20 is only needed for the local server and the tests. To use your own question bank, add files to `data/intrebari/`, list them in `data/index.json` and run the validator. The format is shown in the Romanian section above.

### Status

Early-stage personal project with a single maintainer. Possible next steps: the 2027 syllabus once published, more original sample questions, progress import/export between devices, an accessibility pass.

## Licență / License

Code: [MIT](LICENSE). The sample questions in `data/` were written for this project and are released under the same license. `data/tematica.json` lists chapter titles and page ranges from the official syllabus published by the Romanian Ministry of Health; it contains no textbook content.
