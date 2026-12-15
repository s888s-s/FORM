// Production UI exercised against an explicit in-memory API double, never personal records.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {chromium,webkit}=await import(pathToFileURL(process.env.FORMA_PLAYWRIGHT_MODULE).href);
const target=process.env.UI_BASE_URL??'http://127.0.0.1:4173/FORM/';
assert.equal(new URL(target).hostname,'127.0.0.1','UI fixture tests only run against the local build');
const api='https://eikjvlfyomulahfhgats.supabase.co';
const user={id:'11111111-1111-4111-8111-111111111111',aud:'authenticated',role:'authenticated',email:'forma-ui@example.invalid',email_confirmed_at:new Date().toISOString(),app_metadata:{provider:'email',providers:['email']},user_metadata:{},identities:[],created_at:new Date().toISOString()};
const password=crypto.randomUUID();
const token=[{alg:'HS256',typ:'JWT'},{sub:user.id,role:'authenticated',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'test-only-signature'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
const session=()=>({access_token:token,token_type:'bearer',expires_in:3600,refresh_token:crypto.randomUUID(),user});
let row=null,lostResponse=false;const mutations=[];
async function until(check){for(let n=0;n<100;n++){if(await check())return;await new Promise(r=>setTimeout(r,50));}throw Error('Expected state did not become available');}
const browser=await chromium.launch();const context=await browser.newContext({reducedMotion:'reduce'});const page=await context.newPage();const errors=[];page.on('pageerror',()=>errors.push('UI runtime error'));
page.on('dialog',async dialog=>{if(dialog.type()==='beforeunload')await dialog.accept();else{errors.push('Unexpected browser dialog');await dialog.dismiss();}});
const json=(route,status,body)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
await context.route(`${api}/**`,async route=>{
 const request=route.request(),path=new URL(request.url()).pathname,body=request.postDataJSON();
 if(path==='/auth/v1/token')return body.password===password?json(route,200,session()):json(route,400,{code:'invalid_credentials',msg:'Invalid login credentials'});
 if(path==='/auth/v1/user')return json(route,200,user);
 if(path==='/auth/v1/logout')return json(route,200,{});
 if(path==='/auth/v1/recover')return json(route,429,{code:'over_email_send_rate_limit',msg:'Email rate limit exceeded'});
 if(path==='/rest/v1/forma_workspaces')return json(route,200,row?[{revision:row.revision,payload:row.payload}]:[]);
 if(path==='/rest/v1/rpc/forma_save_workspace'){
   mutations.push(structuredClone(body));
   if(row?.mutation===body.mutation)return json(route,200,row.revision);
   if(body.expected_revision!==(row?.revision??0))return json(route,409,{code:'40001',message:'revision conflict'});
   row={revision:(row?.revision??0)+1,mutation:body.mutation,payload:body.body};
   if(lostResponse){lostResponse=false;return route.abort('failed');}
   return json(route,200,row.revision);
 }
 return json(route,503,{message:'No external auth operation is permitted in UI fixture tests'});
});
const button=name=>page.getByRole('button',{name,exact:true});
async function responsive(screen){for(const width of [320,390,768,1024,1280,1440]){await page.setViewportSize({width,height:1000});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)){const details=await page.locator('body *').evaluateAll(nodes=>nodes.filter(n=>{const r=n.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.left< -1);}).slice(0,8).map(n=>({tag:n.tagName,class:String(n.className),width:n.getBoundingClientRect().width})));throw Error(`${screen}: overflow at ${width}: ${JSON.stringify(details)}`);}}}
async function saved(){await until(()=>row&&!page.isClosed());await page.locator('.cloud-status').waitFor({state:'hidden'});}
async function login(){await button('Вход').click();await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Пароль',{exact:true}).fill(password);await button('Войти').click();await page.getByRole('navigation',{name:'Разделы FORMA'}).waitFor();}
try{
 await until(async()=>{try{return (await fetch(target,{signal:AbortSignal.timeout(1000)})).ok;}catch{return false;}});
 await page.goto(target);await button('Войти').waitFor();await responsive('login');
 await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Пароль',{exact:true}).fill('invalid-test-password');await button('Войти').click();await page.getByRole('alert').filter({hasText:'Проверьте email и пароль'}).waitFor();
 await button('Забыли пароль?').click();await button('Восстановить пароль').click();await page.getByRole('alert').filter({hasText:'Подождите'}).waitFor();assert.equal(await page.getByText('Если адрес зарегистрирован, письмо для восстановления отправлено.',{exact:true}).count(),0);
 await login();await responsive('home');assert.equal(await page.getByText('Сохранено в облаке',{exact:true}).count(),0);
 await button('Создать свою тренировку').click();await page.getByLabel('Тип тренировки',{exact:true}).selectOption('pilates');await page.getByLabel('Сложность',{exact:true}).selectOption('beginner');await page.getByLabel('Интенсивность',{exact:true}).selectOption('low');await button('Собрать тренировку').click();await page.getByRole('heading',{name:'Ваш план',exact:true}).waitFor();await responsive('editor');
 await page.getByLabel('Поиск упражнения',{exact:true}).fill('невозможныйпоиск');await page.getByText('По этим условиям движений нет.',{exact:false}).waitFor();await page.getByLabel('Поиск упражнения',{exact:true}).fill('мост');assert.ok(await page.locator('.catalog-row').count()>0);await page.getByLabel('Поиск упражнения',{exact:true}).fill('');
 await page.getByText('Фильтры каталога',{exact:true}).click();await page.getByLabel('Направление',{exact:true}).selectOption('mobility');assert.ok(await page.locator('.catalog-row').count()>0);await button('Сбросить фильтры').click();
 const exercises=page.locator('.editor-exercises > .exercise'),count=await exercises.count(),firstName=await exercises.first().locator('.exercise-name').innerText();await exercises.first().getByRole('button',{name:/^Опустить:/}).click();assert.equal(await exercises.nth(1).locator('.exercise-name').innerText(),firstName);
 await exercises.first().getByRole('button',{name:'Заменить',exact:true}).click();await page.getByRole('button',{name:/^Заменить на:/}).first().click();assert.equal(await exercises.count(),count);await page.getByRole('button',{name:/^Добавить:/}).first().click();assert.equal(await exercises.count(),count+1);await exercises.last().getByRole('button',{name:/^Удалить:/}).click();assert.equal(await exercises.count(),count);
 const marker=`UI QA ${crypto.randomUUID()}`;await page.getByLabel('Название плана',{exact:true}).fill(marker);await button('Сохранить план').click();await saved();assert.equal(row.payload.history.length,0);
 await button('Начать тренировку').click();await page.locator('.runner-view').waitFor();await saved();await responsive('runner');
 const firstTimer=page.locator('.exercise-timer').first();await firstTimer.getByText('Настроить время',{exact:true}).click();await firstTimer.getByLabel('Упражнение, секунд',{exact:true}).fill('2');await firstTimer.getByLabel('Отдых, секунд',{exact:true}).fill('2');await firstTimer.getByRole('button',{name:'Применить',exact:true}).click();await firstTimer.getByRole('button',{name:'Запустить',exact:true}).click();
 await page.locator('.exercise-timer.is-active .timer-phase').filter({hasText:'Отдых'}).waitFor({timeout:10000});assert.equal(await page.locator('.runner-view .exercise-list [role="checkbox"][data-state="checked"]').count(),0,'timer must not mark exercise done');
 await button('Пауза занятия').click();const paused=await page.locator('.session-clock strong').innerText();await page.waitForTimeout(1200);assert.equal(await page.locator('.session-clock strong').innerText(),paused);await button('Продолжить занятие').click();
 await page.locator('.runner-view [role="checkbox"]').nth(1).click();await saved();
 const reflection=`${marker} <img src=x onerror=alert(1)>`;
 lostResponse=true;await page.getByLabel('Как прошла тренировка?',{exact:true}).fill(reflection);await page.locator('.cloud-status').getByRole('button',{name:'Повторить',exact:true}).waitFor();assert.equal(await page.getByLabel('Как прошла тренировка?',{exact:true}).inputValue(),reflection);
 await page.locator('.cloud-status').getByRole('button',{name:'Повторить',exact:true}).click();await saved();assert.equal(mutations.at(-1).mutation,mutations.at(-2).mutation,'lost response retries the same mutation');
 await page.reload();await button('Продолжить занятие').click();await button('Продолжить без перерыва').click();await page.locator('.runner-view').waitFor();assert.equal(await page.getByLabel('Как прошла тренировка?',{exact:true}).inputValue(),reflection);
 await button('Завершить и сохранить результат').click();await page.getByRole('heading',{name:'Ваш прогресс',exact:true}).waitFor();await saved();assert.equal(row.payload.history.length,1);const entry=row.payload.history[0];assert.equal(entry.reflection,reflection);assert.ok(entry.actualDurationSec>=1&&entry.actualDurationSec<120);assert.equal(new Set(row.payload.history.map(e=>e.id)).size,1);await responsive('progress');
 await page.locator('.history-entry > summary').click();await page.getByText(reflection,{exact:true}).waitFor();assert.equal(await page.locator('.saved-reflection img').count(),0);
 await button('Добавить цель').click();await page.getByLabel('Целевое количество',{exact:true}).fill('2');await button('Сохранить цель').click();await saved();assert.equal(row.payload.fitness.goals.length,1);
 await button('Профиль').click();await button('Настроить профиль').click();await page.getByLabel('Основная цель',{exact:true}).selectOption('habit');await page.getByLabel('Подготовка',{exact:true}).selectOption('beginner');await page.getByRole('checkbox',{name:'Подтверждаю совершеннолетие',exact:true}).click();await button('Далее').click();await page.getByLabel('Повседневная активность',{exact:true}).selectOption('light');await button('Далее').click();await page.getByRole('checkbox',{name:'Пилатес',exact:true}).click();await button('Сохранить').click();await saved();await responsive('profile');
 await button('Рассчитать калории').click();await page.getByLabel('Возраст, лет',{exact:true}).fill('30');await page.getByLabel('Рост, см',{exact:true}).fill('165');await page.getByLabel('Текущий вес, кг',{exact:true}).fill('60');await page.getByLabel('Вариант формулы',{exact:true}).selectOption('female');await page.getByRole('checkbox',{name:'Нет беременности, грудного вскармливания или показаний к лечебному питанию',exact:true}).click();await button('Сохранить').click();await saved();assert.equal(row.payload.fitness.profile.age,30);assert.ok(await page.getByRole('link',{name:'Исследование Mifflin–St Jeor',exact:true}).count()>0);
 await button('Получить программу').click();await button('Сохранить программу недели').click();await saved();assert.equal(row.payload.fitness.programs[0].days.length,7);assert.equal(row.payload.history.length,1);await responsive('weekly program');
 await button('Выйти').click();await button('Войти').waitFor();await login();await button('Прогресс').click();await page.locator('.history-entry').waitFor();assert.equal(await page.locator('.history-entry').count(),1);await page.reload();await page.getByRole('navigation',{name:'Разделы FORMA'}).waitFor();await button('Прогресс').click();assert.equal(await page.locator('.history-entry').count(),1);assert.deepEqual(errors,[]);
 console.log('PASS: production UI with isolated API fixture; wrong password, recovery error, generator/editor/search, timer/rest/pause, manual completion, lost response/retry, reload, history/XSS, goal, profile/calories, weekly program, logout/login; 7 screens × 6 widths');
}finally{await context.close();await browser.close();}
if(process.env.UI_WEBKIT==='1'){
 const safari=await webkit.launch();try{const p=await safari.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});await p.goto(target);await p.getByRole('button',{name:'Войти',exact:true}).waitFor();for(const width of [320,390,768]){await p.setViewportSize({width,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);const colors=await p.locator('button').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).color));assert.equal(colors.some(c=>['rgb(0, 122, 255)','rgb(0, 0, 238)'].includes(c)),false,'native blue button text');}console.log('PASS: WebKit login, narrow layout and explicit button colors');}finally{await safari.close();}
}
