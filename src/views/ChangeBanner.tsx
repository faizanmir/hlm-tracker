// "Plan changed": the reason Claude gave when it last saved the plan through MCP, until dismissed on this device.
import {dstr} from '../../program.js';
import type {PlanChange} from '../model/change';

export function ChangeBanner({change, onDismiss}: {change: PlanChange; onDismiss(): void}) {
  return <div className="alert change" id="plan-change" role="status">
    <div><b>Plan changed {dstr(change.at)}:</b> {change.reason}</div>
    <button className="btn" id="plan-change-ok" onClick={onDismiss}>Got it</button>
  </div>;
}
