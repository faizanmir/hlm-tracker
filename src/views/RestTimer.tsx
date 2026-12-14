// The rest timer bar at the bottom of the page. It ticks on its own clock, so the rest of the page does not redraw
// every second, and it keeps counting while a field has focus.
import {useEffect, useRef, useState} from 'react';
import type {Rest} from '../model/rest';
import {clock, restLeft} from '../model/rest';
import type {Clock} from '../restDevice';

export interface RestTimerProps {
  rest: Rest;
  clock: Clock;
  onAdd(seconds: number): void;
  /** Skip a running rest, or dismiss one that is over. */
  onClose(): void;
  /** Called once when the rest reaches zero. */
  onEnd(): void;
}

export function RestTimer({rest, clock: c, onAdd, onClose, onEnd}: RestTimerProps) {
  // The tick only redraws; the time is read on every draw, so a rest that started since the last tick is never shown
  // with time it hasn't had yet.
  const [, redraw] = useState(0);
  useEffect(() => c.every(250, () => redraw(n => n + 1)), [c]);
  const left = restLeft(rest, c.now());
  // Rings once per rest: a new rest, or more time added to one that is over, can ring again.
  const rang = useRef<Rest | null>(null);
  useEffect(() => {
    if (left > 0) rang.current = null;
    else if (rang.current !== rest) {
      rang.current = rest;
      onEnd();
    }
  }, [left, rest, onEnd]);

  const over = left === 0;
  return <div className={'restbar' + (over ? ' over' : '')} id="rest" role="timer" aria-live={over ? 'assertive' : 'off'}>
    <div className="rest-what">
      <span className="eyebrow">{over ? 'Rest over' : 'Rest'}</span>
      <span className="small muted">after {rest.after}</span>
    </div>
    <span className="rest-left" id="rest-left">{clock(left)}</span>
    <button className="btn" id="rest-add" onClick={() => onAdd(30)}>+30 s</button>
    <button className="btn" id="rest-close" onClick={onClose}>{over ? 'Dismiss' : 'Skip'}</button>
  </div>;
}
