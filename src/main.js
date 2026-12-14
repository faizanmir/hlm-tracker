import {initializeApp} from "firebase/app";
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,collection,setDoc,writeBatch,serverTimestamp,getDocsFromServer} from "firebase/firestore";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "firebase/auth";
import {firebaseConfig} from "../config.js";
import {MON,dstr,isObj,PHASES,parseDate,validateProgram,CSV_TEMPLATE,HLM_SPAN,
  DEFAULT_FIELDS,LOG_KEY,upgradeV1,estimateMax} from "../program.js";
import {DAY_NAMES,DAY_IDS,startOfDay,weekDayOf,dateOf as dateIn} from "./model/dates";
import {fmt,parseTime,fmtTime,fmtSet} from "./model/format";
import {newUpload,checkUpload} from "./model/upload";
import {planBlock,pickBlock as pickBlockIn,phaseLabel,seriesTarget as seriesTargetIn} from "./model/block";
import {sessionId,weekId,logsOf,merge,LEGACY_LOG,legacyToStandard,missingIn,extraVal,autoDone} from "./model/logs";
import * as stats from "./model/stats";
import {createStore} from "./store";
import {firestoreRemote} from "./remote";
import {sharedView,rulesView,blockView,emptyView,compareView,weekLogView} from "./views/mount";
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
const FIELD_SUFFIX={load:'w',reps:'r',rpe:'p',time:'t',distance:'d'};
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
const seriesTarget=(w,name)=>seriesTargetIn(B,w,name);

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
const bestFor=(w,match)=>stats.bestFor(B,logs(),w,match);
const bestSet=(w,name)=>stats.bestSet(B,logs(),w,name);
const prevEntry=(w,d,ex,si)=>stats.prevEntry(logs(),w,d,ex,si);
const weekStats=w=>stats.weekStats(B,logs(),w);
// A prescribed value as text: loads in the plan's units, time as m:ss, distance in the plan's distance unit.
function targetText(st,f,strong){const v=f==='load'?st.load:st[f];
  if(f==='load'&&v===null){const r=(B.plan.refs||{})[st.spec.of];return `${fmt(+(st.spec.pct*100).toFixed(2))}% ${esc(r?r.name:st.spec.of)}`}
  if(v==null||v==='')return '';
  if(typeof v!=='number')return esc(v);
  const n=f==='time'?fmtTime(v):fmt(v);return strong?`<strong>${n}</strong>`:n}
function prevText(w,ex,prev,cur){
  const lab=`Last week (W${w-1}): `,rpe=prev.rpe?' @ '+esc(prev.rpe):'';
  if(!ex.fields.includes('load')&&!ex.fields.includes('reps'))
    return lab+`<b>${ex.fields.filter(f=>f!=='rpe').map(f=>esc(prev[LOG_KEY[f]]||'–')+(f==='distance'&&prev.dist?' '+esc(B.distanceUnit):'')).join(' · ')}</b>`+rpe;
  let t=lab+`<b>${esc(prev.w||'–')} × ${esc(prev.r||'–')}</b>`+rpe;
  const pw=parseFloat(prev.w),cw=parseFloat(cur.w),pr=parseFloat(prev.r),cr=parseFloat(cur.r);
  if(!isNaN(pw)&&!isNaN(cw)&&cw!==pw)t+=` · <span class="${cw>pw?'up':''}">${cw>pw?'▲ +':'▼ '}${fmt(+Math.abs(cw-pw).toFixed(2))} ${B.units}</span>`;
  else if(!isNaN(pr)&&!isNaN(cr)&&cr!==pr&&(isNaN(pw)||cw===pw))t+=` · <span class="${cr>pr?'up':''}">${cr>pr?'▲ +':'▼ '}${Math.abs(cr-pr)} reps</span>`;
  else if(!isNaN(pw)&&cw===pw&&cr===pr)t+=' · matched';
  return t}
