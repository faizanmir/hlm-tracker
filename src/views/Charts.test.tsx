// @vitest-environment jsdom
import {cleanup, render} from '@testing-library/react';
import {afterEach, expect, test} from 'vitest';
import {BarChart, LineChart} from './Charts';

afterEach(cleanup);
const id = (v: number) => v;

test('a bar per week with a value; the selected week is accented and labelled', () => {
  const {container} = render(<BarChart vals={[10, 0, 30]} weeks={3} selected={3} fmtY={id} fmtV={v => v + '%'} />);
  const rects = [...container.querySelectorAll('rect')];
  expect(rects.length).toBe(2);
  expect(rects.map(r => (r as SVGElement).style.fill)).toEqual(['var(--sunk)', 'var(--accent)']);
  expect([...container.querySelectorAll('text')].map(t => t.textContent)).toContain('30%');
});

test('the x axis labels every week', () => {
  const {container} = render(<BarChart vals={[]} weeks={4} selected={1} fmtY={id} fmtV={id} />);
  expect([...container.querySelectorAll('text')].map(t => t.textContent).filter(t => t?.startsWith('W'))).toEqual(['W1', 'W2', 'W3', 'W4']);
});

test('a line chart has a point per logged week, a tooltip on each, and a legend for several series', () => {
  const {container} = render(<LineChart weeks={3} selected={2} fmtY={id}
    series={[{name: 'Bench', color: 'red', vals: [80, null, 85]}, {name: 'Squat', color: 'blue', vals: [100, 105, null]}]} />);
  expect([...container.querySelectorAll('circle title')].map(t => t.textContent)).toEqual(['W1 Bench: 80', 'W3 Bench: 85', 'W1 Squat: 100', 'W2 Squat: 105']);
  expect(container.querySelector('.legend')?.textContent).toBe('BenchSquat');
});

test('a single series has no legend; nothing logged shows a note instead of a chart', () => {
  const one = render(<LineChart weeks={2} selected={1} fmtY={id} series={[{name: 'BW', color: 'x', vals: [80, 81]}]} />);
  expect(one.container.querySelector('.legend')).toBeNull();
  cleanup();
  const none = render(<LineChart weeks={2} selected={1} fmtY={id} series={[{name: 'BW', color: 'x', vals: [null, null]}]} />);
  expect(none.container.querySelector('svg')).toBeNull();
  expect(none.container.textContent).toBe('Nothing logged yet.');
});
