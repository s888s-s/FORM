import React, { useEffect, useRef, useState } from 'react';
import { levels, workoutTypes } from '../workouts.js';
import { goalLabels, activityLabels } from '../fitness-store.js';
import { equipmentLabels } from '../catalog.js';
import { calculateEnergy, roundedCalories, energySources } from '../energy.js';
import { Button, Field, Select, Check, CheckGroup, Confirm } from './fitness-ui';
import { profileReadiness } from '../recommendations.js';

const steps=['Цель','Ритм','Предпочтения'];
const zones={'Europe/Kaliningrad':'Калининград','Europe/Moscow':'Москва','Europe/Samara':'Самара','Asia/Yekaterinburg':'Екатеринбург','Asia/Omsk':'Омск','Asia/Krasnoyarsk':'Красноярск','Asia/Irkutsk':'Иркутск','Asia/Yakutsk':'Якутск','Asia/Vladivostok':'Владивосток','Asia/Magadan':'Магадан','Asia/Kamchatka':'Камчатка','Europe/London':'Лондон','Europe/Berlin':'Берлин','America/New_York':'Нью-Йорк','Asia/Tokyo':'Токио'};
function EnergyNotes({profile,energy}) {
  return <div className="energy-notes"><p className="field-hint muted">Оценка по Mifflin–St Jeor с учётом повседневной активности.</p>
    <p className="source-links"><a href={energySources.mifflin} target="_blank" rel="noreferrer">Исследование Mifflin–St Jeor</a><a href={energySources.activity} target="_blank" rel="noreferrer">Коэффициенты активности</a><a href={energySources.applicability} target="_blank" rel="noreferrer">Ограничения расчёта</a></p>
    <details className="explanation"><summary>Формула и ограничения</summary>
      {energy.available&&<><p>Обмен в покое: {Math.round(energy.rmr/10)*10} ккал в сутки. Формула: 10 × текущий вес в кг + 6,25 × рост в см − 5 × возраст {profile.physiology==='female'?'− 161':'+ 5'}.</p><p>Коэффициент активности: {energy.pal.join('–')}. Для центрального ориентира используется середина — {energy.centralPal.toFixed(3)}. Суточная потребность ≈ обмен в покое × коэффициент. Расход тренировки повторно не прибавляется.</p></>}
      <p>Оценка применяется в возрасте 19–78 лет, вне беременности, грудного вскармливания и необходимости в индивидуальном лечебном питании.</p><p>Желаемый вес не подставляется в формулу. Показано поддержание текущего веса; снижение и набор массы требуют отдельной методики. Это приблизительный информационный расчёт.</p>
    </details>
  </div>;
}

