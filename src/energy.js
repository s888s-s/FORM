export const activityFactors = { light:[1.40,1.69], moderate:[1.70,1.99], vigorous:[2.00,2.40] };
export const energySources = { mifflin:'https://pubmed.ncbi.nlm.nih.gov/2305711/', activity:'https://www.fao.org/4/y5686e/y5686e07.htm', applicability:'https://www.niddk.nih.gov/bwp' };
export function calculateEnergy(profile) {
  const {age,height,weight,physiology,activity,energyApplicable} = profile;
  const unavailable = reason => ({available:false,reason});
  if ([age,height,weight].some(value => value === null || value === '' || value === undefined) || !physiology || !activity) return unavailable('Для расчёта укажите возраст, рост, текущий вес, вариант формулы и повседневную активность. Эти поля необязательны для тренировок.');
  if (![age,height,weight].every(Number.isFinite) || !Number.isInteger(age) || height < 80 || height > 250 || weight < 25 || weight > 350) return unavailable('Проверьте единицы: возраст в полных годах, рост в сантиметрах, вес в килограммах. Необычные значения требуют индивидуального расчёта.');
  if (age < 19 || age > 78) return unavailable('Этот калькулятор ограничен возрастом 19–78 лет — диапазоном исходного исследования. Для другого возраста нужен индивидуальный подход.');
  if (!['female','male'].includes(physiology) || !Object.hasOwn(activityFactors,activity)) return unavailable('Выберите вариант формулы и повседневную активность.');
  if (!energyApplicable) return unavailable('Подтвердите применимость: расчёт не используется при беременности, грудном вскармливании и состояниях, требующих индивидуального питания.');
  const rmr = 10*weight+6.25*height-5*age+(physiology==='male'?5:-161);
  if (rmr <= 0) return unavailable('По введённым параметрам невозможно получить применимую оценку. Проверьте значения.');
  const pal = activityFactors[activity]; const centralPal=(pal[0]+pal[1])/2;
  return {available:true,version:'mifflin-1990-fao-pal-2004-v1',rmr,pal,centralPal,tdee:rmr*centralPal,range:pal.map(factor=>rmr*factor),maintenance:rmr*centralPal,target:null,targetReason:'Изменение калорийности для снижения или набора массы требует индивидуальной оценки. Здесь показана ориентировочная потребность для поддержания текущего веса.',sources:energySources};
}
export const roundedCalories = value => Math.round(value/50)*50;
