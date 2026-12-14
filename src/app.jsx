import {CloudEntry,cloudConfigured} from './components/cloud-entry.jsx';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LoginForm, WorkoutForm } from './components/legacy';
import { ProfileView } from './components/fitness-profile';
import { ProgressView } from './components/fitness-progress';
import { PlanEditor } from './components/fitness-editor';
import { SessionRunner } from './components/fitness-runner';
import { BloomIntro } from './components/bloom-intro';
import { Button, Confirm, Empty, clock, prettyDate } from './components/fitness-ui';
import { readDemoSession, signOutDemo, sessionKey } from './auth.js';
import { initializeAccountHistory, readHistory, saveWorkoutToHistory } from './history.js';
import { fitnessKey, readFitnessAccount, updateFitnessAccount } from './fitness-store.js';
import { makeWorkout, makeRandomWorkout, workoutTypes } from './workouts.js';
import { generateProgram, programTemplates, profileReadiness } from './recommendations.js';
import { statistics, dayKey, periodBounds, materializeGoals, goalProgress, editGoal, notifyGoals } from './progress.js';
import { uid, makeSession, pauseSession, resumeSession, sessionEntry, createWorkoutTimer, advanceWorkoutTimer, transitionTimer, timerRemaining, claimControl, hasControl, controlKey } from './timer.js';
import bloomImage from './assets/forma-bloom.png';

