// @vitest-environment jsdom
import {cleanup, render, screen, within} from '@testing-library/react';
import {afterEach, expect, test} from 'vitest';
import {Rules} from './Rules';

afterEach(cleanup);

test('shows the block name and each section with its rules in order', () => {
  render(<Rules blockName="HLM Block" sections={[{title: 'Training rules', items: ['No grinders.', 'Eat first.']}, {title: 'Notes', items: ['Sleep.']}]} />);
  expect(screen.getByText('HLM Block')).toBeTruthy();
  expect(screen.getAllByRole('heading', {level: 3}).map(h => h.textContent)).toEqual(['Training rules', 'Notes']);
  const lists = screen.getAllByRole('list');
  expect(within(lists[0]).getAllByRole('listitem').map(li => li.textContent)).toEqual(['No grinders.', 'Eat first.']);
});

test('lines after the first are shown smaller underneath, joined into one', () => {
  const {container} = render(<Rules blockName="B" sections={[{title: 'T', items: ['Straps on deadlifts.\nTrap history.\nAlso grip.']}]} />);
  const li = container.querySelector('li')!;
  expect(li.firstChild?.textContent).toBe('Straps on deadlifts.');
  expect(li.querySelector('span')?.textContent).toBe('Trap history. Also grip.');
});

test('a one-line rule has no second line', () => {
  const {container} = render(<Rules blockName="B" sections={[{title: 'T', items: ['Eat.']}]} />);
  expect(container.querySelector('li span')).toBeNull();
});

test('a plan without sections says so', () => {
  render(<Rules blockName="B" sections={[]} />);
  expect(screen.getByText('This plan has no rules or notes.')).toBeTruthy();
  expect(screen.queryAllByRole('list')).toEqual([]);
});

test('text that looks like markup is shown as text, never parsed', () => {
  const {container} = render(<Rules blockName={'<b>x</b>'} sections={[{title: '<img src=x onerror=alert(1)>', items: ['<script>bad()</script>']}]} />);
  expect(container.querySelector('img, script, b')).toBeNull();
  expect(screen.getByText('<script>bad()</script>')).toBeTruthy();
});
