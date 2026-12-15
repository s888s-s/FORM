import assert from 'node:assert/strict';
import {freshAccount} from '../src/fitness-store.js';

export async function verifyCloudAccess(env=process.env) {
 const url=env.VITE_SUPABASE_URL,key=env.VITE_SUPABASE_PUBLISHABLE_KEY;
 assert.ok(url?.startsWith('https://')&&key,'Public Supabase configuration is required');
 async function request(path,{token,method='GET',body}={}){
  const response=await fetch(`${url}${path}`,{method,headers:{apikey:key,...(token?{Authorization:`Bearer ${token}`} : {}),'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const text=await response.text();return {status:response.status,body:text?JSON.parse(text):null};
 }
 const payload={fitness:freshAccount(),history:[]},fakeId=crypto.randomUUID();
 const endpoint=`/rest/v1/forma_workspaces?user_id=eq.${fakeId}`;
 for(const [method,path,body] of [['GET',`${endpoint}&select=user_id`],['POST','/rest/v1/forma_workspaces',{user_id:fakeId,payload}],['PATCH',endpoint,{payload}],['DELETE',endpoint],['POST','/rest/v1/rpc/forma_save_workspace',{expected_revision:0,mutation:crypto.randomUUID(),body:payload}]]){
  const result=await request(path,{method,body});assert.ok([401,403].includes(result.status),`Guest ${method} must be denied`);assert.equal(result.body?.code,'42501','Denial must come from database permissions, not an invalid API key');
 }
 console.log('PASS: real Supabase API denies guest SELECT, INSERT, UPDATE, DELETE and RPC');
 const pairs=[[env.SMOKE_TEST_EMAIL,env.SMOKE_TEST_PASSWORD],[env.SMOKE_TEST_EMAIL_B,env.SMOKE_TEST_PASSWORD_B]];
 if(!pairs.every(p=>p.every(Boolean))){console.log('::warning::Real two-account API checks were not executed: configure two separate QA accounts in Actions Secrets.');return {accountsVerified:false};}
 const accounts=[];
 for(const [email,password] of pairs){
  const result=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});assert.equal(result.status,200,'QA account authentication failed');
  const {access_token:token,user}=result.body;assert.ok(token&&user?.id,'Confirmed QA account required');
  const row=await request(`/rest/v1/forma_workspaces?user_id=eq.${user.id}&select=*`,{token});assert.equal(row.status,200);assert.ok(row.body.length<=1);
  const existing=row.body[0];
  // Refuse to test with a personal profile. Only empty or prior smoke-only workspaces are eligible.
  if(existing){assert.equal(existing.payload.fitness.profile.version,0,'Use a dedicated empty QA account');assert.ok(existing.payload.history.every(e=>e.reflection?.startsWith('FORMA QA ')),'Personal history is not eligible for API tests');}
  accounts.push({id:user.id,token,row:existing});
 }
 const [a,b]=accounts;assert.notEqual(a.id,b.id,'Two distinct QA accounts are required');
 for(const owner of accounts){
  const mutation=crypto.randomUUID(),revision=owner.row?.revision??0,body=owner.row?.payload??structuredClone(payload);
  const args={expected_revision:revision,mutation,body};
  const first=await request('/rest/v1/rpc/forma_save_workspace',{token:owner.token,method:'POST',body:args});assert.equal(first.status,200);assert.equal(first.body,revision+1);
  const retry=await request('/rest/v1/rpc/forma_save_workspace',{token:owner.token,method:'POST',body:args});assert.equal(retry.status,200);assert.equal(retry.body,first.body);
  const stale=await request('/rest/v1/rpc/forma_save_workspace',{token:owner.token,method:'POST',body:{...args,mutation:crypto.randomUUID()}});assert.equal(stale.body?.code,'40001','Stale saves must conflict');
  const invalid=await request('/rest/v1/rpc/forma_save_workspace',{token:owner.token,method:'POST',body:{...args,expected_revision:null,mutation:crypto.randomUUID()}});assert.equal(invalid.body?.code,'22023');
  owner.row=(await request(`/rest/v1/forma_workspaces?user_id=eq.${owner.id}&select=*`,{token:owner.token})).body[0];
 }
 for(const [owner,other] of [[a,b],[b,a]]){
  const path=`/rest/v1/forma_workspaces?user_id=eq.${owner.id}`;
  const read=await request(`${path}&select=user_id`,{token:other.token});assert.equal(read.status,200);assert.equal(read.body.length,0,'Foreign row must be invisible');
  const insert=await request('/rest/v1/forma_workspaces',{token:other.token,method:'POST',body:{user_id:owner.id,payload:owner.row.payload}});assert.equal(insert.status,403,'Foreign INSERT must be rejected');
  const update=await request(path,{token:other.token,method:'PATCH',body:{payload:owner.row.payload}});assert.equal(update.status,200);assert.equal(update.body.length,0,'Foreign UPDATE must affect no rows');
  const removed=await request(path,{token:other.token,method:'DELETE'});
  if(removed.body?.length){await request('/rest/v1/forma_workspaces',{token:owner.token,method:'POST',body:owner.row});throw Error('Foreign DELETE was permitted; QA snapshot restored, release must stop');}
  assert.equal(removed.status,200);assert.equal(removed.body.length,0,'Foreign DELETE must affect no rows');
  const unchanged=await request(`${path}&select=revision`,{token:owner.token});assert.equal(unchanged.body[0]?.revision,owner.row.revision);
 }
 console.log('PASS: real A/B API owner CRUD isolation, own save/read, retry idempotence, concurrent revision conflict and null validation');
 return {accountsVerified:true};
}
