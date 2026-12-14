import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.FORMA_PLAYWRIGHT_MODULE).href);
const target=process.env.BASE_URL;if(!target?.startsWith('https://'))throw Error('A public HTTPS URL is required');
const browser=await chromium.launch();const page=await browser.newPage({reducedMotion:'reduce'});const errors=[];page.on('pageerror',()=>errors.push('Browser runtime error'));
try {
 const response=await page.goto(target,{waitUntil:'networkidle'});assert.equal(response.status(),200);
 await page.getByRole('button',{name:'Войти',exact:true}).waitFor();
 for(const width of [320,390,1280]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`Horizontal overflow at ${width}`);}
 await page.reload({waitUntil:'networkidle'});await page.getByRole('button',{name:'Войти',exact:true}).waitFor();
 await page.getByRole('button',{name:'Регистрация',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill('forma-smoke@example.invalid');await page.getByLabel('Пароль',{exact:true}).fill('sample-one-2026');await page.getByLabel('Повторите пароль',{exact:true}).fill('sample-two-2026');await page.getByRole('button',{name:'Зарегистрироваться',exact:true}).click();await page.getByRole('alert').filter({hasText:'Пароли не совпадают.'}).waitFor();
 console.log('PASS: HTTPS, app load/reload, responsive widths and registration validation');
 if(process.env.SMOKE_TEST_EMAIL&&process.env.SMOKE_TEST_PASSWORD){
  await page.getByRole('button',{name:'Вход',exact:true}).click();await page.getByLabel('Email',{exact:true}).fill(process.env.SMOKE_TEST_EMAIL);await page.getByLabel('Пароль',{exact:true}).fill(process.env.SMOKE_TEST_PASSWORD);await page.getByRole('button',{name:'Войти',exact:true}).click();await page.getByRole('navigation',{name:'Разделы FORMA'}).waitFor({timeout:30000});await page.reload({waitUntil:'networkidle'});await page.getByRole('navigation',{name:'Разделы FORMA'}).waitFor({timeout:30000});console.log('PASS: test account login and session reload');
 }else console.log('::warning::Authenticated smoke not executed: set SMOKE_TEST_EMAIL and SMOKE_TEST_PASSWORD for a separate test account.');
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
