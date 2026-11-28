#!/usr/bin/env node
// Validatorul băncii de întrebări: node tools/valideaza.js [--acoperire] [--strict]
//
// Verifică data/tematica.json, data/index.json și toate fișierele din data/intrebari/.
//   erori       – întrebarea ar fi ignorată, punctată greșit sau afișată greșit de aplicație → cod de ieșire 1
//   avertismente – probabil o greșeală de redactare (câmp necunoscut, pagini în afara capitolului, enunț duplicat…)
//   --acoperire – tabel cu numărul de întrebări pe capitol / subcapitol
//   --strict    – avertismentele contează și ele ca erori (pentru CI)
'use strict';
const fs = require('fs');
const path = require('path');

const DATA = path.resolve(process.env.REZI_DATA || path.join(__dirname, '..', 'data'));
const args = new Set(process.argv.slice(2));
const ACOPERIRE = args.has('--acoperire');
const STRICT = args.has('--strict');

const erori = [], avert = [];
const eroare = (loc, msg) => erori.push(`${loc}: ${msg}`);
const avertisment = (loc, msg) => avert.push(`${loc}: ${msg}`);

const CAMPURI_INTREBARE = new Set(['id', 'capitol', 'sub', 'tip', 'enunt', 'variante', 'explicatie', 'context', 'glosar', 'sursa', 'origine',
  'despre', 'retine', 'grila', 'deDiscutat', 'limba', 'examen', 'capitolEstimat', 'fise']);
const CAMPURI_VARIANTA = new Set(['text', 'corect', 'explicatie']);
const RE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RE_PAGINI = /^(\d+)(?:\s*[–-]\s*(\d+))?$/;
const RE_ORIGINE = /^(exemplu|generat|manual|examen-\d{4})$/;
// Întrebările scrise pentru aplicație cer explicații, sursă și id după convenție. Celelalte sunt preluate
// din cărți / examene (origine definită în data/index.json → origini) și primesc explicații pe parcurs.
const ORIGINI_SCRISE = new Set(['exemplu', 'generat', 'manual']);
// pentru variante: nu șterge semnele (+/−, <, >, α/β) care schimbă sensul
const normalizeazaVarianta = (s) => String(s).toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();

const esteText = (x) => typeof x === 'string' && x.trim().length > 0;
const normalizeaza = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

function citesteJSON(fisier) {
  const rel = path.relative(DATA, fisier);
  let text;
  try { text = fs.readFileSync(fisier, 'utf8'); } catch { eroare(rel, 'fișierul nu există'); return undefined; }
  try { return JSON.parse(text); } catch (e) { eroare(rel, `JSON invalid – ${e.message}`); return undefined; }
}

// "1069–1079" → [1069, 1079]; "330" → [330, 330]; altfel null
function intervale(pagini) {
  const m = RE_PAGINI.exec(String(pagini ?? '').trim());
  if (!m) return null;
  const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
  return a <= b ? [a, b] : null;
}

/* ---------- Tematica ---------- */
const tem = citesteJSON(path.join(DATA, 'tematica.json'));
const carti = {}, capitole = {}, subcapitole = {};

