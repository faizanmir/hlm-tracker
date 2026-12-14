// @vitest-environment jsdom
import {afterEach, expect, test} from 'vitest';
import {sharedView} from './mount';

let el: HTMLElement;
afterEach(() => el?.remove());
const fresh = () => { el = document.createElement('main'); document.body.appendChild(el); return el; };

test('show replaces what the vanilla renderer wrote, and the DOM is updated before show returns', () => {
  const view = sharedView(fresh());
  el.innerHTML = '<p>old</p>';
  view.show(<p>new</p>);
  expect(el.innerHTML).toBe('<p>new</p>');
  view.show(<p>newer</p>);
  expect(el.innerHTML).toBe('<p>newer</p>');
});

test('after release the vanilla renderer owns the element again, and show can take it back', () => {
  const view = sharedView(fresh());
  view.show(<p>react</p>);
  view.release();
  expect(el.innerHTML).toBe('');
  el.innerHTML = '<p>vanilla</p>';
  view.show(<p>react again</p>);
  expect(el.innerHTML).toBe('<p>react again</p>');
});

test('release without show does nothing', () => {
  const view = sharedView(fresh());
  el.innerHTML = '<p>vanilla</p>';
  view.release();
  expect(el.innerHTML).toBe('<p>vanilla</p>');
});
