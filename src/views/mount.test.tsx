// @vitest-environment jsdom
import {afterEach, expect, test} from 'vitest';
import {pageRoot} from './mount';

let el: HTMLElement;
afterEach(() => el?.remove());
const fresh = () => { el = document.createElement('div'); document.body.appendChild(el); return el; };

test('the first render replaces the static first-paint markup', () => {
  fresh().innerHTML = '<header>Loading…</header>';
  pageRoot(el).show(<p>app</p>);
  expect(el.innerHTML).toBe('<p>app</p>');
});

test('each render is in the DOM before show returns', () => {
  const root = pageRoot(fresh());
  root.show(<p>one</p>);
  expect(el.textContent).toBe('one');
  root.show(<p>two</p>);
  expect(el.textContent).toBe('two');
});
