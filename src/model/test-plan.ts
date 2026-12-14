// A small version 2 plan for the model tests: strength, a singles day, cardio, recovery and rest.
import type {Plan} from '../../program.js';

export function testPlan(): Plan {
  return {
    version: 2, name: 'Test block', start: '2027-01-04', weeks: 2, units: 'kg', rounding: 2.5,
    refs: {bench: {name: 'Bench 1RM', value: 100}, row: {name: 'Row max', value: null}},
    rpeTable: [{rpe: 8, pct: 0.922}, {rpe: 9, pct: 0.955}],
    checkin: [{id: 'bw', label: 'Bodyweight', type: 'number', unit: 'kg'}, {id: 'sleep', label: 'Sleep', type: 'scale'},
      {id: 'note', label: 'Note', type: 'text'}],
    warmup: ['Bike 5 min'],
    weekMeta: {'1': {label: 'Base', ph: 'int', n: 1, rule: 'Stay at RPE 7.', scheme: '3 × 5'}},
    days: {
      'w1-mon': {type: 'train', title: 'Upper', items: [
        {id: 'bench', name: 'Bench', track: 'Bench', sets: [
          {load: {pct: 0.75, of: 'bench'}, reps: 5}, {load: {pct: 0.8, of: 'bench', plus: 2.5}, reps: 3}, {load: 50, reps: 10, opt: true}]},
        {id: 'row', name: 'Row', track: 'Row', sets: [{load: {pct: 0.7, of: 'row'}, reps: 8}]},
        {id: 'dips', name: 'Dips', sets: [{load: 'Bodyweight', reps: '8-10'}]},
      ]},
      'w1-wed': {type: 'recovery', text: 'Walk 30 min.'},
      'w1-thu': {type: 'train', warmup: ['Jog 2 min'], items: [
        {id: 'run', name: 'Easy run', fields: ['time', 'distance', 'rpe'], sets: [{time: 1800, distance: 5, rpe: 6}]},
      ]},
      'w2-mon': {type: 'train', items: [
        {id: 'bench-single', name: 'Bench singles', track: 'Bench', singles: true, estimate: 'bench', sets: [{load: {pct: 0.9, of: 'bench'}, reps: 1}]},
      ]},
      'w2-sun': {type: 'rest', title: 'Off', text: 'Sleep in.'},
    },
  };
}
