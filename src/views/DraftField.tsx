// A text input or textarea bound to stored data, for fields saved on every keystroke.
// While it has focus it shows what was typed, so a value the store reshapes or hasn't echoed yet never
// overwrites the lifter's typing; when it loses focus it shows the stored value again.
import {useState} from 'react';
import type {InputHTMLAttributes, TextareaHTMLAttributes} from 'react';

interface Common {
  /** The stored value, shown when the field doesn't have focus. */
  stored: string;
  /** Every change, as typed. */
  onType(value: string): void;
  /** Focus left after typing: time to redraw what depends on the value. */
  onCommit?(): void;
}
type InputProps = Common & {multiline?: false} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur'>;
type TextareaProps = Common & {multiline: true} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'onBlur'>;

export function DraftField(props: InputProps | TextareaProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const {stored, onType, onCommit, ...rest} = props;
  const value = typed ?? stored;
  const change = (v: string) => { setTyped(v); onType(v); };
  const blur = () => { if (typed !== null) { setTyped(null); onCommit?.(); } };
  if (rest.multiline) {
    const {multiline: _m, ...attrs} = rest as TextareaProps;
    return <textarea {...attrs} value={value} onChange={e => change(e.target.value)} onBlur={blur} />;
  }
  const {multiline: _m, ...attrs} = rest as InputProps;
  return <input type="text" {...attrs} value={value} onChange={e => change(e.target.value)} onBlur={blur} />;
}
