'use strict';

/* ---------- Utilitare ---------- */
const $ = (s, r = document) => r.querySelector(s);
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stocare indisponibilă */ } },
};
const para = (t, fara) => String(t).split(/\n\s*\n/).map((p) => `<p>${leaga(p, fara)}</p>`).join('');
const amesteca =(a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const LIT = 'ABCDE';
// ZI, INTERVALE, puncte, maxPuncte, perfect, urmatoareaRepetare: js/scor.js
const SEC_PE_INTREBARE = 72;         // 4 ore / 200 de întrebări

/* ---------- Stare ---------- */
const S = {
  carti: [], cap: {}, q: [], qId: {}, origini: {},
  prog: store.get('rezi.progres', {}),
  set: { dataExamen: '2027-11-21', tema: 'auto', ...store.get('rezi.setari', {}) },
  ses: store.get('rezi.sesiune', null),
  form: { sursa: 'toate', origine: 'toate', filtru: 'toate', tip: 'toate', nr: '20' },
  cauta: '', cautaCap: 'toate',
  fise: [], fisa: {}, aliasMap: new Map(), aliasRe: null, cautaFise: '',
};
const CATEGORII = { microorganism: 'Microorganisme', medicament: 'Medicamente', boala: 'Boli și sindroame', semn: 'Semne și simptome', proces: 'Mecanisme și procese', altele: 'Altele' };
let ceas = null;

const salveaza = () => { store.set('rezi.progres', S.prog); store.set('rezi.setari', S.set); };
const salveazaSes = () => store.set('rezi.sesiune', S.ses);
const aplicaTema = () => { if (S.set.tema === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = S.set.tema; };

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('vizibil');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('vizibil'), 2600);
}

/* ---------- Date ---------- */
async function incarca() {
  const json = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
  const [tem, idx] = await Promise.all([json('data/tematica.json'), json('data/index.json')]);
  const seturi = await Promise.all(idx.fisiere.map((f) => json('data/' + f)));
  S.carti = tem.carti;
  S.origini = idx.origini || {};
  for (const carte of S.carti) for (const c of carte.capitole) {
    S.cap[c.id] = { ...c, carte, subMap: Object.fromEntries((c.sub || []).map((s) => [s.id, s])) };
  }
  S.q = seturi.flat().filter((q) => S.cap[q.capitol] && !S.qId[q.id] && (S.qId[q.id] = q));
  // Explicațiile întrebărilor preluate stau separat (data/explicatii/), ca reimportul întrebărilor să nu le șteargă.
  const explicatii = await Promise.all((idx.explicatii || []).map((f) => json('data/' + f).catch(() => ({}))));
  for (const set of explicatii) for (const [id, e] of Object.entries(set)) aplicaExplicatie(S.qId[id], e);
  // Întrebările cu explicația ținută în revizuire/ (barem contestat / absent / îndoieli): marcate „de discutat”.
  if (idx.deDiscutat) {
    const lista = await json('data/' + idx.deDiscutat).catch(() => ({}));
    for (const [id, motive] of Object.entries(lista)) {
      const q = S.qId[id]; if (!q) continue;
      q.deDiscutat = [...new Set([...(q.deDiscutat || []), ...motive])];
    }
  }
  if (S.ses && !S.ses.ids.every((id) => S.qId[id])) { S.ses = null; salveazaSes(); }

  // Fișe: fiecare titlu / alias devine un termen recunoscut automat în texte.
  S.fise = (await Promise.all((idx.fise || []).map((f) => json('data/' + f)))).flat();
  for (const f of S.fise) {
    S.fisa[f.id] = f;
    for (const a of [f.titlu, ...(f.alias || [])]) S.aliasMap.set(a.toLowerCase(), f.id);
  }
  if (S.aliasMap.size) {
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const termeni = [...S.aliasMap.keys()].sort((a, b) => b.length - a.length).map(esc).join('|');
    S.aliasRe = new RegExp(`(?<![\\p{L}\\p{N}])(${termeni})(?![\\p{L}\\p{N}])`, 'giu');
  }
  for (const q of S.q) {
    const text = [q.enunt, q.despre, q.explicatie, q.context, ...(q.retine || []), ...q.variante.flatMap((v) => [v.text, v.explicatie])].join(' \n ');
    q._fise = new Set([...(q.fise || []).filter((id) => S.fisa[id]), ...potriviri(text).map((m) => m.id)]);
  }
}

function aplicaExplicatie(q, e) {
  if (!q || !e) return;
  for (const k of ['despre', 'explicatie', 'context', 'retine', 'glosar']) if (e[k] !== undefined) q[k] = e[k];
  if (Array.isArray(e.variante)) e.variante.forEach((t, i) => { if (q.variante[i] && t) q.variante[i].explicatie = t; });
  if (e.deDiscutat?.length) q.deDiscutat = [...(q.deDiscutat || []), ...e.deDiscutat];
  if (e.autor) q.explicatieAutor = e.autor;
  if (e.barem) q.explicatieBarem = e.barem;
}

