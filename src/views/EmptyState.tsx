// No usable plan: while the first snapshots are on their way, say so; after that, offer the upload and the data tools.
import type {BadProgram} from './BadPrograms';
import {BadPrograms} from './BadPrograms';
import type {DataActions} from './DataCard';
import {DataCard} from './DataCard';
import type {UploadActions, UploadState} from './UploadCard';
import {UploadCard} from './UploadCard';

export interface EmptyStateProps {
  loaded: boolean;
  bad: BadProgram[];
  email: string;
  upload: UploadState;
  uploadActions: UploadActions;
  dataActions: DataActions;
}

export function EmptyState(p: EmptyStateProps) {
  if (!p.loaded) return <div className="card"><p className="muted" style={{margin: '0'}}>Loading your plans…</p></div>;
  return <>
    <div className="head"><h2>No plan yet</h2></div>
    <BadPrograms bad={p.bad} />
    <div className="card"><p style={{margin: '0'}}>Upload a plan as a JSON file below, or ask Claude to create one through the tracker's MCP connector.</p></div>
    <UploadCard state={p.upload} actions={p.uploadActions} />
    <DataCard email={p.email} actions={p.dataActions} />
  </>;
}
