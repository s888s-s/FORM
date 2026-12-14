import React, { useId } from 'react';
import { AlertDialog } from 'radix-ui';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { NativeSelect } from './ui/native-select';

export { Button };
export function Field({label,value,onChange,type='text',hint,...props}) {
  const id=useId();return <div className="field"><label htmlFor={id}>{label}</label><input id={id} type={type} value={value??''} onChange={event=>onChange(type==='number'?(event.target.value===''?null:Number(event.target.value)):event.target.value)} {...props}/>{hint&&<small className="field-hint muted">{hint}</small>}</div>;
}
export function Select({label,value,onChange,options,placeholder='Выберите из списка',optional=false,...props}) {
  const id=useId();return <div className="field"><label htmlFor={id}>{label}</label><NativeSelect id={id} value={value} onChange={event=>onChange(event.target.value)} {...props}><option value="" disabled={!optional}>{placeholder}</option>{Object.entries(options).map(([key,text])=><option key={key} value={key}>{text}</option>)}</NativeSelect></div>;
}
export function Check({label,checked,onChange,...props}) {const id=useId();return <label className="check-option" htmlFor={id}><Checkbox id={id} checked={checked} onCheckedChange={value=>onChange(value===true)} {...props}/><span>{label}</span></label>;}
export function CheckGroup({label,options,value,onChange}) {return <fieldset className="check-group"><legend>{label}</legend><div className="choice-grid">{Object.entries(options).map(([key,text])=><Check key={key} label={text} checked={value.includes(key)} onChange={checked=>onChange(checked?[...value,key]:value.filter(item=>item!==key))}/>)}</div></fieldset>;}
export function Confirm({pending,onCancel,title='Есть несохранённые изменения',description='Введённые данные ещё не сохранены. Выйти из этой формы?',actionLabel='Выйти без сохранения'}) {return <AlertDialog.Root open={Boolean(pending)} onOpenChange={open=>{if(!open)onCancel();}}><AlertDialog.Portal><AlertDialog.Overlay className="dialog-overlay"/><AlertDialog.Content className="dialog-content"><AlertDialog.Title>{title}</AlertDialog.Title><AlertDialog.Description>{description}</AlertDialog.Description><div className="action-row"><AlertDialog.Cancel asChild><Button variant="secondary" onClick={onCancel}>Остаться</Button></AlertDialog.Cancel><AlertDialog.Action asChild><Button onClick={()=>{const action=pending;onCancel();action?.();}}>{actionLabel}</Button></AlertDialog.Action></div></AlertDialog.Content></AlertDialog.Portal></AlertDialog.Root>;}
export const prettyDate = (date,zone) => new Intl.DateTimeFormat('ru-RU',{timeZone:zone,day:'numeric',month:'long'}).format(new Date(date));
export function clock(seconds) {const safe=Math.max(0,Math.floor(seconds));return `${String(Math.floor(safe/60)).padStart(2,'0')}:${String(safe%60).padStart(2,'0')}`;}
export function Empty({children,action,label}) {return <div className="empty-state"><p className="muted">{children}</p>{action&&<Button onClick={action}>{label}</Button>}</div>;}
