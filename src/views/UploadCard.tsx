// Load next program: pick a CSV, adjust name and start, see what it makes and what's wrong, then save.
import {dstr} from '../../program.js';
import type {UploadCheck, UploadDraft} from '../model/upload';
import {uploadSummary} from '../model/upload';

export interface UploadActions {
  chooseFile(file: File): void;
  setField(field: 'name' | 'start', value: string): void;
  save(): void;
  cancel(): void;
  downloadTemplate(): void;
}
export interface UploadState {
  draft: UploadDraft | null;
  check: UploadCheck | null;
  message: {ok: boolean; text: string} | null;
}

export function UploadCard({state, actions}: {state: UploadState; actions: UploadActions}) {
  const {draft, check, message} = state;
  return (
    <div className="card upl"><h3>Load next program</h3>
      <p className="note" style={{marginBottom: '10px'}}>Upload a CSV with one row per exercise per day. Required columns: week, day, exercise, sets, reps, load. Load is kg (100), a percent of a 1RM (75%bench) or text (RPE 8). Optional: type (train, recovery, rest), day_title, lift, rpe, note, week_label, phase, week_rule. The template shows each one.</p>
      <div className="flex">
        <label className="btn ghost" htmlFor="csv-file" style={{display: 'inline-block'}}>Choose CSV</label>
        <input type="file" id="csv-file" accept=".csv,text/csv" hidden onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) actions.chooseFile(f);
        }} />
        <button className="btn ghost" id="csv-template" onClick={() => actions.downloadTemplate()}>Download template</button>
      </div>
      {message && <div className={message.ok ? 'ok-msg' : 'alert'} style={{marginTop: '12px'}}>{message.text}</div>}
      {draft && check && <>
        <p className="small" style={{margin: '12px 0 6px'}}>File: <strong>{draft.fileName}</strong></p>
        <div className="grid2">
          <label className="f" htmlFor="up-name">Program name
            <input type="text" id="up-name" value={draft.name} onChange={e => actions.setField('name', e.target.value)} /></label>
          <label className="f" htmlFor="up-start">Start date (a Monday)
            <input type="date" id="up-start" value={draft.start} onChange={e => actions.setField('start', e.target.value)} /></label>
        </div>
        {check.errors.length > 0
          ? <div className="alert" style={{marginTop: '12px'}}>Fix these and choose the file again:
            <ul className="ol" style={{marginTop: '6px'}}>
              {check.errors.slice(0, 12).map((m, i) => <li key={i}>{m}</li>)}
              {check.errors.length > 12 && <li>…and {check.errors.length - 12} more</li>}
            </ul></div>
          : 'program' in check && <Preview check={check} />}
        <div className="flex" style={{marginTop: '10px'}}>
          <button className="btn" id="up-save" disabled={!check.ok} onClick={() => actions.save()}>Save program</button>
          <button className="btn ghost" id="up-cancel" onClick={() => actions.cancel()}>Cancel</button>
        </div>
      </>}
    </div>
  );
}

function Preview({check}: {check: Extract<UploadCheck, {id: string}>}) {
  const s = uploadSummary(check.program);
  return <>
    <dl>
      <dt>Dates</dt><dd>{dstr(s.start)} {s.start.getFullYear()} – {dstr(s.end)} {s.end.getFullYear()} · {s.weeks} week{s.weeks > 1 ? 's' : ''}</dd>
      <dt>Training days</dt><dd>{s.trainingDays}</dd>
      <dt>Exercises</dt><dd>{s.exercises} across all days, {s.sets} sets</dd>
    </dl>
    {check.replaces && <p className="alert" style={{margin: '0 0 10px'}}>A program with this name and start date exists. Saving replaces it. Logs are kept and stay matched by exercise.</p>}
  </>;
}
