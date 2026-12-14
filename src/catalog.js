import { legacyCatalog } from './legacy-catalog.js';

export const muscleLabels = { legs: 'Ноги', glutes: 'Ягодицы', core: 'Пресс и кор', back: 'Спина', arms: 'Руки и плечи', chest: 'Грудь', calves: 'Икры', neck: 'Шея', hips: 'Таз и бёдра' };
export const directionLabels = { strength: 'Сила', cardio: 'Кардио', mobility: 'Растяжка и мобильность', functional: 'Функциональная нагрузка', balance: 'Баланс', full: 'Всё тело' };
export const equipmentLabels = { wall: 'Стена', chair: 'Устойчивый стул / опора', band: 'Эластичная лента', dumbbells: 'Гантели' };
const ids = {
  stretch: ['calf-stretch','hamstring-stretch','chest-opening','glute-stretch','side-bend','quad-stretch','butterfly','lying-twist','adductor-shift','seated-fold','hip-flexor-stretch','shoulder-stretch','triceps-stretch','wrist-stretch','neck-side','child-pose'],
  pilates: ['bridge','dead-bug','side-leg-raise','bird-dog','crunch','side-hip-lift','clamshell','leg-circles','heel-taps','double-leg-reach','roll-back','seated-twist','prone-chest-lift','prone-swim','side-leg-swing','open-book'],
  yoga: ['cat-cow','warrior-two','tree-balance','squat','hip-flexor-stretch','child-pose','standing-reach','down-dog','sphinx','triangle','warrior-one','squat','lateral-angle','bridge','prone-chest-lift','seated-twist'],
  strength: ['squat','pushup','bridge','reverse-lunge','plank-entry','calf-raise','lateral-lunge','hip-hinge','kneeling-rise','split-squat','squat','mountain-climber','shoulder-tap','prone-arm-open','crunch','standing-hip-abduction'],
};
const muscles = {
  stretch: ['calves','legs','chest','glutes','core','legs','hips','back','legs','legs','hips','arms','arms','arms','neck','back'],
  pilates: ['glutes','core','glutes','back','core','core','glutes','hips','core','core','core','core','back','back','hips','back'],
  yoga: ['back','legs','legs','legs','hips','back','arms','back','back','core','legs','legs','core','glutes','back','back'],
  strength: ['legs','chest','glutes','legs','core','calves','legs','glutes','legs','legs','legs','core','arms','back','core','glutes'],
};
const directions = { stretch: ['mobility'], pilates: ['functional','full'], yoga: ['mobility','balance'], strength: ['strength'] };
const entries = new Map();
export const legacyExerciseIds = {};
for (const [type, rows] of Object.entries(legacyCatalog)) rows.forEach((row, index) => {
  const id = ids[type][index];
  legacyExerciseIds[`${type}:${index}`] = id;
  if (entries.has(id)) {
    const entry = entries.get(id);
    entry.types = [...new Set([...entry.types, type])];
    entry.directions = [...new Set([...entry.directions, ...directions[type]])];
    entry.aliases.push(row[0]);
    return;
  }
  const variants = ['beginner','intermediate','advanced'].map((level, variantIndex) => {
    const text = row[variantIndex + 1];
    let equipment = /стен[уыа]/i.test(text) ? ['wall'] : /устойчив[а-я]* (?:стул|высок[а-я]* опор)|за стул/i.test(text) ? ['chair'] : [];
    if (id === 'calf-stretch') equipment = ['wall'];
    return { id: `${id}-${level}`, level, instruction: text, equipment };
  });
  entries.set(id, { id, name: id === 'squat' ? 'Приседания' : row[0], aliases: [row[0]], muscles: [muscles[type][index]], directions: [...directions[type]], types: [type], sides: Boolean(row[4]), mode: 'reps', reps: 8, seconds: null, variants });
});