if (tem) {
  if (!Array.isArray(tem.carti) || !tem.carti.length) eroare('tematica.json', '"carti" lipsește sau e gol');
  for (const carte of tem.carti || []) {
    const loc = `tematica.json › ${carte.id ?? '?'}`;
    if (!esteText(carte.id) || !RE_ID.test(carte.id)) { eroare(loc, 'id de carte invalid'); continue; }
    if (carti[carte.id]) eroare(loc, 'id de carte duplicat');
    for (const c of ['scurt', 'titlu']) if (!esteText(carte[c])) eroare(loc, `lipsește "${c}"`);
    carti[carte.id] = carte;

    for (const cap of carte.capitole || []) {
      const lc = `tematica.json › ${cap.id ?? '?'}`;
      if (!esteText(cap.id) || !cap.id.startsWith(carte.id + '-')) { eroare(lc, `id-ul capitolului trebuie să înceapă cu "${carte.id}-"`); continue; }
      if (capitole[cap.id] || carti[cap.id]) eroare(lc, 'id duplicat');
      if (!esteText(cap.titlu)) eroare(lc, 'lipsește "titlu"');
      if (!Number.isInteger(cap.nr)) eroare(lc, '"nr" trebuie să fie număr întreg');
      const sub = cap.sub || [];
      if (sub.length && cap.pagini) avertisment(lc, 'are și "pagini" și "sub" – aplicația afișează doar subcapitolele');
      if (!sub.length && !intervale(cap.pagini)) eroare(lc, `"pagini" lipsește sau e invalid („${cap.pagini ?? ''}”)`);
      const rec = { ...cap, carte: carte.id, pag: [], subIds: [] };
      if (intervale(cap.pagini)) rec.pag.push(intervale(cap.pagini));
      for (const s of sub) {
        const ls = `tematica.json › ${s.id ?? '?'}`;
        if (!esteText(s.id) || !s.id.startsWith(cap.id + '-')) { eroare(ls, `id-ul subcapitolului trebuie să înceapă cu "${cap.id}-"`); continue; }
        if (subcapitole[s.id] || capitole[s.id]) eroare(ls, 'id duplicat');
        if (!esteText(s.titlu)) eroare(ls, 'lipsește "titlu"');
        const p = intervale(s.pagini);
        if (!p) eroare(ls, `"pagini" invalid („${s.pagini ?? ''}”)`);
        else rec.pag.push(p);
        subcapitole[s.id] = { ...s, capitol: cap.id, pag: p ? [p] : [] };
        rec.subIds.push(s.id);
      }
      capitole[cap.id] = rec;
    }
  }
}

/* ---------- index.json și fișierele de întrebări ---------- */
const idx = citesteJSON(path.join(DATA, 'index.json'));
const fisiere = [];
if (idx) {
  if (!Array.isArray(idx.fisiere)) eroare('index.json', '"fisiere" trebuie să fie o listă');
  else for (const f of idx.fisiere) {
    if (fisiere.includes(f)) eroare('index.json', `"${f}" apare de două ori`);
    else fisiere.push(f);
  }
}
const dirIntrebari = path.join(DATA, 'intrebari');
const peDisc = fs.existsSync(dirIntrebari) ? fs.readdirSync(dirIntrebari).filter((f) => f.endsWith('.json')).map((f) => 'intrebari/' + f) : [];
for (const f of peDisc) if (!fisiere.includes(f)) eroare(f, 'nu este trecut în data/index.json – aplicația nu îl încarcă');

/* ---------- Întrebări ---------- */
const toate = [];          // { q, fisier }
const vazuteId = new Map(); // id → fișier
const vazuteEnunt = new Map();

for (const f of fisiere) {
  const lista = citesteJSON(path.join(DATA, f));
  if (lista === undefined) continue;
  if (!Array.isArray(lista)) { eroare(f, 'trebuie să conțină o listă de întrebări'); continue; }
  lista.forEach((q, i) => verificaIntrebare(q, `${f} #${i + 1}${q && q.id ? ` (${q.id})` : ''}`, f));
}

