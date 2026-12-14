// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {TEMPLATES} from '../templates';
import type {TemplateInfo} from '../templates';
import {TemplatesCard} from './TemplatesCard';

afterEach(cleanup);

const tpl: TemplateInfo = {id: 'beginner-3day', title: 'Beginner full body, 3 days', summary: 'Six weeks.', weeks: 6, needs: ['squat', 'bench', 'deadlift']};
const start = new Date(2027, 0, 4);

test('lists each template with its weeks and summary, and names maxes the profile lacks', () => {
  render(<TemplatesCard templates={[tpl]} maxes={{squat: 180, bench: null}} start={start} copy={vi.fn()} />);
  expect(screen.getByText('Beginner full body, 3 days')).toBeTruthy();
  expect(screen.getByText('6 weeks')).toBeTruthy();
  expect(screen.getByText('Your profile has no bench, deadlift max yet: Claude will ask for it.')).toBeTruthy();
});

test('copies a request naming the template, its id and the start Monday, and says so', async () => {
  const copy = vi.fn().mockResolvedValue(undefined);
  render(<TemplatesCard templates={[tpl]} maxes={{squat: 180, bench: 120, deadlift: 220}} start={start} copy={copy} />);
  expect(screen.queryByText(/no .* max yet/)).toBeNull();
  await userEvent.click(screen.getByRole('button', {name: 'Copy request for Claude'}));
  expect(copy).toHaveBeenCalledWith('Start the "Beginner full body, 3 days" template (beginner-3day) in trackr, from Monday 4 Jan 2027. Use my profile maxes.');
  expect(screen.getByRole('status').textContent).toBe('Copied. Paste it in Claude.');
});

test('when copying is not allowed, the request is shown to copy by hand', async () => {
  render(<TemplatesCard templates={[tpl]} maxes={undefined} start={start} copy={vi.fn().mockRejectedValue(new Error('denied'))} />);
  await userEvent.click(screen.getByRole('button', {name: 'Copy request for Claude'}));
  expect(screen.getByRole('status').textContent).toContain('Copy this by hand: Start the "Beginner full body, 3 days" template');
});

test('no templates, no card', () => {
  const {container} = render(<TemplatesCard templates={[]} maxes={undefined} start={start} copy={vi.fn()} />);
  expect(container.innerHTML).toBe('');
});

test('the app lists the committed templates, shortest first, without their plans', () => {
  expect(TEMPLATES.map(t => [t.id, t.weeks])).toEqual([['peak-test-4wk', 4], ['beginner-3day', 6], ['strength-8wk', 8]]);
  expect(Object.keys(TEMPLATES[0]).sort()).toEqual(['id', 'needs', 'summary', 'title', 'weeks']);
});
