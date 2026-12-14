// The store's Remote, backed by Firestore: users/{uid}/{collection}/{id}.
import {collection, doc, onSnapshot, serverTimestamp, setDoc} from 'firebase/firestore';
import type {Firestore} from 'firebase/firestore';
import type {Remote} from './store';

export function firestoreRemote(fs: Firestore, uid: string): Remote {
  return {
    write: (col, id, fragment) => setDoc(doc(fs, 'users', uid, col, id), {...fragment, updatedAt: serverTimestamp()}, {merge: true}),
    listen: (col, onChanges, onError) => onSnapshot(collection(fs, 'users', uid, col), {includeMetadataChanges: false},
      snap => onChanges(snap.docChanges().map(ch => ({type: ch.type, id: ch.doc.id, data: ch.doc.data()})), snap.metadata.fromCache),
      onError),
  };
}
