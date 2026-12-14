// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {ChangeBanner} from './ChangeBanner';

afterEach(cleanup);

test('says when the plan changed and why, and Got it dismisses it', async () => {
  const onDismiss = vi.fn();
  render(<ChangeBanner change={{at: new Date(2026, 11, 14, 9), reason: 'W5 bench -2.5 kg: W4 top set RPE 9.5', key: 'k'}} onDismiss={onDismiss} />);
  expect(screen.getByRole('status').textContent).toContain('Plan changed 14 Dec: W5 bench -2.5 kg: W4 top set RPE 9.5');
  await userEvent.click(screen.getByRole('button', {name: 'Got it'}));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});
