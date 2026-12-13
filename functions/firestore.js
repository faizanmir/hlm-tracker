// Firestore adapters. OAuth state lives in top-level mcp_* collections, which firestore.rules closes to every client;
// only this function (Admin SDK) can read them. Tracker data is read from users/{uid}, the same documents the app uses.

// Timestamps (updatedAt) are bookkeeping, not tracker data.
function clean(doc) {
  const {updatedAt, ...rest} = doc;
  return rest;
}

export function oauthStore(db) {
  const ref = (kind, id) => db.collection('mcp_' + kind).doc(id);
  return {
    async get(kind, id) { const s = await ref(kind, id).get(); return s.exists ? s.data() : null; },
    put(kind, id, value) { return ref(kind, id).set(value); },
    // Read-and-delete in one transaction, so a code or refresh token can be used only once.
    take(kind, id) {
      return db.runTransaction(async tx => {
        const s = await tx.get(ref(kind, id));
        if (!s.exists) return null;
        tx.delete(ref(kind, id));
        return s.data();
      });
    },
  };
}

export function trackerData(db) {
  const user = uid => db.collection('users').doc(uid);
  async function all(uid, col) {
    const q = await user(uid).collection(col).get();
    return Object.fromEntries(q.docs.map(d => [d.id, clean(d.data())]));
  }
  return {
    programs: uid => all(uid, 'programs'),
    sessions: uid => all(uid, 'sessions'),
    weeks: uid => all(uid, 'weeks'),
    async settings(uid) { const s = await user(uid).collection('settings').doc('main').get(); return s.exists ? clean(s.data()) : null; },
  };
}
