import {initializeApp} from "firebase/app";
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,collection,setDoc,writeBatch,serverTimestamp,getDocsFromServer} from "firebase/firestore";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "firebase/auth";
import {firebaseConfig} from "../config.js";
import {MON,dstr,isObj,parseDate,validateProgram,CSV_TEMPLATE,HLM_SPAN,upgradeV1} from "../program.js";
import {DAY_NAMES,DAY_IDS,startOfDay,weekDayOf,dateOf as dateIn} from "./model/dates";
import {newUpload,checkUpload} from "./model/upload";
import {tickFragment} from "./model/train";
import {planBlock,pickBlock as pickBlockIn} from "./model/block";
import {sessionId,weekId,logsOf,merge,LEGACY_LOG,legacyToStandard,missingIn,autoDone} from "./model/logs";
import * as stats from "./model/stats";
import {createStore} from "./store";
import {firestoreRemote} from "./remote";
import {sharedView,rulesView,blockView,emptyView,compareView,weekLogView,trainDayView} from "./views/mount";
(function(){
// ---------- Dates and formatting ----------
const DAYN=DAY_NAMES,DAYID=DAY_IDS;
// The clock: the only place the app reads the current date.
const today=()=>startOfDay(new Date());
const dateOf=(w,d)=>dateIn(B.start,w,d);
function weekRange(w){return DAYN[0]+' '+dstr(dateOf(w,0))+' – '+DAYN[6]+' '+dstr(dateOf(w,6))}

// ---------- Blocks ----------
// A block is one dated plan. Every view reads the selected block through B, and B reads only its plan (version 2):
// loads, units, rounding, reference values, logged fields, check-in fields and chart series all come from there.
// Version 1 programs are upgraded to version 2 on read (upgradeV1); their percent loads use the 1RM inputs in settings/main.
// Logs use document IDs "{blockId}~w4-mon" and "{blockId}~w4". The HLM block's logs started at unprefixed IDs (w4-mon, w4);
// the app reads those until migrateHLMLogs has copied them to hlm~ IDs and checked the copy.
const HLM_ID=HLM_SPAN.id;
let B=null;
const todayIn=b=>weekDayOf(b.start,today());
const dayOf=(w,d)=>B.day(w,d);
// Input id suffix per logged field. load, reps and RPE keep the suffixes the app has always used.
// All usable blocks in date order, plus programs that failed validation.
function allBlocks(){const list=[],bad=[];
  for(const [id,p] of Object.entries(D.programs)){const e=validateProgram(id,p);
    if(e.length)bad.push({id,name:isObj(p)?p.name:'',errors:e});
    else{const legacyIds=id===HLM_ID&&!D.migration.hlmLogs;
      list.push(p.version===2?planBlock(id,p,'plan',legacyIds):planBlock(id,upgradeV1(p,orm()),'v1',legacyIds))}}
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
const S={user:null,authReady:false,view:{tab:'train',week:1,day:0}};
// Set by applyBlock once a block is chosen, which also moves the view to today.
let TODAY=null;
try{const v=JSON.parse(localStorage.getItem('hlm-view')||'null');if(v&&v.tab)S.view.tab=v.tab}catch(e){}

// ---------- Firebase store ----------
let fs=null, auth=null, uid=null;
const CONFIGURED=firebaseConfig&&firebaseConfig.apiKey&&!/^REPLACE/.test(firebaseConfig.apiKey);
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function setSync(t){$('sync').textContent=t}
const sessKey=(w,d)=>sessionId(B,w,d);
const weekKey=w=>weekId(B,w);
function getSess(w,d,create){const k=sessKey(w,d);if(!D.sessions[k]&&create)D.sessions[k]={sets:{},warm:{},extra:{},notes:'',done:false};return D.sessions[k]}
function getWeek(w,create){const k=weekKey(w);if(!D.weeks[k]&&create)D.weeks[k]={};return D.weeks[k]}
function orm(){return D.settings}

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
    S.user=u?{email:u.email,name:u.displayName}:null;uid=u?u.uid:null;
    hlmLogsChecked=false;
    if(u)store.start(firestoreRemote(fs,u.uid));else{store.stop();setSync('Signed out')}
    S.authReady=true;render();
  });
}
async function signIn(){try{await signInWithPopup(auth,new GoogleAuthProvider())}catch(e){setSync('Sign-in failed – '+(e.code||'error'));console.warn(e)}}
async function exportJSON(){
  const data={app:'hlm-tracker',exportedAt:new Date().toISOString(),settings:D.settings,sessions:D.sessions,weeks:D.weeks,programs:D.programs};
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download='hlm-tracker-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
async function importJSON(file){
  try{const x=JSON.parse(await file.text());if(x.app!=='hlm-tracker')throw new Error('Not an HLM tracker export');
    const b=writeBatch(fs);
    if(x.settings)b.set(doc(fs,'users',uid,'settings','main'),{s:+x.settings.s,b:+x.settings.b,d:+x.settings.d,updatedAt:serverTimestamp()});
    for(const col of ['sessions','weeks','programs'])for(const [id,v] of Object.entries(x[col]||{}))b.set(doc(fs,'users',uid,col,id),Object.assign(clean(v),{updatedAt:serverTimestamp()}));
    setSync('Importing…');await b.commit();setSync('Imported');
  }catch(e){setSync('Import failed – '+e.message);console.warn(e)}
}

// ---------- Derived ----------
// The pure versions live in model/stats.ts; these read the selected block and the loaded logs.
const logs=()=>logsOf(B,D.sessions,D.weeks);
const dayProgress=(w,d)=>stats.dayProgress(B,logs(),w,d);
const weekStats=w=>stats.weekStats(B,logs(),w);
// ---------- Render ----------
function renderEmptyHeader(){document.querySelector('h1').firstChild.nodeValue='Training tracker';$('sub').textContent='';const pk=$('bpick');if(pk)pk.remove()}
// ---------- React views: props and actions ----------
const programIds=()=>Object.keys(D.programs);
function uploadState(){const draft=S.upload||null;
  return {draft,check:draft?checkUpload(draft,allBlocks().list,programIds()):null,message:S.uploadMsg||null}}
const uploadActions={
  chooseFile:f=>f.text().then(text=>{S.upload=newUpload(f.name,text,allBlocks().list,today());S.uploadMsg=null;render()}),
  setField:(k,v)=>{if(!S.upload)return;S.upload={...S.upload,[k]:v};render()},
  save:()=>saveUpload(),
  cancel:()=>{S.upload=null;S.uploadMsg=null;render()},
  downloadTemplate:()=>downloadText('program-template.csv',CSV_TEMPLATE,'text/csv'),
};
const dataActions={exportJSON:()=>exportJSON(),importJSON:f=>importJSON(f),signOut:()=>signOut(auth)};
const blockActions={
  goToWeek:w=>{S.view.week=w;S.view.tab='train';S.view.day=TODAY.w===w?TODAY.d:0;persistView();render();window.scrollTo(0,0)},
  setRef:(id,v)=>setRef(id,v),
  commitRefs:()=>requestRender(),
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
function renderBlockHeader(list){
  const h1=document.querySelector('h1');h1.firstChild.nodeValue=B.name;
  $('sub').textContent=`${B.weeks} weeks · from ${dstr(B.start)} ${B.start.getFullYear()}`;
  let pk=$('bpick');
  if(list.length<2){if(pk)pk.remove();return}
  if(!pk){pk=document.createElement('select');pk.id='bpick';pk.setAttribute('aria-label','Block');pk.style.width='auto';h1.after(pk)}
  pk.innerHTML=list.map(b=>`<option value="${esc(b.id)}"${b.id===B.id?' selected':''}>${esc(b.name)} · ${dstr(b.start)}</option>`).join('')}
// #app is shared: React renders the tabs that have moved to it, the string renderers the rest.
const appView=sharedView(document.getElementById('app'));
function render(){
  const v=S.view;
  const gated=!CONFIGURED||!S.user;
  document.querySelector('.tabs').hidden=gated;
  if(gated){$('weeks').hidden=true;$('days').hidden=true;appView.release();$('app').innerHTML=renderGate();return}
  const {list}=allBlocks();
  if(!list.length){document.querySelector('.tabs').hidden=true;$('weeks').hidden=true;$('days').hidden=true;renderEmptyHeader();appView.show(emptyView(emptyProps()));return}
  applyBlock(pickBlock(list));renderBlockHeader(list);
  document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab===v.tab));
  // weeks strip
  let h='';for(let w=1;w<=B.weeks;w++){const k=B.wk(w);h+=`<button class="wk ph-${k.ph}${TODAY.w===w?' now':''}" id="wk-${w}" data-week="${w}" aria-pressed="${v.week===w}" title="${weekRange(w)}"><b>W${w}</b><span>${k.label}</span></button>`}
  $('weeks').innerHTML=h;$('weeks').hidden=v.tab==='block'||v.tab==='rules'||v.tab==='compare';
  // days strip
  if(v.tab==='train'){let dh='';for(let d=0;d<7;d++){const day=dayOf(v.week,d);const p=dayProgress(v.week,d);const dt=dateOf(v.week,d);
    const cls=['day',day.type!=='train'?'rest':'',p.done>0?(p.done>=p.total?'full':'has'):'',(TODAY.w===v.week&&TODAY.d===d)?'today':''].join(' ');
    dh+=`<button class="${cls}" id="dy-${d}" data-day="${d}" aria-pressed="${v.day===d}"><b>${DAYN[d]}</b><span>${dt.getDate()} ${MON[dt.getMonth()]}</span><i></i></button>`}
    $('days').innerHTML=dh;$('days').hidden=false}else $('days').hidden=true;
  const app=$('app');
  if(v.tab==='block')appView.show(blockView(blockProps()));
  else if(v.tab==='rules')appView.show(rulesView(B));
  else if(v.tab==='week')appView.show(weekLogView({block:B,logs:logs(),week:v.week,todayWeek:TODAY.w,checkin:getWeek(v.week),actions:weekLogActions}));
  else if(v.tab==='compare')appView.show(compareView({block:B,stats:[...Array(B.weeks)].map((_,i)=>weekStats(i+1)),currentWeek:TODAY.w,goToWeek:blockActions.goToWeek}));
  else appView.show(trainDayView({block:B,logs:logs(),week:v.week,day:v.day,actions:trainActions}));
  const cur=$('wk-'+v.week);if(cur&&!$('weeks').hidden){const st=$('weeks');const l=cur.offsetLeft-st.clientWidth/2+cur.clientWidth/2;st.scrollLeft=Math.max(0,l)}
}

