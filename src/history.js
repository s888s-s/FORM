import { durations, intensities, levels, workoutTypes } from './workouts.js';
import { normalizeLogin } from './auth.js';

export const historyKey = 'forma.workout-history.v1';
export const legacyHistoryBackupKey = `${historyKey}.legacy-backup`;
export const reflectionLimit = 1000;

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isId = (value) => (typeof value === 'string' && value.length > 0) || (typeof value === 'number' && Number.isFinite(value));
const optionalText = (value) => value == null || typeof value === 'string';
const optionalCount = (value) => value == null || (Number.isInteger(value) && value > 0);
const optionalBoolean = (value) => value == null || typeof value === 'boolean';

function validMoves(moves) {
  return moves == null || (Array.isArray(moves) && moves.every((move) => isObject(move)
    && typeof move.name === 'string' && optionalText(move.instruction)
    && optionalCount(move.reps) && optionalBoolean(move.sides)));
}

function validEntry(entry) {
  if (!isObject(entry) || !isId(entry.id) || !isObject(entry.settings)) return false;
  const { duration, type, level, intensity } = entry.settings;
  return (durations.includes(duration) || (entry.formatVersion === 3 && Number.isInteger(duration) && duration >= 5 && duration <= 180))
    && typeof type === 'string' && Object.hasOwn(workoutTypes, type)
    && typeof level === 'string' && Object.hasOwn(levels, level)
    && typeof intensity === 'string' && Object.hasOwn(intensities, intensity)
    && typeof entry.savedAt === 'string' && Number.isFinite(Date.parse(entry.savedAt))
    && (entry.reflection == null || (typeof entry.reflection === 'string' && entry.reflection.length <= reflectionLimit))
    && (entry.actualDurationSec == null || (Number.isInteger(entry.actualDurationSec) && entry.actualDurationSec >= 0))
    && (entry.sessionStatus == null || ['completed', 'abandoned'].includes(entry.sessionStatus))
    && (entry.finishedAt == null || (typeof entry.finishedAt === 'string' && Number.isFinite(Date.parse(entry.finishedAt))))
    && Number.isFinite(entry.warmup) && entry.warmup >= 0
    && Number.isFinite(entry.cooldown) && entry.cooldown >= 0
    && entry.warmup + entry.cooldown < duration
    && optionalCount(entry.rounds) && optionalText(entry.pace)
    && validMoves(entry.warmupMoves) && validMoves(entry.cooldownMoves)
    && Array.isArray(entry.exercises) && entry.exercises.length > 0
    && entry.exercises.every((exercise) => isObject(exercise) && isId(exercise.id)
      && typeof exercise.name === 'string' && optionalText(exercise.variation)
      && optionalCount(exercise.reps) && optionalCount(exercise.sets) && optionalBoolean(exercise.sides)
      && optionalCount(exercise.seconds)
      && (exercise.status == null || ['done', 'skipped'].includes(exercise.status)));
}

function readHistories(storage) {
  let raw;
  try {
    raw = (storage ?? localStorage).getItem(historyKey);
  } catch {
    return { error: 'Не удалось прочитать историю. Разрешите браузеру хранить данные сайта.' };
  }
  try {
    const data = raw === null ? { version: 2, accounts: {} } : JSON.parse(raw);
    if (Array.isArray(data)) return { legacy: true, data, raw };
    if (!isObject(data) || data.version !== 2 || !isObject(data.accounts)) throw new Error('Invalid history');
    return { data };
  } catch {
    return { error: 'История повреждена. Исходные данные не изменены; сохранение новых тренировок приостановлено.' };
  }
}

function accountHistory(data, login) {
  const entries = Object.hasOwn(data.accounts, login) ? data.accounts[login] : [];
  if (!Array.isArray(entries)) return { entries: [], error: 'История этого профиля повреждена. Исходные данные не изменены; сохранение новых тренировок приостановлено.' };
  const valid = entries.filter(validEntry);
  return {
    entries: valid,
    error: valid.length === entries.length ? '' : 'Часть записей истории этого профиля повреждена и не показана. Исходные данные не изменены; сохранение новых тренировок приостановлено.',
  };
}

export function readHistory(login, storage) {
  let account;
  try { account = normalizeLogin(login); } catch {
    return { entries: [], error: 'Войдите в учебный профиль, чтобы открыть историю.' };
  }
  const stored = readHistories(storage);
  if (stored.error) return { entries: [], error: stored.error };
  if (stored.legacy) return { entries: [], error: 'Прежняя история ещё не перенесена в профиль. Обновите страницу и попробуйте снова.' };
  return accountHistory(stored.data, account);
}

// Run once when opening the current profile. Keep the original shared history
// as a backup, then atomically assign it to this profile in the new container.
export function initializeAccountHistory(login, storage) {
  let account;
  try { account = normalizeLogin(login); } catch {
    return { entries: [], error: 'Войдите в учебный профиль, чтобы открыть историю.' };
  }
  const stored = readHistories(storage);
  if (stored.error) return { entries: [], error: stored.error };
  if (!stored.legacy) return accountHistory(stored.data, account);
  const data = { version: 2, accounts: { [account]: stored.data } };
  try {
    const target = storage ?? localStorage;
    if (target.getItem(legacyHistoryBackupKey) === null) target.setItem(legacyHistoryBackupKey, stored.raw);
    target.setItem(historyKey, JSON.stringify(data));
  } catch {
    return { entries: [], error: 'Не удалось перенести прежнюю историю в профиль. Исходные данные сохранены. Разрешите хранение данных и обновите страницу.' };
  }
  return accountHistory(data, account);
}

export function saveWorkoutToHistory(entry, login, storage) {
  const account = normalizeLogin(login);
  const stored = readHistories(storage);
  if (stored.error) throw new Error(stored.error);
  if (stored.legacy) throw new Error('Прежняя история ещё не перенесена в профиль. Обновите страницу и попробуйте снова.');
  const existing = accountHistory(stored.data, account);
  if (existing.error) throw new Error(existing.error);
  if (!validEntry(entry)) throw new Error('Не удалось сохранить тренировку: план содержит некорректные данные.');
  const entries = [entry, ...existing.entries.filter(({ id }) => id !== entry.id)];
  try {
    const data = { ...stored.data, accounts: { ...stored.data.accounts, [account]: entries } };
    (storage ?? localStorage).setItem(historyKey, JSON.stringify(data));
  } catch {
    throw new Error('Не удалось сохранить тренировку. Разрешите браузеру хранить данные сайта и попробуйте ещё раз.');
  }
  return entries;
}