function prevLine(w,d,ex,si,cur,idp){const p=prevEntry(w,d,ex,si);return p?`<span class="prev" id="pv-${idp}">${prevText(w,ex,p,cur)}</span>`:''}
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
  else{appView.release();app.innerHTML=renderDay(v.week,v.day)}
  const cur=$('wk-'+v.week);if(cur&&!$('weeks').hidden){const st=$('weeks');const l=cur.offsetLeft-st.clientWidth/2+cur.clientWidth/2;st.scrollLeft=Math.max(0,l)}
}

function renderDay(w,d){
  const k=B.wk(w),day=dayOf(w,d),s=getSess(w,d)||{sets:{},warm:{},extra:{},notes:'',done:false};
  const dt=dateOf(w,d),rule=B.rule(w);
  let h=`<div class="head ph-${k.ph}"><div class="eyebrow">Week ${w} · ${DAYN[d]} ${dstr(dt)}<span class="chip">${esc(phaseLabel(k))}</span></div><h2>${esc(day.title)}</h2>${day.type==='train'&&rule?`<p class="rule">${esc(rule)}</p>`:''}</div>`;
  if(day.type!=='train'){
    h+=`<div class="card restcard"><p>${esc(day.text)}</p>${day.type==='recovery'?`<button class="btn ${s.done?'ok':''}" id="rest-done" data-act="restdone">${s.done?'✓ Recovery done':'Mark recovery done'}</button>`:''}
    <label class="f" for="notes-${w}-${d}" style="width:100%">Notes<textarea id="notes-${w}-${d}" data-f="notes" placeholder="Steps, how you feel…">${esc(s.notes)}</textarea></label></div>`;
    return h;
  }
  const warm=B.warmup(day);
  if(warm.length)h+=`<div class="card"><div class="eyebrow" style="margin-bottom:8px">Warm-up</div><div class="warm">${warm.map((t,i)=>`<button class="tick" id="wu-${i}" data-warm="${i}" aria-pressed="${!!(s.warm||{})[i]}">${(s.warm||{})[i]?'✓ ':''}${esc(t)}</button>`).join('')}</div></div>`;
  const LAB={load:B.units,reps:'Reps',rpe:'RPE',time:'Time',distance:B.distanceUnit};
  const COL={load:'minmax(0,1fr)',reps:'minmax(0,.8fr)',rpe:'minmax(0,.8fr)',time:'minmax(0,1fr)',distance:'minmax(0,.9fr)'};
  h+=`<div class="card">`;
  day.items.forEach(ex=>{
    const strength=ex.fields.includes('load')||ex.fields.includes('reps');
    let rx;
    if(ex.singles)rx=`up to ${ex.sets.length} singles`;
    else if(strength){const tw=[...new Set(ex.sets.map(x=>x.load))],tr=[...new Set(ex.sets.map(x=>x.reps))];
      const rxW=tw.length===1?(typeof tw[0]==='number'?`<strong>${fmt(tw[0])} ${B.units}</strong>`:targetText(ex.sets[0],'load')):'ramp';
      rx=`${ex.sets.length} × ${tr.map(esc).join('/')}${ex.fields.includes('load')?' · '+rxW:''}`}
    else rx=`${ex.sets.length} × ${setTarget(ex,ex.sets[0])}`;
    const custom=ex.fields.join()!==DEFAULT_FIELDS.join();
    h+=`<div class="ex${ex.track?' main':''}"><div class="exh"><span class="exn">${esc(ex.name)}</span><span class="rx">${rx}${ex.rpe?' · RPE '+esc(ex.rpe):''}</span></div>${ex.note?`<p class="note">${esc(ex.note)}</p>`:''}
    <div class="sets"${custom?` style="grid-template-columns:24px minmax(0,1.15fr) ${ex.fields.map(f=>COL[f]).join(' ')} 40px"`:''}><span class="lab">#</span><span class="lab">Target</span>${ex.fields.map(f=>`<span class="lab">${esc(LAB[f])}</span>`).join('')}<span class="lab"></span>`;
    ex.sets.forEach((st,si)=>{
      const a=((s.sets||{})[ex.id]||[])[si]||{};const idp=`${w}-${d}-${ex.id}-${si}`;
      const tip=setTarget(ex,st,true)+(st.rpe?' @ RPE '+st.rpe:'');
      h+=`<div class="row${a.done?' done':''}${st.opt?' opt':''}" data-ex="${esc(ex.id)}" data-si="${si}">
        <span class="sn">${ex.singles?'S'+(si+1):si+1}</span><span class="tg" title="${esc(tip)}">${setTarget(ex,st)}${st.rpe?` <span class="muted">@${esc(st.rpe)}</span>`:''}</span>
        ${ex.fields.map(f=>setInput(ex,st,f,a,idp,si)).join('')}
        <button class="chk" id="c-${idp}" data-act="set" aria-pressed="${!!a.done}" aria-label="Set ${si+1} done">✓</button>${prevLine(w,d,ex,si,a,idp)}</div>`;
    });
    h+=`</div>`;
    if(ex.extra.length)h+=`<div class="extra">${ex.extra.map(f=>{const v=extraVal(s,ex.id,f.id),id=`x-${w}-${d}-${ex.id}-${f.id}`;
      return f.type==='choice'?`<select id="${id}" data-xf="${esc(f.id)}" data-ex="${esc(ex.id)}" aria-label="${esc(f.label)}"><option value="">${esc(f.label)}</option>${f.options.map(o=>`<option${v===o?' selected':''}>${esc(o)}</option>`).join('')}</select>`
        :`<input type="text" id="${id}" data-xf="${esc(f.id)}" data-ex="${esc(ex.id)}" value="${esc(v)}" placeholder="${esc(f.label)}" aria-label="${esc(f.label)}">`}).join('')}</div>`;
    h+=`</div>`;
  });
  h+=`</div>`;
  for(const ref of [...new Set(day.items.map(e=>e.estimate).filter(Boolean))])h+=estimateCard(w,ref,day.items.find(e=>e.estimate===ref));
  h+=`<div class="card"><label class="f" for="notes-${w}-${d}">Session notes<textarea id="notes-${w}-${d}" data-f="notes" placeholder="How it went, anything off-script…">${esc(s.notes)}</textarea></label></div>`;
  const p=dayProgress(w,d);
  h+=`<div class="flex"><button class="btn ${s.done?'ok':''}" id="sess-done" data-act="sessdone">${s.done?'✓ Session complete':'Mark session complete'}</button><span class="muted small" id="sets-count">${p.done}/${p.total} sets ticked</span></div>`;
  return h;
}
// One set's prescription: "100 × 5" for strength work, "30:00 · 5 km" for time and distance work. plain drops the markup.
function setTarget(ex,st,plain){
  const t=f=>{const v=targetText(st,f,!plain&&f!=='reps');return plain?v.replace(/<[^>]+>/g,''):v};
  if(ex.fields.includes('load')||ex.fields.includes('reps')){const parts=ex.fields.filter(f=>f==='load'||f==='reps').map(t).filter(Boolean);
    return parts.join(' × ')}
  return ex.fields.filter(f=>f==='time'||f==='distance').map(f=>{const v=t(f);return v&&f==='distance'&&typeof st.distance==='number'?v+' '+esc(B.distanceUnit):v}).filter(Boolean).join(' · ')}
