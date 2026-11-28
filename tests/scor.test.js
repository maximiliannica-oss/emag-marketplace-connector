'use strict';
// node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const { puncte, maxPuncte, perfect, urmatoareaRepetare, INTERVALE, ZI } = require('../js/scor.js');

const cs = { tip: 'CS', variante: [true, false, false, false, false].map((corect) => ({ corect })) };
const cm = { tip: 'CM', variante: [true, true, false, true, false].map((corect) => ({ corect })) }; // A, B, D

test('CS: 4 puncte doar pentru singurul răspuns corect', () => {
  assert.equal(puncte(cs, [0]), 4);
  assert.equal(puncte(cs, [1]), 0);
  assert.equal(puncte(cs, [0, 1]), 0, 'două variante marcate la CS = 0');
  assert.equal(puncte(cs, []), 0);
  assert.equal(maxPuncte(cs), 4);
});

test('CM: 1 punct pentru fiecare variantă tratată corect', () => {
  assert.equal(puncte(cm, [0, 1, 3]), 5);
  assert.equal(puncte(cm, [0, 1]), 4, 'D omisă');
  assert.equal(puncte(cm, [0, 1, 2, 3]), 4, 'C marcată greșit');
  assert.equal(puncte(cm, [2, 4]), 0, 'toate cinci tratate greșit');
  assert.equal(maxPuncte(cm), 5);
});

test('CM: 0 puncte sub 2 sau peste 4 variante marcate', () => {
  assert.equal(puncte(cm, [0]), 0);
  assert.equal(puncte(cm, [0, 1, 2, 3, 4]), 0);
});

test('perfect = punctaj maxim', () => {
  assert.ok(perfect(cs, [0]));
  assert.ok(perfect(cm, [0, 1, 3]));
  assert.ok(!perfect(cm, [0, 1]));
});

test('Leitner: răspuns perfect → cutia următoare; greșit → cutia 0, de repetat acum', () => {
  const acum = Date.UTC(2027, 0, 1);
  const p = {};
  for (let i = 0; i < INTERVALE.length; i++) {
    urmatoareaRepetare(p, true, acum);
    assert.equal(p.box, i + 1);
    assert.equal(p.due, acum + INTERVALE[i] * ZI);
  }
  urmatoareaRepetare(p, true, acum);
  assert.equal(p.box, INTERVALE.length, 'nu trece de ultima cutie');
  urmatoareaRepetare(p, false, acum);
  assert.equal(p.box, 0);
  assert.equal(p.due, acum);
  assert.deepEqual([p.v, p.c], [INTERVALE.length + 2, INTERVALE.length + 1]);
});