const sections={home:'Главная',workouts:'Тренировки',progress:'Прогресс',profile:'Профиль'};
const weekday=date=>new Intl.DateTimeFormat('ru-RU',{weekday:'long',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`));
const planCopy=plan=>structuredClone(plan);
function Program({program,profile,templates,onSave,onEdit,onStart,onRegenerate,temporary,currentWeek}) {
  if(!program)return null;
  function planFor(day) {const id=`${program.id}:${day.date}`;return templates.find(item=>item.id===id)??{...day.plan,templateId:id,title:`${weekday(day.date)} · ${workoutTypes[day.type]}`};}
  return <section className="weekly-program" aria-labelledby="program-title"><p className="eyebrow">Персональный ритм</p><h3 id="program-title">Ваша неделя</h3><p className="muted">Неделя с {prettyDate(`${program.weekStart}T12:00:00Z`,'UTC')}</p>
    {program.weekStart!==currentWeek&&<p className="success" role="status">Это сохранённая программа другой недели. Можно составить актуальную; прежние планы и результаты останутся.</p>}
    {program.profileVersion!==profile.version&&<p className="success" role="status">Профиль изменён. Можно обновить будущую программу; сохранённые планы и результаты останутся.</p>}
    <details className="explanation"><summary>Почему такой план</summary><ul>{program.explanation.map(text=><li key={text}>{text}</li>)}</ul><p className="field-hint muted">Это стартовый ориентир активности для взрослых, а не медицинское назначение. Нагрузку можно уменьшить.</p></details>
    <div className="week-list">{program.days.map(day=><article className={`week-day ${day.rest?'rest-day':''}`} key={day.date}><div className="day-caption"><h4>{weekday(day.date)}</h4><span>{prettyDate(`${day.date}T12:00:00Z`,'UTC')}</span></div>{day.rest?<p className="muted">Восстановление · спокойный день</p>:<><h4 className="week-workout-title">{day.label??workoutTypes[day.type]}</h4><p className="muted">До {day.plan.settings.duration} минут · {planFor(day).exercises.length} упражнений</p><div className="action-row"><Button variant="secondary" onClick={()=>onEdit(planFor(day))}>Посмотреть и изменить</Button><Button onClick={()=>onStart(planFor(day))}>Начать занятие</Button></div></>}</article>)}</div>
    <div className="action-row">{temporary&&<Button onClick={onSave}>Сохранить программу недели</Button>}<Button variant="secondary" onClick={onRegenerate}>Составить заново</Button></div><p className="field-hint muted">{temporary?'Программа ещё не сохранена.':'Программа сохранена.'}</p>
  </section>;
}
export function FitnessApp({session,onSignOut,localStorage=window.localStorage,cloud=null}) {
  const login=session.login??session.email;
  const [initial]=useState(()=>readFitnessAccount(login,localStorage));
  const [account,setAccount]=useState(initial.account);const accountRef=useRef(account);const [failure,setFailure]=useState(initial.error);const [notice,setNotice]=useState('');
  const [history,setHistory]=useState(()=>initializeAccountHistory(login,localStorage));const [section,setSection]=useState('home');const [workoutView,setWorkoutView]=useState('generator');const [settings,setSettings]=useState({duration:15,type:'',level:'',intensity:''});const previousSelections=useRef(new Map());
  const [editor,setEditor]=useState(null);const [programPreview,setProgramPreview]=useState(null);const [profileStep,setProfileStep]=useState(null);const [profileMount,setProfileMount]=useState(0);
  const [now,setNow]=useState(Date.now());const [recovery,setRecovery]=useState(Boolean(initial.account.draft&&initial.account.draft.status!=='finished'));const recoveryRef=useRef(recovery);
  const [tabId]=useState(()=>{try{let id=sessionStorage.getItem('forma.tab-id.v1');if(!id){id=uid();sessionStorage.setItem('forma.tab-id.v1',id);}return id;}catch{return uid();}});
  const [controlled,setControlled]=useState(()=>Boolean(initial.account.draft&&hasControl(login,initial.account.draft.id,tabId)));
  const [dirty,setDirtyState]=useState(false);const dirtyRef=useRef(false);const [pending,setPending]=useState(null);const [justSaved,setJustSaved]=useState(false);const unsynced=useRef(false);const audio=useRef(null);
  const setDirty=useCallback(value=>{dirtyRef.current=Boolean(value);setDirtyState(Boolean(value));},[]);
  useEffect(()=>{recoveryRef.current=recovery;},[recovery]);
  function assign(next) {accountRef.current=next;setAccount(next);}
  function persist(patch) {
    const pendingDraft=unsynced.current&&!Object.hasOwn(patch,'draft')?{draft:accountRef.current.draft}:{};
    const next=updateFitnessAccount(login,current=>({...current,...pendingDraft,...patch}),localStorage,accountRef.current.revision);
    assign(next);unsynced.current=false;setFailure('');return next;
  }
  function safe(action) {try{const result=action();return result?.catch?result.catch(error=>{setFailure(error.message);return null;}):result;}catch(error){setFailure(error.message);return null;}}
  function guard(action) {if(dirtyRef.current||unsynced.current)setPending(()=>action);else action();}
  function navigate(target,view=null) {if(target===section&&!view)return;guard(()=>{setDirty(false);setSection(target);if(view)setWorkoutView(view);setJustSaved(false);});}
  function editDraft(update) {
    const current=accountRef.current.draft;if(!current)return null;
    if(recoveryRef.current||!hasControl(login,current.id,tabId))throw Error('Сначала восстановите занятие или возьмите управление в этой вкладке.');
    const next=typeof update==='function'?update(current):{...current,...update};
    assign({...accountRef.current,draft:next});unsynced.current=true;
    try {persist({draft:next});return next;}catch(error){setFailure(error.message);return next;}
  }
  function releaseControl(draft) {if(draft&&hasControl(login,draft.id,tabId))try{window.localStorage.removeItem(controlKey(login));}catch{/* Keep the saved result even if lease cleanup is unavailable. */}}
  function prepareAudio() {try {const Audio=window.AudioContext||window.webkitAudioContext;if(Audio){audio.current??=new Audio();audio.current.resume().catch(()=>{});}}catch{/* Visual timer remains available. */}}
  function startExerciseTimer(id) {safe(()=>editDraft(draft=>{if(draft.sound)prepareAudio();return {...draft,timer:transitionTimer(createWorkoutTimer(draft.plan,id,draft.timerTimings),'start')};}));}
  function configureExerciseTimer(id,work,rest) {
    return editDraft(draft=>{if(draft.timer?.status==='running')throw Error('Сначала поставьте таймер на паузу.');const timerTimings={...draft.timerTimings,[id]:{work,rest}};const timer=createWorkoutTimer(draft.plan,id,timerTimings);return {...draft,timerTimings,timer:draft.timer?.exerciseId===id?timer:draft.timer};});
  }
  function beep() {try {if(!audio.current)return;const oscillator=audio.current.createOscillator(),gain=audio.current.createGain();oscillator.connect(gain);gain.connect(audio.current.destination);gain.gain.setValueAtTime(0.06,audio.current.currentTime);gain.gain.exponentialRampToValueAtTime(0.001,audio.current.currentTime+0.35);oscillator.frequency.value=660;oscillator.start();oscillator.stop(audio.current.currentTime+0.35);}catch{/* Visual completion is always available. */}}
  useEffect(()=>{
    const tick=setInterval(()=>{
      const time=Date.now();setNow(time);const draft=accountRef.current.draft;
      if(!draft||recoveryRef.current||draft.status==='finished')return;
      const owns=hasControl(login,draft.id,tabId);setControlled(owns);if(!owns)return;
      if(draft.timer?.status==='running'&&time>=draft.timer.deadline) {
        const timer=advanceWorkoutTimer(draft.timer,time);const shouldSound=draft.sound&&(timer.boundaryCount??0)>(draft.timer.boundaryCount??0);
        const next={...draft,timer};assign({...accountRef.current,draft:next});unsynced.current=true;
        try{persist({draft:next});if(shouldSound)beep();}catch(error){setFailure(error.message);}
      }
    },1000);
    let lastCheckpoint=Date.now();
    const heartbeat=setInterval(()=>{
      const draft=accountRef.current.draft;if(!draft||recoveryRef.current||draft.status==='finished'||!hasControl(login,draft.id,tabId))return;
      try {claimControl(login,draft.id,tabId);if(Date.now()-lastCheckpoint>=15000&&draft.status==='in_progress'){persist({draft:{...draft,lastSeenAt:Date.now()}});lastCheckpoint=Date.now();}}catch(error){setFailure(error.message);}
    },3000);
    function checkpoint() {const draft=accountRef.current.draft;if(draft&&!recoveryRef.current&&draft.status==='in_progress'&&hasControl(login,draft.id,tabId))safe(()=>persist({draft:{...draft,lastSeenAt:Date.now()}}));}
    function storageChanged(event) {
      if(event.key===controlKey(login)){const draft=accountRef.current.draft;setControlled(Boolean(draft&&hasControl(login,draft.id,tabId)));}
      if(event.key===fitnessKey) {const latest=readFitnessAccount(login,localStorage);if(latest.error){setFailure(latest.error);return;}if(latest.account.revision===accountRef.current.revision)return;if(dirtyRef.current||unsynced.current){setFailure('Данные изменились в другой вкладке. Введённые значения оставлены здесь; перед сохранением нужно разрешить конфликт.');return;}assign(latest.account);}
      if(event.key==='forma.workout-history.v1')setHistory(readHistory(login,localStorage));
    }
    function beforeUnload(event) {checkpoint();if(dirtyRef.current||unsynced.current){event.preventDefault();event.returnValue='';}}
    window.addEventListener('storage',storageChanged);window.addEventListener('pagehide',checkpoint);window.addEventListener('beforeunload',beforeUnload);
    return ()=>{clearInterval(tick);clearInterval(heartbeat);window.removeEventListener('storage',storageChanged);window.removeEventListener('pagehide',checkpoint);window.removeEventListener('beforeunload',beforeUnload);releaseControl(accountRef.current.draft);};
  },[login,tabId]);
  useEffect(()=>{if(section!=='progress')return;const goals=materializeGoals(account.goals,Date.now(),account.profile.timeZone);if(JSON.stringify(goals)!==JSON.stringify(account.goals))safe(()=>persist({goals}));},[section,account.goals,account.profile.timeZone,Math.floor(now/60000)]);
  function openEditor(plan) {guard(()=>{setEditor(planCopy(plan));setDirty(false);setSection('workouts');setWorkoutView('editor');setJustSaved(false);});}
  function generate() {safe(()=>{const key=JSON.stringify(settings);const plan=makeWorkout(settings,previousSelections.current.get(key),accountRef.current.profile.equipment);previousSelections.current.set(key,plan.exercises);setEditor(plan);setDirty(false);setWorkoutView('editor');});}
  function blankPlan() {openEditor({id:uid(),formatVersion:3,settings:{duration:10,type:'strength',level:account.profile.level||'beginner',intensity:'low'},warmup:2,cooldown:2,warmupMoves:[],cooldownMoves:[],rounds:1,exercises:[]});}
  function saveTemplate(plan) {
    const id=plan.templateId??plan.id;const saved={...plan,id,templateId:id,updatedAt:new Date().toISOString()};
    persist({templates:[saved,...accountRef.current.templates.filter(item=>item.id!==id)]});setDirty(false);return saved;
  }
  function startPlan(plan) {
    if(!plan.exercises.length)throw Error('Добавьте хотя бы одно упражнение.');
    if(accountRef.current.draft)throw Error('У вас уже есть незавершённое занятие. Сначала продолжите или завершите его.');
    const draft=makeSession(plan);persist({draft});const claimed=claimControl(login,draft.id,tabId);setControlled(claimed);setRecovery(false);recoveryRef.current=false;setDirty(false);setSection('workouts');setWorkoutView('runner');setNotice('');
  }
  function restore(includeGap) {safe(()=>{const draft=accountRef.current.draft;if(!draft)return;if(draft.sound)prepareAudio();if(!claimControl(login,draft.id,tabId)){setRecovery(false);recoveryRef.current=false;setControlled(false);return;}setControlled(true);persist({draft:resumeSession(draft,Date.now(),includeGap)});setRecovery(false);recoveryRef.current=false;});}
  function takeControl() {safe(()=>{const latest=readFitnessAccount(login,localStorage);if(latest.error)throw Error(latest.error);assign(latest.account);const draft=latest.account.draft;if(!draft)return;claimControl(login,draft.id,tabId,window.localStorage,true);setControlled(true);setRecovery(draft.status!=='finished');recoveryRef.current=draft.status!=='finished';});}
  function finish() {safe(async()=>{
    let draft=accountRef.current.draft;if(!draft||recoveryRef.current||!hasControl(login,draft.id,tabId))throw Error('Сначала возьмите управление занятием.');
    const before=readHistory(login,localStorage);if(before.error)throw Error(before.error);
    const entry=before.entries.find(item=>item.id===draft.id)??draft.finishedEntry??sessionEntry(draft);
    draft={...pauseSession(draft),status:'finished',finishedEntry:entry};persist({draft});
    const entries=saveWorkoutToHistory(entry,login,localStorage);setHistory({entries,error:''});
    const goals=notifyGoals(accountRef.current.goals,before.entries.filter(item=>item.id!==entry.id),entries,Date.parse(entry.finishedAt),accountRef.current.profile.timeZone);
    persist({draft:null,goals:goals.goals});releaseControl(draft);setControlled(false);setRecovery(false);recoveryRef.current=false;if(cloud)await cloud.flush();setJustSaved(true);setNotice(goals.reached.length?'Цель достигнута! Ваше новое занятие помогло дойти до ориентира.':'');setSection('progress');setWorkoutView('generator');setDirty(false);
  });}
  function updateProfile(profile,returnHome=false) {
    const next={...profile,version:accountRef.current.profile.version+1,updatedAt:new Date().toISOString()};
    const goals=materializeGoals(accountRef.current.goals,Date.now(),accountRef.current.profile.timeZone);
    persist({profile:next,goals});setDirty(false);setNotice('');if(returnHome)setSection('home');
  }
  function createProgram() {safe(()=>{const profile=accountRef.current.profile;setProgramPreview(generateProgram(profile,Date.now(),`${login}:${dayKey(Date.now(),profile.timeZone)}:${profile.version}`));setSection('workouts');setWorkoutView('program');setNotice('');});}
  function saveProgram() {safe(()=>{if(!programPreview)return;const templates=programTemplates(programPreview);const ids=new Set(templates.map(plan=>plan.id));persist({programs:[programPreview,...accountRef.current.programs.filter(program=>program.id!==programPreview.id)],templates:[...templates,...accountRef.current.templates.filter(plan=>!ids.has(plan.id))]});setProgramPreview(null);setNotice('Программа недели и её планы сохранены.');});}
  function saveGoal(values,id) {
    if(!Number.isInteger(values.target)||values.target<1||values.target>100000)throw Error('Укажите целое количество от 1 до 100000.');
    const time=Date.now(),zone=accountRef.current.profile.timeZone;let goals=accountRef.current.goals;
    if(id)goals=goals.map(goal=>goal.id===id?editGoal(goal,values,time,zone):goal);
    else goals=[...goals,{id:uid(),...values,periods:[],createdAt:new Date(time).toISOString()}];
    persist({goals:materializeGoals(goals,time,zone)});setDirty(false);
  }
  function logout() {guard(()=>safe(()=>{const draft=accountRef.current.draft;if(draft&&!recoveryRef.current&&draft.status==='in_progress'&&hasControl(login,draft.id,tabId))persist({draft:pauseSession(draft)});setDirty(false);return onSignOut();}));}
  const program=programPreview??account.programs[0];const stats=statistics(history.entries,'all',account.profile.timeZone,now);const activeGoal=account.goals.find(goal=>!goal.deleted);const goal=activeGoal?goalProgress(activeGoal,history.entries,now,account.profile.timeZone):null;
  const currentWeek=periodBounds(now,'week',account.profile.timeZone).startKey;
  const statsAvailable=!history.error||history.entries.length>0;
  const nextDay=program?.weekStart===currentWeek?program.days.find(day=>day.plan&&!history.entries.some(entry=>entry.templateId===`${program.id}:${day.date}`&&entry.sessionStatus==='completed')):null;
  function nextPlan() {if(!nextDay)return;const id=`${program.id}:${nextDay.date}`;return account.templates.find(plan=>plan.id===id)??{...nextDay.plan,templateId:id};}
  function goProfile(step=null) {guard(()=>{setProfileStep(step);setProfileMount(value=>value+1);setSection('profile');setDirty(false);});}
  return <><div className="account-bar"><p className="account-profile"><span className="account-email">{session.email??login}</span></p><Button variant="secondary" onClick={logout}>Выйти</Button></div>
    <nav className="section-nav fitness-nav" aria-label="Разделы FORMA">{Object.entries(sections).map(([key,title])=><button type="button" key={key} aria-current={section===key?'page':undefined} onClick={()=>key==='profile'?goProfile():navigate(key)}>{title}</button>)}</nav>
    {failure&&<div className="error" role="alert">{failure}{unsynced.current&&<Button variant="secondary" onClick={()=>safe(()=>persist({draft:accountRef.current.draft}))}>Повторить сохранение черновика</Button>}</div>}{notice&&<p className="success" role="status">{notice}</p>}{history.error&&<p className="error" role="alert">{history.error}</p>}
    {account.draft&&section!=='home'&&!(section==='workouts'&&workoutView==='runner')&&<div className="session-strip"><span>{recovery?'Есть незавершённое занятие':account.draft.status==='paused'?'Занятие на паузе':account.draft.status==='finished'?'Результат ожидает сохранения':'Занятие идёт'}{account.draft.timer?.status==='running'&&!recovery?` · ${clock(Math.ceil(timerRemaining(account.draft.timer,now)/1000))}`:''}</span><Button variant="secondary" onClick={()=>navigate('workouts','runner')}>Продолжить занятие</Button></div>}
    <main>
    {section==='home'&&<section className="surface home-view"><h2>{account.draft?'Продолжим?':nextDay?'Время для себя':'Движение начинается с вас'}</h2>
      <div className="home-primary">{account.draft?<Button className="primary-action" onClick={()=>navigate('workouts','runner')}>Продолжить занятие</Button>:nextDay?<><p>{workoutTypes[nextDay.type]} · до {nextDay.plan.settings.duration} минут</p><Button className="primary-action" onClick={()=>safe(()=>startPlan(nextPlan()))}>Начать рекомендованное занятие</Button></>:profileReadiness(account.profile)?<Button className="primary-action" onClick={()=>goProfile(0)}>Настроить персональную программу</Button>:<Button className="primary-action" onClick={createProgram}>Получить персональную программу</Button>}<Button variant="ghost" onClick={()=>navigate('workouts','generator')}>Создать свою тренировку</Button></div>
      {statsAvailable&&stats.sessions>0&&<div className="home-progress"><div className={`stat-grid home-stats ${stats.knownTime?'':'without-time'}`}><div><strong>{stats.sessions}</strong><span>тренировок</span></div><div><strong>{stats.exercises}</strong><span>упражнений</span></div>{stats.knownTime>0&&<div><strong>{Number((stats.totalSeconds/60).toFixed(1))}</strong><span>минут</span></div>}</div></div>}
      {goal&&statsAvailable&&<div className="home-goal"><span>Текущая цель · {activeGoal.metric==='sessions'?'занятия':activeGoal.metric==='exercises'?'упражнения':'минуты'}</span><strong>{Number(goal.value.toFixed(1))}/{goal.target}</strong><progress value={goal.bar} max={1} aria-label={`Цель выполнена на ${goal.percent}%`}/></div>}
      <div className="action-row home-links"><Button variant="ghost" onClick={()=>navigate('progress')}>Прогресс и цели</Button><Button variant="ghost" onClick={()=>goProfile(3)}>Рассчитать потребность в калориях</Button></div>
    </section>}
    {section==='profile'&&<ProfileView key={profileMount} profile={account.profile} initialStep={profileStep} onDirty={setDirty} onProgram={createProgram} onSave={(profile,returnHome)=>updateProfile(profile,returnHome)} onSkip={profile=>updateProfile(profile,true)}/>}
    {section==='progress'&&<ProgressView onDirty={setDirty} history={history} login={login} profile={account.profile} goals={account.goals} now={now} justSaved={justSaved} onGoalSave={saveGoal} onGoalDelete={id=>safe(()=>persist({goals:accountRef.current.goals.map(goal=>goal.id===id?{...goal,deleted:true,deletedAt:Date.now()}:goal)}))} onRestoreGoal={()=>safe(()=>{const goal=accountRef.current.goals.filter(item=>item.deleted).sort((a,b)=>b.deletedAt-a.deletedAt)[0];if(goal)persist({goals:accountRef.current.goals.map(item=>item.id===goal.id?{...item,deleted:false}:item)});})} onStart={()=>navigate('workouts','generator')}/>}
    {section==='workouts'&&<>
      {!['editor','runner'].includes(workoutView)&&<div className="segmented workout-subnav" aria-label="Мои тренировки">{[['generator','Создать'],['program','Программа недели'],['saved','Сохранённые планы']].map(([value,label])=><Button variant="ghost" key={value} aria-pressed={workoutView===value} onClick={()=>guard(()=>{setWorkoutView(value);setDirty(false);})}>{label}</Button>)}</div>}
      {workoutView==='generator'&&<><WorkoutForm settings={settings} onChange={(key,value)=>setSettings(previous=>({...previous,[key]:value}))} onGenerate={generate}/><div className="action-row"><Button variant="secondary" onClick={()=>safe(()=>openEditor(makeRandomWorkout(account.profile)))}>Случайная тренировка</Button><Button variant="ghost" onClick={blankPlan}>Собрать план с нуля</Button></div></>}
      {workoutView==='editor'&&editor&&<PlanEditor key={editor.id} initialPlan={editor} profile={account.profile} onDirty={setDirty} onSave={saveTemplate} onStart={startPlan} onBack={()=>guard(()=>{setWorkoutView('generator');setDirty(false);})}/>}
      {workoutView==='program'&&<>{program?<Program currentWeek={currentWeek} program={program} profile={account.profile} templates={account.templates} temporary={Boolean(programPreview)} onSave={saveProgram} onRegenerate={createProgram} onEdit={openEditor} onStart={plan=>safe(()=>startPlan(plan))}/>:<section className="surface"><h2>Ваша программа недели</h2><Empty action={profileReadiness(account.profile)?()=>goProfile(0):createProgram} label={profileReadiness(account.profile)?'Заполнить предпочтения':'Составить программу'}>{profileReadiness(account.profile)||'Подберём занятия и дни восстановления под ваш ритм.'}</Empty></section>}</>}
      {workoutView==='saved'&&<section className="surface"><p className="eyebrow">Можно повторить в любой день</p><h2>Ваши планы</h2>{!account.templates.length?<Empty action={()=>setWorkoutView('generator')} label="Создать первый план">Здесь будут ваши сохранённые планы. Они не увеличивают статистику до выполнения.</Empty>:<div className="template-list">{account.templates.map(plan=><article className="template-row" key={plan.id}><h3>{plan.title??workoutTypes[plan.settings.type]}</h3><p className="muted">≈ {plan.settings.duration} мин · {plan.exercises.length} упражнений</p><div className="action-row"><Button variant="secondary" onClick={()=>openEditor(plan)}>Открыть и изменить</Button><Button onClick={()=>safe(()=>startPlan(plan))}>Начать тренировку</Button></div></article>)}</div>}</section>}
      {workoutView==='runner'&&(account.draft?<SessionRunner draft={account.draft} now={now} controlled={controlled} recovery={recovery} onRecover={restore} onTakeControl={takeControl} onPause={()=>safe(()=>editDraft(draft=>pauseSession(draft)))} onResume={()=>safe(()=>editDraft(draft=>resumeSession(draft)))} onMark={(id,checked)=>safe(()=>editDraft(draft=>({...draft,marks:{...draft.marks,[id]:checked}})))} onReflection={reflection=>safe(()=>editDraft({reflection}))} onStartTimer={startExerciseTimer} onConfigureTimer={configureExerciseTimer} onTimerAction={action=>safe(()=>editDraft(draft=>({...draft,timer:transitionTimer(draft.timer,action)})))} onSound={sound=>safe(()=>{if(sound)prepareAudio();editDraft({sound});})} onFinish={finish} onBack={()=>navigate('workouts','generator')}/>:<section className="surface"><Empty action={()=>setWorkoutView('generator')} label="Собрать тренировку">Сейчас нет незавершённого занятия.</Empty></section>)}
    </>}
    </main><Confirm pending={pending} onCancel={()=>setPending(null)}/>
  </>;
}

export default function App() {
  const [session,setSession]=useState(readDemoSession);
  useEffect(()=>{const changed=event=>{if(event.key===sessionKey||event.key===null)setSession(readDemoSession());};window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);},[]);
  return <div className="page"><BloomIntro/><header className="intro"><div className="brand-mark"><p className="wordmark">FORMA</p><img className="brand-bloom" src={bloomImage} alt="" aria-hidden="true" width="104" height="128"/></div><h1>Генератор домашних тренировок</h1></header>{cloudConfigured||import.meta.env.PROD?<CloudEntry/>:session?<FitnessApp key={session.login??session.email} session={session} onSignOut={()=>{signOutDemo();setSession(null);}}/>:<LoginForm onSignedIn={setSession}/>}</div>;
}
