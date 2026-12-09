import test from 'node:test';
import assert from 'node:assert/strict';
import { createSchedulerGate, REFRESH_MS, RETRY_MS } from '../server/utils/schedulerGate.js';

const T0 = 1_000_000_000_000;
const MIN = 60_000;

test('premier passage : toujours une lecture', () => {
  assert.equal(createSchedulerGate().shouldQuery(T0), true);
});

test('rien de planifie : aucune lecture jusqu au rafraichissement', () => {
  const g = createSchedulerGate();
  g.recordPass(T0, null);
  assert.equal(g.shouldQuery(T0 + 10 * MIN), false);
  assert.equal(g.shouldQuery(T0 + REFRESH_MS - 1), false);
  assert.equal(g.shouldQuery(T0 + REFRESH_MS), true);
});

test('echeance connue : lecture seulement quand elle est atteinte', () => {
  const g = createSchedulerGate();
  g.recordPass(T0, new Date(T0 + 45 * MIN));
  assert.equal(g.shouldQuery(T0 + 40 * MIN), false);
  assert.equal(g.shouldQuery(T0 + 45 * MIN), true);
});

test('changement de planification : relecture au tick suivant, puis calme', () => {
  const g = createSchedulerGate();
  g.recordPass(T0, null);
  g.markDirty();
  assert.equal(g.shouldQuery(T0 + MIN), true);
  g.recordPass(T0 + MIN, null);
  assert.equal(g.shouldQuery(T0 + 11 * MIN), false);
});

test('echeance deja passee mais toujours en attente : repoussee, pas relue a chaque tick', () => {
  const g = createSchedulerGate();
  g.recordPass(T0, new Date(T0 - 5 * MIN));
  assert.equal(g.shouldQuery(T0 + 10 * MIN), false);
  assert.equal(g.shouldQuery(T0 + RETRY_MS), true);
});