function ProfileEditor({profile,onSave,onSkip,onDirty,onBack,initialStep=0}) {
  const [needActivity]=useState(!profile.activity);const [form,setForm]=useState(()=>structuredClone(profile));const [step,setStep]=useState(initialStep);const [error,setError]=useState('');const [saved,setSaved]=useState(false);const ref=useRef(null);
  useEffect(()=>{setForm(structuredClone(profile));onDirty(false);},[profile.version]);
  function change(key,value) {setForm(previous=>({...previous,[key]:value}));setSaved(false);setError('');onDirty(true);}
  function save(event) {event.preventDefault();try{onSave({...form,onboarding:'complete'},step===2);onDirty(false);setSaved(true);}catch(failure){setError(failure.message);}}
  function goTo(index) {if(ref.current.reportValidity())setStep(index);}
  const energy=calculateEnergy(form);
  const missingEnergyFields=[form.age,form.height,form.weight].some(value=>value==null)||!form.physiology;
  const energyMessage=missingEnergyFields?'Заполните параметры выше.':!form.activity?'Выберите повседневную активность в разделе «Ритм».':energy.reason?.startsWith('Подтвердите применимость:')?'Подтвердите применимость расчёта.':energy.reason;
  return <section className="surface profile-view"><Button variant="ghost" onClick={onBack}>← К профилю</Button><h2>{step===3?'Расчёт калорий':'Настройки программы'}</h2>
    {step<3&&<nav className="wizard-nav" aria-label="Шаги настройки программы">{steps.map((label,index)=><button type="button" key={label} aria-current={step===index?'step':undefined} onClick={()=>goTo(index)}><span>{String(index+1).padStart(2,'0')}</span>{label}</button>)}</nav>}
    {step<3&&<progress className="profile-progress" max={3} value={step+1} aria-label={`Шаг ${step+1} из 3`}/>}
    <form ref={ref} onSubmit={save} className="profile-form">
      {step===0&&<div className="form-grid"><Select label="Основная цель" value={form.goal} onChange={value=>change('goal',value)} options={goalLabels} optional placeholder="Пока не выбрана"/><Select label="Подготовка" value={form.level} onChange={value=>change('level',value)} options={levels} optional placeholder="Пока не выбрана"/><div className="full-span"><Check label="Подтверждаю совершеннолетие" checked={form.adultConfirmed} onChange={value=>change('adultConfirmed',value)}/></div></div>}
      {step===1&&<div className="form-grid"><Select label="Повседневная активность" value={form.activity} onChange={value=>change('activity',value)} options={activityLabels} optional placeholder="Пока не выбрана"/><Field label="Дней в неделю" type="number" min={1} max={7} step={1} required value={form.days} onChange={value=>change('days',value)}/><Field label="Минут на занятие" type="number" min={10} max={60} step={1} required value={form.duration} onChange={value=>change('duration',value)}/><details className="explanation profile-details full-span"><summary>Об активности и календаре</summary><p>Активность вне тренировок: малоподвижная — в основном сидячий день; умеренная — регулярная ходьба; высокая — много физической работы.</p><Select label="Часовой пояс" value={form.timeZone} onChange={value=>change('timeZone',value)} options={{...zones,...(!zones[form.timeZone]?{[form.timeZone]:'Часовой пояс устройства'}:{})}}/></details></div>}
      {step===2&&<><CheckGroup label="Любимые виды тренировок" options={workoutTypes} value={form.preferences} onChange={value=>change('preferences',value)}/><CheckGroup label="Что есть под рукой" options={equipmentLabels} value={form.equipment} onChange={value=>change('equipment',value)}/><p className="field-hint muted">Без выбора инвентаря — только собственный вес.</p></>}
      {step===3&&<><div className="form-grid"><Field label="Возраст, лет" type="number" min={1} max={110} step={1} value={form.age} onChange={value=>change('age',value)}/><Field label="Рост, см" type="number" min={50} max={280} step={0.1} value={form.height} onChange={value=>change('height',value)}/><Field label="Текущий вес, кг" type="number" min={10} max={500} step={0.1} value={form.weight} onChange={value=>change('weight',value)}/><Field label="Желаемый вес, кг" type="number" min={10} max={500} step={0.1} value={form.targetWeight} onChange={value=>change('targetWeight',value)}/><Select label="Вариант формулы" value={form.physiology} onChange={value=>change('physiology',value)} options={{female:'Женский вариант',male:'Мужской вариант'}} optional placeholder="Не указывать"/>{needActivity&&<Select label="Повседневная активность" value={form.activity} onChange={value=>change('activity',value)} options={activityLabels} optional placeholder="Пока не выбрана"/>}</div><Check label="Нет беременности, грудного вскармливания или показаний к лечебному питанию" checked={form.energyApplicable} onChange={value=>change('energyApplicable',value)}/></>}
      {error&&<p className="error" role="alert">{error}</p>}{saved&&<p className="success" role="status">Профиль сохранён</p>}
      <div className="profile-actions">
        {step<3&&<Button className="profile-later" type="button" variant="ghost" onClick={()=>{try{onSkip({...form,onboarding:'skipped'});onDirty(false);}catch(failure){setError(failure.message);}}}>Заполнить позже</Button>}
        {step>0&&step<3&&<Button className="profile-back" type="button" variant="secondary" onClick={()=>setStep(step-1)}>Назад</Button>}
        {step<2?<Button className="profile-next" key="next-step" type="button" onClick={event=>{event.preventDefault();goTo(step+1);}}>Далее</Button>:<Button className="profile-next" key="save-profile" type="submit">Сохранить</Button>}
      </div>
    </form>
    {step===3&&<section className="energy-section" aria-labelledby="energy-title"><h3 id="energy-title">Ваш ориентир</h3>
      {energy.available?<><div className="energy-main"><strong>{roundedCalories(energy.maintenance)}</strong><span>ккал в сутки · поддержание веса</span></div><p className="field-hint muted">Ориентировочный диапазон: {energy.range.map(roundedCalories).join('–')} ккал в сутки.</p></>:<p className="empty-state muted">{energyMessage}</p>}
      <EnergyNotes profile={form} energy={energy}/>
    </section>}
  </section>;
}

