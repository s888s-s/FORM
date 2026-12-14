import { normalizeLogin } from './auth.js';

export const uid = () => crypto.randomUUID();
export function createTimer(durationSec = 30, mode = 'exercise', exerciseId = null) {
  if (!Number.isInteger(durationSec) || durationSec < 1 || durationSec > 3600) throw Error('Укажите целое число секунд от 1 до 3600.');
  return {status:'idle',durationSec,remainingMs:durationSec*1000,deadline:null,mode,exerciseId,runId:uid(),announcedRunId:null};
}
export function timerRemaining(timer, now = Date.now()) { return timer?.status === 'running' ? Math.max(0,timer.deadline-now) : Math.max(0,timer?.remainingMs ?? 0); }
export function transitionTimer(timer, action, now = Date.now()) {
  if (action === 'start') return {...timer,status:'running',runId:timer.status==='paused'?timer.runId:uid(),deadline:now+(timer.status==='paused'?timer.remainingMs:timer.durationSec*1000)};
  if (action === 'pause' && timer.status === 'running') return {...timer,status:'paused',remainingMs:timerRemaining(timer,now),deadline:null};
  if (action === 'reset') return {...timer,...createTimer(timer.durationSec,timer.mode,timer.exerciseId),boundaryCount:0};
  if (action === 'tick' && timer.status === 'running' && now >= timer.deadline) return {...timer,status:'finished',remainingMs:0,deadline:null};
  if (action === 'disable') return {...timer,status:'disabled',deadline:null};
  return timer;
}
export function measuredSeconds(session, now = Date.now()) {
  const intervals = [...session.intervals, ...(session.openedAt == null ? [] : [{start:session.openedAt,end:now}])].sort((a,b)=>a.start-b.start);
  let total=0,end=-Infinity;
  for (const interval of intervals) {const start=Math.max(interval.start,end); if(interval.end>start) total+=interval.end-start; end=Math.max(end,interval.end);}
  return Math.floor(total/1000);
}
export function pauseSession(session, now = Date.now()) {
  return {...session,status:'paused',resumeTimerOnSessionResume:session.timer?.status==='running',openedAt:null,lastSeenAt:now,intervals:session.openedAt == null ? session.intervals : [...session.intervals,{start:session.openedAt,end:Math.max(now,session.openedAt)}],timer:session.timer ? transitionTimer(session.timer,'pause',now) : null};
}
export function resumeSession(session, now = Date.now(), includeGap = false) {
  const intervals = session.openedAt == null ? session.intervals : [...session.intervals,{start:session.openedAt,end:Math.max(session.openedAt,Math.min(now,includeGap?now:session.lastSeenAt??session.openedAt))}];
  let timer=session.timer;
  if(session.resumeTimerOnSessionResume&&timer?.status==='paused') timer=transitionTimer(timer,'start',now);
  else if(session.openedAt!=null&&timer?.status==='running'&&!includeGap) timer={...timer,deadline:now+Math.max(0,timer.deadline-(session.lastSeenAt??session.openedAt))};
  return {...session,status:'in_progress',intervals,openedAt:now,lastSeenAt:now,timer,resumeTimerOnSessionResume:false};
}
export function makeSession(plan, now = Date.now()) { return {id:uid(),plan:structuredClone(plan),templateId:plan.templateId??null,status:'in_progress',startedAt:new Date(now).toISOString(),openedAt:now,lastSeenAt:now,intervals:[],marks:{},reflection:'',timer:null,sound:true}; }

export function createWorkoutTimer(plan, exerciseId, timings = {}) {
  const sequence=[];
  const rounds=Number.isInteger(plan.rounds)&&plan.rounds>=1&&plan.rounds<=8?plan.rounds:1;
  for(let round=1;round<=rounds;round++) for(const exercise of plan.exercises) {
    const work=timings[exercise.id]?.work??exercise.seconds??30;
    const rest=timings[exercise.id]?.rest??exercise.restSec??30;
    if(!Number.isInteger(work)||work<1||work>3600||!Number.isInteger(rest)||rest<0||rest>600) throw Error('Упражнение: 1–3600 секунд; отдых: 0–600 секунд.');
    const sets=exercise.sets??1,sides=exercise.sides?2:1;
    for(let set=1;set<=sets;set++) {
      for(let side=1;side<=sides;side++) sequence.push({exerciseId:exercise.id,mode:'exercise',durationSec:work,set,sets,side,sides,round,rounds});
      if(rest>0) sequence.push({exerciseId:exercise.id,mode:'rest',durationSec:rest,set,sets,round,rounds});
    }
  }
  if(sequence.at(-1)?.mode==='rest') sequence.pop();
  const start=sequence.findIndex(phase=>phase.exerciseId===exerciseId&&phase.mode==='exercise');
  if(start<0) throw Error('Упражнение не найдено в занятии.');
  const phases=sequence.slice(start),first=phases[0];
  return {...createTimer(first.durationSec,first.mode,first.exerciseId),...first,sequence:phases,sequenceIndex:0,boundaryCount:0};
}
export function advanceWorkoutTimer(timer, now = Date.now()) {
  if(timer?.status!=='running'||now<timer.deadline) return timer;
  if(!timer.sequence) return {...transitionTimer(timer,'tick',now),boundaryCount:(timer.boundaryCount??0)+1};
  let current=timer;
  while(current.status==='running'&&now>=current.deadline) {
    const count=(current.boundaryCount??0)+1,index=current.sequenceIndex+1;
    if(index>=current.sequence.length) return {...transitionTimer(current,'tick',now),boundaryCount:count};
    const phase=current.sequence[index];
    current={...createTimer(phase.durationSec,phase.mode,phase.exerciseId),...phase,sequence:current.sequence,sequenceIndex:index,boundaryCount:count,status:'running',deadline:current.deadline+phase.durationSec*1000};
  }
  return current;
}
export function sessionEntry(session, now = Date.now()) {
  const stopped=pauseSession(session,now); const done=session.plan.exercises.some(ex=>session.marks[ex.id]);
  return {...structuredClone(session.plan),id:session.id,sessionId:session.id,templateId:session.templateId,formatVersion:3,startedAt:session.startedAt,finishedAt:new Date(now).toISOString(),savedAt:new Date(now).toISOString(),actualDurationSec:measuredSeconds(stopped,now),sessionStatus:done?'completed':'abandoned',reflection:session.reflection.trim(),exercises:session.plan.exercises.map(ex=>({...ex,status:session.marks[ex.id]?'done':'skipped'}))};
}
export const controlKey = login => `forma.session-control.v1:${encodeURIComponent(normalizeLogin(login))}`;
export function claimControl(login, sessionId, tabId, storage = localStorage, force = false, now = Date.now()) {
  let current; try {current=JSON.parse(storage.getItem(controlKey(login))??'null');} catch {throw Error('Не удалось проверить управление занятием.');}
  if (current && current.tabId !== tabId && current.sessionId === sessionId && !force) return false;
  storage.setItem(controlKey(login),JSON.stringify({tabId,sessionId,expiresAt:now+12000})); return true;
}
export function hasControl(login, sessionId, tabId, storage = localStorage) { try {const value=JSON.parse(storage.getItem(controlKey(login))??'null');return value?.tabId===tabId&&value?.sessionId===sessionId;} catch{return false;} }
