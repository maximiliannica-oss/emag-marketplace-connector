'use strict';
// Rulează validatorul pe o copie a datelor, cu câte o greșeală introdusă intenționat.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RADACINA = path.join(__dirname, '..');
const VALIDATOR = path.join(RADACINA, 'tools', 'valideaza.js');

function ruleaza(modifica, ...args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rezi-'));
  fs.cpSync(path.join(RADACINA, 'data'), dir, { recursive: true });
  const f = path.join(dir, 'intrebari', 'exemple.json');
  const q = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (modifica) modifica(q);
  fs.writeFileSync(f, JSON.stringify(q));
  const r = spawnSync(process.execPath, [VALIDATOR, ...args], { env: { ...process.env, REZI_DATA: dir }, encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  return { cod: r.status, iesire: r.stdout + r.stderr };
}

test('datele din repo trec validarea strictă', () => {
  const r = ruleaza(null, '--strict');
  assert.equal(r.cod, 0, r.iesire);
});

const cazuri = [
  ['CS cu două răspunsuri corecte', (q) => { const x = q.find((y) => y.tip === 'CS'); x.variante.forEach((v, i) => { v.corect = i < 2; }); }],
  ['CM cu un singur răspuns corect', (q) => { const x = q.find((y) => y.tip === 'CM'); x.variante.forEach((v, i) => { v.corect = i === 0; }); }],
  ['întrebare cu 4 variante', (q) => { q[0].variante.pop(); }],
  ['id duplicat', (q) => { q[1].id = q[0].id; }],
  ['capitol inexistent', (q) => { q[0].capitol = 'kumar-999'; delete q[0].sub; }],
  ['„corect” care nu e boolean', (q) => { q[0].variante[0].corect = 'da'; }],
];
for (const [nume, modifica] of cazuri) {
  test(`eroare: ${nume}`, () => {
    const r = ruleaza(modifica);
    assert.equal(r.cod, 1, r.iesire);
  });
}
