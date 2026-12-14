import assert from 'node:assert/strict';
import test from 'node:test';
import { historyKey, initializeAccountHistory, legacyHistoryBackupKey, readHistory, saveWorkoutToHistory } from '../src/history.js';
import { readDemoSession, requestDemoCode, signInDemo, signInWithDemoCode, signOutDemo } from '../src/auth.js';
import { makeWorkout } from '../src/workouts.js';

const account = 'alice';
function storageWith(raw) {
  const data = new Map(raw == null ? [] : [[historyKey, raw]]);
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

function entry() {
  const plan = makeWorkout({ duration: 10, type: 'stretch', level: 'beginner', intensity: 'low' });
  return { ...plan, savedAt: new Date().toISOString(), exercises: plan.exercises.map((exercise, index) => ({ ...exercise, status: index === 0 ? 'done' : 'skipped' })) };
}

test('разные аккаунты имеют независимые планы, отметки и рефлексии даже при одинаковом id', () => {
  const storage = storageWith();
  const alice = { ...entry(), reflection: 'Запись Алисы' };
  const bob = { ...alice, reflection: 'Запись Боба', exercises: alice.exercises.map((exercise) => ({ ...exercise, status: 'skipped' })) };
  saveWorkoutToHistory(alice, '  ALICE  ', storage);
  assert.deepEqual(readHistory('bob', storage).entries, []);
  saveWorkoutToHistory(bob, 'bob', storage);
  assert.deepEqual(readHistory('alice', storage).entries, [alice]);
  assert.deepEqual(readHistory('BOB', storage).entries, [bob]);
  saveWorkoutToHistory({ ...bob, reflection: 'Обновлённая запись Боба' }, 'bob', storage);
  assert.deepEqual(readHistory('alice', storage).entries, [alice]);
});

test('выход и смена способа входа сохраняют историю одного email и отделяют другой профиль', () => {
  const storage = storageWith();
  const workout = entry();
  const first = signInDemo('  ALICE@example.com  ', 'test-password', storage);
  saveWorkoutToHistory(workout, first.login, storage);
  signOutDemo(storage);
  const other = signInDemo('bob', 'test-password', storage);
  assert.deepEqual(readHistory(other.login, storage).entries, []);
  signOutDemo(storage);
  const challenge = requestDemoCode('alice@example.com');
  signInWithDemoCode(challenge, challenge.code, storage);
  const restored = readDemoSession(storage);
  assert.equal(restored.method, 'email-code');
  assert.deepEqual(readHistory(restored.login, storage).entries, [workout]);
});

test('прежняя общая история переносится одному профилю один раз с точной резервной копией', () => {
  const old = entry();
  const raw = JSON.stringify([old], null, 2);
  const storage = storageWith(raw);
  assert.ok(readHistory(account, storage).error);
  assert.equal(storage.getItem(historyKey), raw);
  assert.deepEqual(initializeAccountHistory(account, storage), { entries: [old], error: '' });
  assert.equal(storage.getItem(legacyHistoryBackupKey), raw);
  assert.deepEqual(initializeAccountHistory('bob', storage), { entries: [], error: '' });
  assert.deepEqual(initializeAccountHistory(account, storage).entries, [old]);
  saveWorkoutToHistory(entry(), 'bob', storage);
  assert.deepEqual(readHistory(account, storage).entries, [old]);
  assert.equal(storage.getItem(legacyHistoryBackupKey), raw);
});

test('без корректного идентификатора нельзя читать или записывать общую историю', () => {
  const raw = JSON.stringify({ version: 2, accounts: { [account]: [entry()] } });
  const storage = storageWith(raw);
  for (const login of [undefined, null, '', 'ab', {}, 'bad login']) {
    assert.deepEqual(readHistory(login, storage).entries, []);
    assert.ok(initializeAccountHistory(login, storage).error);
    assert.throws(() => saveWorkoutToHistory(entry(), login, storage));
    assert.equal(storage.getItem(historyKey), raw);
  }
});

test('повреждение другого профиля не мешает сохранить свой и не затирает чужие данные', () => {
  const broken = [null, { savedAt: 'invalid' }];
  const storage = storageWith(JSON.stringify({ version: 2, accounts: { bob: broken, constructor: 'damaged' } }));
  const workout = entry();
  saveWorkoutToHistory(workout, account, storage);
  assert.deepEqual(readHistory(account, storage).entries, [workout]);
  assert.ok(readHistory('bob', storage).error);
  assert.ok(readHistory('constructor', storage).error);
  assert.deepEqual(JSON.parse(storage.getItem(historyKey)).accounts.bob, broken);
  assert.equal(JSON.parse(storage.getItem(historyKey)).accounts.constructor, 'damaged');
  assert.deepEqual(readHistory('__proto__', storage).entries, []);
  saveWorkoutToHistory(workout, '__proto__', storage);
  assert.deepEqual(readHistory('__proto__', storage).entries, [workout]);
});

test('сбой резервной копии или переноса оставляет исходную историю и позволяет повторить перенос', () => {
  for (const failedKey of [legacyHistoryBackupKey, historyKey]) {
    const raw = JSON.stringify([entry()]);
    const base = storageWith(raw);
    const failing = { ...base, setItem(key, value) { if (key === failedKey) throw new Error('Quota'); base.setItem(key, value); } };
    assert.match(initializeAccountHistory(account, failing).error, /Не удалось перенести/);
    assert.equal(base.getItem(historyKey), raw);
    assert.deepEqual(readHistory('bob', base).entries, []);
    assert.equal(initializeAccountHistory(account, base).entries.length, 1);
    assert.equal(base.getItem(legacyHistoryBackupKey), raw);
  }
});

test('повреждённые прежние записи сохраняются при переносе и блокируют только историю владельца', () => {
  const good = entry();
  const old = [good, null];
  const raw = JSON.stringify(old);
  const storage = storageWith(raw);
  const result = initializeAccountHistory(account, storage);
  assert.deepEqual(result.entries, [good]);
  assert.ok(result.error);
  assert.deepEqual(JSON.parse(storage.getItem(historyKey)).accounts[account], old);
  assert.throws(() => saveWorkoutToHistory(entry(), account, storage));
  saveWorkoutToHistory(entry(), 'bob', storage);
  assert.equal(readHistory('bob', storage).entries.length, 1);
  assert.equal(storage.getItem(legacyHistoryBackupKey), raw);
});

test('неизвестный формат контейнера не перезаписывается и не превращается в общую историю', () => {
  for (const value of [{ version: 3, accounts: {} }, { version: 2, accounts: [] }, { version: 2 }]) {
    const raw = JSON.stringify(value);
    const storage = storageWith(raw);
    assert.ok(initializeAccountHistory(account, storage).error);
    assert.throws(() => saveWorkoutToHistory(entry(), account, storage));
    assert.equal(storage.getItem(historyKey), raw);
  }
});
