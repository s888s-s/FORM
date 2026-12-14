import test from 'node:test';
import assert from 'node:assert/strict';
import { exerciseCatalog, exerciseForLevel, filterCatalog, createExerciseInstance, legacyExerciseIds } from '../src/catalog.js';
import { makeWorkout } from '../src/workouts.js';
import { calculateEnergy } from '../src/energy.js';
import { fitnessKey, emptyProfile, freshAccount, readFitnessAccount, updateFitnessAccount } from '../src/fitness-store.js';
import { generateProgram, programTemplates, estimatePlanSeconds } from '../src/recommendations.js';
import { dayKey, periodBounds, statistics, materializeGoals, goalProgress, notifyGoals, editGoal } from '../src/progress.js';
import { makeSession, pauseSession, resumeSession, measuredSeconds, sessionEntry, createTimer, transitionTimer, timerRemaining, claimControl, hasControl } from '../src/timer.js';
import { saveWorkoutToHistory, readHistory, historyKey } from '../src/history.js';

const profile = () => ({...structuredClone(emptyProfile),goal:'strength',level:'beginner',activity:'light',days:3,duration:25,preferences:['strength','stretch'],adultConfirmed:true});
function storage(initial={}) {const data=new Map(Object.entries(initial));return{getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};}
const instant=Date.parse('2026-12-13T10:00:00Z');
function result({id='result',done=1,seconds=60,time=instant,status='completed'}={}) {const plan=makeWorkout({duration:10,type:'stretch',level:'beginner',intensity:'low'});return {...plan,id,sessionStatus:status,actualDurationSec:seconds,finishedAt:new Date(time).toISOString(),savedAt:new Date(time).toISOString(),exercises:plan.exercises.map((exercise,index)=>({...exercise,status:index<done?'done':'skipped'}))};}