function verificaIntrebare(q, loc, fisier) {
  if (!q || typeof q !== 'object' || Array.isArray(q)) return eroare(loc, 'nu este un obiect');
  const nrErori = erori.length;
  const scrisa = q.origine === undefined || ORIGINI_SCRISE.has(q.origine) || RE_ORIGINE.test(q.origine);
  const problema = q.deDiscutat !== undefined ? avertisment : eroare; // deja marcată „De discutat”

  for (const k of Object.keys(q)) if (!CAMPURI_INTREBARE.has(k)) avertisment(loc, `câmp necunoscut "${k}" (greșeală de scriere?)`);

  // id
  if (!esteText(q.id)) eroare(loc, 'lipsește "id"');
  else {
    if (!RE_ID.test(q.id)) eroare(loc, '"id" poate conține doar litere mici, cifre și cratime');
    if (vazuteId.has(q.id)) eroare(loc, `id duplicat (apare și în ${vazuteId.get(q.id)}) – aplicația o păstrează doar pe prima`);
    else vazuteId.set(q.id, fisier);
    const asteptat = q.sub || q.capitol;
    if (scrisa && esteText(asteptat) && !q.id.includes(asteptat)) avertisment(loc, `id-ul ar trebui să conțină "${asteptat}" (convenție: ${asteptat}-001)`);
  }

  // capitol / sub
  const cap = capitole[q.capitol];
  if (!esteText(q.capitol)) eroare(loc, 'lipsește "capitol"');
  else if (!cap) eroare(loc, `capitolul "${q.capitol}" nu există în tematica.json – aplicația ignoră întrebarea`);
  if (q.sub !== undefined) {
    if (!subcapitole[q.sub]) eroare(loc, `subcapitolul "${q.sub}" nu există în tematica.json`);
    else if (cap && subcapitole[q.sub].capitol !== q.capitol) eroare(loc, `subcapitolul "${q.sub}" nu aparține capitolului "${q.capitol}"`);
  } else if (scrisa && cap && cap.subIds.length) avertisment(loc, `capitolul "${q.capitol}" are subcapitole – adaugă "sub"`);

  // tip, enunț, explicație
  if (q.tip !== 'CS' && q.tip !== 'CM') eroare(loc, `"tip" trebuie să fie "CS" sau "CM" (este ${JSON.stringify(q.tip)})`);
  if (!esteText(q.enunt)) eroare(loc, 'lipsește "enunt"');
  else {
    const n = normalizeaza(q.enunt);
    if (vazuteEnunt.has(n)) avertisment(loc, `același enunț ca ${vazuteEnunt.get(n)}`);
    else vazuteEnunt.set(n, q.id || loc);
  }
  if (scrisa && !esteText(q.explicatie)) eroare(loc, 'lipsește "explicatie" (explicația generală)');
  if (q.context !== undefined && !esteText(q.context)) avertisment(loc, '"context" este gol');

  // variante
  if (!Array.isArray(q.variante) || q.variante.length !== 5) {
    problema(loc, `trebuie exact 5 variante (are ${Array.isArray(q.variante) ? q.variante.length : 0})`);
  }
  const variante = Array.isArray(q.variante) ? q.variante : [];
  const texte = new Set();
  variante.forEach((v, j) => {
    const lv = `${loc} › varianta ${'ABCDE'[j] ?? j + 1}`;
    if (!v || typeof v !== 'object') return eroare(lv, 'nu este un obiect');
    for (const k of Object.keys(v)) if (!CAMPURI_VARIANTA.has(k)) avertisment(lv, `câmp necunoscut "${k}" (greșeală de scriere?)`);
    if (!esteText(v.text)) eroare(lv, 'lipsește "text"');
    else {
      const n = normalizeazaVarianta(v.text);
      if (texte.has(n)) problema(lv, 'text identic cu altă variantă');
      texte.add(n);
    }
    if (typeof v.corect !== 'boolean') eroare(lv, '"corect" trebuie să fie true sau false');
    if (scrisa && !esteText(v.explicatie)) avertisment(lv, 'lipsește "explicatie" pentru variantă');
  });
  const corecte = variante.filter((v) => v && v.corect === true).length;
  if (q.tip === 'CS' && corecte !== 1) eroare(loc, `CS trebuie să aibă exact 1 variantă corectă (are ${corecte})`);
  if (q.tip === 'CM' && (corecte < 2 || corecte > 4)) eroare(loc, `CM trebuie să aibă 2–4 variante corecte (are ${corecte})`);

  // glosar
  if (q.glosar !== undefined) {
    if (!Array.isArray(q.glosar)) eroare(loc, '"glosar" trebuie să fie o listă');
    else q.glosar.forEach((g, j) => { if (!g || !esteText(g.ro) || !esteText(g.en)) eroare(loc, `glosar #${j + 1}: trebuie "ro" și "en"`); });
  }

  // sursă
  if (q.sursa === undefined) scrisa && avertisment(loc, 'lipsește "sursa" (carte + pagini)');
  else if (!q.sursa || typeof q.sursa !== 'object') eroare(loc, '"sursa" trebuie să fie un obiect { carte, pagini }');
  else {
    if (!carti[q.sursa.carte]) eroare(loc, `sursa.carte "${q.sursa.carte}" nu există în tematica.json`);
    else if (cap && q.sursa.carte !== cap.carte) eroare(loc, `sursa.carte "${q.sursa.carte}" diferă de cartea capitolului ("${cap.carte}")`);
    const p = intervale(q.sursa.pagini);
    if (!p) eroare(loc, `sursa.pagini invalid („${q.sursa.pagini ?? ''}”) – folosește "123" sau "123–130"`);
    else if (cap) {
      const zona = q.sub && subcapitole[q.sub] ? subcapitole[q.sub].pag : cap.pag;
      const inauntru = zona.some(([a, b]) => p[0] >= a && p[1] <= b);
      if (zona.length && !inauntru) {
        avertisment(loc, `sursa.pagini ${q.sursa.pagini} este în afara paginilor din tematică (${zona.map(([a, b]) => `${a}–${b}`).join(', ')})`);
      }
    }
  }

  // origine
  if (q.origine !== undefined && !RE_ORIGINE.test(q.origine) && !idx?.origini?.[q.origine]) {
    avertisment(loc, `origine necunoscută "${q.origine}" (valori: generat, manual, examen-AAAA sau o cheie din data/index.json → origini)`);
  }

  if (erori.length === nrErori) toate.push({ q, fisier });
}

