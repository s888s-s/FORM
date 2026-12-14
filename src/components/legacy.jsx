import React, { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { durations, intensities, levels, makeWorkout, workoutTypes } from '../workouts.js';
import { demoCredentials } from '../auth.js';
import { registerLocalAccount, signInLocalAccount, requestLocalCode, signInLocalCode, ensureDemoAccount } from '../accounts.js';
import { initializeAccountHistory, reflectionLimit, saveWorkoutToHistory } from '../history.js';

const initialSettings = { duration: 15, type: '', level: '', intensity: '' };
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'short' });

function SelectField({ label, value, onChange, choices }) {
  const id = useId();

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <NativeSelect id={id} required value={value} onChange={(event) => onChange(event.currentTarget.value)}>
        <NativeSelectOption value="" disabled>Выберите из списка</NativeSelectOption>
        {Object.entries(choices).map(([key, name]) => (
          <NativeSelectOption key={key} value={key}>{name}</NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

function LoginForm({ onSignedIn }) {
  const [mode, setMode] = useState('login');
  const [method, setMethod] = useState('password');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const byCode=mode==='login'&&method==='email-code';
  function changeMode(value) {setMode(value);setMethod('password');setError('');setNotice('');setPassword('');setConfirmation('');setChallenge(null);setCode('');}
  function changeMethod() {setMethod(byCode?'password':'email-code');setError('');setNotice('');setPassword('');setChallenge(null);setCode('');if(!login.includes('@'))setLogin('');}
  function getCode() {try {setChallenge(requestLocalCode(login));setCode('');setError('');setNotice('');}catch(failure){setError(failure.message);}}
  async function fillDemoData() {
    setBusy(true);setError('');setNotice('');
    try {
      await ensureDemoAccount(undefined,byCode?'email-code':'password');setMode('login');setConfirmation('');
      if(byCode){setLogin(demoCredentials.email);const next=requestLocalCode(demoCredentials.email);setChallenge(next);setCode(next.code);}
      else {setMethod('password');setLogin(demoCredentials.login);setPassword(demoCredentials.password);}
    } catch(failure){setError(failure.message);} finally {setBusy(false);}
  }
  async function submit(event) {
    event.preventDefault();if(busy)return;
    if(byCode&&!challenge){getCode();return;}
    setBusy(true);setError('');setNotice('');
    try {
      if(mode==='register') {
        const normalized=await registerLocalAccount(login,password,confirmation);
        setLogin(normalized);setMode('login');setPassword('');setConfirmation('');setNotice('Аккаунт создан. Теперь можно войти.');
      } else onSignedIn(byCode?signInLocalCode(challenge,code):await signInLocalAccount(login,password));
    } catch(failure){setError(failure.message);} finally {setBusy(false);}
  }
  return <main><section className="surface login" aria-labelledby="login-title">
    <h2 id="login-title" className="login-heading">
      <Button type="button" variant="ghost" disabled={busy} aria-pressed={mode==='login'} onClick={()=>changeMode('login')}>Вход</Button>
      <Button type="button" variant="ghost" disabled={busy} aria-pressed={mode==='register'} onClick={()=>changeMode('register')}>Регистрация</Button>
    </h2>
    <form className="login-form" autoComplete="off" noValidate onSubmit={submit} aria-busy={busy}>
      <div className="login-fields">
        <div className="field"><div className="login-input">
          <input id="login-name" name="username" type={byCode?'email':'text'} inputMode={byCode?'email':undefined} required autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={254} placeholder=" " value={login} disabled={busy} onChange={event=>{setLogin(event.currentTarget.value);setError('');setChallenge(null);setCode('');}}/>
          <label htmlFor="login-name">{byCode?'Email':'Логин или email'}</label>
        </div></div>
        {!byCode&&<div className="field"><div className="login-input">
          <input id="login-password" name="password" type="password" required minLength={8} maxLength={128} autoComplete={mode==='register'?'new-password':'current-password'} placeholder=" " value={password} disabled={busy} onChange={event=>{setPassword(event.currentTarget.value);setError('');}}/>
          <label htmlFor="login-password">Пароль</label>
        </div></div>}
        {mode==='register'&&<div className="field"><div className="login-input">
          <input id="login-confirmation" name="confirmation" type="password" required minLength={8} maxLength={128} autoComplete="new-password" placeholder=" " value={confirmation} disabled={busy} onChange={event=>{setConfirmation(event.currentTarget.value);setError('');}}/>
          <label htmlFor="login-confirmation">Повторите пароль</label>
        </div></div>}
        {byCode&&challenge&&<><p className="login-code-note" id="code-hint" role="status">Демо-код: <strong className="demo-code">{challenge.code}</strong> · 5 минут. Письмо не отправляется.</p><div className="field"><div className="login-input">
          <input id="login-code" name="code" type="text" inputMode="numeric" required pattern="[0-9]{6}" minLength={6} maxLength={6} placeholder=" " autoComplete="off" value={code} disabled={busy} aria-describedby="code-hint" ref={focusHeading} onChange={event=>{setCode(event.currentTarget.value.replace(/\D/g,'').slice(0,6));setError('');}}/>
          <label htmlFor="login-code">Код входа</label>
        </div></div><Button className="login-code-resend" type="button" variant="ghost" onClick={getCode}>Получить новый код</Button></>}
      </div>
      {error&&<p className="error login-error" role="alert">{error}</p>}
      {notice&&<p className="success" role="status">{notice}</p>}
      <Button className="primary-action" type="submit" disabled={busy}>{busy?'Подождите…':mode==='register'?'Зарегистрироваться':byCode&&!challenge?'Получить код':'Войти'}</Button>
      {mode==='login'&&<Button className="login-method-toggle" variant="ghost" type="button" disabled={busy} onClick={changeMethod}>{byCode?'Войти по паролю':'Войти по коду'}</Button>}
      <Button className="demo-fill" variant="ghost" type="button" disabled={busy} onClick={fillDemoData}>Заполнить демоданные</Button>
    </form>
  </section></main>;
}

function WorkoutForm({ settings, onChange, onGenerate }) {
  return (
    <section className="surface" aria-labelledby="settings-title">
      <h2 id="settings-title">Параметры тренировки</h2>
      <form onSubmit={(event) => { event.preventDefault(); onGenerate(); }}>
        <div className="settings-grid">
          <fieldset className="duration-field">
            <legend>Длительность</legend>
            <div className="duration-options">
              {durations.map((duration) => (
                <label key={duration}>
                  <input type="radio" name="duration" value={duration} aria-label={`${duration} мин`} checked={settings.duration === duration}
                    onChange={() => onChange('duration', duration)} />
                  <span className="duration-label"><strong>{duration}</strong><span>мин</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <SelectField label="Тип тренировки" choices={workoutTypes} value={settings.type}
            onChange={(value) => onChange('type', value)} />
          <SelectField label="Сложность" choices={levels} value={settings.level}
            onChange={(value) => onChange('level', value)} />
          <SelectField label="Интенсивность" choices={intensities} value={settings.intensity}
            onChange={(value) => onChange('intensity', value)} />
        </div>
        <Button className="primary-action" type="submit">Собрать тренировку</Button>
      </form>
    </section>
  );
}

function repetitionLabel({ reps, sides }) {
  if (sides) return `По ${reps} на каждую сторону`;
  return `${reps} ${reps === 2 || reps === 3 || reps === 4 ? 'раза' : 'раз'}`;
}

function Phase({ title, minutes, moves }) {
  return (
    <details className="phase">
      <summary><span>{title}</span><span className="phase-time">≈ {minutes} мин</span></summary>
      {moves ? (
        <ul className="phase-list">
          {moves.map((move) => (
            <li key={move.name}>
              <strong>{move.name}{move.reps != null && ` · ${repetitionLabel(move)}`}</strong>
              <br />{move.instruction}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Список движений отсутствует в этой записи.</p>
      )}
    </details>
  );
}

function WorkoutDetails({ workout, marks, onMark, renderActions, disabled = false }) {
  const { settings, warmup, cooldown, warmupMoves, cooldownMoves, exercises, pace, rounds = 1 } = workout;
  const mainMinutes = settings.duration - warmup - cooldown;

  return (
    <>
      <p className="workout-meta muted">Сложность: {levels[settings.level].toLowerCase()} · Интенсивность: {intensities[settings.intensity].toLowerCase()}</p>
      <Phase title="Разминка" minutes={warmup} moves={warmupMoves} />
      <h3 className="main-block-title">Основная часть · ≈ {mainMinutes} мин</h3>
      {rounds > 1 && <p className="rounds-note">{rounds} круга по списку. Отмечайте упражнение после всех кругов.</p>}
      {pace && <p className="pace muted">{pace}</p>}
      <ol className="exercise-list">
        {exercises.map((exercise, index) => (
          <li key={exercise.id} className="exercise" data-completed={onMark ? Boolean(marks[exercise.id]) : exercise.status === 'done'}>
            <span className="exercise-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <h4 className="exercise-name">{exercise.name}</h4>
            <p className="exercise-description">{exercise.variation}</p>
            {(exercise.reps != null || exercise.seconds != null) && (
              <div className="exercise-dose">
                <span className="dose-main"><strong>{exercise.seconds ?? exercise.reps}</strong><span className="dose-unit">{exercise.seconds != null ? exercise.sides ? 'секунд на каждую сторону' : 'секунд' : exercise.sides ? 'на каждую сторону' : 'повторений'}</span></span>
                {exercise.sets > 1 && <span className="dose-sets"><strong>× {exercise.sets}</strong><span className="dose-unit">{exercise.sets <= 4 ? 'подхода' : 'подходов'}</span></span>}
                {rounds > 1 && <span className="dose-rounds">в каждом круге</span>}
              </div>
            )}
            {onMark ? (
              <label className="mark" htmlFor={`mark-${exercise.id}`}>
                <Checkbox disabled={disabled} id={`mark-${exercise.id}`} checked={Boolean(marks[exercise.id])}
                  onCheckedChange={(checked) => onMark(exercise.id, checked === true)}
                  aria-label={`Выполнено: ${exercise.name}`} />
                Выполнено
              </label>
            ) : (
              <p className="entry-status">{exercise.status === 'done' ? 'Выполнено' : 'Пропущено'}</p>
            )}
            {renderActions?.(exercise, index)}
          </li>
        ))}
      </ol>
      <Phase title="Заминка" minutes={cooldown} moves={cooldownMoves} />
    </>
  );
}

function focusHeading(element) {
  element?.focus();
}

function WorkoutPlan({ workout, marks, onMark, onBack, onSave, failed, reflection, onReflection }) {
  const { settings, exercises } = workout;
  const completed = exercises.filter(({ id }) => marks[id]).length;

  return (
    <section className="surface" aria-labelledby="plan-title">
      <Button variant="secondary" className="back" type="button" onClick={onBack}>← К параметрам</Button>
      <h2 id="plan-title" tabIndex={-1} ref={focusHeading}>
        {workoutTypes[settings.type]} <span className="plan-duration">≈ {settings.duration} мин</span>
      </h2>
      <WorkoutDetails workout={workout} marks={marks} onMark={onMark} />
      <p className="completion" aria-live="polite"><span className="completion-label">Выполнено</span><strong>{completed}</strong><span className="completion-total">из {exercises.length}</span></p>
      <p className="save-hint muted">Упражнения без отметки сохранятся как пропущенные.</p>
      <div className="reflection-field">
        <h3><label htmlFor="workout-reflection">Как прошла тренировка?</label></h3>
        <Textarea id="workout-reflection" value={reflection} maxLength={reflectionLimit} rows={4}
          placeholder="Например: устала, но довольна. Или — отличная тренировка!"
          aria-describedby="reflection-hint" onChange={(event) => onReflection(event.currentTarget.value)} />
        <div className="reflection-meta muted"><span id="reflection-hint">Необязательно. Сохранится вместе с тренировкой.</span><span>{reflection.length}/{reflectionLimit}</span></div>
      </div>
      {failed && <p className="error" role="alert">{failed}</p>}
      <Button className="primary-action" type="button" onClick={onSave}>Сохранить в историю</Button>
    </section>
  );
}

function History({ history, login, justSaved, onOpenGenerator }) {
  return (
    <section className="surface" aria-labelledby="history-title">
      <h2 id="history-title" tabIndex={-1} ref={justSaved ? focusHeading : null}>История тренировок</h2>
      {justSaved && <p className="success" role="status">Тренировка сохранена</p>}
      {history.error && <p className="error" role="alert">{history.error}</p>}
      {!history.error && history.entries.length === 0 && (
        <>
          <p className="muted">Здесь появятся тренировки после первого сохранения.</p>
          <Button className="primary-action" type="button" onClick={onOpenGenerator}>К генератору</Button>
        </>
      )}
      <div className="history-list">
        {history.entries.map((entry) => (
          <details className="history-entry" key={entry.id}>
            <summary>
              <strong>{workoutTypes[entry.settings.type]} · ≈ {entry.settings.duration} мин</strong>
              <span className="entry-date">
                <time dateTime={entry.savedAt}>{dateFormat.format(new Date(entry.savedAt))}</time>
                {' · '}выполнено {entry.exercises.filter(({ status }) => status === 'done').length} из {entry.exercises.length}
                <span className="entry-facts">{entry.actualDurationSec == null ? 'Время не измерялось' : `Измерено: ${Math.floor(entry.actualDurationSec / 60)} мин ${entry.actualDurationSec % 60} с`}{entry.sessionStatus === 'abandoned' ? ' · прервано' : entry.exercises.some(exercise => exercise.status !== 'done') ? ' · частичное выполнение' : ''}</span>
              </span>
            </summary>
            <div className="entry-plan">
              <WorkoutDetails workout={entry} />
              {entry.reflection?.trim() && <div className="saved-reflection"><h3>Как прошла тренировка</h3><p>{entry.reflection}</p></div>}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

export { LoginForm, WorkoutForm, WorkoutDetails, History };
