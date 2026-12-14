import assert from 'node:assert/strict';
import test from 'node:test';
import { historyKey, readHistory, reflectionLimit, saveWorkoutToHistory } from '../src/history.js';
import { makeWorkout } from '../src/workouts.js';

const account = 'alice';
const scoped = (entries) => JSON.stringify({ version: 2, accounts: { [account]: entries } });

function storageWith(value) {
  const data = new Map(value == null ? [] : [[historyKey, value]]);
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, next) => data.set(key, next) };
}

function entry() {
  const plan = makeWorkout({ duration: 10, type: 'stretch', level: 'beginner', intensity: 'low' });
  return { ...plan, savedAt: new Date().toISOString(), exercises: plan.exercises.map((exercise, index) => ({ ...exercise, status: index === 0 ? 'done' : 'skipped' })) };
}

test('сохранённый план и отметки восстанавливаются без изменений', () => {
  const storage = storageWith();
  const workout = entry();
  saveWorkoutToHistory(workout, account, storage);
  assert.deepEqual(readHistory(account, storage), { entries: [workout], error: '' });
  assert.equal(historyKey, 'forma.workout-history.v1');
});

test('добавление сохраняет прежние планы, повторное сохранение не создаёт дубликат', () => {
  const storage = storageWith();
  const first = entry();
  const second = entry();
  saveWorkoutToHistory(first, account, storage);
  saveWorkoutToHistory(second, account, storage);
  saveWorkoutToHistory(second, account, storage);
  assert.deepEqual(readHistory(account, storage).entries, [second, first]);
});

test('рефлексия сохраняется с планом и восстанавливается как обычный текст', () => {
  const storage = storageWith();
  const workout = { ...entry(), reflection: 'Устала, но довольна 🌸\nОтличная тренировка! <strong>Это текст</strong>' };
  saveWorkoutToHistory(workout, account, storage);
  assert.deepEqual(readHistory(account, storage).entries, [workout]);
  assert.equal(JSON.parse(storage.getItem(historyKey)).accounts[account][0].reflection, workout.reflection);
});

test('рефлексия необязательна: пустые и старые записи остаются доступны', () => {
  const storage = storageWith();
  const old = entry();
  const empty = { ...entry(), reflection: '' };
  saveWorkoutToHistory(old, account, storage);
  saveWorkoutToHistory(empty, account, storage);
  assert.equal(readHistory(account, storage).error, '');
  assert.equal(readHistory(account, storage).entries.length, 2);
  assert.equal(readHistory(account, storage).entries[1].reflection, undefined);
});

test('ошибочная или слишком длинная рефлексия не затирает историю', () => {
  const original = scoped([entry()]);
  const storage = storageWith(original);
  for (const reflection of [42, {}, 'а'.repeat(reflectionLimit + 1)]) {
    assert.throws(() => saveWorkoutToHistory({ ...entry(), reflection }, account, storage), /некорректные данные/);
    assert.equal(storage.getItem(historyKey), original);
  }
  saveWorkoutToHistory({ ...entry(), reflection: 'а'.repeat(reflectionLimit) }, account, storage);
  assert.equal(readHistory(account, storage).error, '');
});

test('старые записи без новых необязательных полей читаются', () => {
  const old = entry();
  delete old.rounds;
  delete old.pace;
  delete old.warmupMoves;
  delete old.cooldownMoves;
  old.exercises.forEach((exercise) => { delete exercise.reps; delete exercise.sets; });
  assert.deepEqual(readHistory(account, storageWith(scoped([old]))), { entries: [old], error: '' });
});

test('неисправные записи не ломают исправные и не перезаписываются', () => {
  const good = entry();
  const invalid = [null, {}, { ...good, savedAt: 'invalid' }, { ...good, exercises: [null] }, { ...good, settings: { ...good.settings, level: 'unknown' } }];
  const raw = scoped([good, ...invalid]);
  const storage = storageWith(raw);
  const result = readHistory(account, storage);
  assert.deepEqual(result.entries, [good]);
  assert.match(result.error, /Часть записей/);
  assert.throws(() => saveWorkoutToHistory(entry(), account, storage), /повреждена/);
  assert.equal(storage.getItem(historyKey), raw);
});

test('ошибочный JSON, неправильный формат и отказ хранилища обрабатываются без потери данных', () => {
  for (const raw of ['{', '{}', 'null']) {
    const storage = storageWith(raw);
    assert.ok(readHistory(account, storage).error);
    assert.throws(() => saveWorkoutToHistory(entry(), account, storage));
    assert.equal(storage.getItem(historyKey), raw);
  }
  const denied = { getItem() { throw new Error('Storage denied'); } };
  assert.match(readHistory(account, denied).error, /Не удалось прочитать/);
  const full = { getItem: () => null, setItem() { throw new Error('Quota'); } };
  assert.throws(() => saveWorkoutToHistory(entry(), account, full), /Не удалось сохранить/);
});