/* ---------- Explicații separate (data/explicatii/) ---------- */
// Format și limite: docs/explicatii-spec.md. Structura greșită = eroare; abaterile de stil = avertisment.
const CAMPURI_EXPLICATIE = new Set(['autor', 'despre', 'variante', 'explicatie', 'context', 'retine', 'glosar', 'deDiscutat', 'barem']);
const VERDICTE = { conform: 'conform cărții', contrazice: 'contrazice cartea', absent: 'nu apare în paginile date' };
const cuvinte = (s) => String(s).trim().split(/\s+/).filter(Boolean).length;
// cuvinte englezești frecvente care nu există în română → textul e probabil scris în engleză
const RE_ENGLEZA = /\b(the|and|of|with|which|is|in the|this|that|because|patients?)\b/gi;
const pareEngleza = (s) => (String(s).match(RE_ENGLEZA) || []).length >= 3;
const RE_SEDILA = /[şţŞŢ]/; // ș ț trebuie scrise cu virgulă dedesubt
const qPeId = new Map(toate.map(({ q }) => [q.id, q]));
const listaExplicatii = Array.isArray(idx?.explicatii) ? idx.explicatii : [];
const dirExplicatii = path.join(DATA, 'explicatii');
if (fs.existsSync(dirExplicatii)) {
  for (const f of fs.readdirSync(dirExplicatii).filter((x) => x.endsWith('.json'))) {
    if (!listaExplicatii.includes('explicatii/' + f)) eroare('explicatii/' + f, 'nu este trecut în data/index.json → explicatii – aplicația nu îl încarcă');
  }
}
let nrExplicate = 0;
const verdicte = { conform: 0, contrazice: 0, absent: 0, lipsa: 0 }, contrazise = [];
const explicateId = new Map();
for (const f of listaExplicatii) {
  const set = citesteJSON(path.join(DATA, f));
  if (set === undefined) continue;
  if (!set || typeof set !== 'object' || Array.isArray(set)) { eroare(f, 'trebuie să fie un obiect { "<id întrebare>": { … } }'); continue; }
  for (const [id, e] of Object.entries(set)) {
    const loc = `${f} › ${id}`;
    const q = qPeId.get(id);
    if (!q) { eroare(loc, 'nu există nicio întrebare cu acest id'); continue; }
    if (explicateId.has(id)) eroare(loc, `explicată de două ori (și în ${explicateId.get(id)})`);
    explicateId.set(id, f);
    if (!e || typeof e !== 'object' || Array.isArray(e)) { eroare(loc, 'explicația trebuie să fie un obiect'); continue; }
    nrExplicate++;
    for (const k of Object.keys(e)) if (!CAMPURI_EXPLICATIE.has(k)) avertisment(loc, `câmp necunoscut "${k}"`);

    const texte = []; // [eticheta, text] pentru verificările de limbă
    const lungime = (eticheta, s, min, max) => {
      const n = cuvinte(s);
      if (n < min || n > max) avertisment(loc, `${eticheta}: ${n} cuvinte (recomandat ${min}–${max})`);
    };
    if (!esteText(e.autor)) avertisment(loc, 'lipsește "autor" (cine a scris explicația: Claude, ChatGPT, Gemini…)');

    if (!esteText(e.despre)) avertisment(loc, 'lipsește "despre" (descrierea scurtă de sub enunț)');
    else { lungime('despre', e.despre, 15, 70); texte.push(['despre', e.despre]); }

    if (!Array.isArray(e.variante) || e.variante.length !== q.variante.length || !e.variante.every(esteText)) {
      eroare(loc, `"variante" trebuie să fie o listă de ${q.variante.length} texte, în ordinea A–E`);
    } else {
      e.variante.forEach((t, j) => {
        const lit = 'ABCDE'[j];
        lungime(`varianta ${lit}`, t, 8, 50);
        texte.push([`varianta ${lit}`, t]);
        const spune = /^adevărat/i.test(t.trim()) ? true : /^fals/i.test(t.trim()) ? false : null;
        if (spune === null) avertisment(loc, `varianta ${lit} trebuie să înceapă cu „Adevărat” sau „Fals”`);
        else if (spune !== q.variante[j].corect) eroare(loc, `varianta ${lit} spune „${spune ? 'Adevărat' : 'Fals'}”, dar baremul spune ${q.variante[j].corect ? 'corect' : 'greșit'}`);
      });
    }

    if (!esteText(e.explicatie)) avertisment(loc, 'lipsește "explicatie"');
    else { lungime('explicatie', e.explicatie, 40, 220); texte.push(['explicatie', e.explicatie]); }
    if (e.context !== undefined) {
      if (!esteText(e.context)) avertisment(loc, '"context" este gol (omite câmpul dacă nu e nevoie)');
      else { lungime('context', e.context, 40, 400); texte.push(['context', e.context]); }
    }
    if (!Array.isArray(e.retine) || !e.retine.every(esteText)) avertisment(loc, '"retine" trebuie să fie o listă de texte');
    else {
      if (e.retine.length < 3 || e.retine.length > 5) avertisment(loc, `retine: ${e.retine.length} puncte (recomandat 3–5)`);
      e.retine.forEach((r, j) => texte.push([`retine #${j + 1}`, r]));
    }
    if (!Array.isArray(e.glosar)) avertisment(loc, 'lipsește "glosar"');
    else {
      if (e.glosar.length < 3 || e.glosar.length > 6) avertisment(loc, `glosar: ${e.glosar.length} termeni (recomandat 3–6)`);
      e.glosar.forEach((g, j) => {
        if (!g || !esteText(g.ro) || !esteText(g.en) || !esteText(g.def)) eroare(loc, `glosar #${j + 1}: trebuie "ro", "en" și "def"`);
        else texte.push([`glosar #${j + 1} (def)`, g.def]);
      });
    }
    // verificarea baremului față de carte
    const b = e.barem;
    if (b === undefined) { verdicte.lipsa++; avertisment(loc, 'lipsește "barem" (verificarea răspunsului față de carte)'); }
    else if (!b || typeof b !== 'object' || !VERDICTE[b.verdict]) eroare(loc, `barem.verdict trebuie să fie: ${Object.keys(VERDICTE).join(', ')}`);
    else {
      verdicte[b.verdict]++;
      if (b.verdict === 'contrazice') contrazise.push(id);
      if (b.verdict !== 'absent') {
        const pp = String(b.pagini ?? '').split(/\s*,\s*/).map(intervale);
        const zona = capitole[q.capitol]?.pag || [];
        if (!pp.length || pp.some((x) => !x)) eroare(loc, `barem.pagini invalid („${b.pagini ?? ''}”) – de ex. "39" sau "39–41, 44"`);
        else if (zona.length && pp.some(([a, z]) => !zona.some(([x, y]) => a >= x && z <= y))) avertisment(loc, `barem.pagini ${b.pagini} sunt în afara capitolului (${zona.map(([x, y]) => `${x}–${y}`).join(', ')})`);
      }
      if (b.verdict !== 'conform' && !esteText(b.nota)) avertisment(loc, 'barem.nota lipsește – spune ce variantă și ce scrie cartea');
      if (esteText(b.nota)) texte.push(['barem.nota', b.nota]);
      if (b.verdict === 'contrazice' && !e.deDiscutat?.length) avertisment(loc, 'barem „contrazice” fără "deDiscutat"');
    }
    if (e.deDiscutat !== undefined) {
      if (!Array.isArray(e.deDiscutat) || !e.deDiscutat.every(esteText)) eroare(loc, '"deDiscutat" trebuie să fie o listă de texte');
      else e.deDiscutat.forEach((d, j) => texte.push([`deDiscutat #${j + 1}`, d]));
    }

    for (const [et, t] of texte) {
      if (pareEngleza(t)) avertisment(loc, `${et}: pare scris în engleză – totul trebuie să fie în română`);
      if (RE_SEDILA.test(t)) avertisment(loc, `${et}: ș/ț scrise cu sedilă (ş/ţ) – folosește virgula dedesubt`);
    }
  }
}

