import test from 'node:test';
import assert from 'node:assert/strict';
import {performAuth,authErrorMessage,keepVerifiedSession} from '../src/cloud-auth.js';
const redirect='https://example.invalid/FORM/';
test('recovery propagates email service failures instead of reporting a sent email',async()=>{
 const error={status:429,code:'over_email_send_rate_limit'};
 await assert.rejects(performAuth({resetPasswordForEmail:async()=>({error})},{mode:'reset',email:'qa@example.invalid',redirect}),e=>e===error);
 assert.match(authErrorMessage(error,'reset'),/Подождите/);
});
test('a successful recovery request stays neutral about whether an account exists',async()=>{
 let args;const result=await performAuth({resetPasswordForEmail:async(...a)=>{args=a;return {error:null};}},{mode:'reset',email:' qa@example.invalid ',redirect});
 assert.match(result.notice,/Если адрес зарегистрирован/);assert.deepEqual(args,['qa@example.invalid',{redirectTo:redirect}]);
});
test('mismatched registration passwords never reach Supabase',async()=>{
 let called=false;await assert.rejects(performAuth({signUp:async()=>{called=true;}},{mode:'register',password:'one',confirm:'two'}),/Пароли не совпадают/);assert.equal(called,false);
});
test('mail login uses the existing account and the exact public redirect',async()=>{
 let args;await performAuth({signInWithOtp:async a=>{args=a;return {error:null};}},{mode:'code',email:'qa@example.invalid',sent:false,redirect});
 assert.deepEqual(args,{email:'qa@example.invalid',options:{shouldCreateUser:false,emailRedirectTo:redirect}});
});
test('invalid mail codes do not report a successful sign-in',async()=>{
 const error={code:'otp_expired'};await assert.rejects(performAuth({verifyOtp:async()=>({error})},{mode:'code',email:'qa@example.invalid',code:'000000',sent:true}),e=>e===error);
});
test('password recovery only finishes after a successful server update',async()=>{
 const error={status:422};await assert.rejects(performAuth({updateUser:async()=>({error})},{mode:'password',password:'one',confirm:'one'}),e=>e===error);
 const result=await performAuth({updateUser:async()=>({error:null})},{mode:'password',password:'one',confirm:'one'});assert.equal(result.recovered,true);
});
test('login errors never reveal whether the email is registered',()=>{
 assert.equal(authErrorMessage({code:'user_not_found'},'login'),authErrorMessage({code:'invalid_credentials'},'login'));
});
test('only the same previously verified owner survives a transient auth outage',()=>{
 assert.equal(keepVerifiedSession({id:'a'},'a',{status:503}),true);assert.equal(keepVerifiedSession({id:'a'},'b',{status:503}),false);assert.equal(keepVerifiedSession(null,'a',{status:503}),false);assert.equal(keepVerifiedSession({id:'a'},'a',{status:401}),false);
});
