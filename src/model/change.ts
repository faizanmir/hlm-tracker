// The plan's last change, as the MCP save_program recorded it ({at, reason}), and whether this device has dismissed it.
import {isObj} from '../../program.js';

export interface PlanChange {
  at: Date;
  reason: string;
  /** Identifies this change on this device: block id and time. */
  key: string;
}

/** The plan's last change, or null when there is none or it is not a {at, reason} with a real time. */
export function planChange(blockId: string, lastChange: unknown): PlanChange | null {
  if (!isObj(lastChange)) return null;
  const {at, reason} = lastChange as {at?: unknown; reason?: unknown};
  if (typeof reason !== 'string' || !reason.trim() || typeof at !== 'string') return null;
  const t = new Date(at);
  if (isNaN(t.getTime())) return null;
  return {at: t, reason: reason.trim(), key: `${blockId}|${at}`};
}

/** The dismissed keys with one more, keeping the newest 20 so the list never grows without end. */
export const withDismissed = (seen: string[], key: string) => [...seen.filter(k => k !== key), key].slice(-20);