test('единый каталог: 76 движений, стабильные связи старых индексов, метаданные и доступные варианты',()=>{
  assert.equal(exerciseCatalog.length,76);assert.equal(new Set(exerciseCatalog.map(ex=>ex.id)).size,76);assert.equal(new Set(exerciseCatalog.map(ex=>ex.name)).size,76);
  assert.equal(Object.keys(legacyExerciseIds).length,64);assert.equal(legacyExerciseIds['pilates:0'],legacyExerciseIds['strength:2']);
  for(const exercise of exerciseCatalog){assert.ok(exercise.muscles.length&&exercise.directions.length&&exercise.types.length);assert.ok(exercise.variants.every(variant=>variant.instruction&&Array.isArray(variant.equipment)));}
  const calf=exerciseCatalog.find(ex=>ex.id==='calf-stretch');assert.equal(exerciseForLevel(calf,'advanced',[]),null);
  const band=exerciseCatalog.find(ex=>ex.id==='band-row');assert.equal(exerciseForLevel(band,'advanced',[]),null);assert.ok(exerciseForLevel(band,'beginner',['band']));
});
test('совместные фильтры, пустой поиск и разные позиции одного движения',()=>{
  assert.deepEqual(filterCatalog({query:'несуществующее упражнение'}),[]);
  const found=filterCatalog({muscle:'back',direction:'strength',level:'beginner',equipment:['band']});assert.ok(found.length);assert.ok(found.every(ex=>ex.muscles.includes('back')&&ex.directions.includes('strength')&&exerciseForLevel(ex,'beginner',['band'])));
  const exercise=exerciseCatalog[0],a=createExerciseInstance(exercise,'beginner',['wall']),b=createExerciseInstance(exercise,'beginner',['wall']);assert.notEqual(a.id,b.id);assert.equal(a.exerciseId,b.exerciseId);
});
test('повторный генератор меняет движения, а не только случайные id позиций',()=>{
  const settings={duration:20,type:'strength',level:'advanced',intensity:'high'};const a=makeWorkout(settings),b=makeWorkout(settings,a.exercises);
  assert.notDeepEqual(a.exercises.map(ex=>ex.exerciseId).sort(),b.exercises.map(ex=>ex.exerciseId).sort());
});
test('программа воспроизводима по составу, зависит от профиля и укладывается во время без недоступного инвентаря',()=>{
  const a=generateProgram(profile(),instant,'fixed'),b=generateProgram(profile(),instant,'fixed');
  assert.deepEqual(a.days.map(day=>day.plan?.exercises.map(ex=>ex.exerciseId)),b.days.map(day=>day.plan?.exercises.map(ex=>ex.exerciseId)));
  assert.equal(a.days.filter(day=>day.plan).length,3);assert.equal(a.days.filter(day=>day.type==='strength').length,2);
  for(const day of a.days.filter(day=>day.plan)){assert.ok(estimatePlanSeconds(day.plan)<=25*60);assert.ok(day.plan.exercises.every(ex=>exerciseForLevel(exerciseCatalog.find(item=>item.id===ex.exerciseId),'beginner',[])));}
  const endurance=generateProgram({...profile(),goal:'endurance',level:'intermediate',days:4,duration:30},instant,'fixed');assert.equal(endurance.days.filter(day=>day.plan).length,4);
  assert.notDeepEqual(a.days.map(day=>day.plan?.exercises.map(ex=>ex.exerciseId)),endurance.days.map(day=>day.plan?.exercises.map(ex=>ex.exerciseId)));
  const habit=generateProgram({...profile(),goal:'habit',days:2,duration:15},instant,'fixed');assert.equal(habit.days.filter(day=>day.plan).length,2);
  const templates=programTemplates(a);assert.equal(new Set(templates.map(plan=>plan.id)).size,3);assert.ok(templates.every(plan=>plan.templateId===plan.id));
});
test('неполный профиль и несовершеннолетний не получают взрослую программу',()=>{
  assert.throws(()=>generateProgram({...profile(),adultConfirmed:false},instant),/взрослых/);assert.throws(()=>generateProgram({...profile(),age:17},instant),/взрослых/);assert.throws(()=>generateProgram({...profile(),preferences:[]},instant),/выберите/);
});
test('повседневная активность меняет дозировку и отдых независимо от подготовки',()=>{
  const low=generateProgram(profile(),instant,'same'),high=generateProgram({...profile(),activity:'vigorous'},instant,'same');
  const a=low.days.find(day=>day.plan).plan.exercises[0],b=high.days.find(day=>day.plan).plan.exercises[0];
  assert.ok(b.restSec>a.restSec);assert.ok((b.reps??b.seconds)<(a.reps??a.seconds));
});
test('несовместимые цель и предпочтения дают объяснение вместо одинаковой программы',()=>{
  assert.throws(()=>generateProgram({...profile(),preferences:['yoga']},instant),/силовой цели/);
  assert.throws(()=>generateProgram({...profile(),goal:'flexibility',preferences:['strength']},instant),/гибкости/);
});
test('энергия: эталонные варианты Mifflin, PAL и автоматическая зависимость от параметров',()=>{
  const base={age:30,height:165,weight:60,physiology:'female',activity:'light',energyApplicable:true};const female=calculateEnergy(base);
  assert.equal(female.rmr,1320.25);assert.equal(female.centralPal,1.545);assert.ok(Math.abs(female.tdee-2039.78625)<0.0001);
  const male=calculateEnergy({...base,physiology:'male'});assert.equal(male.rmr-female.rmr,166);assert.ok(calculateEnergy({...base,weight:70}).tdee>female.tdee);
  assert.deepEqual(calculateEnergy({...base,activity:'vigorous'}).pal,[2,2.4]);assert.equal(female.target,null);
});
test('энергия: пропуски, единицы, возраст и область применимости не дают ложных чисел',()=>{
  const base={age:30,height:165,weight:60,physiology:'female',activity:'light',energyApplicable:true};
  for(const patch of [{age:18},{age:79},{weight:null},{height:1.65},{weight:-1},{physiology:''},{activity:'unknown'},{energyApplicable:false},{age:NaN}])assert.equal(calculateEnergy({...base,...patch}).available,false);
});
test('таймер считает от deadline, корректно ставится на паузу, продолжается и сбрасывается',()=>{
  let timer=createTimer(60);timer=transitionTimer(timer,'start',1000);assert.equal(timerRemaining(timer,31000),30000);timer=transitionTimer(timer,'pause',31000);assert.equal(timerRemaining(timer,90000),30000);timer=transitionTimer(timer,'start',100000);assert.equal(timer.deadline,130000);timer=transitionTimer(timer,'tick',200000);assert.equal(timer.status,'finished');assert.equal(timerRemaining(timer,200000),0);assert.equal(transitionTimer(timer,'tick',300000),timer);assert.equal(transitionTimer(timer,'reset').remainingMs,60000);
  assert.throws(()=>createTimer(0));assert.throws(()=>createTimer(3601));
});
test('занятие измеряет фактические интервалы без пауз; таймер не ставит отметки',()=>{
  const plan=makeWorkout({duration:10,type:'stretch',level:'beginner',intensity:'low'});let session=makeSession(plan,1000);session.timer=transitionTimer(createTimer(1),'start',1000);session.timer=transitionTimer(session.timer,'tick',5000);assert.deepEqual(session.marks,{});
  session=pauseSession(session,11000);assert.equal(measuredSeconds(session,999000),10);session=resumeSession(session,21000);assert.equal(measuredSeconds(session,26000),15);
  const entry=sessionEntry({...session,marks:{[plan.exercises[0].id]:true},reflection:'  Моя запись\nДве строки  '},31000);assert.equal(entry.actualDurationSec,20);assert.equal(entry.reflection,'Моя запись\nДве строки');assert.equal(entry.sessionStatus,'completed');assert.equal(sessionEntry(session,31000).sessionStatus,'abandoned');
});
test('восстановление требует выбора учёта перерыва, повтор шаблона создаёт другое занятие',()=>{
  const plan=makeWorkout({duration:10,type:'stretch',level:'beginner',intensity:'low'});const a={...makeSession(plan,1000),lastSeenAt:11000};
  assert.equal(measuredSeconds(resumeSession(a,61000,false),61000),10);assert.equal(measuredSeconds(resumeSession(a,61000,true),61000),60);
  assert.notEqual(makeSession(plan,1000).id,makeSession(plan,1000).id);
  assert.equal(measuredSeconds({...a,openedAt:null,intervals:[{start:0,end:10000},{start:5000,end:15000}]},20000),15);
});
test('одно занятие сохраняется один раз, старое время не подменяется плановыми минутами',()=>{
  const memory=storage();const plan=makeWorkout({duration:10,type:'stretch',level:'beginner',intensity:'low'});const session=makeSession(plan,instant);session.marks={[plan.exercises[0].id]:true};const entry=sessionEntry(session,instant+30000);
  saveWorkoutToHistory(entry,'alice',memory);saveWorkoutToHistory(entry,'alice',memory);const legacy=result({id:'legacy',seconds:null});delete legacy.actualDurationSec;delete legacy.sessionStatus;delete legacy.finishedAt;saveWorkoutToHistory(legacy,'alice',memory);
  const stats=statistics(readHistory('alice',memory).entries,'all','Europe/Moscow',instant+60000);assert.equal(stats.sessions,2);assert.equal(stats.totalSeconds,30);assert.equal(stats.unknownTime,1);
});
test('статистика считает факты и позиции, исключает дубли и нулевое выполнение',()=>{
  const a=result({done:2}),b=result({id:'other',done:0}),c=result({id:'abandoned',done:1,status:'abandoned'});const stats=statistics([a,a,b,c],'all','Europe/Moscow',instant);
  assert.equal(stats.sessions,1);assert.equal(stats.exercises,2);assert.equal(stats.totalSeconds,60);assert.equal(stats.activeDays,1);assert.equal(stats.activeWeeks,1);
});
test('недельные и месячные границы учитывают понедельник, год, високосный февраль и DST',()=>{
  const week=periodBounds(Date.parse('2027-01-03T22:00:00Z'),'week','Europe/Moscow');assert.equal(week.startKey,'2027-01-04');
  const feb=periodBounds(Date.parse('2028-02-29T12:00:00Z'),'month','Europe/Moscow');assert.equal(feb.endKey,'2028-03-01');assert.equal(feb.endAt-feb.startAt,29*86400000);
  const spring=periodBounds(Date.parse('2026-03-08T12:00:00Z'),'week','America/New_York');assert.equal(spring.endAt-spring.startAt,7*86400000-3600000);
  assert.equal(dayKey(Date.parse('2026-12-13T23:30:00Z'),'Europe/Moscow'),'2026-12-14');
});
test('цель учитывает 3/5 и 60%, редактируется, переносится и поздравляет один раз',()=>{
  let goals=materializeGoals([{id:'goal',metric:'sessions',target:5,period:'month',periods:[]}],instant,'Europe/Moscow');const entries=[1,2,3].map(id=>result({id:String(id)}));assert.equal(goalProgress(goals[0],entries,instant,'Europe/Moscow').percent,60);
  const edited=editGoal(goals[0],{metric:'sessions',target:4,period:'month'},instant,'Europe/Moscow');assert.equal(goalProgress(edited,entries,instant,'Europe/Moscow').percent,75);
  const five=[...entries,result({id:'4'}),result({id:'5'})];const notified=notifyGoals(goals,entries,five,instant,'Europe/Moscow');assert.deepEqual(notified.reached,['goal']);assert.deepEqual(notifyGoals(notified.goals,entries,five,instant,'Europe/Moscow').reached,[]);
  const next=Date.parse('2027-01-01T10:00:00Z');assert.equal(goalProgress(notified.goals[0],five,next,'Europe/Moscow').value,0);
  assert.equal(goalProgress(goals[0],[...five,result({id:'6'})],instant,'Europe/Moscow').bar,1);
});
test('секунды суммируются до округления, часовой пояс активной цели остаётся прежним',()=>{
  const goal=materializeGoals([{id:'time',metric:'minutes',target:1,period:'week',periods:[]}],instant,'Europe/Moscow')[0];const progress=goalProgress(goal,[result({id:'a',seconds:31}),result({id:'b',seconds:31})],instant,'America/New_York');assert.equal(progress.value,62/60);assert.equal(progress.cycle.timeZone,'Europe/Moscow');
});
test('редактирование показателя не переписывает условия закрытого периода цели',()=>{
  const previous=Date.parse('2026-11-15T10:00:00Z');let goal=materializeGoals([{id:'goal',metric:'sessions',target:3,period:'month',periods:[]}],previous,'Europe/Moscow')[0];
  goal=materializeGoals([goal],instant,'Europe/Moscow')[0];const changed=editGoal(goal,{metric:'minutes',target:120,period:'month'},instant,'Europe/Moscow');
  assert.equal(changed.periods[0].metric,'sessions');assert.equal(changed.periods[0].target,3);assert.equal(changed.periods[1].metric,'minutes');assert.equal(changed.periods[1].target,120);
  const legacy={...goal,periods:goal.periods.map(({metric,...cycle})=>cycle)};const compatible=editGoal(legacy,{metric:'minutes',target:120,period:'month'},instant,'Europe/Moscow');assert.equal(compatible.periods[0].metric,'sessions');
});
test('новые данные разделены по профилям; повреждение не перезаписывается, старые ключи не меняются',()=>{
  const memory=storage({[historyKey]:'legacy history'});updateFitnessAccount(' ALICE ',account=>({...account,profile:profile()}),memory);assert.equal(readFitnessAccount('alice',memory).account.profile.goal,'strength');assert.equal(readFitnessAccount('bob',memory).account.profile.goal,'');assert.equal(memory.getItem(historyKey),'legacy history');
  const damaged=JSON.stringify({version:1,accounts:{alice:{...freshAccount(),templates:[null]},bob:freshAccount()}});memory.setItem(fitnessKey,damaged);assert.ok(readFitnessAccount('alice',memory).error);assert.throws(()=>updateFitnessAccount('alice',x=>x,memory));assert.equal(memory.getItem(fitnessKey),damaged);updateFitnessAccount('bob',x=>x,memory);assert.deepEqual(JSON.parse(memory.getItem(fitnessKey)).accounts.alice.templates,[null]);
});
test('новые данные защищены от устаревшего сохранения, неизвестной версии и отказа записи',()=>{
  const memory=storage();updateFitnessAccount('alice',x=>x,memory);assert.throws(()=>updateFitnessAccount('alice',x=>x,memory,0),/другой вкладке/);
  const unknown=storage({[fitnessKey]:JSON.stringify({version:9,accounts:{}})});assert.throws(()=>updateFitnessAccount('alice',x=>x,unknown));
  const denied={getItem:()=>null,setItem(){throw Error('Quota');}};assert.throws(()=>updateFitnessAccount('alice',x=>x,denied),/сохранить/);
});
test('две вкладки не получают независимое управление одним занятием без явного перехвата',()=>{
  const memory=storage();assert.equal(claimControl(' ALICE ','session','tab-a',memory),true);assert.equal(claimControl('alice','session','tab-b',memory),false);assert.equal(hasControl('alice','session','tab-a',memory),true);assert.equal(claimControl('alice','session','tab-b',memory,true),true);assert.equal(hasControl('alice','session','tab-a',memory),false);
});

