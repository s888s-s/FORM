import React, { useEffect, useState } from 'react';
import { WorkoutDetails } from './legacy';
import { workoutTypes } from '../workouts.js';
import { measuredSeconds, timerRemaining } from '../timer.js';
import { Button, Field, Check, Confirm, clock } from './fitness-ui';
import { Textarea } from './ui/textarea';

function ExerciseTimer({exercise,timer,now,timing,blocked,sessionRunning,hasRunningTimer,onStart,onAction,onConfigure}) {
  const [work,setWork]=useState(timing?.work??exercise.seconds??30);
  const [rest,setRest]=useState(timing?.rest??exercise.restSec??30);
  const [error,setError]=useState('');
  useEffect(()=>{setWork(timing?.work??exercise.seconds??30);setRest(timing?.rest??exercise.restSec??30);},[timing?.work,timing?.rest,exercise.seconds,exercise.restSec]);
  const active=timer?.exerciseId===exercise.id&&timer.status!=='disabled';
  const duration=active?timer.durationSec:Number.isInteger(work)&&work>0?work:30;
  const remaining=active?timerRemaining(timer,now):duration*1000;
  const phase=active&&timer.mode==='rest'?'Отдых':'Упражнение';
  const running=active&&timer.status==='running',paused=active&&timer.status==='paused';
  function start() {if(active&&['running','paused','idle'].includes(timer.status))onAction(running?'pause':'start');else onStart(exercise.id);}
  function configure() {try {onConfigure(exercise.id,work,rest);setError('');}catch(failure){setError(failure.message);}}
  return <section id={`exercise-timer-${exercise.id}`} className={`exercise-timer ${active?'is-active':''}`} aria-label={`Таймер: ${exercise.name}`}>
    <p className="timer-phase" aria-live="polite">{phase}{active&&timer.mode==='exercise'&&timer.sets>1?` · подход ${timer.set} из ${timer.sets}`:''}{active&&timer.sides>1?` · сторона ${timer.side} из ${timer.sides}`:''}{active&&timer.rounds>1?` · круг ${timer.round} из ${timer.rounds}`:''}</p>
    <div className="round-timer" role="timer" aria-live="off" aria-label={`${phase}: осталось ${Math.ceil(remaining/1000)} секунд`}>
      <svg viewBox="0 0 200 200" aria-hidden="true"><circle className="timer-track" cx="100" cy="100" r="91"/><circle className="timer-ring" cx="100" cy="100" r="91" pathLength="1" strokeDasharray="1" strokeDashoffset={1-Math.min(1,remaining/(duration*1000))}/></svg>
      <strong>{clock(Math.ceil(remaining/1000))}</strong>
    </div>
    {active&&timer.status==='finished'&&<p className="timer-finished" role="status">Время вышло</p>}
    <div className="timer-controls">
      <Button type="button" variant="secondary" disabled={blocked||!active} onClick={()=>onAction('reset')}>Сбросить</Button>
      <Button type="button" disabled={blocked||!sessionRunning} onClick={start}>{running?'Пауза':paused?'Продолжить':active&&timer.status==='finished'?'Повторить':'Запустить'}</Button>
      <Button type="button" variant="secondary" disabled={blocked||!active} onClick={()=>onAction('disable')}>Выключить</Button>
    </div>
    <details className="timer-settings"><summary>Настроить время</summary><div className="form-grid"><Field label="Упражнение, секунд" type="number" min={1} max={3600} step={1} value={work} onChange={setWork}/><Field label="Отдых, секунд" type="number" min={0} max={600} step={1} value={rest} onChange={setRest}/></div><Button type="button" variant="secondary" disabled={blocked||hasRunningTimer} onClick={configure}>Применить</Button>{error&&<p className="error" role="alert">{error}</p>}</details>
  </section>;
}

