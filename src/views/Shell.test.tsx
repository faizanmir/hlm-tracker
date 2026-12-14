// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {planBlock} from '../model/block';
import {logsOf} from '../model/logs';
import type {Session} from '../model/logs';
import {testPlan} from '../model/test-plan';
import {Shell} from './Shell';
import type {NavProps, Tab} from './Shell';

afterEach(cleanup);
const block = planBlock('t', testPlan());

function nav(over: Partial<NavProps> = {}, sessions: Record<string, Session> = {}): NavProps {
  return {block, logs: logsOf(block, sessions, {}), tab: 'train', week: 1, day: 0, today: {w: 1, d: 2},
    onTab: vi.fn(), onWeek: vi.fn(), onDay: vi.fn(), ...over};
}
const shell = (n: NavProps | null, picker: Parameters<typeof Shell>[0]['picker'] = null) =>
  render(<Shell title="Test block" sub="2 weeks · from 4 Jan 2027" sync="Saved" picker={picker} nav={n}><p>content</p></Shell>);

test('the header shows the title, subtitle and sync status above the content', () => {
  shell(nav());
  expect(screen.getByRole('heading', {level: 1}).textContent).toBe('Test block2 weeks · from 4 Jan 2027');
  expect(document.getElementById('sync')?.textContent).toBe('Saved');
  expect(document.getElementById('app')?.textContent).toBe('content');
});

test('without nav the tabs and strips are hidden and empty', () => {
  shell(null);
  expect((document.querySelector('.tabs') as HTMLElement).hidden).toBe(true);
  for (const id of ['weeks', 'days']) {
    const el = document.getElementById(id)!;
    expect([el.hidden, el.children.length]).toEqual([true, 0]);
  }
});

test('the block picker appears only when given, with the selected block chosen', async () => {
  shell(nav());
  expect(document.getElementById('bpick')).toBeNull();
  cleanup();
  const onPick = vi.fn();
  shell(nav(), {blocks: [block, {id: 'next', name: 'Next', start: new Date(2027, 1, 1)}], selected: 't', onPick});
  const pick = screen.getByLabelText('Block') as HTMLSelectElement;
  expect(pick.value).toBe('t');
  expect([...pick.options].map(o => o.textContent)).toEqual(['Test block · 4 Jan', 'Next · 1 Feb']);
  await userEvent.selectOptions(pick, 'next');
  expect(onPick).toHaveBeenCalledWith('next');
});

test('the current tab is pressed and a tab switches', async () => {
  const n = nav({tab: 'week'});
  shell(n);
  expect(screen.getAllByRole('button', {pressed: true}).map(b => b.id)).toEqual(['t-week', 'wk-1']);
  await userEvent.click(screen.getByRole('button', {name: 'Rules'}));
  expect(n.onTab).toHaveBeenCalledWith('rules');
});

test.each<[Tab, boolean, boolean]>([['train', false, false], ['week', false, true], ['compare', true, true], ['records', true, true], ['block', true, true], ['rules', true, true]])(
  'on %s the week strip hidden is %s and the day strip hidden is %s', (tab, weeksHidden, daysHidden) => {
    shell(nav({tab}));
    expect(document.getElementById('weeks')!.hidden).toBe(weeksHidden);
    expect(document.getElementById('days')!.hidden).toBe(daysHidden);
  });

test('the week strip marks this week and the selected one, with week labels; a week can be picked', async () => {
  const n = nav({week: 2, today: {w: 1, d: 0}});
  shell(n);
  expect(document.getElementById('wk-1')!.className).toBe('wk now');
  expect(document.getElementById('wk-2')!.getAttribute('aria-pressed')).toBe('true');
  expect(document.getElementById('wk-1')!.textContent).toBe('W1Base');
  expect(document.getElementById('wk-1')!.title).toBe('Mon 4 Jan – Sun 10 Jan');
  await userEvent.click(document.getElementById('wk-2')!);
  expect(n.onWeek).toHaveBeenCalledWith(2);
});

test('the day strip shows dates, rest days, progress and today; a day can be picked', async () => {
  const n = nav({}, {'t~w1-mon': {sets: {bench: {'0': {w: '75', r: '5', done: true}}}}, 't~w1-wed': {done: true}});
  shell(n);
  const cls = (d: number) => document.getElementById('dy-' + d)!.className;
  expect(document.getElementById('dy-0')!.textContent).toBe('Mon4 Jan');
  expect(cls(0)).toBe('day  has ');
  expect(cls(1)).toBe('day rest  ');
  expect(cls(2)).toBe('day rest full today');
  await userEvent.click(document.getElementById('dy-3')!);
  expect(n.onDay).toHaveBeenCalledWith(3);
});

test('signed in, the header has a profile button showing the Google photo; tapping it opens the profile', async () => {
  const onOpen = vi.fn();
  render(<Shell title="T" sub="" sync="" picker={null} nav={null}
    account={{account: {name: 'Sam Lifter', email: 'sam@example.com', photo: 'https://example.com/p.jpg'}, open: false, onOpen}}><p /></Shell>);
  const btn = screen.getByRole('button', {name: 'Profile'});
  expect(btn.getAttribute('aria-pressed')).toBe('false');
  expect(btn.querySelector('img')?.getAttribute('src')).toBe('https://example.com/p.jpg');
  expect(btn.querySelector('img')?.getAttribute('referrerpolicy')).toBe('no-referrer');
  await userEvent.click(btn);
  expect(onOpen).toHaveBeenCalled();
});

test('without a photo the profile button shows the first letter of the name; signed out there is no button', () => {
  render(<Shell title="T" sub="" sync="" picker={null} nav={null}
    account={{account: {name: 'sam', email: 'sam@example.com', photo: null}, open: true, onOpen: vi.fn()}}><p /></Shell>);
  expect(screen.getByRole('button', {name: 'Profile'}).textContent).toBe('S');
  cleanup();
  shell(null);
  expect(screen.queryByRole('button', {name: 'Profile'})).toBeNull();
});

test('on the profile the week and day strips are hidden', () => {
  shell(nav({tab: 'profile'}));
  expect(document.getElementById('weeks')!.hidden).toBe(true);
  expect(document.getElementById('days')!.hidden).toBe(true);
});

test('the app name is shown as written; a block name is not marked', () => {
  render(<Shell title="trackr" brand sub="" sync="" picker={null} nav={null}><p /></Shell>);
  expect(screen.getByRole('heading', {level: 1}).className).toBe('brand');
  cleanup();
  shell(nav());
  expect(screen.getByRole('heading', {level: 1}).className).toBe('');
});

test('a footer, such as the rest timer, is drawn after the page and leaves room under it', () => {
  render(<Shell title="trackr" sub="" sync="" picker={null} nav={null} footer={<div id="foot">timer</div>}><p /></Shell>);
  expect(document.getElementById('foot')).toBeTruthy();
  expect(document.getElementById('app')!.className).toBe('wrap has-footer');
  cleanup();
  shell(nav());
  expect(document.getElementById('app')!.className).toBe('wrap');
});

test('the tabs are Train, Week log, Compare, Records, Block and Rules', () => {
  shell(nav());
  expect([...document.querySelectorAll('.tabs button')].map(b => b.textContent)).toEqual(['Train', 'Week log', 'Compare', 'Records', 'Block', 'Rules']);
});
