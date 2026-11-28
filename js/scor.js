'use strict';
// Punctaj oficial și repetare spațiată (Leitner). Fără DOM: rulează în browser (globale) și în Node (teste).
(function (radacina) {
  const ZI = 864e5;
  const INTERVALE = [1, 3, 7, 14, 30]; // zile până la următoarea repetare, pe „cutii” (Leitner)

  // CS = 4 p (un singur răspuns, cel corect). CM = 1 p pentru fiecare variantă tratată corect (max 5 p);
  // 0 p dacă sunt marcate mai puțin de 2 sau mai mult de 4 variante.
  function puncte(q, sel) {
    if (q.tip === 'CS') return sel.length === 1 && q.variante[sel[0]].corect ? 4 : 0;
    if (sel.length < 2 || sel.length > 4) return 0;
    return q.variante.filter((v, i) => !!v.corect === sel.includes(i)).length;
  }
  const maxPuncte = (q) => (q.tip === 'CS' ? 4 : 5);
  const perfect = (q, sel) => puncte(q, sel) === maxPuncte(q);

  // Actualizează progresul unei întrebări după un răspuns: perfect → cutia următoare, altfel înapoi la 0.
  function urmatoareaRepetare(p, ok, acum = Date.now()) {
    p.v = (p.v || 0) + 1; if (ok) p.c = (p.c || 0) + 1;
    p.ok = ok; p.last = acum;
    p.box = ok ? Math.min((p.box || 0) + 1, INTERVALE.length) : 0;
    p.due = ok ? acum + INTERVALE[p.box - 1] * ZI : acum;
    return p;
  }

  const api = { ZI, INTERVALE, puncte, maxPuncte, perfect, urmatoareaRepetare };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else Object.assign(radacina, api);
})(globalThis);