export function SessionRunner({draft,now,controlled,recovery,onRecover,onTakeControl,onPause,onResume,onMark,onReflection,onStartTimer,onConfigureTimer,onTimerAction,onSound,onFinish,onBack}) {
  const [pendingTimer,setPendingTimer]=useState(null);
  const timer=draft.timer,finished=draft.status==='finished',blocked=!controlled||recovery||finished;
  const done=draft.plan.exercises.filter(exercise=>draft.marks[exercise.id]).length;
  useEffect(()=>{if(timer?.sequence&&timer.status==='running')document.getElementById(`exercise-timer-${timer.exerciseId}`)?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});},[timer?.exerciseId]);
  function start(id) {if(timer?.status==='running'&&timer.exerciseId!==id){setPendingTimer(id);return;}onStartTimer(id);}
  return <section className="surface runner-view"><Button variant="secondary" onClick={onBack}>← К тренировкам</Button><h2>{workoutTypes[draft.plan.settings.type]}<span className="plan-duration">план ≈ {draft.plan.settings.duration} минут</span></h2>
    {recovery&&<div className="recovery-box" role="status"><h3>Продолжим занятие?</h3><p>{draft.openedAt==null?'Занятие было на паузе.':'Сохранённое занятие: как учесть перерыв?'}</p><div className="action-row"><Button onClick={()=>onRecover(false)}>Продолжить без перерыва</Button><Button variant="secondary" hidden={draft.openedAt==null} onClick={()=>onRecover(true)}>Учитывать время перерыва</Button></div></div>}
    {!controlled&&!recovery&&<div className="recovery-box" role="status"><p>Занятием управляет другая вкладка.</p><Button onClick={onTakeControl}>Взять управление здесь</Button></div>}
    <div className="session-clock"><strong aria-label={`Время занятия ${clock(measuredSeconds(draft,recovery?(draft.lastSeenAt??now):now))}`}>{clock(measuredSeconds(draft,recovery?(draft.lastSeenAt??now):now))}</strong><span>{draft.status==='in_progress'&&!recovery?'занятие идёт':finished?'результат подготовлен':'пауза'}</span></div>
    <div className="action-row">{draft.status==='in_progress'?<Button variant="secondary" disabled={blocked} onClick={onPause}>Пауза занятия</Button>:!finished&&<Button disabled={blocked} onClick={onResume}>Продолжить занятие</Button>}</div>
    <Check label="Звук по окончании" checked={Boolean(draft.sound)} onChange={onSound} disabled={blocked}/>
    <Confirm pending={pendingTimer?()=>onStartTimer(pendingTimer):null} onCancel={()=>setPendingTimer(null)} title="Перейти к другому упражнению?" description="Текущий отсчёт будет остановлен." actionLabel="Перейти"/>
    <WorkoutDetails disabled={blocked} workout={draft.plan} marks={draft.marks} onMark={(id,checked)=>{if(!blocked)onMark(id,checked);}} renderActions={exercise=><ExerciseTimer exercise={exercise} timer={timer} now={now} timing={draft.timerTimings?.[exercise.id]} blocked={blocked} sessionRunning={draft.status==='in_progress'} hasRunningTimer={timer?.status==='running'} onStart={start} onAction={onTimerAction} onConfigure={onConfigureTimer}/>}/>
    <p className="completion" aria-live="polite"><span className="completion-label">Выполнено</span><strong>{done}</strong><span className="completion-total">из {draft.plan.exercises.length}</span></p>
    <div className="reflection-field"><h3><label htmlFor="session-reflection">Как прошла тренировка?</label></h3><Textarea id="session-reflection" rows={4} maxLength={1000} value={draft.reflection} disabled={blocked} onChange={event=>onReflection(event.target.value)} aria-describedby="session-reflection-hint"/><div className="reflection-meta muted"><span id="session-reflection-hint">Необязательно. Сохранится с результатом.</span><span>{draft.reflection.length}/1000</span></div></div>
    <p className="field-hint muted">{done?'Неполное выполнение тоже можно сохранить.':'Без отметок результат сохранится как прерванный и не увеличит прогресс.'}</p><Button className="primary-action" disabled={!controlled||recovery} onClick={onFinish}>{finished?'Повторить сохранение результата':'Завершить и сохранить результат'}</Button>
  </section>;
}
