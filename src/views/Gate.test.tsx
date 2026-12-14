// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {Gate} from './Gate';

afterEach(cleanup);

test('without a Firebase config it explains the setup', () => {
  render(<Gate configured={false} authReady={false} onSignIn={vi.fn()} />);
  expect(screen.getByRole('heading', {name: 'Finish setup'})).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

test('while sign-in state is unknown it says loading', () => {
  render(<Gate configured authReady={false} onSignIn={vi.fn()} />);
  expect(screen.getByText('Loading…')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

test('signed out it offers Google sign-in', async () => {
  const onSignIn = vi.fn();
  render(<Gate configured authReady onSignIn={onSignIn} />);
  await userEvent.click(screen.getByRole('button', {name: 'Sign in with Google'}));
  expect(onSignIn).toHaveBeenCalled();
});
