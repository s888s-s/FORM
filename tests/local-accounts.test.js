import test from 'node:test';
import assert from 'node:assert/strict';
import { accountsKey, registerLocalAccount, signInLocalAccount, ensureDemoAccount, passwordIterations } from '../src/accounts.js';
import { readDemoSession, signOutDemo, sessionKey, demoCredentials } from '../src/auth.js';
const password='test-account-password';
function memory() {const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};}

test('локальная регистрация, reload хранилища и вход только с правильным паролем',async()=>{
  const storage=memory();
  await registerLocalAccount(' Person@Example.com ',password,password,storage);
  const raw=storage.getItem(accountsKey),record=JSON.parse(raw).accounts['person@example.com'];
  assert.equal(raw.includes(password),false);assert.equal(record.hash.length,64);assert.equal(record.salt.length,32);assert.equal(record.iterations,passwordIterations);
  assert.equal(readDemoSession(storage),null);
  await assert.rejects(signInLocalAccount('person@example.com','wrong-password',storage),/Неверный пароль/);
  assert.equal(readDemoSession(storage),null);assert.equal(storage.getItem(accountsKey),raw);
  await signInLocalAccount('PERSON@example.com',password,storage);assert.equal(readDemoSession(storage).login,'person@example.com');
  signOutDemo(storage);await signInLocalAccount('person@example.com',password,storage);assert.ok(readDemoSession(storage));
});
test('проверки регистрации: идентификатор, подтверждение, длина, повтор и отсутствие аккаунта',async()=>{
  const storage=memory();
  await assert.rejects(registerLocalAccount('!!',password,password,storage),/Введите email/);
  await assert.rejects(registerLocalAccount('test','short','short',storage),/8 до 128/);
  await assert.rejects(registerLocalAccount('test',password,'different',storage),/не совпадают/);
  await assert.rejects(registerLocalAccount(demoCredentials.login,password,password,storage),/демопрофилем/);
  await assert.rejects(signInLocalAccount('missing',password,storage),/не найден/);assert.equal(storage.getItem(accountsKey),null);
  await registerLocalAccount('Test',password,password,storage);
  await assert.rejects(registerLocalAccount('TEST',password,password,storage),/уже существует/);
});
test('одинаковые пароли имеют разные соли; параллельная регистрация сохраняет оба аккаунта',async()=>{
  const storage=memory();
  await Promise.all([registerLocalAccount('first',password,password,storage),registerLocalAccount('second',password,password,storage)]);
  const records=JSON.parse(storage.getItem(accountsKey)).accounts;
  assert.equal(Object.keys(records).length,2);assert.notEqual(records.first.salt,records.second.salt);assert.notEqual(records.first.hash,records.second.hash);
});
test('повреждённые аккаунты не перезаписываются, отказ записи не выдаёт сеанс',async()=>{
  const storage=memory();storage.setItem(accountsKey,'broken');
  await assert.rejects(registerLocalAccount('test',password,password,storage),/прочитать/);assert.equal(storage.getItem(accountsKey),'broken');
  storage.removeItem(accountsKey);await registerLocalAccount('test',password,password,storage);
  const raw=storage.getItem(accountsKey),blocked={...storage,setItem:()=>{throw Error('quota');}};
  await assert.rejects(signInLocalAccount('test',password,blocked),/сохранить вход/);assert.equal(storage.getItem(sessionKey),null);assert.equal(storage.getItem(accountsKey),raw);
});
test('демозаполнение создаёт только зарезервированный демопрофиль без автоматического входа',async()=>{
  const storage=memory();await ensureDemoAccount(storage);const raw=storage.getItem(accountsKey);await ensureDemoAccount(storage);
  assert.equal(storage.getItem(accountsKey),raw);assert.equal(readDemoSession(storage),null);
  await signInLocalAccount(demoCredentials.login,demoCredentials.password,storage);assert.equal(readDemoSession(storage).login,demoCredentials.login);
});

test('один зарегистрированный email открывает один профиль по паролю и по коду',async()=>{
  const {requestLocalCode,signInLocalCode}=await import('../src/accounts.js');
  const storage=memory(),now=Date.parse('2026-12-14T10:00:00Z');
  await registerLocalAccount('code@example.com',password,password,storage);
  const challenge=requestLocalCode(' CODE@example.com ',storage,now);
  assert.throws(()=>signInLocalCode(challenge,challenge.code==='000000'?'111111':'000000',storage,now),/Неверный код/);
  assert.throws(()=>signInLocalCode(challenge,challenge.code,storage,challenge.expiresAt),/истёк/);
  assert.equal(readDemoSession(storage),null);
  const coded=signInLocalCode(challenge,challenge.code,storage,now);signOutDemo(storage);
  const byPassword=await signInLocalAccount('code@example.com',password,storage);
  assert.equal(coded.login,byPassword.login);assert.equal(coded.method,'email-code');
  const record=JSON.parse(storage.getItem(accountsKey)).accounts['code@example.com'];assert.equal(Object.hasOwn(record,'code'),false);
});
test('код требует существующий email, повреждение реестра не затирается',async()=>{
  const {requestLocalCode,signInLocalCode}=await import('../src/accounts.js');const storage=memory();
  assert.throws(()=>requestLocalCode('username',storage),/email/);
  assert.throws(()=>requestLocalCode('missing@example.com',storage),/не найден/);assert.equal(storage.getItem(accountsKey),null);
  assert.throws(()=>signInLocalCode(null,'123456',storage),/Сначала/);
  storage.setItem(accountsKey,'broken');assert.throws(()=>requestLocalCode('test@example.com',storage),/прочитать/);assert.equal(storage.getItem(accountsKey),'broken');
});
test('демозаполнение кода создаёт отдельный email без автоматического входа',async()=>{
  const {requestLocalCode,signInLocalCode}=await import('../src/accounts.js');const storage=memory();
  await ensureDemoAccount(storage,'email-code');assert.equal(readDemoSession(storage),null);
  const challenge=requestLocalCode(demoCredentials.email,storage);signInLocalCode(challenge,challenge.code,storage);
  assert.equal(readDemoSession(storage).login,demoCredentials.email);
  const registry=JSON.parse(storage.getItem(accountsKey));assert.ok(registry.accounts[demoCredentials.email]);assert.equal(Object.hasOwn(registry.accounts,demoCredentials.login),false);
});