async function saveUpload(){
  if(!S.upload)return;const r=checkUpload(S.upload,allBlocks().list,programIds());if(!r.ok)return;
  try{setSync('Saving…');await setDoc(doc(fs,'users',uid,'programs',r.id),Object.assign({},r.program,{updatedAt:serverTimestamp()}));
    D.programs[r.id]=r.program;S.upload=null;
    S.uploadMsg={ok:true,text:`Saved "${r.program.name}". It opens by itself from ${dstr(parseDate(r.program.start))}. To see it now, pick it in the header.`};setSync('Saved')}
  catch(e){S.uploadMsg={ok:false,text:'Not saved – '+(e.code||e.message)};setSync('Not saved');console.warn(e)}
  render()}
function downloadText(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
function renderGate(){
  if(!CONFIGURED)return `<div class="head"><h2>Finish setup</h2></div><div class="card"><p style="margin:0">Paste your Firebase web config into <code>config.js</code>, then reload. The README has the steps.</p></div>`;
  if(!S.authReady)return `<div class="card"><p class="muted" style="margin:0">Loading…</p></div>`;
  return `<div class="head"><h2>Sign in to load your logs</h2></div><div class="card restcard"><p>Your training log is private to your Google account and syncs across devices.</p><button class="btn" id="signin">Sign in with Google</button></div>`;
}

// ---------- Events ----------
function persistView(){try{localStorage.setItem('hlm-view',JSON.stringify({tab:S.view.tab}))}catch(e){}}
document.querySelector('header').addEventListener('change',e=>{
  // The pick lasts for this visit only: each load opens the block that is running by date.
  if(e.target.id==='bpick'){S.view.block=e.target.value;render();window.scrollTo(0,0)}});
document.querySelector('header').addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.dataset.tab){S.view.tab=t.dataset.tab;persistView();render();window.scrollTo(0,0)}
  else if(t.dataset.week){S.view.week=+t.dataset.week;render()}
  else if(t.dataset.day!=null){S.view.day=+t.dataset.day;render();window.scrollTo(0,0)}
});
// A reference value lives in the plan document. Version 1 programs use the 1RM inputs in settings/main instead.
function setRef(id,v){if(isNaN(v))return;
  if(B.source!=='plan'){const k={squat:'s',bench:'b',dead:'d'}[id];if(k&&v>20&&v<600)patch('settings','main',{[k]:v});return}
  if(v>0&&v<10000)patch('programs',B.id,{refs:{[id]:{value:v}}})}
const app=$('app');
app.addEventListener('click',e=>{const t=e.target.closest('button');if(t&&t.id==='signin')signIn()});

initStore();
})();