export function ProfileView({profile,onSave,onSkip,onDirty,onProgram,initialStep=null}) {
  const [view,setView]=useState(initialStep===null?'overview':initialStep===3?'calories':'edit');
  const [dirty,setDirty]=useState(false);
  const [pending,setPending]=useState(null);
  const energy=calculateEnergy(profile);
  const hasTraining=Boolean(profile.goal||profile.level||profile.activity||profile.preferences.length);
  function changed(value) {setDirty(value);onDirty(value);}
  function show(next) {const action=()=>{changed(false);setView(next);};if(dirty)setPending(()=>action);else action();}
  if(view!=='overview') return <><ProfileEditor key={view} profile={profile} initialStep={view==='calories'?3:0} onDirty={changed} onBack={()=>show('overview')} onSkip={onSkip} onSave={values=>{onSave(values,false);changed(false);setView('overview');}}/><Confirm pending={pending} onCancel={()=>setPending(null)}/></>;
  return <section className="surface profile-view profile-summary"><h2>Ваш профиль</h2>
    {hasTraining?<><dl className="profile-facts">
      <div><dt>Цель</dt><dd>{goalLabels[profile.goal]||'Пока не выбрана'}</dd></div>
      <div><dt>Подготовка</dt><dd>{levels[profile.level]||'Пока не выбрана'}</dd></div>
      <div><dt>Ваш ритм</dt><dd>{profile.days} дн. в неделю · {profile.duration} мин</dd></div>
      <div><dt>Тренировки</dt><dd>{profile.preferences.map(value=>workoutTypes[value]).join(', ')||'Пока не выбраны'}</dd></div>
      <div><dt>Активность</dt><dd>{activityLabels[profile.activity]||'Пока не выбрана'}</dd></div>
      <div><dt>Инвентарь</dt><dd>{profile.equipment.map(value=>equipmentLabels[value]).join(', ')||'Собственный вес'}</dd></div>
    </dl><div className="action-row"><Button variant="secondary" onClick={()=>show('edit')}>Изменить профиль</Button>{!profileReadiness(profile)&&<Button onClick={onProgram}>Получить программу</Button>}</div></>:<div className="empty-state"><p>Профиль пока не заполнен.</p><Button onClick={()=>show('edit')}>Настроить профиль</Button></div>}
    <section className="profile-energy-summary"><h3>Калории</h3>{energy.available?<><div className="energy-main"><strong>{roundedCalories(energy.maintenance)}</strong><span>ккал в сутки · поддержание веса</span></div><p className="field-hint muted">Диапазон {energy.range.map(roundedCalories).join('–')} ккал в сутки</p></>:<p className="muted">Расчёт ещё не заполнен.</p>}{energy.available&&<EnergyNotes profile={profile} energy={energy}/>}<Button variant="secondary" onClick={()=>show('calories')}>{energy.available?'Изменить расчёт':'Рассчитать калории'}</Button></section>
  </section>;
}
