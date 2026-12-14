// "Start from a template": each ready-made plan, and a request to paste into Claude, which fills in the loads from the
// profile maxes and saves the block through MCP.
import {useState} from 'react';
import type {Profile} from '../../program.js';
import {dstr} from '../../program.js';
import type {TemplateInfo} from '../templates';

export interface TemplatesCardProps {
  templates: TemplateInfo[];
  maxes: Profile['maxes'];
  /** The Monday a new block would start on. */
  start: Date;
  /** Puts text on the clipboard; rejects when the browser does not allow it. */
  copy(text: string): Promise<void>;
}

export const templateRequest = (t: TemplateInfo, start: Date) =>
  `Start the "${t.title}" template (${t.id}) in trackr, from Monday ${dstr(start)} ${start.getFullYear()}. Use my profile maxes.`;

export function TemplatesCard({templates, maxes, start, copy}: TemplatesCardProps) {
  const [copied, setCopied] = useState<{id: string; ok: boolean} | null>(null);
  if (!templates.length) return null;
  return <div className="card" id="templates">
    <div className="eyebrow" style={{marginBottom: '6px'}}>Start from a template</div>
    <p className="note" style={{marginBottom: '10px'}}>Copy a request, paste it in a Claude chat with the trackr connector, and Claude fills in your loads from your maxes.</p>
    {templates.map(t => {
      const missing = t.needs.filter(l => typeof (maxes || {})[l] !== 'number');
      const req = templateRequest(t, start);
      return <div className="tpl" key={t.id} id={'tpl-' + t.id}>
        <div className="exh"><span className="exn">{t.title}</span><span className="rx muted small">{t.weeks} weeks</span></div>
        <p className="note">{t.summary}</p>
        {missing.length > 0 && <p className="note">Your profile has no {missing.join(', ')} max yet: Claude will ask for it.</p>}
        <div className="flex">
          <button className="btn" id={'tpl-copy-' + t.id} onClick={() => copy(req).then(() => setCopied({id: t.id, ok: true}), () => setCopied({id: t.id, ok: false}))}>
            Copy request for Claude</button>
          {copied?.id === t.id && copied.ok && <span className="muted small" role="status">Copied. Paste it in Claude.</span>}
        </div>
        {copied?.id === t.id && !copied.ok && <p className="note" role="status">Copying isn't allowed here. Copy this by hand: <code>{req}</code></p>}
      </div>;
    })}
  </div>;
}
