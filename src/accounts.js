import { normalizeLogin, signInDemo, demoCredentials, requestDemoCode, signInWithDemoCode } from './auth.js';

export const accountsKey = 'forma.local-accounts.v1';
export const passwordIterations = 600000;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');

function readAccounts(storage) {
  try {
    const raw = storage.getItem(accountsKey);
    if (raw === null) return { version: 1, accounts: {} };
    const data = JSON.parse(raw);
    if (!object(data) || data.version !== 1 || !object(data.accounts)) throw Error('format');
    for (const [login, record] of Object.entries(data.accounts)) {
      if (normalizeLogin(login) !== login || !object(record) || !/^[a-f0-9]{32}$/.test(record.salt)
        || !/^[a-f0-9]{64}$/.test(record.hash) || record.iterations !== passwordIterations
        || !Number.isFinite(Date.parse(record.createdAt))) throw Error('record');
    }
    return data;
  } catch {
    throw Error('Не удалось прочитать аккаунты. Исходные данные сохранены; проверьте хранилище браузера.');
  }
}
function validatePassword(password) {
  if (typeof password !== 'string' || password.trim().length < 8 || password.length > 128) {
    throw Error('Введите пароль от 8 до 128 символов.');
  }
}
async function passwordHash(password, salt) {
  if (!globalThis.crypto?.subtle) throw Error('В этом браузере недоступна регистрация. Откройте FORMA по локальному адресу в современном браузере.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bytes = Uint8Array.from(salt.match(/../g), pair => Number.parseInt(pair, 16));
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations: passwordIterations }, key, 256)));
}
async function locked(action) {
  return globalThis.navigator?.locks?.request ? navigator.locks.request('forma-local-accounts', action) : action();
}
async function createAccount(login, password, confirmation, storage, demo = false) {
  const normalized = normalizeLogin(login);
  validatePassword(password);
  if (password !== confirmation) throw Error('Пароли не совпадают.');
  if (!demo && normalized === demoCredentials.login) throw Error('Этот логин занят демопрофилем. Выберите другой.');
  const initial = readAccounts(storage);
  if (Object.hasOwn(initial.accounts, normalized)) throw Error('Аккаунт уже существует. Перейдите ко входу.');
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await passwordHash(password, salt);
  return locked(() => {
    const current = readAccounts(storage);
    if (Object.hasOwn(current.accounts, normalized)) throw Error('Аккаунт уже существует. Перейдите ко входу.');
    const next = { ...current, accounts: { ...current.accounts, [normalized]: { salt, hash, iterations: passwordIterations, createdAt: new Date().toISOString() } } };
    try { storage.setItem(accountsKey, JSON.stringify(next)); }
    catch { throw Error('Не удалось сохранить аккаунт. Проверьте доступ к хранилищу браузера.'); }
    return normalized;
  });
}
export function registerLocalAccount(login, password, confirmation, storage = localStorage) {
  return createAccount(login, password, confirmation, storage);
}
export async function signInLocalAccount(login, password, storage = localStorage) {
  const normalized = normalizeLogin(login);
  validatePassword(password);
  const { accounts } = readAccounts(storage);
  if (!Object.hasOwn(accounts, normalized)) throw Error('Аккаунт не найден. Сначала зарегистрируйтесь.');
  const record = accounts[normalized];
  const hash = await passwordHash(password, record.salt);
  let difference = 0;
  for (let index = 0; index < hash.length; index++) difference |= hash.charCodeAt(index) ^ record.hash.charCodeAt(index);
  if (difference) throw Error('Неверный пароль. Попробуйте ещё раз.');
  return signInDemo(normalized, password, storage);
}
export function requestLocalCode(email, storage = localStorage, now = Date.now()) {
  const challenge = requestDemoCode(email, now);
  if (!Object.hasOwn(readAccounts(storage).accounts, challenge.email)) throw Error('Аккаунт с таким email не найден. Сначала зарегистрируйтесь.');
  return challenge;
}
export function signInLocalCode(challenge, code, storage = localStorage, now = Date.now()) {
  if (!challenge) throw Error('Сначала получите код.');
  const email = normalizeLogin(challenge.email);
  if (!Object.hasOwn(readAccounts(storage).accounts, email)) throw Error('Аккаунт с таким email не найден. Сначала зарегистрируйтесь.');
  return signInWithDemoCode(challenge, code, storage, now);
}
export async function ensureDemoAccount(storage = localStorage, method = 'password') {
  const identifier = method === 'email-code' ? demoCredentials.email : demoCredentials.login;
  if (!Object.hasOwn(readAccounts(storage).accounts, identifier)) {
    await createAccount(identifier, demoCredentials.password, demoCredentials.password, storage, true);
  }
}
