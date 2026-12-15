import { freshAccount, fitnessKey, readFitnessAccount } from './fitness-store.js';
import { historyKey, readHistory } from './history.js';
export function cloudStorage(userId, loaded, save, notify=()=>{}) {
  if (!userId || loaded && (!Number.isSafeInteger(loaded.revision) || loaded.revision<0 || !loaded.payload || typeof loaded.payload.fitness!=='object' || loaded.payload.fitness===null || !Array.isArray(loaded.payload.history))) throw Error('Не удалось прочитать сохранённый профиль. Данные не изменены.');
  let revision=loaded?.revision??0, closed=false, running=null, retry=null, error='', dirty=false;
  const values=new Map([[fitnessKey,JSON.stringify({version:1,accounts:{[userId]:loaded?.payload?.fitness??freshAccount()}})],[historyKey,JSON.stringify({version:2,accounts:{[userId]:loaded?.payload?.history??[]}})]]);
  const status=()=>({pending:dirty||Boolean(running)||Boolean(retry),error});
  const publish=()=>{if(!closed)notify(status());};
  const storage={getItem:key=>values.get(key)??null,setItem(key,value){if(closed)throw Error('Сеанс закрыт.');if(error)throw Error(error);if(![fitnessKey,historyKey].includes(key))throw Error('Недопустимый ключ облачных данных.');values.set(key,value);dirty=true;publish();queueMicrotask(()=>flush().catch(()=>{}));},removeItem:key=>values.delete(key)};
  const validFitness=readFitnessAccount(userId,storage),validHistory=readHistory(userId,storage);
  if(validFitness.error||validHistory.error)throw Error(validFitness.error||validHistory.error);
  function snapshot(){return {fitness:JSON.parse(values.get(fitnessKey)).accounts[userId],history:JSON.parse(values.get(historyKey)).accounts[userId]};}
  async function flush(){
    if(closed)throw Error('Сеанс закрыт.');if(running)return running;if(error)throw Error(error);
    running=(async()=>{while(dirty||retry){if(closed)return;if(!retry){retry={expected_revision:revision,mutation:crypto.randomUUID(),body:snapshot()};dirty=false;}
      try{const next=await save(retry);if(closed)return;if(!Number.isSafeInteger(next)||next!==revision+1)throw Error('Invalid save acknowledgement');revision=next;retry=null;}catch(failure){error=failure.code==='40001'?'Данные изменились в другом браузере. Перезагрузите страницу; текущие правки остаются здесь.':'Не удалось сохранить. Проверьте соединение и повторите.';throw Error(error);}
    }})().finally(()=>{running=null;publish();});publish();return running;
  }
  return {storage,flush,status,retry(){error='';return flush();},close(){closed=true;values.clear();},snapshot};
}