test('случайная тренировка сохраняет подготовку и доступный инвентарь',async()=>{
  const {makeRandomWorkout}=await import('../src/workouts.js');
  const low=makeRandomWorkout({},()=>0),high=makeRandomWorkout({level:'advanced',equipment:[]},()=>0.99999);
  assert.equal(low.settings.duration,10);assert.equal(low.settings.level,'beginner');assert.equal(low.settings.intensity,'low');
  assert.equal(high.settings.duration,60);assert.equal(high.settings.level,'advanced');assert.ok(low.exercises.length&&high.exercises.length);
});
function intervalPlan() {const plan=makeWorkout({duration:10,type:'stretch',level:'beginner',intensity:'low'});return {...plan,rounds:1,exercises:plan.exercises.slice(0,2).map((ex,index)=>({...ex,id:index?'b':'a',sides:false,sets:1,seconds:index?3:2,restSec:1}))};}
test('автопоследовательность: упражнение → отдых → следующее; задержанный tick сохраняет deadlines',async()=>{
  const {createWorkoutTimer,advanceWorkoutTimer}=await import('../src/timer.js');
  let timer=transitionTimer(createWorkoutTimer(intervalPlan(),'a'),'start',1000);
  timer=advanceWorkoutTimer(timer,3500);assert.equal(timer.mode,'rest');assert.equal(timer.deadline,4000);
  timer=advanceWorkoutTimer(timer,4200);assert.equal(timer.exerciseId,'b');assert.equal(timer.deadline,7000);
  timer=advanceWorkoutTimer(timer,10000);assert.equal(timer.status,'finished');assert.equal(timer.boundaryCount,3);
  assert.equal(advanceWorkoutTimer(timer,20000),timer);
});
test('очередь учитывает стороны, подходы, круги и нулевой отдых',async()=>{
  const {createWorkoutTimer}=await import('../src/timer.js');const plan=intervalPlan();plan.exercises=[{...plan.exercises[0],sides:true,sets:2}];plan.rounds=2;
  const timer=createWorkoutTimer(plan,'a');assert.equal(timer.sequence.filter(p=>p.mode==='exercise').length,8);assert.equal(timer.sequence.filter(p=>p.mode==='rest').length,3);
  const noRest=createWorkoutTimer(plan,'a',{a:{work:5,rest:0}});assert.equal(noRest.sequence.length,8);assert.ok(noRest.sequence.every(p=>p.durationSec===5));
});
test('пауза и reset сохраняют очередь, конец не отмечает упражнения',async()=>{
  const {createWorkoutTimer,advanceWorkoutTimer}=await import('../src/timer.js');const plan=intervalPlan();let session=makeSession(plan,1000);
  session.timer=transitionTimer(createWorkoutTimer(plan,'a'),'start',1000);session=pauseSession(session,2000);assert.equal(session.timer.remainingMs,1000);
  session=resumeSession(session,10000);assert.equal(session.timer.deadline,11000);session.timer=advanceWorkoutTimer(session.timer,11500);assert.equal(session.timer.mode,'rest');
  const reset=transitionTimer(session.timer,'reset',12000);assert.equal(reset.sequenceIndex,1);assert.equal(reset.sequence.length,3);assert.equal(reset.status,'idle');
  session.timer=advanceWorkoutTimer(session.timer,20000);assert.deepEqual(session.marks,{});assert.equal(sessionEntry(session,21000).sessionStatus,'abandoned');
});
test('восстановление без перерыва замораживает очередь на checkpoint; с перерывом догоняет время',async()=>{
  const {createWorkoutTimer,advanceWorkoutTimer}=await import('../src/timer.js');const session=makeSession(intervalPlan(),1000);session.lastSeenAt=2000;session.timer=transitionTimer(createWorkoutTimer(session.plan,'a'),'start',1000);
  const without=resumeSession(session,20000,false),withGap=resumeSession(session,20000,true);
  assert.equal(without.timer.deadline,21000);assert.equal(advanceWorkoutTimer(without.timer,20000).mode,'exercise');
  assert.equal(advanceWorkoutTimer(withGap.timer,20000).status,'finished');assert.equal(measuredSeconds(without,20000),1);assert.equal(measuredSeconds(withGap,20000),19);
});
test('повреждённая очередь не портит исправные планы и не затирает хранилище',async()=>{
  const {createWorkoutTimer}=await import('../src/timer.js');const data=storage();const account=freshAccount(),plan=intervalPlan();account.templates=[plan];account.draft=makeSession(plan,instant);account.draft.timer=createWorkoutTimer(plan,'a');account.draft.timer.sequenceIndex=99;
  data.setItem(fitnessKey,JSON.stringify({version:1,accounts:{tester:account}}));const raw=data.getItem(fitnessKey),read=readFitnessAccount('tester',data);
  assert.ok(read.error);assert.equal(read.account.templates.length,1);assert.equal(read.account.draft,null);assert.equal(data.getItem(fitnessKey),raw);
});
