// Server errors must reach the form; a queued request is not a delivered email.
export async function performAuth(auth, {mode,email,password,confirm,code,sent,redirect}) {
  if (['register','password'].includes(mode) && password !== confirm) throw Error('Пароли не совпадают.');
  const address=email?.trim();
  let result, notice='';
  if (mode==='register') {
    result=await auth.signUp({email:address,password,options:{emailRedirectTo:redirect}});
    notice='Проверьте почту и подтвердите адрес для входа.';
  } else if (mode==='reset') {
    result=await auth.resetPasswordForEmail(address,{redirectTo:redirect});
    notice='Если адрес зарегистрирован, письмо для восстановления отправлено.';
  } else if (mode==='password') {
    result=await auth.updateUser({password});
    notice='Пароль изменён.';
  } else if (mode==='code') {
    result=sent
      ? await auth.verifyOtp({email:address,token:code.trim(),type:'email'})
      : await auth.signInWithOtp({email:address,options:{shouldCreateUser:false,emailRedirectTo:redirect}});
    notice=sent?'':'Проверьте почту: письмо содержит ссылку или код для входа.';
  } else result=await auth.signInWithPassword({email:address,password});
  if (result?.error) throw result.error;
  return {notice,sent:mode==='code',recovered:mode==='password'};
}

export function authErrorMessage(failure,mode) {
  if (failure.message==='Пароли не совпадают.') return failure.message;
  if (mode==='login') return 'Не удалось войти. Проверьте email и пароль.';
  if (failure.code==='email_address_not_authorized') return 'Отправка писем пока недоступна для этого адреса. Попробуйте позже.';
  if (failure.status===429 || failure.code==='over_email_send_rate_limit') return 'Слишком много попыток. Подождите и попробуйте снова.';
  return 'Не удалось выполнить запрос. Проверьте данные и соединение, затем попробуйте снова.';
}

export function keepVerifiedSession(user,expectedId,error) {
  return Boolean(user && user.id===expectedId && error && (!error.status || error.status>=500));
}