// Cine a scris explicațiile și ce a găsit în carte despre barem (data/explicatii/ → autor, barem).
function despreExplicatie(q) {
  const b = q.explicatieBarem, carte = S.cap[q.capitol]?.carte.scurt || '';
  if (!b) return `Explicații scrise de ${h(q.explicatieAutor)}, neverificate încă cu manualul.`;
  const verdict = { conform: 'baremul corespunde cărții', contrazice: '<b>baremul pare să contrazică cartea</b>', absent: 'subiectul nu apare în paginile capitolului' }[b.verdict] || '';
  return `Explicații scrise de ${h(q.explicatieAutor)} după ${h(carte)}${b.pagini ? `, p. ${h(b.pagini)}` : ''}: ${verdict}.${b.nota ? ` ${h(b.nota)}` : ''}`;
}

// Găsește în text termenii care au fișă.
function potriviri(text) {
  if (!S.aliasRe) return [];
  return [...String(text ?? '').matchAll(S.aliasRe)].map((m) => ({ id: S.aliasMap.get(m[0].toLowerCase()), start: m.index, text: m[0] })).filter((m) => m.id);
}
// Text sigur (HTML), cu termenii transformați în linkuri către fișe. `fara` = fișa curentă, care nu se leagă de ea însăși.
function leaga(text, fara) {
  text = String(text ?? '');
  let out = '', last = 0;
  for (const m of potriviri(text)) {
    if (m.id === fara) continue;
    out += h(text.slice(last, m.start)) + `<a class="fl" href="#/fisa/${h(m.id)}">${h(m.text)}</a>`;
    last = m.start + m.text.length;
  }
  return out + h(text.slice(last));
}
// De unde vine întrebarea (carte de grile, examen, site…): definit în data/index.json la „origini”.
const origine = (q) => S.origini[q.origine] || { scurt: q.origine || 'Origine necunoscută', nume: q.origine || 'Origine necunoscută' };
const intrebariFisa = (id) => S.q.filter((q) => q._fise.has(id));

/* ---------- Punctaj și progres ---------- */
function inregistreaza(q, sel) {
  const p = S.prog[q.id] || (S.prog[q.id] = { v: 0, c: 0, box: 0 });
  urmatoareaRepetare(p, perfect(q, sel));
  salveaza();
}

function statistici(lista = S.q) {
  let vazute = 0, incercari = 0, corecte = 0, deRepetat = 0;
  for (const q of lista) {
    const p = S.prog[q.id]; if (!p || !p.v) continue;
    vazute++; incercari += p.v; corecte += p.c; if (p.due <= Date.now()) deRepetat++;
  }
  return { total: lista.length, vazute, deRepetat, acuratete: incercari ? Math.round((100 * corecte) / incercari) : null };
}

// Întrebările „de discutat” (răspuns sau text nesigur) nu intră în exersare, repetare sau simulare:
// apar doar cu filtrul „De discutat” și în căutare, până le lămurim.
function selecteaza({ sursa, filtru, tip, origine: orig, cauta = false }) {
  return S.q.filter((q) => {
    if (q.deDiscutat && filtru !== 'discutat' && !cauta) return false;
    if (orig && orig !== 'toate' && q.origine !== orig) return false;
    if (sursa !== 'toate' && q.capitol !== sursa && S.cap[q.capitol].carte.id !== sursa) return false;
    if (tip !== 'toate' && q.tip !== tip) return false;
    const p = S.prog[q.id];
    if (filtru === 'nevazute') return !p || !p.v;
    if (filtru === 'gresite') return !!p && p.v > 0 && !p.ok;
    if (filtru === 'repetat') return !!p && p.v > 0 && p.due <= Date.now();
    if (filtru === 'marcate') return !!p && !!p.flag;
    if (filtru === 'discutat') return !!q.deDiscutat;
    return true;
  });
}

function porneste(ids, { mod = 'invatare', titlu = 'Exersare', limita = 0 } = {}) {
  if (!ids.length) return toast('Nu există întrebări pentru această selecție.');
  S.ses = { ids, i: 0, mod, titlu, limita, ans: {}, ver: {}, start: Date.now(), gata: false };
  salveazaSes();
  if (location.hash === '#/quiz') render(); else location.hash = '#/quiz';
}

function finalizeaza() {
  const s = S.ses; if (!s || s.gata) return;
  if (s.mod === 'examen') for (const id of s.ids) if ((s.ans[id] || []).length) inregistreaza(S.qId[id], s.ans[id]);
  s.gata = true; s.sfarsit = Date.now(); s.i = 0; salveazaSes();
  location.hash = '#/rezultat';
}

