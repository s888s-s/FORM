import { normalizeLogin } from './auth.js';

export const fitnessKey = 'forma.fitness-data.v1';
export const goalLabels = { strength: 'Набор мышечной массы', endurance: 'Выносливость', flexibility: 'Гибкость', habit: 'Регулярные занятия', maintain: 'Поддержание формы', weight: 'Снижение веса' };
export const activityLabels = { light: 'Малоподвижный образ жизни', moderate: 'Умеренная повседневная активность', vigorous: 'Высокая повседневная активность' };
export const emptyProfile = { version: 0, onboarding: 'new', goal: '', level: '', activity: '', days: 3, duration: 20, equipment: [], preferences: [], adultConfirmed: false, age: null, height: null, weight: null, targetWeight: null, physiology: '', energyApplicable: false, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Moscow' };
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function validTimer(timer, plan) {
  if(timer==null)return true;
  if(!object(timer)||!['idle','running','paused','finished','disabled'].includes(timer.status)||!Number.isInteger(timer.durationSec)||timer.durationSec<1||timer.durationSec>3600||!Number.isFinite(timer.remainingMs)||timer.remainingMs<0||(timer.status==='running'&&!Number.isFinite(timer.deadline)))return false;
  if(timer.sequence==null)return true;
  return Array.isArray(timer.sequence)&&timer.sequence.length>0&&timer.sequence.length<=4000&&Number.isInteger(timer.sequenceIndex)&&timer.sequenceIndex>=0&&timer.sequenceIndex<timer.sequence.length
    &&timer.sequence.every(phase=>object(phase)&&plan.exercises.some(ex=>ex.id===phase.exerciseId)&&['exercise','rest'].includes(phase.mode)&&Number.isInteger(phase.durationSec)&&phase.durationSec>=1&&phase.durationSec<=(phase.mode==='rest'?600:3600))
    &&timer.exerciseId===timer.sequence[timer.sequenceIndex].exerciseId&&timer.mode===timer.sequence[timer.sequenceIndex].mode&&timer.durationSec===timer.sequence[timer.sequenceIndex].durationSec;
}
export const freshAccount = () => ({ revision: 0, profile: { ...emptyProfile, equipment: [], preferences: [] }, templates: [], programs: [], goals: [], draft: null });
export function validPlan(plan) {
  return object(plan) && typeof plan.id === 'string' && object(plan.settings) && ['stretch','pilates','yoga','strength'].includes(plan.settings.type)
    && Number.isInteger(plan.settings.duration) && plan.settings.duration >= 5 && plan.settings.duration <= 180
    && ['beginner','intermediate','advanced'].includes(plan.settings.level) && ['low','medium','high'].includes(plan.settings.intensity)
    && Number.isFinite(plan.warmup) && plan.warmup >= 0 && Number.isFinite(plan.cooldown) && plan.cooldown >= 0 && plan.warmup + plan.cooldown < plan.settings.duration
    && Array.isArray(plan.exercises) && plan.exercises.length <= 30 && new Set(plan.exercises.map(ex => ex?.id)).size === plan.exercises.length
    && plan.exercises.every(ex => object(ex) && typeof ex.id === 'string' && typeof ex.name === 'string' && typeof ex.variation === 'string'
      && Number.isInteger(ex.sets) && ex.sets >= 1 && ex.sets <= 8 && (Number.isInteger(ex.reps) && ex.reps >= 1 && ex.reps <= 100 || Number.isInteger(ex.seconds) && ex.seconds >= 1 && ex.seconds <= 3600)
      && (ex.restSec == null || Number.isInteger(ex.restSec) && ex.restSec >= 0 && ex.restSec <= 600));
}
function validProfile(profile) {
  if (!object(profile) || !Array.isArray(profile.equipment) || !Array.isArray(profile.preferences)) return false;
  if (typeof profile.adultConfirmed !== 'boolean' || typeof profile.energyApplicable !== 'boolean' || !['new','skipped','complete'].includes(profile.onboarding) || !Number.isInteger(profile.version) || profile.version < 0) return false;
  if (profile.goal && !Object.hasOwn(goalLabels, profile.goal) || profile.level && !['beginner','intermediate','advanced'].includes(profile.level) || profile.activity && !Object.hasOwn(activityLabels,profile.activity)) return false;
  if (!profile.equipment.every(item => ['wall','chair','band','dumbbells'].includes(item)) || !profile.preferences.every(item => ['stretch','pilates','yoga','strength'].includes(item))) return false;
  if (!Number.isInteger(profile.days) || profile.days < 1 || profile.days > 7 || !Number.isInteger(profile.duration) || profile.duration < 10 || profile.duration > 60) return false;
  if (['age','height','weight','targetWeight'].some(key => profile[key] != null && (!Number.isFinite(profile[key]) || profile[key] <= 0))) return false;
  try { new Intl.DateTimeFormat('ru', {timeZone:profile.timeZone}).format(); } catch {return false;}
  return true;
}
const validGoal = goal => object(goal) && typeof goal.id === 'string' && ['sessions','exercises','minutes'].includes(goal.metric) && ['week','month'].includes(goal.period) && Number.isInteger(goal.target) && goal.target > 0 && goal.target <= 100000 && Array.isArray(goal.periods)
  && goal.periods.every(period => object(period) && Number.isFinite(period.startAt) && Number.isFinite(period.endAt) && period.endAt > period.startAt && Number.isInteger(period.target) && period.target > 0 && typeof period.notified === 'boolean' && typeof period.timeZone === 'string');
export function readFitnessAccount(login, storage = localStorage) {
  const account = normalizeLogin(login);
  try {
    const raw = storage.getItem(fitnessKey);
    const container = raw === null ? {version:1,accounts:{}} : JSON.parse(raw);
    if (!object(container) || container.version !== 1 || !object(container.accounts)) throw Error('format');
    const value = Object.hasOwn(container.accounts,account) ? container.accounts[account] : freshAccount();
    if (!object(value)) throw Error('account');
    const result = freshAccount(); let damaged = false;
    if (validProfile(value.profile)) result.profile = { ...emptyProfile, ...value.profile }; else damaged = true;
    for (const [field, validate] of [['templates',validPlan],['goals',validGoal],['programs', p => object(p) && typeof p.id === 'string' && Array.isArray(p.days) && p.days.length === 7 && p.days.every(day => object(day) && (!day.plan || validPlan(day.plan)))]]) {
      if (!Array.isArray(value[field])) {damaged = true; continue;}
      result[field] = value[field].filter(validate); if (result[field].length !== value[field].length) damaged = true;
    }
    if (value.draft == null) result.draft = null;
    else if (object(value.draft) && typeof value.draft.id === 'string' && validPlan(value.draft.plan) && object(value.draft.marks) && typeof value.draft.reflection === 'string' && value.draft.reflection.length <= 1000 && Array.isArray(value.draft.intervals)
      && value.draft.intervals.every(interval => Number.isFinite(interval.start) && Number.isFinite(interval.end) && interval.end >= interval.start)
      && (value.draft.openedAt == null || Number.isFinite(value.draft.openedAt)) && ['in_progress','paused','finished'].includes(value.draft.status)
      && Object.values(value.draft.marks).every(mark => typeof mark === 'boolean')
      && (value.draft.timerTimings==null||object(value.draft.timerTimings)&&Object.entries(value.draft.timerTimings).every(([id,timing])=>value.draft.plan.exercises.some(ex=>ex.id===id)&&object(timing)&&Number.isInteger(timing.work)&&timing.work>=1&&timing.work<=3600&&Number.isInteger(timing.rest)&&timing.rest>=0&&timing.rest<=600))
      && validTimer(value.draft.timer,value.draft.plan)) result.draft = value.draft;
    else damaged = true;
    result.revision = Number.isInteger(value.revision) ? value.revision : 0;
    return {account:result,container,error:damaged ? 'Часть данных этого профиля повреждена. Исправные данные доступны; сохранение приостановлено, исходная копия сохранена.' : ''};
  } catch { return {account:freshAccount(),error:'Не удалось прочитать данные профиля. Исходные данные не изменены; проверьте доступ к хранилищу.'}; }
}
export function updateFitnessAccount(login, update, storage = localStorage, expectedRevision = null) {
  const key = normalizeLogin(login); const current = readFitnessAccount(key,storage);
  if (current.error) throw Error(current.error);
  if (expectedRevision != null && current.account.revision !== expectedRevision) throw Error('Данные изменились в другой вкладке. Обновите страницу перед повтором.');
  const next = update(structuredClone(current.account)); next.revision = current.account.revision + 1;
  const container = {...current.container,accounts:{...current.container.accounts,[key]:next}};
  // Validate through the same reader before committing any new value.
  const encoded = JSON.stringify(container);
  if (readFitnessAccount(key,{getItem:()=>encoded}).error) throw Error('Не удалось сохранить: проверьте поля и дозировку упражнений.');
  try {storage.setItem(fitnessKey,encoded);} catch {throw Error('Не удалось сохранить данные. Введённые значения оставлены на экране. Проверьте свободное место и доступ к хранилищу.');}
  return next;
}
export function saveProfile(login, profile, storage) {
  if (!validProfile(profile)) throw Error('Проверьте параметры профиля и единицы измерения.');
  return updateFitnessAccount(login,current => ({...current,profile:{...profile,version:current.profile.version+1,updatedAt:new Date().toISOString()}}),storage);
}