// Added movements have distinct setups/actions; renamed legacy movements and
// difficulty variants above are deliberately merged rather than counted again.
const additions = [
  ['step-jack','Шаги с разведением рук','legs','cardio','strength','Шагните в сторону и поднимите руки через стороны. Вернитесь и поменяйте ногу.'],
  ['jumping-jack','Прыжки с разведением рук и ног','legs','cardio','strength','Из стойки с ногами вместе невысоко подпрыгните, разведите ноги и руки. Мягко приземлитесь и вернитесь.',false,'reps',[],'intermediate'],
  ['skater-step','Шаг конькобежца','glutes','cardio','strength','Сделайте шаг в сторону, отведите свободную ногу назад по диагонали. Вернитесь и смените сторону.'],
  ['butt-kicks','Захлёст голени стоя','legs','cardio','strength','Стоя, по очереди сгибайте колени, направляя пятки к ягодицам. Сохраняйте корпус ровным.'],
  ['squat-thrust','Шаги назад из упора','core','functional','strength','Из неглубокого приседа поставьте ладони на пол. По одной отставьте ноги назад, затем верните их и встаньте.',false,'reps',[],'intermediate'],
  ['shadow-box','Удары руками перед собой','arms','cardio','strength','Встаньте устойчиво, колени мягкие. По очереди выпрямляйте руки перед собой без резкого разгибания локтей.'],
  ['standing-knee-elbow','Колено к противоположному локтю стоя','core','functional','pilates','Поднимите согнутое колено и поверните к нему противоположное плечо. Опустите ногу и поменяйте сторону.'],
  ['heel-touch','Касание пяток лёжа','core','strength','pilates','Лягте на спину, согните ноги. Слегка поднимите плечи и по очереди тянитесь рукой к одноимённой пятке.'],
  ['reverse-crunch','Обратное скручивание','core','strength','pilates','Лягте на спину, согните ноги. Плавно подтяните колени к корпусу, немного подкручивая таз, и вернитесь.'],
  ['bicycle','Велосипед лёжа','core','functional','pilates','Лёжа на спине, по очереди вытягивайте ноги. Плечи оставьте на полу, не прогибайте поясницу.'],
  ['seated-knee-lift','Подтягивание коленей сидя','core','functional','pilates','Сядьте, ладони поставьте на пол рядом с тазом. Подтяните одно колено к себе и выпрямите ногу. Меняйте стороны.'],
  ['v-sit','Баланс сидя с согнутыми ногами','core','balance','yoga','Сядьте, согните колени. Немного отклонитесь с прямой спиной и приподнимите стопы. Дышите спокойно.',false,'time'],
  ['flutter-kicks','Попеременные подъёмы ног лёжа','core','strength','pilates','Лягте на спину. Поочерёдно приподнимайте прямые ноги в небольшой амплитуде, сохраняя поясницу спокойной.'],
  ['scissor-kicks','Скрещивание ног лёжа','hips','functional','pilates','Лёжа на спине с приподнятыми ногами, плавно разводите и скрещивайте их. При дискомфорте согните колени.'],
  ['prone-row','Подтягивание локтей лёжа на животе','back','strength','strength','Лягте на живот, вытяните руки. Слегка приподнимите их, направьте локти к рёбрам, затем вытяните руки обратно.'],
  ['band-row','Тяга эластичной ленты сидя','back','strength','strength','Сядьте, надёжно удерживая середину ленты под стопами. Тяните концы к поясу, затем медленно выпрямляйте руки.',false,'reps',['band']],
  ['band-pull-apart','Разведение эластичной ленты','back','strength','strength','Держите ленту перед грудью. Плавно разведите руки, сводя лопатки, затем вернитесь без рывка.',false,'reps',['band']],
  ['overhead-press','Жим гантелей вверх','arms','strength','strength','Держите лёгкие гантели у плеч. Выпрямите руки вверх без прогиба в пояснице, затем плавно опустите.',false,'reps',['dumbbells']],
  ['biceps-curl','Сгибание рук с гантелями','arms','strength','strength','Встаньте ровно, локти рядом с корпусом. Поднимите гантели к плечам и медленно опустите.',false,'reps',['dumbbells']],
  ['triceps-extension','Разгибание руки с гантелью в наклоне','arms','strength','strength','Наклонитесь с ровной спиной, локоть держите у корпуса. Выпрямите руку назад и снова согните.',true,'reps',['dumbbells']],
  ['chest-press','Жим гантелей лёжа на полу','chest','strength','strength','Лягте на пол, согните ноги. Из положения локтей на полу выжмите гантели вверх и медленно верните.',false,'reps',['dumbbells']],
  ['pullover','Опускание гантели за голову лёжа','chest','strength','strength','Лягте на пол, держите лёгкую гантель двумя руками над грудью. Плавно опустите руки за голову в удобной амплитуде и верните.',false,'reps',['dumbbells'],'intermediate'],

];
for (const [id,name,muscle,direction,type,instruction,sides = false,mode = 'reps',equipment = [],minimum = 'beginner'] of additions) {
  entries.set(id, { id,name,aliases:[name],muscles:[muscle],directions:[direction],types:[type],sides,mode,reps:8,seconds:30,
    variants: ['beginner','intermediate','advanced'].slice(['beginner','intermediate','advanced'].indexOf(minimum)).map(level => ({id:`${id}-${level}`,level,equipment:[...equipment],instruction: level === 'beginner' ? `Начните с небольшой амплитуды. ${instruction}` : level === 'advanced' ? `${instruction} Выполняйте медленнее, с короткой паузой в конечной точке.` : instruction})) });
}
// Stable curated release: retain the full deduplicated base, then distinct additions.
export const exerciseCatalog = [...entries.values()];
const pushup = exerciseCatalog.find(exercise => exercise.id === 'pushup');
pushup.variants.push({id:'pushup-beginner-knees',level:'beginner',equipment:[],instruction:'Встаньте в упор с колен, ладони немного шире плеч. Слегка согните локти, опустите корпус в удобной амплитуде и выпрямите руки.'});

