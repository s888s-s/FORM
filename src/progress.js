const formatters = new Map();
export function dayKey(time, timeZone) {
  if (!formatters.has(timeZone)) formatters.set(timeZone,new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}));
  const parts=Object.fromEntries(formatters.get(timeZone).formatToParts(new Date(time)).map(part=>[part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function addDays(key, count) {const date=new Date(`${key}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+count);return date.toISOString().slice(0,10);}
export function zonedMidnight(key,timeZone) {
  const center=Date.parse(`${key}T00:00:00Z`); let low=center-36*3600000,high=center+36*3600000;
  while(high-low>1) {const middle=Math.floor((low+high)/2);if(dayKey(middle,timeZone)<key)low=middle;else high=middle;}
  return high;
}
export function periodBounds(now=Date.now(),period='week',timeZone='Europe/Moscow') {
  const today=dayKey(now,timeZone);let startKey,endKey;
  if(period==='week') {const weekday=new Date(`${today}T12:00:00Z`).getUTCDay();startKey=addDays(today,-((weekday+6)%7));endKey=addDays(startKey,7);}
  else if(period==='month') {startKey=today.slice(0,8)+'01';const date=new Date(`${startKey}T12:00:00Z`);date.setUTCMonth(date.getUTCMonth()+1);endKey=date.toISOString().slice(0,10);}
  else return {startAt:-Infinity,endAt:Infinity,startKey:null,endKey:null,timeZone};
  return {startKey,endKey,startAt:zonedMidnight(startKey,timeZone),endAt:zonedMidnight(endKey,timeZone),timeZone};
}
export function countedEntries(history) {
  const unique=new Map();
  for(const entry of history) if(!unique.has(entry.id))unique.set(entry.id,entry);
  return [...unique.values()].filter(entry=>entry.exercises.some(ex=>ex.status==='done') && (entry.sessionStatus==null||entry.sessionStatus==='completed'));
}
export const entryTime = entry => Date.parse(entry.finishedAt??entry.savedAt);
export function statistics(history,period='all',timeZone='Europe/Moscow',now=Date.now()) {
  const all=countedEntries(history);const bounds=periodBounds(now,period,timeZone);
  const entries=all.filter(entry=>entryTime(entry)>=bounds.startAt&&entryTime(entry)<bounds.endAt);
  const totalSeconds=entries.reduce((sum,entry)=>sum+(entry.actualDurationSec??0),0);
  const knownTime=entries.filter(entry=>entry.actualDurationSec!=null).length;
  const active=new Set(entries.map(entry=>dayKey(entryTime(entry),timeZone)));
  const week=periodBounds(now,'week',timeZone),month=periodBounds(now,'month',timeZone);
  const fourWeekStart=addDays(week.startKey,-21);const weeks=new Set(all.filter(entry=>dayKey(entryTime(entry),timeZone)>=fourWeekStart&&entryTime(entry)<=now).map(entry=>periodBounds(entryTime(entry),'week',timeZone).startKey));
  const today=dayKey(now,timeZone);const activity=Array.from({length:28},(_,index)=>{const date=addDays(today,index-27);return{date,count:all.filter(entry=>dayKey(entryTime(entry),timeZone)===date).length};});
  return {entries,sessions:entries.length,exercises:entries.reduce((sum,entry)=>sum+entry.exercises.filter(ex=>ex.status==='done').length,0),totalSeconds,knownTime,unknownTime:entries.length-knownTime,activeDays:active.size,activeWeeks:weeks.size,last:entries.length?Math.max(...entries.map(entryTime)):null,week:all.filter(entry=>entryTime(entry)>=week.startAt&&entryTime(entry)<week.endAt).length,month:all.filter(entry=>entryTime(entry)>=month.startAt&&entryTime(entry)<month.endAt).length,activity};
}
export function goalCycle(goal,now,timeZone) {
  const existing=goal.periods.find(item=>item.startAt<=now&&now<item.endAt);
  if(existing)return existing;
  const bounds=periodBounds(now,goal.period,timeZone);const previous=goal.periods.filter(item=>item.endAt<=now).sort((a,b)=>b.endAt-a.endAt)[0];
  return {...bounds,startAt:Math.max(bounds.startAt,previous?.endAt??-Infinity),target:goal.target,metric:goal.metric,period:goal.period,notified:false};
}
export function materializeGoals(goals,now,timeZone) {return goals.map(goal=>{const cycle=goalCycle(goal,now,timeZone);return goal.periods.includes(cycle)?goal:{...goal,periods:[...goal.periods,cycle]};});}
export function goalProgress(goal,history,now,timeZone) {
  const cycle=goalCycle(goal,now,timeZone);const entries=countedEntries(history).filter(entry=>entryTime(entry)>=cycle.startAt&&entryTime(entry)<cycle.endAt);
  const metric=cycle.metric??goal.metric;
  const value=metric==='sessions'?entries.length:metric==='exercises'?entries.reduce((sum,e)=>sum+e.exercises.filter(ex=>ex.status==='done').length,0):entries.reduce((sum,e)=>sum+(e.actualDurationSec??0),0)/60;
  return {cycle,value,target:cycle.target,percent:Math.round(value/cycle.target*100),bar:Math.min(1,value/cycle.target)};
}
export function notifyGoals(goals,before,after,now,timeZone) {
  const reached=[];
  const updated=materializeGoals(goals,now,timeZone).map(goal=>{
    if(goal.deleted)return goal;
    const old=goalProgress(goal,before,now,timeZone),next=goalProgress(goal,after,now,timeZone);
    if(old.value<next.target&&next.value>=next.target&&!next.cycle.notified) {reached.push(goal.id);return {...goal,periods:goal.periods.map(cycle=>cycle===next.cycle?{...cycle,notified:true}:cycle)};}
    return goal;
  });return {goals:updated,reached};
}
export function editGoal(existing,values,now,timeZone) {
  existing={...existing,periods:existing.periods.map(cycle=>({...cycle,metric:cycle.metric??existing.metric}))};
  const goal={...existing,...values};
  const current=goalCycle(existing,now,timeZone);
  if(existing.period===values.period)goal.periods=existing.periods.map(cycle=>cycle===current?{...cycle,target:values.target,metric:values.metric}:cycle);
  else goal.periods=existing.periods.filter(cycle=>cycle.endAt<=now);
  if(!goal.periods.some(cycle=>cycle.startAt<=now&&now<cycle.endAt))goal.periods.push({...periodBounds(now,goal.period,timeZone),target:goal.target,metric:goal.metric,period:goal.period,notified:false});
  return goal;
}