/* ---------- Navigare ---------- */
const ico = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const NAV = [
  ['acasa', 'Acasă', 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  ['tematica', 'Tematică', 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21a2 2 0 0 1 2-2h13'],
  ['exerseaza', 'Exersează', 'M6 4l13 8-13 8z'],
  ['fise', 'Fișe', 'M4 4h16v16H4zM8 9h8M8 13h5'],
  ['intrebari', 'Întrebări', 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01'],
  ['setari', 'Setări', 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M14 4v4M6 10v4M16 16v4'],
];
const ruta = () => (location.hash.replace(/^#\/?/, '') || 'acasa').split('/');

function render(pastreazaScroll) {
  clearInterval(ceas);
  const [r0, arg] = ruta();
  const r = RUTE[r0] ? r0 : 'acasa';
  const inQuiz = r === 'quiz' && !!S.ses;
  document.body.classList.toggle('in-quiz', inQuiz);
  const activ = r === 'simulare' ? 'exerseaza' : r === 'fisa' ? 'fise' : r;
  $('#nav').innerHTML = '<div class="brand">Rezi 2027</div>' + NAV.map(([id, nume, d]) =>
    `<a href="#/${id}" class="${activ === id ? 'activ' : ''}"${activ === id ? ' aria-current="page"' : ''}>${ico(d)}<span>${nume}</span></a>`).join('');
  $('#main').innerHTML = RUTE[r](arg);
  if (!pastreazaScroll) window.scrollTo(0, 0);
  if (inQuiz && S.ses.limita && !S.ses.gata) { ceas = setInterval(tic, 1000); }
  if (r === 'intrebari') listaIntrebari();
  if (r === 'fise') listaFise();
}

/* ---------- Ecrane ---------- */
function acasa() {
  const st = statistici();
  const zile = Math.ceil((new Date(S.set.dataExamen + 'T09:00') - Date.now()) / ZI);
  const s = S.ses;
  return `
    <section class="card hero">
      <div class="zile">${zile > 0 ? zile : 0}</div>
      <p>zile până la Rezidențiat 2027 · ${new Date(S.set.dataExamen + 'T09:00').toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric' })} (dată estimată)</p>
    </section>
    <div class="stats">
      <div class="stat"><b>${st.total}</b><span>întrebări în bancă</span></div>
      <div class="stat"><b>${st.vazute}</b><span>rezolvate</span></div>
      <div class="stat"><b>${st.acuratete === null ? '–' : st.acuratete + '%'}</b><span>acuratețe</span></div>
      <div class="stat"><b>${st.deRepetat}</b><span>de repetat azi</span></div>
    </div>
    <section class="card">
      <div class="rand">
        ${s && !s.gata ? `<a class="btn primar" href="#/quiz">Continuă: ${h(s.titlu)} (${s.i + 1}/${s.ids.length})</a>` : ''}
        <a class="btn ${s && !s.gata ? '' : 'primar'}" href="#/exerseaza">Exersează</a>
        <button class="btn" data-act="repeta" ${st.deRepetat ? '' : 'disabled'}>Repetă (${st.deRepetat})</button>
        <a class="btn" href="#/simulare">Simulare</a>
      </div>
    </section>
    <section class="card">
      <h2>Despre examen</h2>
      <dl class="fapte">
        <dt>Probă</dt><dd>200 de întrebări tip grilă, 4 ore, aceeași lucrare în toate centrele universitare</dd>
        <dt>Structură</dt><dd>50 complement simplu (CS) + 150 complement multiplu (CM)</dd>
        <dt>CS</dt><dd>un singur răspuns corect din 5 · 4 puncte</dd>
        <dt>CM</dt><dd>2–4 răspunsuri corecte din 5 · 5 puncte (1 punct pentru fiecare variantă tratată corect; 0 dacă marchezi sub 2 sau peste 4)</dd>
        <dt>Maxim</dt><dd>950 de puncte</dd>
        <dt>Prag</dt><dd>60% din cel mai mare punctaj obținut la nivel național</dd>
        <dt>Bibliografie</dt><dd>${S.carti.map((c) => h(c.titlu)).join(' · ')}</dd>
      </dl>
      <p class="muted mic" style="margin-top:10px">Date după metodologia sesiunii 2026. Formatul și bibliografia pentru 2027 nu sunt încă confirmate oficial – verifică pe rezidentiat.ms.ro.</p>
    </section>`;
}

function tematica() {
  const nrCap = {}; const vazCap = {};
  for (const q of S.q) { nrCap[q.capitol] = (nrCap[q.capitol] || 0) + 1; if (S.prog[q.id]?.v) vazCap[q.capitol] = (vazCap[q.capitol] || 0) + 1; }
  return `<h1>Tematică</h1><p class="muted">Apasă pe un capitol ca să exersezi din el.</p>` + S.carti.map((carte) => `
    <h2 class="carte-titlu">${h(carte.titlu)}</h2>
    <p class="muted mic">${h(carte.editie)}</p>
    ${carte.capitole.map((c) => {
      const n = nrCap[c.id] || 0, v = vazCap[c.id] || 0;
      return `<button class="cap" data-act="cap" data-id="${c.id}">
        <span class="cap-sus"><span class="cap-nr">${c.nr}</span><span class="cap-t">${h(c.titlu)}</span>
          <span class="badge ${n ? '' : 'gri'}">${n ? `${v}/${n}` : '0'}</span></span>
        ${c.sub ? `<ul>${c.sub.map((s) => `<li><span>${h(s.titlu)}</span><span>p. ${h(s.pagini)}</span></li>`).join('')}</ul>`
          : `<ul><li><span></span><span>p. ${h(c.pagini)}</span></li></ul>`}
        <span class="bara"><i style="width:${n ? (100 * v) / n : 0}%"></i></span>
      </button>`;
    }).join('')}`).join('');
}

function optiuniSursa(val, cuToate = 'Toată tematica') {
  const nr = {}; for (const q of S.q) nr[q.capitol] = (nr[q.capitol] || 0) + 1;
  const o = (v, t) => `<option value="${v}" ${val === v ? 'selected' : ''}>${h(t)}</option>`;
  return o('toate', `${cuToate} (${S.q.length})`) + S.carti.map((carte) => {
    const total = carte.capitole.reduce((a, c) => a + (nr[c.id] || 0), 0);
    return `<optgroup label="${h(carte.scurt)}">${o(carte.id, `${carte.scurt} – toate capitolele (${total})`)}${
      carte.capitole.map((c) => o(c.id, `${c.nr}. ${c.titlu} (${nr[c.id] || 0})`)).join('')}</optgroup>`;
  }).join('');
}

function exerseaza() {
  const f = S.form;
  const n = selecteaza(f).length;
  const sel = (cheie, optiuni) => `<select data-form="${cheie}">${optiuni.map(([v, t]) => `<option value="${v}" ${f[cheie] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  return `<h1>Exersează</h1><p class="muted">Vezi răspunsul și explicația imediat după fiecare întrebare.</p>
    <section class="card">
      <label class="camp"><span>Din ce</span><select data-form="sursa">${optiuniSursa(f.sursa)}</select></label>
      <label class="camp"><span>Origine</span>${sel('origine', [['toate', 'Toate originile'], ...Object.entries(S.origini).map(([id, o]) => [id, `${h(o.nume)} (${S.q.filter((q) => q.origine === id).length})`])])}</label>
      <div class="grila2">
        <label class="camp"><span>Care întrebări</span>${sel('filtru', [['toate', 'Toate'], ['nevazute', 'Nerezolvate încă'], ['gresite', 'Greșite ultima dată'], ['repetat', 'De repetat azi'], ['marcate', 'Marcate cu steguleț'], ['discutat', 'De discutat (răspuns sau text nesigur; excluse din rest)']])}</label>
        <label class="camp"><span>Tip</span>${sel('tip', [['toate', 'CS și CM'], ['CS', 'Doar complement simplu'], ['CM', 'Doar complement multiplu']])}</label>
        <label class="camp"><span>Câte</span>${sel('nr', [['10', '10'], ['20', '20'], ['50', '50'], ['0', 'Toate']])}</label>
      </div>
      <div class="rand intre">
        <span class="muted">${n} ${n === 1 ? 'întrebare disponibilă' : 'întrebări disponibile'}</span>
        <button class="btn primar" data-act="start" ${n ? '' : 'disabled'}>Începe</button>
      </div>
    </section>
    <section class="card">
      <h2>Simulare de examen</h2>
      <p class="muted">Cronometru, fără explicații până la final, punctaj oficial.</p>
      <a class="btn" href="#/simulare">Deschide simularea</a>
    </section>`;
}

function simulare() {
  const cs = S.q.filter((q) => q.tip === 'CS').length, cm = S.q.length - cs;
  const n = Math.min(cs, 50) + Math.min(cm, 150);
  return `<h1>Simulare</h1>
    <section class="card">
      <p>Formatul real: 50 CS + 150 CM în 4 ore. Banca are acum <b>${cs} CS</b> și <b>${cm} CM</b>, deci simularea va avea <b>${n}</b> ${n === 1 ? 'întrebare' : 'întrebări'} și <b>${Math.ceil((n * SEC_PE_INTREBARE) / 60)} minute</b> (același ritm: 72 de secunde pe întrebare).</p>
      <p class="muted">Răspunsurile și explicațiile apar abia după ce finalizezi.</p>
      <button class="btn primar" data-act="simulare" ${n ? '' : 'disabled'}>Începe simularea</button>
    </section>`;
}

function intrebari() {
  return `<h1>Întrebări</h1>
    <section class="card">
      <label class="camp"><span>Caută în enunț, variante sau explicații</span><input type="search" id="cauta" value="${h(S.cauta)}" placeholder="de ex. insuficiență cardiacă"></label>
      <label class="camp" style="margin:0"><span>Capitol</span><select id="cautaCap">${optiuniSursa(S.cautaCap, 'Toate capitolele')}</select></label>
    </section>
    <div id="lista"></div>`;
}

function listaIntrebari() {
  const t = S.cauta.trim().toLowerCase();
  const lista = selecteaza({ sursa: S.cautaCap, filtru: 'toate', tip: 'toate', cauta: true }).filter((q) => !t ||
    [q.enunt, q.explicatie, q.context, ...q.variante.map((v) => v.text)].join(' ').toLowerCase().includes(t));
  $('#lista').innerHTML = `<p class="muted mic">${lista.length} ${lista.length === 1 ? 'întrebare' : 'întrebări'}</p>` + lista.slice(0, 200).map((q) => {
    const p = S.prog[q.id];
    const stare = !p || !p.v ? '<span class="badge gri">nou</span>' : p.ok ? '<span class="badge ok">corect</span>' : '<span class="badge bad">greșit</span>';
    return `<button class="qrow" data-act="una" data-id="${h(q.id)}"><span class="badge">${q.tip}</span>
      <span class="qt">${h(q.enunt)}<small>${h(S.cap[q.capitol].carte.scurt)} ${S.cap[q.capitol].nr} · ${h(S.cap[q.capitol].titlu)} · ${h(origine(q).scurt)}${p?.flag ? ' · ⚑' : ''}</small></span>${stare}</button>`;
  }).join('') + (lista.length > 200 ? '<p class="muted mic">Sunt afișate primele 200. Restrânge căutarea.</p>' : '');
}

function fise() {
  return `<h1>Fișe</h1><p class="muted">Informații scurte despre fiecare subiect și felul în care apare în grile. Termenii subliniați din explicații duc aici.</p>
    <section class="card"><label class="camp" style="margin:0"><span>Caută o fișă</span><input type="search" id="cautaFise" value="${h(S.cautaFise)}" placeholder="de ex. un medicament, o bacterie, o boală"></label></section>
    <div id="listaF"></div>`;
}

function listaFise() {
  const t = S.cautaFise.trim().toLowerCase();
  const lista = S.fise.filter((f) => !t || [f.titlu, f.en, ...(f.alias || [])].join(' ').toLowerCase().includes(t))
    .map((f) => ({ f, n: intrebariFisa(f.id).length }));
  if (!lista.length) { $('#listaF').innerHTML = '<p class="gol">Nicio fișă găsită.</p>'; return; }
  $('#listaF').innerHTML = Object.keys(CATEGORII).map((cat) => {
    const grup = lista.filter((x) => (CATEGORII[x.f.categorie] ? x.f.categorie : 'altele') === cat)
      .sort((a, b) => b.n - a.n || a.f.titlu.localeCompare(b.f.titlu, 'ro'));
    return grup.length ? `<h2 class="carte-titlu">${CATEGORII[cat]}</h2>` + grup.map(({ f, n }) =>
      `<a class="qrow" href="#/fisa/${h(f.id)}"><span class="qt">${h(f.titlu)}${f.en ? `<small lang="en">${h(f.en)}</small>` : ''}</span>
        <span class="badge ${n ? '' : 'gri'}">${n} ${n === 1 ? 'întrebare' : 'întrebări'}</span></a>`).join('') : '';
  }).join('');
}

function fisa(id) {
  const f = S.fisa[id];
  if (!f) return `<p class="gol">Fișa nu există.</p><a class="btn primar" href="#/fise">Toate fișele</a>`;
  const qs = intrebariFisa(id);
  const inSesiune = S.ses && !S.ses.gata;
  return `
    <div class="rand" style="margin-bottom:12px">
      ${inSesiune ? '<a class="btn primar" href="#/quiz">Înapoi la întrebare</a>' : ''}
      <a class="btn" href="#/fise">Toate fișele</a>
    </div>
    <p class="mic muted"><span class="badge">${CATEGORII[f.categorie] || CATEGORII.altele}</span>${f.origine === 'exemplu' ? ' fișă-exemplu, neverificată cu manualul' : ''}</p>
    <h1>${h(f.titlu)}</h1>
    ${f.en ? `<p class="muted" lang="en">${h(f.en)}</p>` : ''}
    ${f.esential?.length ? `<section class="card"><h2>Esențial</h2><ul class="retine">${f.esential.map((e) => `<li>${leaga(e, id)}</li>`).join('')}</ul></section>` : ''}
    ${f.tipare?.length ? `<section class="card"><h2>Cum apare în grile</h2><ul class="tipare">${f.tipare.map((t) =>
      `<li><span class="badge ${t.verdict ? 'ok' : 'bad'}">${t.verdict ? 'Adevărat' : 'Fals'}</span><span>${leaga(t.afirmatie, id)}${t.nota ? `<small>${leaga(t.nota, id)}</small>` : ''}</span></li>`).join('')}</ul></section>` : ''}
    ${f.legaturi?.some((l) => S.fisa[l]) ? `<section class="card"><h2>Vezi și</h2><div class="rand">${f.legaturi.filter((l) => S.fisa[l]).map((l) => `<a class="btn" href="#/fisa/${h(l)}">${h(S.fisa[l].titlu)}</a>`).join('')}</div></section>` : ''}
    <section class="card">
      <h2>Întrebări legate</h2>
      <div class="rand intre"><span class="muted">Apare în ${qs.length} ${qs.length === 1 ? 'întrebare' : 'întrebări'} din bancă</span>
        <button class="btn" data-act="fisaq" data-id="${h(id)}" ${qs.length ? '' : 'disabled'}>Exersează-le</button></div>
    </section>`;
}

function setari() {
  const o = (v, t) => `<option value="${v}" ${S.set.tema === v ? 'selected' : ''}>${t}</option>`;
  return `<h1>Setări</h1>
    <section class="card">
      <label class="camp"><span>Data examenului (estimată: a treia duminică din noiembrie)</span><input type="date" id="dataExamen" value="${h(S.set.dataExamen)}"></label>
      <label class="camp" style="margin:0"><span>Temă</span><select id="tema">${o('auto', 'Ca dispozitivul')}${o('light', 'Luminoasă')}${o('dark', 'Întunecată')}</select></label>
    </section>
    <section class="card">
      <h2>Progresul tău</h2>
      <p class="muted">Deocamdată progresul se păstrează doar pe acest dispozitiv. Până la sincronizare, îl poți muta între telefon și calculator cu export / import.</p>
      <div class="rand">
        <button class="btn" data-act="export">Exportă progresul</button>
        <label class="btn">Importă progresul<input type="file" id="import" accept="application/json,.json" hidden></label>
        <button class="btn pericol" data-act="reset">Șterge progresul</button>
      </div>
    </section>`;
}

function timpRamas() { const s = S.ses; return Math.max(0, s.limita - Math.floor((Date.now() - s.start) / 1000)); }
const fmtTimp = (sec) => `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
function tic() {
  const r = timpRamas(); const el = $('#timp'); if (el) el.textContent = fmtTimp(r);
  if (r <= 0) { clearInterval(ceas); toast('Timpul a expirat.'); finalizeaza(); }
}

function quiz() {
  const s = S.ses;
  if (!s) return `<p class="gol">Nicio sesiune în curs.</p><a class="btn primar" href="#/exerseaza">Exersează</a>`;
  const q = S.qId[s.ids[s.i]], sel = s.ans[q.id] || [], p = S.prog[q.id] || {};
  const aratat = s.gata || !!s.ver[q.id];
  const cap = S.cap[q.capitol], ultima = s.i === s.ids.length - 1;
  const org = origine(q), lang = q.limba ? ` lang="${h(q.limba)}"` : '';

  const variante = q.variante.map((v, i) => {
    const ales = sel.includes(i);
    let cls = ales ? 'ales' : '', verdict = '';
    if (aratat) {
      if (v.corect && ales) { cls = 'ok'; verdict = 'Corect – ai marcat'; }
      else if (v.corect) { cls = 'ratat'; verdict = 'Corect – nu ai marcat'; }
      else if (ales) { cls = 'gresit'; verdict = 'Greșit – ai marcat'; }
      else { cls = ''; verdict = 'Fals'; }
    }
    if (aratat) return `<div class="var ${cls}">
      <span class="lit">${LIT[i]}</span>
      <span class="vt"${lang}>${h(v.text)}<span class="verdict${cls ? '' : ' muted'}">${verdict}</span>${v.explicatie ? `<small>${leaga(v.explicatie)}</small>` : ''}</span>
    </div>`;
    return `<button class="var ${cls}" data-act="alege" data-i="${i}" aria-pressed="${ales}">
      <span class="lit">${LIT[i]}</span><span class="vt"${lang}>${h(v.text)}</span>
    </button>`;
  }).join('');

  let detalii = '';
  if (aratat) {
    const pt = puncte(q, sel);
    detalii = `
      <p><span class="badge ${perfect(q, sel) ? 'ok' : pt ? 'warn' : 'bad'}">${pt} / ${maxPuncte(q)} puncte</span>
        <span class="muted mic">Răspuns corect: ${q.variante.map((v, i) => (v.corect ? LIT[i] : '')).join('')}</span></p>
      ${q.deDiscutat ? `<section class="card"><h2>De discutat</h2><ul class="retine">${q.deDiscutat.map((d) => `<li>${h(d)}</li>`).join('')}</ul></section>` : ''}
      ${q.explicatie ? `<section class="card"><h2>Explicație</h2>${para(q.explicatie)}</section>` : ''}
      ${q.context ? `<section class="card"><h2>Context</h2>${para(q.context)}</section>` : ''}
      ${q.retine?.length ? `<section class="card"><h2>De reținut</h2><ul class="retine">${q.retine.map((r) => `<li>${leaga(r)}</li>`).join('')}</ul></section>` : ''}
      ${q.glosar?.length ? `<section class="card"><h2>Termeni speciali</h2><dl class="glosar">${q.glosar.map((g) => `<div><dt>${h(g.ro)} <span lang="en">= ${h(g.en)}</span></dt>${g.def ? `<dd>${h(g.def)}</dd>` : ''}</div>`).join('')}</dl></section>` : ''}
      <section class="card">
        <p class="muted mic"><b>Origine:</b> ${h(org.nume)}${q.grila ? ` · ${h(q.grila.sectiune)}, întrebarea ${h(q.grila.nr)}, p. ${h(q.grila.pagina)}` : ''}${q.examen ? ` · întrebarea ${h(q.examen.nr)}` : ''}${org.nota ? ` · ${h(org.nota)}` : ''}</p>
        ${q.explicatieAutor ? `<p class="muted mic">${despreExplicatie(q)}</p>` : ''}
        ${q.sursa ? `<p class="muted mic">În manual: ${h(S.carti.find((c) => c.id === q.sursa.carte)?.titlu || q.sursa.carte)}, p. ${h(q.sursa.pagini)}</p>` : ''}
        <label class="camp" style="margin:0"><span>Notița mea</span><textarea data-nota="${h(q.id)}" placeholder="Scrie ce vrei să ții minte…">${h(p.nota || '')}</textarea></label>
      </section>`;
  }

  let foot;
  if (s.gata) foot = `<button class="btn" data-act="inapoi" ${s.i ? '' : 'disabled'}>Înapoi</button>${ultima ? '<a class="btn primar" href="#/rezultat">Rezultat</a>' : '<button class="btn primar" data-act="inainte">Următoarea</button>'}`;
  else if (s.mod === 'examen') foot = `<button class="btn" data-act="inapoi" ${s.i ? '' : 'disabled'}>Înapoi</button>${ultima ? '<button class="btn primar" data-act="final">Finalizează</button>' : '<button class="btn primar" data-act="inainte">Următoarea</button>'}`;
  else if (!aratat) foot = `<button class="btn primar" data-act="verifica" ${sel.length ? '' : 'disabled'}>Verifică</button>`;
  else foot = ultima ? '<button class="btn primar" data-act="final">Vezi rezultatul</button>' : '<button class="btn primar" data-act="inainte">Următoarea</button>';

  const harta = s.mod === 'examen' || s.gata ? `<details class="card"><summary>Toate întrebările (${Object.values(s.ans).filter((a) => a.length).length}/${s.ids.length} cu răspuns)</summary>
      <div class="puncte">${s.ids.map((id, i) => `<button data-act="sari" data-i="${i}" class="${(s.ans[id] || []).length ? 'r' : ''} ${i === s.i ? 'c' : ''}" aria-label="Întrebarea ${i + 1}">${i + 1}</button>`).join('')}</div>
      ${s.gata ? '' : '<p style="margin:12px 0 0"><button class="btn" data-act="final">Finalizează acum</button></p>'}</details>` : '';

  return `
    <div class="qbar">
      <a class="iconbtn" href="#/acasa" aria-label="Închide" style="display:grid;place-items:center;text-decoration:none;color:inherit">✕</a>
      <span class="mic muted">${s.i + 1}/${s.ids.length}</span>
      <span class="bara"><i style="width:${(100 * (s.i + 1)) / s.ids.length}%"></i></span>
      ${s.limita && !s.gata ? `<span class="timp" id="timp">${fmtTimp(timpRamas())}</span>` : ''}
      <button class="iconbtn ${p.flag ? 'pe' : ''}" data-act="steag" aria-pressed="${!!p.flag}" aria-label="Marchează cu steguleț">⚑</button>
    </div>
    <p class="mic muted"><span class="badge">${q.tip === 'CS' ? 'Complement simplu' : 'Complement multiplu'}</span>
      ${q.deDiscutat ? '<span class="badge warn" title="Răspunsul sau textul nu e 100% sigur">De discutat</span>' : ''}
      <span class="badge gri" title="Origine: ${h(org.nume)}">${h(org.scurt)}</span>
      ${h(cap.carte.scurt)} ${cap.nr} · ${h(q.sub && cap.subMap[q.sub] ? cap.subMap[q.sub].titlu : cap.titlu)}</p>
    <p class="enunt"${lang}>${h(q.enunt)}</p>
    ${q.despre && (s.mod !== 'examen' || s.gata) ? `<p class="despre">${leaga(q.despre)}</p>` : ''}
    ${variante}
    ${detalii}
    ${harta}
    <div class="qfoot">${foot}</div>`;
}

function rezultat() {
  const s = S.ses;
  if (!s || !s.gata) return `<p class="gol">Niciun rezultat de afișat.</p><a class="btn primar" href="#/exerseaza">Exersează</a>`;
  let pt = 0, max = 0, bune = 0;
  const randuri = s.ids.map((id, i) => {
    const q = S.qId[id], sel = s.ans[id] || [], p = puncte(q, sel);
    pt += p; max += maxPuncte(q); if (perfect(q, sel)) bune++;
    return `<button class="qrow" data-act="sari" data-i="${i}"><span class="badge gri">${i + 1}</span><span class="qt">${h(q.enunt)}</span>
      <span class="badge ${perfect(q, sel) ? 'ok' : p ? 'warn' : 'bad'}">${sel.length ? `${p}/${maxPuncte(q)}` : 'fără răspuns'}</span></button>`;
  }).join('');
  const min = Math.round(((s.sfarsit || Date.now()) - s.start) / 60000);
  return `<h1>${h(s.titlu)} – rezultat</h1>
    <section class="card">
      <div class="scor">${pt} / ${max}</div>
      <p class="muted">${max ? Math.round((100 * pt) / max) : 0}% din punctaj · ${bune} din ${s.ids.length} complet corecte · ${min} min</p>
      <div class="rand"><a class="btn primar" href="#/exerseaza">Sesiune nouă</a><a class="btn" href="#/acasa">Acasă</a></div>
    </section>
    <h2>Revizuiește întrebările</h2>${randuri}`;
}

const RUTE = { acasa, tematica, exerseaza, simulare, intrebari, fise, fisa, setari, quiz, rezultat };

/* ---------- Evenimente ---------- */
const ACTIUNI = {
  cap(el) {
    if (!S.q.some((q) => q.capitol === el.dataset.id)) return toast('Încă nu există întrebări pentru acest capitol.');
    S.form.sursa = el.dataset.id; S.form.filtru = 'toate'; location.hash = '#/exerseaza';
  },
  start() {
    const f = S.form, n = Number(f.nr);
    let ids = amesteca(selecteaza(f)).map((q) => q.id); if (n) ids = ids.slice(0, n);
    porneste(ids, { titlu: f.sursa === 'toate' ? 'Exersare' : (S.cap[f.sursa]?.titlu || S.carti.find((c) => c.id === f.sursa)?.scurt || 'Exersare') });
  },
  repeta() { porneste(amesteca(selecteaza({ sursa: 'toate', filtru: 'repetat', tip: 'toate' })).map((q) => q.id), { titlu: 'Repetare' }); },
  simulare() {
    const ia = (tip, n) => amesteca(S.q.filter((q) => q.tip === tip && !q.deDiscutat)).slice(0, n).map((q) => q.id);
    const ids = [...ia('CS', 50), ...ia('CM', 150)];
    porneste(ids, { mod: 'examen', titlu: 'Simulare', limita: ids.length * SEC_PE_INTREBARE });
  },
  una(el) { porneste([el.dataset.id], { titlu: 'Întrebare' }); },
  fisaq(el) { porneste(amesteca(intrebariFisa(el.dataset.id).filter((q) => !q.deDiscutat)).map((q) => q.id), { titlu: S.fisa[el.dataset.id].titlu }); },
  alege(el) {
    const s = S.ses, q = S.qId[s.ids[s.i]], i = Number(el.dataset.i);
    let sel = s.ans[q.id] || [];
    if (q.tip === 'CS') sel = sel.includes(i) ? [] : [i];
    else sel = sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i];
    s.ans[q.id] = sel; salveazaSes(); render(true);
  },
  verifica() {
    const s = S.ses, q = S.qId[s.ids[s.i]];
    s.ver[q.id] = true; inregistreaza(q, s.ans[q.id] || []); salveazaSes(); render(true);
  },
  inainte() { S.ses.i = Math.min(S.ses.i + 1, S.ses.ids.length - 1); salveazaSes(); render(); },
  inapoi() { S.ses.i = Math.max(S.ses.i - 1, 0); salveazaSes(); render(); },
  sari(el) { S.ses.i = Number(el.dataset.i); salveazaSes(); if (ruta()[0] === 'quiz') render(); else location.hash = '#/quiz'; },
  final() {
    const s = S.ses;
    const fara = s.ids.filter((id) => !(s.ans[id] || []).length).length;
    if (s.mod === 'examen' && fara && !confirm(`Ai ${fara} ${fara === 1 ? 'întrebare' : 'întrebări'} fără răspuns. Finalizezi?`)) return;
    finalizeaza();
  },
  steag() {
    const id = S.ses.ids[S.ses.i], p = S.prog[id] || (S.prog[id] = { v: 0, c: 0, box: 0 });
    p.flag = !p.flag; salveaza(); render(true);
  },
  export() {
    const blob = new Blob([JSON.stringify({ versiune: 1, data: new Date().toISOString(), progres: S.prog, setari: S.set }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `rezi-progres-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(a.href);
  },
  reset() {
    if (!confirm('Ștergi tot progresul de pe acest dispozitiv? Nu se poate anula.')) return;
    S.prog = {}; S.ses = null; salveaza(); salveazaSes(); render(); toast('Progres șters.');
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  ACTIUNI[el.dataset.act]?.(el);
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.form) { S.form[t.dataset.form] = t.value; render(true); }
  else if (t.id === 'cautaCap') { S.cautaCap = t.value; listaIntrebari(); }
  else if (t.id === 'dataExamen' && t.value) { S.set.dataExamen = t.value; salveaza(); toast('Data a fost salvată.'); }
  else if (t.id === 'tema') { S.set.tema = t.value; salveaza(); aplicaTema(); }
  else if (t.id === 'import' && t.files[0]) {
    t.files[0].text().then((txt) => {
      const d = JSON.parse(txt);
      if (!d || typeof d.progres !== 'object') throw new Error('format');
      if (!confirm('Înlocuiești progresul de pe acest dispozitiv cu cel din fișier?')) return;
      S.prog = d.progres; if (d.setari) S.set = { ...S.set, ...d.setari };
      salveaza(); aplicaTema(); render(); toast('Progres importat.');
    }).catch(() => toast('Fișierul nu a putut fi citit.'));
  }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'cauta') { S.cauta = t.value; listaIntrebari(); }
  else if (t.id === 'cautaFise') { S.cautaFise = t.value; listaFise(); }
  else if (t.dataset.nota) { const p = S.prog[t.dataset.nota] || (S.prog[t.dataset.nota] = { v: 0, c: 0, box: 0 }); p.nota = t.value; salveaza(); }
});
window.addEventListener('hashchange', () => render());

/* ---------- Pornire ---------- */
aplicaTema();
incarca().then(() => render()).catch((err) => {
  console.error(err);
  $('#main').innerHTML = '<p class="gol">Datele nu au putut fi încărcate. Verifică conexiunea și reîncarcă pagina.</p>';
});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