/* ---------- Raport ---------- */
const rosu = (s) => (process.stdout.isTTY ? `\x1b[31m${s}\x1b[0m` : s);
const galben = (s) => (process.stdout.isTTY ? `\x1b[33m${s}\x1b[0m` : s);
const verde = (s) => (process.stdout.isTTY ? `\x1b[32m${s}\x1b[0m` : s);

if (ACOPERIRE && tem) {
  const nr = {};
  for (const { q } of toate) {
    for (const k of [q.capitol, q.sub].filter(Boolean)) {
      nr[k] ??= { CS: 0, CM: 0 };
      nr[k][q.tip]++;
    }
  }
  const pagini = (lst) => lst.reduce((s, [a, b]) => s + b - a + 1, 0);
  const rand = (eticheta, n, pag) => {
    const t = n ? n.CS + n.CM : 0;
    const dens = pag ? (t / pag * 10).toFixed(1) : '–';
    return `${eticheta.padEnd(64).slice(0, 64)} ${String(t).padStart(4)}  ${String(n?.CS ?? 0).padStart(3)} ${String(n?.CM ?? 0).padStart(3)}  ${String(pag || '–').padStart(4)}  ${dens.padStart(5)}`;
  };
  console.log(`${'Capitol / subcapitol'.padEnd(64)} Total   CS  CM  Pag. Î/10p`);
  for (const carte of tem.carti) {
    console.log(`\n${carte.titlu}`);
    for (const c of carte.capitole) {
      const cap = capitole[c.id]; if (!cap) continue;
      console.log(rand(`  ${cap.nr}. ${cap.titlu}`, nr[c.id], pagini(cap.pag)));
      for (const sid of cap.subIds) console.log(rand(`      ${subcapitole[sid].titlu}`, nr[sid], pagini(subcapitole[sid].pag)));
    }
  }
  const fara = Object.values(capitole).filter((c) => !nr[c.id]).length;
  console.log(`\nCapitole fără nicio întrebare: ${fara} din ${Object.keys(capitole).length}\n`);
}

