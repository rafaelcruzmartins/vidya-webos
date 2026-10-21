import { test } from "node:test";
import assert from "node:assert/strict";
import { createWatchAccumulator } from "../../src/lib/watchtime.js";

// Simula timeupdates a cada `step` segundos, de `from` até `to`.
function play(acc, from, to, step) {
  let sends = 0;
  for (let t = from; t <= to + 1e-9; t += step) sends += acc.update(Math.round(t * 1000) / 1000);
  return sends;
}

test("envia uma vez a cada 5 s de reprodução contínua", () => {
  const acc = createWatchAccumulator();
  assert.equal(play(acc, 0, 4.75, 0.25), 0);
  assert.equal(acc.update(5), 1);
  assert.equal(play(acc, 5.25, 20, 0.25), 3);
});

test("primeiro timeupdate só fixa a referência", () => {
  const acc = createWatchAccumulator();
  assert.equal(acc.update(100), 0);
  assert.equal(play(acc, 100.25, 105, 0.25), 1);
});

test("salto para frente zera o acumulador sem contar", () => {
  const acc = createWatchAccumulator();
  play(acc, 0, 4, 0.25); // 4 s acumulados
  assert.equal(acc.update(30), 0); // seek de +26 s
  assert.equal(acc.pending(), 0);
  assert.equal(play(acc, 30.25, 34.75, 0.25), 0);
  assert.equal(acc.update(35), 1);
});

test("delta negativo (voltar) zera sem contar", () => {
  const acc = createWatchAccumulator();
  play(acc, 0, 4.5, 0.25);
  assert.equal(acc.update(1), 0);
  assert.equal(acc.pending(), 0);
});

test("delta de exatamente 2 s ainda conta; acima disso, não", () => {
  const acc = createWatchAccumulator();
  acc.update(0);
  acc.update(2);
  assert.equal(acc.pending(), 2);
  acc.update(4.01);
  assert.equal(acc.pending(), 0);
});

test("reset e drain", () => {
  const acc = createWatchAccumulator();
  play(acc, 0, 3, 0.5);
  assert.equal(acc.drain(), 3);
  assert.equal(acc.pending(), 0);
  acc.reset(50);
  assert.equal(acc.update(50.5), 0);
  assert.equal(acc.pending(), 0.5);
});
