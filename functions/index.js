// Cloud Functions entry point: wires real Firestore, Firebase Auth, clock and randomness into the handler.
import {randomBytes} from 'node:crypto';
import {onRequest} from 'firebase-functions/v2/https';
import {logger} from 'firebase-functions/logger';
import {defineString} from 'firebase-functions/params';
import {initializeApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
import {firebaseConfig} from './config.js';
import {createOAuth} from './oauth.js';
import {createHandler} from './app.js';
import {createMcpServer} from './tools.js';
import {oauthStore, trackerData} from './firestore.js';
import {loadTemplates} from './templates.js';

// Firebase uid of the tracker owner, the only account allowed to connect. Set in functions/.env (not committed).
const OWNER_UID = defineString('OWNER_UID');

initializeApp();

let handler = null;
function buildHandler() {
  const db = getFirestore();
  const data = trackerData(db);
  const {templates, problems} = loadTemplates(new URL('./templates/', import.meta.url));
  if (problems.length) logger.warn('templates left out', {problems});
  const oauth = createOAuth({
    store: oauthStore(db),
    now: () => Date.now(),
    randomToken: () => randomBytes(32).toString('base64url'),
    verifyIdToken: token => getAuth().verifyIdToken(token),
    ownerUid: OWNER_UID.value(),
    firebaseConfig,
  });
  return createHandler({
    oauth,
    makeMcpServer: uid => createMcpServer({uid, data, now: () => Date.now(), templates}),
    baseUrl: req => 'https://' + (req.get('x-forwarded-host') || req.get('host')),
    log: (severity, message, fields) => logger[severity](message, fields),
  });
}

// maxInstances caps cost if the public URL is hammered.
export const mcp = onRequest({region: 'asia-south1', memory: '256MiB', maxInstances: 2}, (req, res) => {
  handler ??= buildHandler();
  return handler(req, res);
});
