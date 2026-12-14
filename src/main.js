import {initializeApp} from "firebase/app";
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,collection,setDoc,writeBatch,serverTimestamp,getDocsFromServer} from "firebase/firestore";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "firebase/auth";
import {firebaseConfig} from "../config.js";
import {dstr,isObj,parseDate,validateProgram,PLAN_TEMPLATE,HLM_SPAN,profileErrors} from "../program.js";
import {startOfDay,weekDayOf} from "./model/dates";
import {newUpload,checkUpload} from "./model/upload";
import {tickFragment} from "./model/train";
import {planBlock,pickBlock as pickBlockIn} from "./model/block";
import {sessionId,weekId,logsOf,merge,LEGACY_LOG,legacyToStandard,missingIn,autoDone} from "./model/logs";
import * as stats from "./model/stats";
import {createStore} from "./store";
import {firestoreRemote} from "./remote";
import {pageRoot,shellView,gateView,rulesView,blockView,emptyView,compareView,weekLogView,trainDayView,profileView} from "./views/mount";
(function(){
// ---------- Dates and formatting ----------
// The clock: the only place the app reads the current date.
const today=()=>startOfDay(new Date());

// ---------- Blocks ----------
// A block is one dated plan. Every view reads the selected block through B, and B reads only its plan (version 2):
// loads, units, logged fields, check-in fields, charts and comparisons all come from there. The app works nothing out.
// A version 1 program is not shown: it is listed with the programs that need fixing.
// Logs use document IDs "{blockId}~w4-mon" and "{blockId}~w4". The HLM block's logs started at unprefixed IDs (w4-mon, w4);
// the app reads those until migrateHLMLogs has copied them to hlm~ IDs and checked the copy.
const HLM_ID=HLM_SPAN.id;
let B=null;
const todayIn=b=>weekDayOf(b.start,today());
// Input id suffix per logged field. load, reps and RPE keep the suffixes the app has always used.
// All usable blocks in date order, plus programs that failed validation.
function allBlocks(){const list=[],bad=[];
  for(const [id,p] of Object.entries(D.programs)){
    const e=isObj(p)&&p.version!==2?['version 1 programs are no longer shown: save it again as a version 2 plan with final numbers']:validateProgram(id,p);
    if(e.length)bad.push({id,name:isObj(p)?p.name:'',errors:e});
    else list.push(planBlock(id,p,id===HLM_ID&&!D.migration.hlmLogs))}
  list.sort((a,b)=>a.start-b.start);return {list,bad}}
// Copies the HLM block's logs from their original IDs (w4-mon, w4) to standard ones (hlm~w4-mon, hlm~w4), checks the
// copy against the server, then records settings/migration {hlmLogs:true}, which switches the app to the copies.
// The originals are never changed or deleted: they stay as a backup. Bar speed and trap notes move into extra.
// The copy only adds fields the copy lacks, so it is safe to repeat. It runs on every load, which also picks up
// sets logged since by a device still running the old app. A value that device changed is not copied over a newer one.
async function hlmLogGaps(){
  const cols=['sessions','weeks'],gaps=[];
  const snaps=await Promise.all(cols.map(c=>getDocsFromServer(collection(fs,'users',uid,c))));
  snaps.forEach((snap,i)=>{const all=Object.fromEntries(snap.docs.map(d=>[d.id,clean(d.data())]));
    for(const [id,d] of Object.entries(all))if(LEGACY_LOG.test(id)){const m=missingIn(legacyToStandard(cols[i],d),all[HLM_ID+'~'+id]);
      if(Object.keys(m).length)gaps.push({col:cols[i],id:HLM_ID+'~'+id,frag:m})}});
  return gaps}
// Once per sign-in: the check reads every session and week document from the server.
let migrating=false,hlmLogsChecked=false;
async function migrateHLMLogs(){
  if(migrating||hlmLogsChecked||!uid)return;migrating=true;
  try{
    const gaps=await hlmLogGaps();
    if(gaps.length){const b=writeBatch(fs);for(const g of gaps)b.set(doc(fs,'users',uid,g.col,g.id),Object.assign({},g.frag,{updatedAt:serverTimestamp()}),{merge:true});await b.commit()}
    const left=await hlmLogGaps();
    // An incomplete copy is retried at the next sign-in or reload, not on every snapshot.
    if(left.length){hlmLogsChecked=true;console.warn('HLM log copy incomplete, still reading the originals:',left.map(g=>g.id));return}
    if(!D.migration.hlmLogs)await setDoc(doc(fs,'users',uid,'settings','migration'),{hlmLogs:true,at:serverTimestamp()},{merge:true});
    hlmLogsChecked=true;
  }catch(e){console.warn('HLM log copy not finished yet:',e.code||e.message)}
  finally{migrating=false}}
const pickBlock=list=>pickBlockIn(list,S.view.block,today());
function applyBlock(b){
  const changed=!B||B.id!==b.id;B=b;TODAY=todayIn(b);if(!changed)return;
  if(TODAY.w>=1&&TODAY.w<=b.weeks){S.view.week=TODAY.w;S.view.day=TODAY.d}else{S.view.week=TODAY.w>b.weeks?b.weeks:1;S.view.day=0}}

// ---------- State ----------
// Synced data lives in the store (D is its data); S holds what this page alone knows: who is signed in and what is on screen.
const store=createStore({timers:{set:(fn,ms)=>setTimeout(fn,ms),clear:h=>clearTimeout(h)},isOnline:()=>navigator.onLine,warn:(...a)=>console.warn(...a)});
const D=store.data;
const S={user:null,authReady:false,sync:'Loading…',view:{tab:'train',week:1,day:0}};
// Set by applyBlock once a block is chosen, which also moves the view to today.
let TODAY=null;
try{const v=JSON.parse(localStorage.getItem('hlm-view')||'null');if(v&&v.tab)S.view.tab=v.tab}catch(e){}

// ---------- Firebase store ----------
let fs=null, auth=null, uid=null;
const CONFIGURED=firebaseConfig&&firebaseConfig.apiKey&&!/^REPLACE/.test(firebaseConfig.apiKey);
const $=id=>document.getElementById(id);
function setSync(t){if(S.sync===t)return;S.sync=t;render()}
const sessKey=(w,d)=>sessionId(B,w,d);
const weekKey=w=>weekId(B,w);
function getSess(w,d,create){const k=sessKey(w,d);if(!D.sessions[k]&&create)D.sessions[k]={sets:{},warm:{},extra:{},notes:'',done:false};return D.sessions[k]}
function getWeek(w,create){const k=weekKey(w);if(!D.weeks[k]&&create)D.weeks[k]={};return D.weeks[k]}

const patch=store.patch;
const patchSess=(w,d,f)=>patch('sessions',sessKey(w,d),f);
const patchWeek=(w,f)=>patch('weeks',weekKey(w),f);

// deferred render while typing
let pendingRender=false;
function requestRender(){const a=document.activeElement;if(a&&$('app').contains(a)&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)){pendingRender=true;return}render()}
document.addEventListener('focusout',()=>setTimeout(()=>{if(pendingRender){const a=document.activeElement;if(!(a&&$('app').contains(a)&&/INPUT|TEXTAREA|SELECT/.test(a.tagName))){pendingRender=false;render()}}},50));

function clean(d){const x=Object.assign({},d);delete x.updatedAt;return JSON.parse(JSON.stringify(x))}
store.onStatus(setSync);
// The HLM log copy reads what it depends on from the server, so the first snapshots (cached or not) are enough.
store.subscribe(()=>{if(store.loaded)migrateHLMLogs();requestRender()});
function initStore(){
  if(!CONFIGURED){setSync('Not configured');render();return}
  const app=initializeApp(firebaseConfig);
  fs=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
  auth=getAuth(app);
  onAuthStateChanged(auth,u=>{
    S.user=u?{email:u.email,name:u.displayName||'',photo:u.photoURL||null}:null;uid=u?u.uid:null;
    hlmLogsChecked=false;
    if(u)store.start(firestoreRemote(fs,u.uid));else{store.stop();setSync('Signed out')}
    S.authReady=true;render();
  });
}
async function signIn(){try{await signInWithPopup(auth,new GoogleAuthProvider())}catch(e){setSync('Sign-in failed – '+(e.code||'error'));console.warn(e)}}
async function exportJSON(){
  const data={app:'hlm-tracker',exportedAt:new Date().toISOString(),settings:D.settings,profile:D.profile,sessions:D.sessions,weeks:D.weeks,programs:D.programs};
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download='hlm-tracker-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
async function importJSON(file){
  try{const x=JSON.parse(await file.text());if(x.app!=='hlm-tracker')throw new Error('Not an HLM tracker export');
    const b=writeBatch(fs);
    if(x.settings)b.set(doc(fs,'users',uid,'settings','main'),{s:+x.settings.s,b:+x.settings.b,d:+x.settings.d,updatedAt:serverTimestamp()});
    if(x.profile&&!profileErrors(x.profile).length)b.set(doc(fs,'users',uid,'settings','profile'),Object.assign(clean(x.profile),{updatedAt:serverTimestamp()}),{merge:true});
    for(const col of ['sessions','weeks','programs'])for(const [id,v] of Object.entries(x[col]||{}))b.set(doc(fs,'users',uid,col,id),Object.assign(clean(v),{updatedAt:serverTimestamp()}));
    setSync('Importing…');await b.commit();setSync('Imported');
  }catch(e){setSync('Import failed – '+e.message);console.warn(e)}
}

// ---------- Derived ----------
// The pure versions live in model/stats.ts; these read the selected block and the loaded logs.
const logs=()=>logsOf(B,D.sessions,D.weeks);
const weekStats=w=>stats.weekStats(B,logs(),w);
// ---------- Render ----------
// ---------- React views: props and actions ----------
const programIds=()=>Object.keys(D.programs);
function uploadState(){const draft=S.upload||null;
  return {draft,check:draft?checkUpload(draft,allBlocks().list,programIds()):null,message:S.uploadMsg||null}}
const uploadActions={
  chooseFile:f=>f.text().then(text=>{S.upload=newUpload(f.name,text,allBlocks().list,today());S.uploadMsg=null;render()}),
  setField:(k,v)=>{if(!S.upload)return;S.upload={...S.upload,[k]:v};render()},
  save:()=>saveUpload(),
  cancel:()=>{S.upload=null;S.uploadMsg=null;render()},
  downloadTemplate:()=>downloadText('plan-template.json',JSON.stringify(PLAN_TEMPLATE,null,2)+'\n','application/json'),
};
const dataActions={exportJSON:()=>exportJSON(),importJSON:f=>importJSON(f),signOut:()=>signOut(auth)};
const blockActions={
  goToWeek:w=>{S.view.week=w;S.view.tab='train';S.view.day=TODAY.w===w?TODAY.d:0;persistView();render();window.scrollTo(0,0)},
};
const weekLogActions={
  setCheckin:(w,id,value)=>{patchWeek(w,{[id]:value});if(typeof value!=='string')render()},
  commit:()=>requestRender(),
};
// Every Train-day action acts on the day on screen.
const trainActions={
  toggleWarm:i=>{const {week:w,day:d}=S.view,s=getSess(w,d,true);patchSess(w,d,{warm:{[i]:!(s.warm||{})[i]}});render()},
  tickSet:(ex,si)=>{const {week:w,day:d}=S.view,s=getSess(w,d,true);const cur=((s.sets||{})[ex.id]||{})[si]||{};
    patchSess(w,d,{sets:{[ex.id]:{[si]:tickFragment(ex,ex.sets[si],cur)}}});render()},
  typeSet:(ex,si,key,v)=>{const {week:w,day:d}=S.view;const frag={[key]:v};
    const auto=autoDone(getSess(w,d,true),ex,si,key,v);if(auto!==null)frag.done=auto;
    patchSess(w,d,{sets:{[ex.id]:{[si]:frag}}});render()},
  setExtra:(exId,fid,v)=>{const {week:w,day:d}=S.view;patchSess(w,d,{extra:{[exId]:{[fid]:v}}});render()},
  setNotes:v=>{const {week:w,day:d}=S.view;patchSess(w,d,{notes:v})},
  toggleDone:()=>{const {week:w,day:d}=S.view,s=getSess(w,d,true);patchSess(w,d,{done:!s.done});render()},
  commit:()=>requestRender(),
};
const emptyProps=()=>({loaded:store.loaded,bad:allBlocks().bad,email:S.user.email,upload:uploadState(),uploadActions,dataActions});
const blockProps=()=>({block:B,logs:logs(),currentWeek:TODAY.w,bad:allBlocks().bad,email:S.user.email,upload:uploadState(),
  actions:blockActions,uploadActions,dataActions});
const page=pageRoot(document.getElementById('root'));
// The profile opens from the header and closes back to the tab the lifter came from. It is not remembered across loads.
const profileActions={
  set:frag=>{store.patch('settings','profile',frag);requestRender()},
  commit:()=>requestRender(),
  close:()=>{S.view.tab=S.view.back||'train';render();window.scrollTo(0,0)},
  signOut:()=>signOut(auth),
};
const accountHeader=()=>({account:{name:S.user.name,email:S.user.email,photo:S.user.photo},open:S.view.tab==='profile',
  onOpen:()=>{if(S.view.tab==='profile')return profileActions.close();S.view.back=S.view.tab;S.view.tab='profile';render();window.scrollTo(0,0)}});
const profileContent=()=>profileView({account:{name:S.user.name,email:S.user.email,photo:S.user.photo},profile:D.profile,actions:profileActions});
const navActions={
  onTab:t=>{S.view.tab=t;persistView();render();window.scrollTo(0,0)},
  onWeek:w=>{S.view.week=w;render()},
  onDay:d=>{S.view.day=d;render();window.scrollTo(0,0)},
};
// The pick lasts for this visit only: each load opens the block that is running by date.
const pickActions=id=>{S.view.block=id;render();window.scrollTo(0,0)};
// Everything on screen is drawn from S, the store's data and the selected block B.
function render(){
  const v=S.view,base={title:'Training tracker',sub:'',sync:S.sync,picker:null,nav:null};
  if(!CONFIGURED||!S.user){page.show(shellView(base,gateView({configured:!!CONFIGURED,authReady:S.authReady,onSignIn:signIn})));return}
  base.account=accountHeader();
  const {list}=allBlocks();
  if(!list.length){page.show(shellView(base,v.tab==='profile'?profileContent():emptyView(emptyProps())));return}
  applyBlock(pickBlock(list));
  const header={...base,title:B.name,sub:`${B.weeks} weeks · from ${dstr(B.start)} ${B.start.getFullYear()}`,
    picker:list.length<2?null:{blocks:list,selected:B.id,onPick:pickActions},
    nav:{block:B,logs:logs(),tab:v.tab,week:v.week,day:v.day,today:TODAY,...navActions}};
  page.show(shellView(header,content(v)));
}
function content(v){
  if(v.tab==='profile')return profileContent();
  if(v.tab==='block')return blockView(blockProps());
  if(v.tab==='rules')return rulesView(B);
  if(v.tab==='week')return weekLogView({block:B,logs:logs(),week:v.week,checkin:getWeek(v.week),actions:weekLogActions});
  if(v.tab==='compare')return compareView({block:B,stats:[...Array(B.weeks)].map((_,i)=>weekStats(i+1)),currentWeek:TODAY.w,goToWeek:blockActions.goToWeek});
  return trainDayView({block:B,logs:logs(),week:v.week,day:v.day,actions:trainActions});
}

async function saveUpload(){
  if(!S.upload)return;const r=checkUpload(S.upload,allBlocks().list,programIds());if(!r.ok)return;
  try{setSync('Saving…');await setDoc(doc(fs,'users',uid,'programs',r.id),Object.assign({},r.program,{updatedAt:serverTimestamp()}));
    D.programs[r.id]=r.program;S.upload=null;
    S.uploadMsg={ok:true,text:`Saved "${r.program.name}". It opens by itself from ${dstr(parseDate(r.program.start))}. To see it now, pick it in the header.`};setSync('Saved')}
  catch(e){S.uploadMsg={ok:false,text:'Not saved – '+(e.code||e.message)};setSync('Not saved');console.warn(e)}
  render()}
function downloadText(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
// ---------- Events ----------
function persistView(){if(S.view.tab==='profile')return;try{localStorage.setItem('hlm-view',JSON.stringify({tab:S.view.tab}))}catch(e){}}

initStore();
})();
