export const sessionKey = 'forma.demo-session.v1';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const loginPattern = /^[\p{L}\p{N}._-]{3,40}$/u;

// Public credentials for the reserved local demo profile; never use them for personal accounts.
export const demoCredentials = { login: 'forma_demo', email: 'demo@example.com', password: 'forma-demo-2026' };
export const demoCodeLifetime = 5 * 60 * 1000;

export function normalizeLogin(value) {
  const login = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (login.length > 254 || (!emailPattern.test(login) && !loginPattern.test(login))) {
    throw new Error('Введите email или логин из 3–40 букв, цифр, точек, дефисов и подчёркиваний.');
  }
  return login;
}

function normalizeEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!emailPattern.test(email) || email.length > 254) {
    throw new Error('Введите email в формате name@example.com.');
  }
  return email;
}

function saveDemoSession(login, method, storage) {
  const session = {
    login,
    ...(emailPattern.test(login) ? { email: login } : {}),
    method,
    signedInAt: new Date().toISOString(),
  };
  try {
    (storage ?? localStorage).setItem(sessionKey, JSON.stringify(session));
  } catch {
    throw new Error('Не удалось сохранить вход. Разрешите браузеру хранить данные сайта и попробуйте ещё раз.');
  }
  return session;
}

export function readDemoSession(storage) {
  try {
    const value = JSON.parse((storage ?? localStorage).getItem(sessionKey) ?? 'null');
    if (!value || typeof value.signedInAt !== 'string' || !Number.isFinite(Date.parse(value.signedInAt))) {
      return null;
    }
    // Old sessions contained only email and signedInAt.
    const login = normalizeLogin(value.login ?? value.email);
    const method = value.method ?? 'password';
    if (!['password', 'email-code'].includes(method)
      || (method === 'email-code' && !emailPattern.test(login))
      || (value.email != null && value.email !== login)) return null;
    return {
      login,
      ...(emailPattern.test(login) ? { email: login } : {}),
      method,
      signedInAt: value.signedInAt,
    };
  } catch {
    return null;
  }
}

export function signInDemo(login, password, storage) {
  const normalizedLogin = normalizeLogin(login);
  if (typeof password !== 'string' || password.trim().length < 6 || password.length > 128) {
    throw new Error('Введите учебный пароль от 6 до 128 символов.');
  }
  return saveDemoSession(normalizedLogin, 'password', storage);
}

export function requestDemoCode(email, now = Date.now()) {
  const normalizedEmail = normalizeEmail(email);
  const random = crypto.getRandomValues(new Uint32Array(1))[0];
  return { email: normalizedEmail, code: String(100000 + random % 900000), expiresAt: now + demoCodeLifetime };
}

export function signInWithDemoCode(challenge, code, storage, now = Date.now()) {
  if (!challenge || !Number.isFinite(challenge.expiresAt) || !/^\d{6}$/.test(challenge.code)) {
    throw new Error('Сначала получите демокод.');
  }
  const email = normalizeEmail(challenge.email);
  if (now >= challenge.expiresAt) throw new Error('Срок действия кода истёк. Получите новый код.');
  if (!/^\d{6}$/.test(code) || code !== challenge.code) {
    throw new Error('Неверный код. Введите 6 цифр из подсказки выше.');
  }
  return saveDemoSession(email, 'email-code', storage);
}

export function signOutDemo(storage) {
  try {
    (storage ?? localStorage).removeItem(sessionKey);
  } catch {
    throw new Error('Не удалось выйти. Проверьте доступ к данным сайта и попробуйте ещё раз.');
  }
}
