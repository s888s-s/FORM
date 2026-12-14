import { exerciseCatalog, exerciseForLevel } from './catalog.js';

export const workoutTypes = {
  stretch: 'Растяжка',
  pilates: 'Пилатес',
  yoga: 'Йога',
  strength: 'Силовой тренинг',
};

export const levels = {
  beginner: 'Начальная',
  intermediate: 'Средняя',
  advanced: 'Продвинутая',
};

export const intensities = {
  low: 'Низкая',
  medium: 'Умеренная',
  high: 'Высокая',
};



// Section durations are estimates in minutes, including breaks.
const formats = {
  10: { warmup: 2, cooldown: 2, exerciseCount: 6, sets: 1, rounds: 1 },
  15: { warmup: 3, cooldown: 3, exerciseCount: 9, sets: 1, rounds: 1 },
  20: { warmup: 4, cooldown: 4, exerciseCount: 12, sets: 1, rounds: 1 },
  30: { warmup: 5, cooldown: 5, exerciseCount: 10, sets: 2, rounds: 1 },
  45: { warmup: 8, cooldown: 7, exerciseCount: 10, sets: 1, rounds: 3 },
  60: { warmup: 10, cooldown: 10, exerciseCount: 12, sets: 1, rounds: 3 },
};

export const durations = Object.keys(formats).map(Number);

const intensitySettings = {
  stretch: {
    low: [5, 'Двигайтесь спокойно. Между упражнениями можно отдохнуть подольше.'],
    medium: [8, 'Плавно входите в положение и возвращайтесь. Делайте небольшие паузы.'],
    high: [10, 'Двигайтесь плавно. Между упражнениями делайте короткие паузы.'],
  },
  pilates: {
    low: [6, 'Двигайтесь медленно. Отдыхайте между упражнениями столько, сколько нужно.'],
    medium: [8, 'Двигайтесь в ровном темпе. Между упражнениями делайте небольшие паузы.'],
    high: [10, 'Повторяйте движения плавно. Между упражнениями делайте короткие паузы.'],
  },
  yoga: {
    low: [5, 'Делайте движения медленно и спокойно дышите. Между упражнениями можно отдохнуть подольше.'],
    medium: [8, 'Двигайтесь плавно и делайте небольшие паузы между упражнениями.'],
    high: [10, 'Двигайтесь плавно, сохраняя ровное дыхание. Делайте короткие паузы.'],
  },
  strength: {
    low: [6, 'Выполняйте движения медленно и отдыхайте между упражнениями.'],
    medium: [10, 'Двигайтесь в ровном темпе и делайте небольшие паузы между упражнениями.'],
    high: [12, 'Делайте повторения подряд в удобном темпе. Отдыхайте короткими паузами.'],
  },
};

const warmupMoves = [
  ['Ходьба на месте', 'По очереди поднимайте стопы. Один подъём — одно повторение.'],
  ['Круги плечами', 'Плавно вращайте плечами назад.'],
  ['Повороты корпуса стоя', 'Поворачивайтесь плавно, чередуя стороны.'],
  ['Перекаты с пятки на носок', 'Плавно переносите вес с пяток на носки и обратно.'],
  ['Неглубокие приседания', 'Немного согните колени и выпрямитесь.'],
  ['Боковые шаги', 'Чередуйте шаги вправо и влево.'],
];

const cooldownMoves = [
  ['Спокойная ходьба на месте', 'Делайте шаги на месте и постепенно замедляйтесь.'],
  ['Спокойное дыхание стоя', 'Сделайте спокойный вдох и выдох. Это одно повторение.'],
  ['Мягкая растяжка икр', 'Отставьте одну ногу назад, прижмите пятку к полу и вернитесь.', true],
  ['Мягкая растяжка плеча', 'Мягко потяните руку поперёк груди и опустите её.', true],
  ['Наклон вперёд сидя', 'Плавно наклонитесь вперёд насколько удобно и выпрямитесь.'],
  ['Боковые наклоны сидя', 'Наклонитесь в одну сторону и выпрямитесь.', true],
];

const variationIndex = { beginner: 1, intermediate: 2, advanced: 3 };

function makePhase(minutes, movements) {
  const count = Math.min(minutes + 1, movements.length);
  const reps = minutes <= 5 ? 5 : 10;
  return movements.slice(0, count).map(([name, instruction, sides = false], index) => ({
    name,
    instruction,
    sides,
    reps: index === 0 ? (minutes <= 3 ? 10 : 20) : reps,
  }));
}

function drawExercises(exercises, count, previousExercises) {
  // Omit one previous movement so regenerating never returns the same set.
  const excludedId = previousExercises.length
    ? (previousExercises[Math.floor(Math.random() * previousExercises.length)].exerciseId ?? previousExercises[0].id)
    : null;
  const available = exercises.map((exercise) => ({ exercise, id: exercise.id }))
    .filter(({ id }) => id !== excludedId);

  for (let index = 0; index < count; index += 1) {
    const nextIndex = index + Math.floor(Math.random() * (available.length - index));
    [available[index], available[nextIndex]] = [available[nextIndex], available[index]];
  }
  return available.slice(0, count);
}

export function makeWorkout(settings, previousExercises = [], availableEquipment = ['wall', 'chair']) {
  const { duration, type, level, intensity } = settings;
  const { warmup, cooldown, exerciseCount, sets, rounds } = formats[duration];
  const [reps, pace] = intensitySettings[type][intensity];
  const available = exerciseCatalog.filter(exercise => exercise.types.includes(type)
    && exercise.mode === 'reps' && exerciseForLevel(exercise, level, availableEquipment));
  const exercises = drawExercises(available, exerciseCount, previousExercises).map(({ exercise }) => ({
    id: crypto.randomUUID(),
    exerciseId: exercise.id,
    variantId: exerciseForLevel(exercise, level, availableEquipment).id,
    name: exercise.name,
    variation: exerciseForLevel(exercise, level, availableEquipment).instruction,
    sides: exercise.sides,
    sets,
    reps: exercise.sides ? Math.ceil(reps / 2) : reps,
    restSec: intensity === 'high' ? 20 : intensity === 'low' ? 45 : 30,
  }));

  return {
    id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    settings: { ...settings },
    warmup,
    cooldown,
    warmupMoves: makePhase(warmup, warmupMoves),
    cooldownMoves: makePhase(cooldown, cooldownMoves),
    rounds,
    pace,
    exercises,
  };
}

export function makeRandomWorkout(profile = {}, random = Math.random) {
  const pick = values => values[Math.min(values.length - 1, Math.max(0, Math.floor(random() * values.length)))];
  const level = ['beginner', 'intermediate', 'advanced'].includes(profile.level) ? profile.level : 'beginner';
  return makeWorkout({ duration: pick(durations), type: pick(Object.keys(workoutTypes)), level, intensity: level === 'beginner' ? 'low' : 'medium' }, undefined, profile.equipment ?? []);
}
