import assert from 'node:assert/strict';
import test from 'node:test';
import { durations, intensities, levels, makeWorkout, workoutTypes } from '../src/workouts.js';

test('все 216 сочетаний параметров создают полный план и позволяют сменить набор упражнений', () => {
  let combinations = 0;
  for (const duration of durations) for (const type of Object.keys(workoutTypes)) {
    for (const level of Object.keys(levels)) for (const intensity of Object.keys(intensities)) {
      const settings = { duration, type, level, intensity };
      const plan = makeWorkout(settings);
      assert.deepEqual(plan.settings, settings);
      assert.ok(plan.warmup > 0 && plan.cooldown > 0 && plan.warmup + plan.cooldown < duration);
      assert.ok(plan.exercises.length > 0);
      assert.equal(new Set(plan.exercises.map(({ id }) => id)).size, plan.exercises.length);
      for (const exercise of plan.exercises) {
        assert.ok(exercise.name.length > 0 && exercise.variation.length > 0);
        assert.ok(Number.isInteger(exercise.reps) && exercise.reps > 0);
        assert.ok(Number.isInteger(exercise.sets) && exercise.sets > 0);
      }
      for (const move of [...plan.warmupMoves, ...plan.cooldownMoves]) {
        assert.equal(move.reps % 5, 0);
      }
      const next = makeWorkout(settings, plan.exercises);
      assert.notDeepEqual(next.exercises.map(({ id }) => id).sort(), plan.exercises.map(({ id }) => id).sort());
      combinations += 1;
    }
  }
  assert.equal(combinations, 216);
});
