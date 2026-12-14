import assert from 'node:assert/strict';
import test from 'node:test';
import { demoCodeLifetime, demoCredentials, readDemoSession, requestDemoCode, sessionKey, signInDemo, signInWithDemoCode, signOutDemo } from '../src/auth.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

test('вход восстанавливается из хранилища, пароль не сохраняется', () => {
  const storage = memoryStorage();
  const session = signInDemo('  DEMO@example.com  ', 'test-password', storage);
  assert.equal(session.email, 'demo@example.com');
  assert.deepEqual(readDemoSession(storage), session);
  assert.deepEqual(Object.keys(JSON.parse(storage.getItem(sessionKey))).sort(), ['email', 'login', 'method', 'signedInAt']);
  assert.equal(storage.getItem(sessionKey).includes('test-password'), false);
});

test('ошибочные логин, email и пароль не создают сеанс', () => {
  const storage = memoryStorage();
  for (const [email, password] of [
    ['bad@', 'test-password'], ['ab', 'test-password'], ['bad login', 'test-password'],
    ['demo@example.com', '123'], ['demo@example.com', '      '],
  ]) {
    assert.throws(() => signInDemo(email, password, storage));
  }
  assert.equal(storage.getItem(sessionKey), null);
});

test('демоданные подходят для входа по логину, пароль остаётся только в форме', () => {
  const storage = memoryStorage();
  const session = signInDemo(demoCredentials.login, demoCredentials.password, storage);
  assert.equal(session.login, 'forma_demo');
  assert.equal(session.method, 'password');
  assert.deepEqual(readDemoSession(storage), session);
  assert.equal(storage.getItem(sessionKey).includes(demoCredentials.password), false);
});

test('сохраняется совместимость с прежним сеансом по email', () => {
  const old = { email: 'demo@example.com', signedInAt: '2026-11-22T10:00:00.000Z' };
  const restored = readDemoSession(memoryStorage({ [sessionKey]: JSON.stringify(old) }));
  assert.equal(restored.login, old.email);
  assert.equal(restored.email, old.email);
  assert.equal(restored.method, 'password');
  assert.equal(restored.signedInAt, old.signedInAt);
});

test('код создаётся для корректной почты и позволяет восстановить сеанс', () => {
  const now = Date.now();
  const challenge = requestDemoCode('  DEMO@example.com  ', now);
  assert.equal(challenge.email, 'demo@example.com');
  assert.match(challenge.code, /^\d{6}$/);
  assert.equal(challenge.expiresAt, now + demoCodeLifetime);
  const storage = memoryStorage();
  const session = signInWithDemoCode(challenge, challenge.code, storage, now);
  assert.equal(session.method, 'email-code');
  assert.deepEqual(readDemoSession(storage), session);
  assert.equal(Object.hasOwn(JSON.parse(storage.getItem(sessionKey)), 'code'), false);
  assert.throws(() => requestDemoCode('invalid-email'), /Введите email/);
});

test('неверный, истёкший или ещё не полученный код не создаёт сеанс', () => {
  const now = Date.now();
  const challenge = requestDemoCode('demo@example.com', now);
  const storage = memoryStorage();
  assert.throws(() => signInWithDemoCode(null, '123456', storage, now), /Сначала получите/);
  assert.throws(() => signInWithDemoCode(challenge, '000000', storage, now), /Неверный код/);
  assert.throws(() => signInWithDemoCode(challenge, challenge.code, storage, challenge.expiresAt), /истёк/);
  assert.equal(storage.getItem(sessionKey), null);
});

test('повреждённый сеанс возвращает приложение к форме входа', () => {
  for (const value of ['{', 'null', '[]', '{}', JSON.stringify({ email: 'demo@example.com', signedInAt: 'invalid' })]) {
    assert.equal(readDemoSession(memoryStorage({ [sessionKey]: value })), null);
  }
});

test('выход удаляет только сеанс и сохраняет историю тренировок', () => {
  const historyKey = 'forma.workout-history.v1';
  const originalHistory = '[{"id":"previous-workout"}]';
  const storage = memoryStorage({ [historyKey]: originalHistory });
  signInDemo('demo@example.com', 'test-password', storage);
  signOutDemo(storage);
  assert.equal(readDemoSession(storage), null);
  assert.equal(storage.getItem(historyKey), originalHistory);
});

test('недоступное хранилище не создаёт ложного успешного входа или выхода', () => {
  const denied = () => { throw new Error('Storage denied'); };
  const storage = { getItem: denied, setItem: denied, removeItem: denied };
  assert.equal(readDemoSession(storage), null);
  assert.throws(() => signInDemo('demo@example.com', 'test-password', storage), /Не удалось сохранить вход/);
  const challenge = requestDemoCode('demo@example.com');
  assert.throws(() => signInWithDemoCode(challenge, challenge.code, storage), /Не удалось сохранить вход/);
  assert.throws(() => signOutDemo(storage), /Не удалось выйти/);
});
