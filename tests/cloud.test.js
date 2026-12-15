import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudStorage} from '../src/cloud-store.js';
import {fitnessKey,updateFitnessAccount,freshAccount} from '../src/fitness-store.js';
const id='11111111-1111-4111-8111-111111111111';
test('cloud starts empty, never reads browser history, and coalesces changes atomically',async()=>{const calls=[];const cloud=cloudStorage(id,null,async args=>{calls.push(args);return 1;});updateFitnessAccount(id,a=>({...a,profile:{...a.profile,goal:'habit'}}),cloud.storage);await cloud.flush();assert.equal(calls.length,1);assert.equal(calls[0].body.fitness.profile.goal,'habit');assert.deepEqual(calls[0].body.history,[]);assert.equal(calls[0].expected_revision,0);assert.equal(cloud.status().pending,false);});
test('lost response retains the same mutation identifier on retry',async()=>{const calls=[];const cloud=cloudStorage(id,null,async args=>{calls.push(args);if(calls.length===1)throw Error('network');return 1;});updateFitnessAccount(id,a=>a,cloud.storage);await assert.rejects(cloud.flush());assert.equal(cloud.status().pending,true);await cloud.retry();assert.equal(calls.length,2);assert.equal(calls[0].mutation,calls[1].mutation);assert.equal(cloud.status().pending,false);});
test('revision conflict blocks further mutations and never overwrites newer server data',async()=>{const cloud=cloudStorage(id,{revision:5,payload:{fitness:freshAccount(),history:[]}},async()=>{throw {code:'40001'};});updateFitnessAccount(id,a=>a,cloud.storage);await assert.rejects(cloud.flush(),/другом браузере/);const before=cloud.storage.getItem(fitnessKey);assert.throws(()=>cloud.storage.setItem(fitnessKey,'{}'));assert.equal(cloud.storage.getItem(fitnessKey),before);});
test('closing an account clears its memory and forbids queued updates',async()=>{let finish;const cloud=cloudStorage(id,null,()=>new Promise(resolve=>finish=resolve));updateFitnessAccount(id,a=>a,cloud.storage);const pending=cloud.flush();cloud.close();finish(1);await pending;assert.equal(cloud.storage.getItem(fitnessKey),null);assert.throws(()=>cloud.storage.setItem(fitnessKey,'{}'),/закрыт/);});

test('changes made during an in-flight save are sent next with the acknowledged revision',async()=>{
 const calls=[];let first;const cloud=cloudStorage(id,null,args=>{calls.push(structuredClone(args));return calls.length===1?new Promise(resolve=>first=resolve):Promise.resolve(2);});
 updateFitnessAccount(id,a=>({...a,profile:{...a.profile,goal:'habit'}}),cloud.storage);const saving=cloud.flush();
 updateFitnessAccount(id,a=>({...a,profile:{...a.profile,goal:'strength'}}),cloud.storage);first(1);await saving;
 assert.deepEqual(calls.map(c=>[c.expected_revision,c.body.fitness.profile.goal]),[[0,'habit'],[1,'strength']]);assert.notEqual(calls[0].mutation,calls[1].mutation);assert.equal(cloud.status().pending,false);
});
test('a malformed loaded document is rejected rather than replaced by empty data',()=>{
 for(const loaded of [{revision:0,payload:{}},{revision:null,payload:{fitness:freshAccount(),history:[]}},{revision:0,payload:{fitness:freshAccount(),history:null}}])assert.throws(()=>cloudStorage(id,loaded,()=>{}),/Данные не изменены/);
});
test('an invalid server acknowledgement keeps unsaved data and the retry identifier',async()=>{
 const calls=[];const cloud=cloudStorage(id,null,async args=>{calls.push(args);return calls.length===1?null:1;});updateFitnessAccount(id,a=>a,cloud.storage);await assert.rejects(cloud.flush());assert.equal(cloud.status().pending,true);await cloud.retry();assert.equal(calls[0].mutation,calls[1].mutation);
});
test('two cloud owners never share containers or queued snapshots',async()=>{
 const other='22222222-2222-4222-8222-222222222222',aCalls=[],bCalls=[];
 const a=cloudStorage(id,null,async body=>{aCalls.push(body);return 1;}),b=cloudStorage(other,null,async body=>{bCalls.push(body);return 1;});
 updateFitnessAccount(id,v=>({...v,profile:{...v.profile,goal:'habit'}}),a.storage);await a.flush();
 assert.equal(JSON.parse(b.storage.getItem(fitnessKey)).accounts[id],undefined);assert.equal(b.snapshot().fitness.profile.goal,'');assert.equal(bCalls.length,0);assert.equal(aCalls[0].body.fitness.profile.goal,'habit');a.close();b.close();
});
