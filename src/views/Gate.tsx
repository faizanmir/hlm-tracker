// What shows before the app can load logs: setup instructions, a loading line, or the sign-in button.
export interface GateProps { configured: boolean; authReady: boolean; onSignIn(): void }

export function Gate({configured, authReady, onSignIn}: GateProps) {
  if (!configured) return <><div className="head"><h2>Finish setup</h2></div>
    <div className="card"><p style={{margin: '0'}}>Paste your Firebase web config into <code>config.js</code>, then reload. The README has the steps.</p></div></>;
  if (!authReady) return <div className="card"><p className="muted" style={{margin: '0'}}>Loading…</p></div>;
  return <><div className="head"><h2>Sign in to load your logs</h2></div>
    <div className="card restcard"><p>Your training log is private to your Google account and syncs across devices.</p>
      <button className="btn" id="signin" onClick={onSignIn}>Sign in with Google</button></div></>;
}