export function exerciseForLevel(exercise, level, availableEquipment = null) {
  const order = ['beginner','intermediate','advanced'];
  return exercise.variants.filter(variant => order.indexOf(variant.level) <= order.indexOf(level) && (availableEquipment === null || variant.equipment.every(item => availableEquipment.includes(item)))).sort((a,b)=>order.indexOf(a.level)-order.indexOf(b.level)||a.equipment.length-b.equipment.length).at(-1) ?? null;
}
export function filterCatalog({query = '',muscle = '',direction = '',level = '',equipment = null,type = ''} = {}) {
  const needle = query.trim().toLocaleLowerCase('ru');
  return exerciseCatalog.filter(exercise => (!needle || [exercise.name,...exercise.aliases].some(name => name.toLocaleLowerCase('ru').includes(needle)))
    && (!muscle || exercise.muscles.includes(muscle)) && (!direction || exercise.directions.includes(direction)) && (!type || exercise.types.includes(type))
    && (!level ? equipment === null || exercise.variants.some(variant => variant.equipment.every(item => equipment.includes(item))) : Boolean(exerciseForLevel(exercise,level,equipment))));
}
export function createExerciseInstance(exercise, level = 'beginner', equipment = null) {
  const variant = exerciseForLevel(exercise,level,equipment);
  if (!variant) throw new Error('Для этого движения нет варианта под выбранную подготовку и инвентарь.');
  return {id:crypto.randomUUID(),exerciseId:exercise.id,variantId:variant.id,name:exercise.name,variation:variant.instruction,sides:exercise.sides,sets:1,...(exercise.mode === 'time' ? {seconds:exercise.seconds} : {reps:exercise.reps}),restSec:30};
}
