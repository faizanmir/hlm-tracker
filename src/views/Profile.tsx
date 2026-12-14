// The lifter's profile: the Google account (read-only) and the details, maxes, goals and notes they keep.
// Nothing here changes a plan or a load: it is for the lifter, and for Claude to read through the MCP server.
import {DEFAULT_BAR, plateRows, withPairs} from '../model/plates';
import type {Profile as ProfileData} from '../../program.js';
import {PROFILE_LIFTS} from '../../program.js';
import {fmt} from '../model/format';
import {DraftField} from './DraftField';

export interface Account { name: string; email: string; photo: string | null }
export interface ProfileActions {
  /** Store a fragment of the profile; null clears a field. */
  set(fragment: ProfileData): void;
  /** A typed field lost focus. */
  commit(): void;
  /** Go back to where the lifter was. */
  close(): void;
  signOut(): void;
}
export interface ProfileProps { account: Account; profile: ProfileData; actions: ProfileActions }

const LIFT_NAMES = {squat: 'Squat', bench: 'Bench', deadlift: 'Deadlift'} as const;

/** "" clears; a number is sent once it parses; anything else waits for more typing. */
const numberValue = (v: string): number | null | undefined => (v.trim() === '' ? null : isNaN(+v) ? undefined : +v);
const shown = (v: number | null | undefined) => (v == null ? '' : String(fmt(v)));

export function Profile({account, profile, actions}: ProfileProps) {
  const num = (v: string, send: (n: number | null) => void) => { const n = numberValue(v); if (n !== undefined) send(n); };
  // Pairs are whole numbers: anything else is not sent until it is one.
  const pairs = (v: string, send: (n: number | null) => void) => { const n = numberValue(v); if (n === null || (n !== undefined && Number.isInteger(n) && n >= 0)) send(n); };
  const text = (field: 'weightClass' | 'goals' | 'notes') => (v: string) => actions.set({[field]: v.trim() === '' ? null : v});
  return <>
    <div className="head"><div className="eyebrow">Profile</div><h2>{account.name || account.email}</h2></div>
    <div className="card acct">
      <Avatar account={account} size={56} />
      <div><strong>{account.name}</strong><br /><span className="muted small">{account.email} · signed in with Google</span></div>
    </div>
    <div className="card"><h3>Lifter details</h3>
      <div className="grid2">
        <label className="f" htmlFor="pf-class">Weight class
          <DraftField id="pf-class" placeholder="e.g. 83 kg" stored={profile.weightClass ?? ''} onType={text('weightClass')} onCommit={actions.commit} /></label>
        <label className="f" htmlFor="pf-height">Height (cm)
          <DraftField id="pf-height" inputMode="decimal" stored={shown(profile.heightCm)} onType={v => num(v, n => actions.set({heightCm: n}))} onCommit={actions.commit} /></label>
        <label className="f" htmlFor="pf-birth">Date of birth
          <DraftField type="date" id="pf-birth" stored={profile.birthDate ?? ''} onType={v => actions.set({birthDate: v || null})} onCommit={actions.commit} /></label>
        <label className="f" htmlFor="pf-years">Years training
          <DraftField id="pf-years" inputMode="decimal" stored={shown(profile.trainingYears)} onType={v => num(v, n => actions.set({trainingYears: n}))} onCommit={actions.commit} /></label>
      </div>
    </div>
    <div className="card"><h3>Current maxes</h3>
      <p className="note" style={{marginBottom: '10px'}}>For reference only: plans carry their own loads.</p>
      <div className="grid2">{PROFILE_LIFTS.map(l => <label className="f" htmlFor={'pf-max-' + l} key={l}>{LIFT_NAMES[l]} (kg)
        <DraftField id={'pf-max-' + l} inputMode="decimal" stored={shown(profile.maxes?.[l])}
          onType={v => num(v, n => actions.set({maxes: {[l]: n}}))} onCommit={actions.commit} /></label>)}</div>
    </div>
    <div className="card" id="pf-plates"><h3>Bar and plates</h3>
      <p className="note" style={{marginBottom: '10px'}}>For the plate calculator on the Train tab. Left empty, it assumes a {DEFAULT_BAR} kg bar and plenty of the usual plates.</p>
      <label className="f" htmlFor="pf-bar">Bar (kg)
        <DraftField id="pf-bar" inputMode="decimal" stored={shown(profile.bar)} onType={v => num(v, n => actions.set({bar: n}))} onCommit={actions.commit} /></label>
      <div className="eyebrow" style={{margin: '12px 0 6px'}}>Pairs of plates</div>
      <div className="plates-grid">{plateRows(profile.plates).map(w => <label className="f" htmlFor={'pf-plate-' + w} key={w}>{fmt(w)} kg
        <DraftField id={'pf-plate-' + w} inputMode="numeric" stored={shown(profile.plates?.find(p => p.weight === w)?.pairs)}
          onType={v => pairs(v, n => actions.set({plates: withPairs(profile.plates, w, n)}))} onCommit={actions.commit} /></label>)}</div>
    </div>
    <div className="card"><h3>Goals and notes</h3>
      <label className="f" htmlFor="pf-goals">Goals
        <DraftField multiline id="pf-goals" placeholder="e.g. 500 kg total at the spring meet" stored={profile.goals ?? ''} onType={text('goals')} onCommit={actions.commit} /></label>
      <label className="f" htmlFor="pf-notes" style={{marginTop: '10px'}}>Notes
        <DraftField multiline id="pf-notes" placeholder="Injuries, meet dates, anything Claude should know" stored={profile.notes ?? ''} onType={text('notes')} onCommit={actions.commit} /></label>
    </div>
    <div className="flex">
      <button className="btn" id="pf-done" onClick={actions.close}>Done</button>
      <button className="btn ghost" id="pf-signout" onClick={actions.signOut}>Sign out</button>
    </div>
  </>;
}

/** The Google photo, or the first letter of the name when there is none. */
export function Avatar({account, size}: {account: Pick<Account, 'name' | 'email' | 'photo'>; size: number}) {
  const style = {width: size, height: size};
  return account.photo
    ? <img className="avatar" src={account.photo} alt="" referrerPolicy="no-referrer" style={style} />
    : <span className="avatar" aria-hidden="true" style={{...style, fontSize: size / 2.2}}>{(account.name || account.email || '?').trim()[0]?.toUpperCase()}</span>;
}
