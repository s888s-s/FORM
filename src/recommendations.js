import { exerciseCatalog, exerciseForLevel, createExerciseInstance } from './catalog.js';
import { goalLabels } from './fitness-store.js';
import { periodBounds, addDays } from './progress.js';
export const recommendationVersion = 'forma-local-rules-1';
const clone = value=>structuredClone(value);
function randomSource(seed) {let value=2166136261;for(const char of String(seed))value=Math.imul(value^char.charCodeAt(0),16777619);return()=>{value+=0x6D2B79F5;let x=value;x=Math.imul(x^x>>>15,x|1);x^=x+Math.imul(x^x>>>7,x|61);return((x^x>>>14)>>>0)/4294967296;};}
export function estimatePlanSeconds(plan) {
  const rounds=plan.rounds??1;
  return Math.round((plan.warmup+plan.cooldown)*60+rounds*plan.exercises.reduce((sum,exercise)=>sum+(exercise.sets??1)*((exercise.seconds??exercise.reps*3)*(exercise.sides?2:1)+(exercise.restSec??30))+10,0));
}
export function refreshEstimate(plan) {return {...plan,formatVersion:3,settings:{...plan.settings,duration:Math.min(180,Math.max(5,Math.ceil(estimatePlanSeconds(plan)/60)))}};}
export function profileReadiness(profile) {
  if(!profile.goal||!profile.level||!profile.activity||!profile.preferences.length)return 'Для программы выберите цель, подготовку, повседневную активность и хотя бы один любимый вид тренировки.';
  if(!profile.adultConfirmed||profile.age!=null&&profile.age<18)return 'Персональная программа рассчитана на взрослых. Подтвердите возраст от 18 лет; для несовершеннолетних нужна отдельная методика.';
  if(profile.goal==='strength'&&!profile.preferences.includes('strength'))return 'Для силовой цели добавьте силовой тренинг к предпочтениям. Иначе в выбранных направлениях недостаточно подходящих силовых движений.';
  if(profile.goal==='endurance'&&!profile.preferences.includes('strength'))return 'Для акцента на выносливость добавьте силовой тренинг: в этом разделе каталога находятся и кардиодвижения. Либо измените цель.';
  if(profile.goal==='flexibility'&&!profile.preferences.some(type=>['stretch','yoga'].includes(type)))return 'Для цели гибкости выберите растяжку или йогу. В других выбранных направлениях недостаточно подходящих движений.';
  return '';
}
export function recommendedPlan(profile,type,seed,{cardio=false}={}) {
  const random=randomSource(seed);
  const eligible=exerciseCatalog.filter(ex=>ex.types.includes(type)&&exerciseForLevel(ex,profile.level,profile.equipment));
  if(eligible.length<3)throw Error('Для выбранных предпочтений и инвентаря мало вариантов. Измените условия в профиле.');
  const warmup=profile.duration<=15?2:3,cooldown=2,budget=profile.duration*60;
  const ranked=eligible.map(ex=>({ex,tie:random(),score:(cardio&&ex.directions.includes('cardio')?5:0)+(profile.goal==='flexibility'&&ex.directions.includes('mobility')?3:0)}));
  const selected=[],usedMuscles=new Map();let total=(warmup+cooldown)*60;
  while(ranked.length&&selected.length<12) {
    ranked.sort((a,b)=>(b.score-(usedMuscles.get(b.ex.muscles[0])??0)*2)-(a.score-(usedMuscles.get(a.ex.muscles[0])??0)*2)||a.tie-b.tie);
    const {ex}=ranked.shift();const exercise=createExerciseInstance(ex,profile.level,profile.equipment);
    exercise.sets=type==='strength'&&profile.level!=='beginner'&&profile.duration>=30?2:1;
    const volume=profile.activity==='vigorous' ? 0.75 : profile.activity==='moderate' ? 0.9 : 1;
    exercise.restSec=(profile.level==='beginner'?40:30)+(profile.activity==='vigorous'?15:profile.activity==='moderate'?5:0);
    if(exercise.reps)exercise.reps=Math.max(4,Math.round((profile.level==='beginner'?6:profile.level==='intermediate'?8:10)*volume));
    if(exercise.seconds)exercise.seconds=Math.max(10,Math.round((profile.level==='beginner'?20:30)*volume));
    const cost=exercise.sets*((exercise.seconds??exercise.reps*3)*(exercise.sides?2:1)+exercise.restSec)+10;
    if(total+cost>budget)continue;
    selected.push(exercise);total+=cost;usedMuscles.set(ex.muscles[0],(usedMuscles.get(ex.muscles[0])??0)+1);
  }
  if(selected.length<3)throw Error('В выбранное время не помещается полноценный план. Увеличьте длительность или уменьшите требования к инвентарю.');
  return {id:crypto.randomUUID(),formatVersion:3,settings:{duration:profile.duration,type,level:profile.level,intensity:profile.level==='beginner'?'low':'medium'},warmup,cooldown,rounds:1,warmupMoves:[{name:'Ходьба на месте',instruction:'Начните со спокойных шагов и постепенно разогрейтесь.',reps:20,sides:false},{name:'Круги плечами',instruction:'Медленно вращайте плечами назад.',reps:10,sides:false}],cooldownMoves:[{name:'Спокойное дыхание',instruction:'Замедлитесь, сделайте спокойный вдох и выдох.',reps:5,sides:false}],pace:'Двигайтесь в удобной амплитуде. При боли остановитесь; отдых можно продлить.',exercises:selected,estimatedSeconds:total,source:'recommendation'};
}
export function generateProgram(profile,now=Date.now(),seed='forma') {
  const reason=profileReadiness(profile);if(reason)throw Error(reason);
  const max=profile.level==='beginner'?3:profile.level==='intermediate'?4:5;
  const count=Math.min(profile.days,max);const positions=Array.from({length:count},(_,index)=>Math.floor(index*7/count));
  const preferred=profile.preferences;const strengthPreferred=preferred.includes('strength');const easy=preferred.find(type=>['stretch','yoga','pilates'].includes(type))??'stretch';
  const heavyGoal=['strength','weight','maintain'].includes(profile.goal);
  const week=periodBounds(now,'week',profile.timeZone);let heavyLast=-2;
  const days=Array.from({length:7},(_,index)=>{
    const date=addDays(week.startKey,index);const slot=positions.indexOf(index);
    if(slot<0)return{date,rest:true,label:'Восстановление'};
    let type=preferred[slot%preferred.length];
    if(heavyGoal&&strengthPreferred)type=slot<Math.min(2,count)?'strength':easy;
    if(profile.goal==='flexibility')type=preferred.find(t=>['stretch','yoga'].includes(t))??type;
    if(profile.goal==='endurance'&&strengthPreferred)type=slot<2?'strength':slot===2?'pilates':easy;
    if(type==='strength'&&(index-heavyLast<2||profile.activity==='vigorous'&&slot>=2))type=easy;
    if(type==='strength')heavyLast=index;
    const plan=recommendedPlan(profile,type,`${seed}:${date}`,{cardio:profile.goal==='endurance'&&slot<2});
    return {date,rest:false,type,label:profile.goal==='endurance'&&slot<2?'Акцент на выносливость':null,plan};
  });
  return {id:crypto.randomUUID(),weekStart:week.startKey,profileVersion:profile.version,rulesVersion:recommendationVersion,seed,days,explanation:[`Цель: ${goalLabels[profile.goal].toLowerCase()}.`,`На старте ${count} ${count===1?'занятие':'занятия'} из ${profile.days} доступных дней, до ${profile.duration} минут.`,profile.level==='beginner'?'Начальная подготовка: небольшие дозировки и больше отдыха.':'Нагрузка зависит от выбранной подготовки.',`Включён только доступный инвентарь; дни между нагрузками оставлены для восстановления.`,profile.activity==='vigorous'?'Высокая повседневная активность учтена: часть дней облегчена.':'Повседневная активность учитывается отдельно от опыта тренировок.'],createdAt:new Date(now).toISOString()};
}
export function programTemplates(program) {return program.days.filter(day=>day.plan).map(day=>({...clone(day.plan),id:`${program.id}:${day.date}`,templateId:`${program.id}:${day.date}`,title:`${day.date} · ${day.label??'Моя программа'}`,source:'recommendation',programId:program.id}));}
