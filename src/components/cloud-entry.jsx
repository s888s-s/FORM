import React,{useEffect,useRef,useState} from 'react';
import {createClient} from '@supabase/supabase-js';
import {FitnessApp} from '../app.jsx';
import {cloudStorage} from '../cloud-store.js';
import {Button,Field} from './fitness-ui';
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const cloudConfigured=Boolean(url&&key);
const client=cloudConfigured?createClient(url,key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
const redirect=()=>new URL(import.meta.env.BASE_URL,location.origin).href;
function AuthForm({recovery,onRecovered}){
 const [mode,setMode]=useState(recovery?'password':'login'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[code,setCode]=useState(''),[sent,setSent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function submit(event){event.preventDefault();setBusy(true);setError('');setNotice('');try{let result;
 if(mode==='register'){if(password!==confirm)throw Error('Пароли не совпадают.');result=await client.auth.signUp({email,password,options:{emailRedirectTo:redirect()}});if(!result.error)setNotice('Проверьте почту и подтвердите адрес для входа.');}
 else if(mode==='reset'){await client.auth.resetPasswordForEmail(email,{redirectTo:redirect()});setNotice('Если адрес зарегистрирован, письмо для восстановления отправлено.');}
 else if(mode==='password'){if(password!==confirm)throw Error('Пароли не совпадают.');result=await client.auth.updateUser({password});if(!result.error){onRecovered();setNotice('Пароль изменён.');}}
 else if(mode==='code'){result=sent?await client.auth.verifyOtp({email,token:code,type:'email'}):await client.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:redirect()}});if(!result.error){setSent(true);setNotice('Проверьте почту: письмо содержит ссылку или код для входа.');}}
 else result=await client.auth.signInWithPassword({email,password});
 if(result?.error)throw result.error;
 }catch(failure){setError(failure.message==='Пароли не совпадают.'?failure.message:mode==='login'?'Не удалось войти. Проверьте email и пароль.':'Не удалось выполнить запрос. Проверьте данные и попробуйте позже.');}finally{setBusy(false);}}
 function change(next){setMode(next);setSent(false);setCode('');setPassword('');setConfirm('');setError('');setNotice('');}
 return <main><section className="surface login"><div className="segmented"><Button variant="ghost" aria-pressed={mode==='login'} onClick={()=>change('login')}>Вход</Button><Button variant="ghost" aria-pressed={mode==='register'} onClick={()=>change('register')}>Регистрация</Button></div><form className="login-fields" onSubmit={submit}>
 {mode!=='password'&&<Field label="Email" type="email" required value={email} onChange={value=>{setEmail(value);setSent(false);setCode('');}}/>}
 {['login','register','password'].includes(mode)&&<Field label="Пароль" type="password" required minLength={8} maxLength={128} value={password} onChange={setPassword}/>}
 {['register','password'].includes(mode)&&<Field label="Повторите пароль" type="password" required minLength={8} maxLength={128} value={confirm} onChange={setConfirm}/>}
 {mode==='code'&&sent&&<Field label="Код из письма" value={code} required minLength={6} maxLength={12} onChange={setCode}/>}
 {error&&<p className="error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}<Button type="submit" disabled={busy}>{busy?'Подождите…':mode==='register'?'Зарегистрироваться':mode==='reset'?'Восстановить пароль':mode==='password'?'Сохранить пароль':mode==='code'&&!sent?'Отправить письмо':'Войти'}</Button>
 </form>{mode!=='password'&&<div className="action-row"><Button variant="ghost" onClick={()=>change(mode==='code'?'login':'code')}>{mode==='code'?'Войти по паролю':'Войти по коду'}</Button><Button variant="ghost" onClick={()=>change('reset')}>Забыли пароль?</Button></div>}</section></main>;
}
function Workspace({user,onSignOut}){
 const [workspace,setWorkspace]=useState(null),[failure,setFailure]=useState(''),[status,setStatus]=useState({pending:false,error:''});const holder=useRef(null);
 useEffect(()=>{let active=true;client.from('forma_workspaces').select('revision,payload').eq('user_id',user.id).maybeSingle().then(({data,error})=>{if(!active)return;if(error){setFailure('Не удалось загрузить данные из облака.');return;}try{const next=cloudStorage(user.id,data,async args=>{const {data:auth,error:authError}=await client.auth.getSession();if(authError||auth.session?.user.id!==user.id)throw Error('Сеанс изменён.');const response=await fetch(`${url}/rest/v1/rpc/forma_save_workspace`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${auth.session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(20000)});const result=await response.json();if(!response.ok)throw result;return result;},setStatus);holder.current=next;setWorkspace(next);}catch(error){setFailure(error.message);}});const unload=event=>{if(holder.current?.status().pending){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',unload);return()=>{active=false;holder.current?.close();holder.current=null;window.removeEventListener('beforeunload',unload);};},[user.id]);
 if(failure)return <main className="surface"><p className="error" role="alert">{failure}</p><Button onClick={()=>location.reload()}>Повторить загрузку</Button><Button onClick={onSignOut}>Выйти</Button></main>;
 if(!workspace)return <main className="surface" role="status">Загрузка вашего профиля…</main>;
 return <><div className="cloud-status" role="status">{status.error|| (status.pending?'Сохранение в облаке…':'Сохранено в облаке')}{status.error&&<><Button variant="ghost" onClick={()=>workspace.retry().catch(()=>{})}>Повторить</Button><Button variant="ghost" onClick={()=>location.reload()}>Загрузить актуальные данные</Button></>}</div><FitnessApp session={{login:user.id,email:user.email}} localStorage={workspace.storage} cloud={workspace} onSignOut={async()=>{await workspace.flush();await onSignOut();}}/></>;
}
export function CloudEntry(){
 const [user,setUser]=useState(null),[ready,setReady]=useState(false),[recovery,setRecovery]=useState(false),[failure,setFailure]=useState('');const serial=useRef(0);
 useEffect(()=>{if(!client)return;let active=true;const verify=async()=>{const turn=++serial.current;try{const {data,error}=await client.auth.getUser();if(active&&turn===serial.current){setUser(error?null:data.user);setReady(true);}}catch{if(active)setFailure('Не удалось проверить вход. Обновите страницу.');}};const {data}=client.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')setRecovery(true);queueMicrotask(verify);});verify();return()=>{active=false;serial.current++;data.subscription.unsubscribe();};},[]);
 if(!client)return <main className="surface"><p role="alert">Облачное подключение ещё не настроено.</p></main>;
 if(failure)return <main className="surface"><p role="alert">{failure}</p></main>;
 if(!ready)return <main className="surface" role="status">Проверка входа…</main>;
 return user&&!recovery?<Workspace key={user.id} user={user} onSignOut={async()=>{const {error}=await client.auth.signOut();if(error)throw error;setUser(null);}}/>:<AuthForm recovery={recovery} onRecovered={()=>setRecovery(false)}/>;
}