for (const e of erori) console.log(rosu('EROARE ') + e);
for (const a of avert) console.log(galben('ATENȚIE ') + a);

const cs = toate.filter(({ q }) => q.tip === 'CS').length;
const origini = {};
for (const { q } of toate) origini[q.origine || '(fără)'] = (origini[q.origine || '(fără)'] || 0) + 1;
console.log(`\n${toate.length} întrebări valide (${cs} CS, ${toate.length - cs} CM) din ${fisiere.length} ${fisiere.length === 1 ? 'fișier' : 'fișiere'}; ` +
  `origine: ${Object.entries(origini).map(([k, v]) => `${k} ${v}`).join(', ') || '–'}`);
if (listaExplicatii.length) {
  console.log(`Baremul față de carte: conform ${verdicte.conform}, contrazice ${verdicte.contrazice}, absent ${verdicte.absent}, neverificat ${verdicte.lipsa}`);
  if (contrazise.length) console.log(`  contrazic cartea: ${contrazise.length > 30 ? contrazise.slice(0, 30).join(', ') + ' …' : contrazise.join(', ')}`);
}
if (listaExplicatii.length) console.log(`Explicații separate: ${nrExplicate} întrebări în ${listaExplicatii.length} ${listaExplicatii.length === 1 ? 'fișier' : 'fișiere'}`);
console.log(`${erori.length} ${erori.length === 1 ? 'eroare' : 'erori'}, ${avert.length} ${avert.length === 1 ? 'avertisment' : 'avertismente'}`);

const esec = erori.length > 0 || (STRICT && avert.length > 0);
console.log(esec ? rosu('✗ Validarea a eșuat') : verde('✓ Validarea a trecut'));
process.exit(esec ? 1 : 0);
