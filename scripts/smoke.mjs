import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {verifyCloudAccess} from './cloud-check.mjs';
const {chromium}=await import(pathToFileURL(process.env.FORMA_PLAYWRIGHT_MODULE).href);
const target=process.env.BASE_URL;if(!target?.startsWith('https://'))throw Error('A public HTTPS URL is required');
const cloud=await verifyCloudAccess();
const browser=await chromium.launch();const page=await browser.newPage({reducedMotion:'reduce'});const errors=[];page.on('pageerror',()=>errors.push('Browser runtime error'));
try {
 const response=await page.goto(target,{waitUntil:'networkidle'});assert.equal(response.status(),200);
 await page.getByRole('button',{name:'Войти',exact:true}).waitFor();
 for(const width of [320,390,768,1024,1280,1440]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Horizontal overflow at ${width}`);}
 await page.reload({waitUntil:'networkidle'});await page.getByRole('button',{name:'Войти',exact:true}).waitFor();
 await page.getByRole('button',{name:'Регистрация',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill('forma-smoke@example.invalid');await page.getByLabel('Пароль',{exact:true}).fill('sample-one-2026');await page.getByLabel('Повторите пароль',{exact:true}).fill('sample-two-2026');await page.getByRole('button',{name:'Зарегистрироваться',exact:true}).click();await page.getByRole('alert').filter({hasText:'Пароли не совпадают.'}).waitFor();
 console.log('PASS: HTTPS, app load/reload, responsive widths and registration validation');
 if(cloud.accountsVerified){
  const button=name=>page.getByRole('button',{name,exact:true});
  async function login(){await button('Вход').click();await page.getByLabel('Email',{exact:true}).fill(process.env.SMOKE_TEST_EMAIL);await page.getByLabel('Пароль',{exact:true}).fill(process.env.SMOKE_TEST_PASSWORD);await button('Войти').click();await page.getByRole('navigation',{name:'Разделы FORMA'}).waitFor({timeout:30000});}
  await login();await button('Прогресс').click();const before=await page.locator('.history-entry').count();
  await button('Тренировки').click();await page.getByLabel('Тип тренировки',{exact:true}).selectOption('pilates');await page.getByLabel('Сложность',{exact:true}).selectOption('beginner');await page.getByLabel('Интенсивность',{exact:true}).selectOption('low');await button('Собрать тренировку').click();await button('Начать тренировку').click();await page.locator('.runner-view').waitFor();await page.locator('.runner-view [role="checkbox"]').nth(1).click();
  const marker=`FORMA QA ${crypto.randomUUID()}`;await page.getByLabel('Как прошла тренировка?',{exact:true}).fill(marker);await page.waitForTimeout(1200);await button('Завершить и сохранить результат').click();await page.getByText('Тренировка сохранена',{exact:true}).waitFor();assert.equal(await page.locator('.history-entry').count(),before+1);
  await page.reload({waitUntil:'networkidle'});await page.getByRole('navigation',{name:'Разделы FORMA'}).waitFor();await button('Прогресс').click();assert.equal(await page.locator('.history-entry').count(),before+1);await page.locator('.history-entry summary').first().click();await page.getByText(marker,{exact:true}).waitFor();assert.match(await page.locator('.history-entry .entry-facts').first().innerText(),/Измерено:/);
  await button('Выйти').click();await button('Войти').waitFor();await login();await button('Прогресс').click();assert.equal(await page.locator('.history-entry').count(),before+1);await page.locator('.history-entry summary').first().click();await page.getByText(marker,{exact:true}).waitFor();
  const other=await browser.newContext({reducedMotion:'reduce'});try{const p=await other.newPage();await p.goto(target,{waitUntil:'networkidle'});await p.getByLabel('Email',{exact:true}).fill(process.env.SMOKE_TEST_EMAIL_B);await p.getByLabel('Пароль',{exact:true}).fill(process.env.SMOKE_TEST_PASSWORD_B);await p.getByRole('button',{name:'Войти',exact:true}).click();await p.getByRole('navigation',{name:'Разделы FORMA'}).waitFor();await p.getByRole('button',{name:'Прогресс',exact:true}).click();assert.equal(await p.getByText(marker,{exact:true}).count(),0,'Second account must not see the first account result');}finally{await other.close();}
  console.log('PASS: real QA login, generator, manual completion/reflection, cloud save, measured time, reload, logout/login and second-account separation');
 }else console.log('::warning::Authenticated end-to-end smoke not executed: configure all four Actions Secrets for two dedicated empty QA accounts.');
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