function setInput(ex,st,f,a,idp,si){
  const key=LOG_KEY[f],v=f==='load'?st.load:st[f];
  const ph=f==='rpe'?'RPE':typeof v==='number'?(f==='time'?fmtTime(v):fmt(v)):f==='load'?B.units:f==='time'?'mm:ss':f==='distance'?B.distanceUnit:(v??'');
  const mode={load:'decimal',reps:'numeric',rpe:'decimal',time:'text',distance:'decimal'}[f];
  const label=f==='load'?`${ex.name} set ${si+1} weight`:`set ${si+1} ${{reps:'reps',rpe:'RPE',time:'time',distance:'distance'}[f]}`;
  return `<input type="text" inputmode="${mode}" id="i-${idp}-${FIELD_SUFFIX[f]}" data-k="${key}" value="${esc(a[key])}" placeholder="${esc(ph)}" aria-label="${esc(label)}">`}
// Estimated max from the heaviest ticked set of the exercises that estimate ref, in week w.
function estimateCard(w,ref,ex){const b=bestFor(w,e=>e.estimate===ref),r=(B.plan.refs||{})[ref]||{};
  const est=b&&b.rpe!==''?estimateMax(b.w,b.rpe,B.plan):null,rpes=(B.plan.rpeTable||[]).map(x=>x.rpe);
  const diff=est!=null&&typeof r.value==='number'?est-r.value:null;
  return `<div class="card"><div class="eyebrow">Max estimate · ${esc(ex.track||r.name||ref)}</div><p style="margin:6px 0 0">${b?`Heaviest single ${fmtSet(b)} → <strong>${est?fmt(est)+' '+B.units+' est. max':`needs RPE ${Math.min(...rpes)}–${Math.max(...rpes)}`}</strong>${diff!=null?` <span class="muted">(${diff>=0?'+':''}${fmt(diff)} vs current input)</span>`:''}`:'Tick your singles with their RPE and the estimate appears here.'}</p></div>`}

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
// Reflect a tick change without a full render, so the focused input keeps focus.
function showSetDone(w,d,row,done){
  row.classList.toggle('done',done);const chk=row.querySelector('.chk');if(chk)chk.setAttribute('aria-pressed',String(done));
  const c=$('sets-count');if(c){const p=dayProgress(w,d);c.textContent=`${p.done}/${p.total} sets ticked`}
  pendingRender=true}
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
app.addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;const {week:w,day:d}=S.view;
  if(t.id==='signin'){signIn();return}
  if(t.dataset.warm!=null){const s=getSess(w,d,true);patchSess(w,d,{warm:{[t.dataset.warm]:!(s.warm||{})[t.dataset.warm]}});render();return}
  if(t.dataset.act==='set'){const row=t.closest('.row');const exId=row.dataset.ex,si=+row.dataset.si;const s=getSess(w,d,true);
    const cur=((s.sets||{})[exId]||{})[si]||{};const a={done:!cur.done};
    // Ticking an empty set logs the prescription, where it is a number.
    if(a.done){const ex=dayOf(w,d).items.find(x=>x.id===exId);const st=ex.sets[si];
      for(const f of ex.fields){if(f==='rpe')continue;const key=LOG_KEY[f],v=f==='load'?st.load:st[f];
        if(!cur[key]&&typeof v==='number')a[key]=f==='time'?fmtTime(v):fmt(v)}}
    patchSess(w,d,{sets:{[exId]:{[si]:a}}});render();return}
  if(t.dataset.act==='sessdone'||t.dataset.act==='restdone'){const s=getSess(w,d,true);patchSess(w,d,{done:!s.done});render();return}
});
app.addEventListener('input',e=>{
  const el=e.target;const {week:w,day:d}=S.view;
  if(el.dataset.k){const row=el.closest('.row');const exId=row.dataset.ex,si=row.dataset.si;const v=el.value.trim();
    const ex=dayOf(w,d).items.find(x=>x.id===exId);
    const frag={[el.dataset.k]:v};const auto=autoDone(getSess(w,d,true),ex,si,el.dataset.k,v);if(auto!==null)frag.done=auto;
    patchSess(w,d,{sets:{[exId]:{[si]:frag}}});if(auto!==null)showSetDone(w,d,row,auto);
    const pv=row.querySelector('.prev'),p=prevEntry(w,d,ex,+si);if(pv&&p)pv.innerHTML=prevText(w,ex,p,getSess(w,d).sets[exId][si]);return}
  if(el.dataset.f){patchSess(w,d,{[el.dataset.f]:el.value});return}
  if(el.dataset.xf&&el.tagName==='INPUT'){patchSess(w,d,{extra:{[el.dataset.ex]:{[el.dataset.xf]:el.value}}});return}
});
app.addEventListener('change',e=>{const el=e.target;const {week:w,day:d}=S.view;
  if(el.dataset.xf&&el.tagName==='SELECT'){patchSess(w,d,{extra:{[el.dataset.ex]:{[el.dataset.xf]:el.value}}})}
});

initStore();
})();
