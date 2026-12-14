// @vitest-environment jsdom
import {cleanup, render, screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {afterEach, expect, test, vi} from 'vitest';
import {DraftField} from './DraftField';

afterEach(cleanup);

test('shows the stored value, and what is typed while it has focus even if the stored value differs', async () => {
  const onType = vi.fn();
  const {rerender} = render(<DraftField aria-label="f" stored="80" onType={onType} />);
  const el = screen.getByLabelText('f') as HTMLInputElement;
  await userEvent.clear(el);
  await userEvent.type(el, '8');
  rerender(<DraftField aria-label="f" stored="8.0" onType={onType} />);
  expect(el.value).toBe('8');
  expect(onType.mock.calls.map(c => c[0])).toEqual(['', '8']);
});

test('after losing focus it shows the stored value and commits once', async () => {
  const onCommit = vi.fn();
  const {rerender} = render(<><DraftField aria-label="f" stored="1" onType={() => {}} onCommit={onCommit} /><button>x</button></>);
  const el = screen.getByLabelText('f') as HTMLInputElement;
  await userEvent.type(el, '2');
  await userEvent.click(screen.getByRole('button'));
  rerender(<><DraftField aria-label="f" stored="12.0" onType={() => {}} onCommit={onCommit} /><button>x</button></>);
  expect(el.value).toBe('12.0');
  expect(onCommit).toHaveBeenCalledTimes(1);
});

test('focusing and leaving without typing does not commit', async () => {
  const onCommit = vi.fn();
  render(<><DraftField aria-label="f" stored="1" onType={() => {}} onCommit={onCommit} /><button>x</button></>);
  await userEvent.click(screen.getByLabelText('f'));
  await userEvent.click(screen.getByRole('button'));
  expect(onCommit).not.toHaveBeenCalled();
});

test('multiline renders a textarea', () => {
  render(<DraftField multiline aria-label="n" stored="hello" onType={() => {}} />);
  expect(screen.getByLabelText('n').tagName).toBe('TEXTAREA');
  expect((screen.getByLabelText('n') as HTMLTextAreaElement).value).toBe('hello');
});
