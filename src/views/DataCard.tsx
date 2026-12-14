// Backup and account: export and import JSON, sign out.
export interface DataActions { exportJSON(): void; importJSON(file: File): void; signOut(): void }

export function DataCard({email, actions}: {email: string; actions: DataActions}) {
  return (
    <div className="card"><h3>Your data</h3>
      <p className="note" style={{marginBottom: '10px'}}>Signed in as {email}. Logs sync through Firestore and keep working offline.</p>
      <div className="flex">
        <button className="btn ghost" id="export" onClick={() => actions.exportJSON()}>Export JSON</button>
        <label className="btn ghost" htmlFor="import-file" style={{display: 'inline-block'}}>Import JSON</label>
        <input type="file" id="import-file" accept="application/json" hidden onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) actions.importJSON(f);
        }} />
        <button className="btn ghost" id="signout" onClick={() => actions.signOut()}>Sign out</button>
      </div>
    </div>
  );
}
