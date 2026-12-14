import {initializeApp} from "firebase/app";
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,collection,setDoc,onSnapshot,writeBatch,serverTimestamp,runTransaction,getDocsFromServer} from "firebase/firestore";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from "firebase/auth";
import {firebaseConfig} from "../config.js";
import {MON,dstr,isObj,PHASES,parseDate,validateProgram,csvToProgram,programId,overlapErrors,isoDate,CSV_TEMPLATE,HLM_SPAN,
  DEFAULT_FIELDS,LOG_KEY,resolveLoad,upgradeV1,estimateMax} from "../program.js";
(function(){
// ---------- Dates and formatting ----------
const DAYN=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const DAYID=['mon','tue','wed','thu','fri','sat','sun'];
const fmt=n=>typeof n==='number'?String(+n.toFixed(2)):n;
function dateOf(w,d){const x=new Date(B.start);x.setDate(x.getDate()+(w-1)*7+d);return x}
function weekRange(w){return DAYN[0]+' '+dstr(dateOf(w,0))+' – '+DAYN[6]+' '+dstr(dateOf(w,6))}

// ---------- Blocks ----------
// A block is one dated plan. Every view reads the selected block through B, and B reads only its plan (version 2):
// loads, units, rounding, reference values, logged fields, check-in fields and chart series all come from there.
// Version 1 programs are upgraded to version 2 on read (upgradeV1); their percent loads use the 1RM inputs in settings/main.
// Logs use document IDs "{blockId}~w4-mon" and "{blockId}~w4". The HLM block's logs started at unprefixed IDs (w4-mon, w4);
// the app reads those until migrateHLMLogs has copied them to hlm~ IDs and checked the copy.
const HLM_ID=HLM_SPAN.id;
let B=null;
function todayIn(b){const t=new Date();t.setHours(0,0,0,0);const diff=Math.floor((t-b.start)/864e5);return {w:Math.floor(diff/7)+1,d:((diff%7)+7)%7}}
const dayOf=(w,d)=>B.day(w,d);
// Input id suffix per logged field. load, reps and RPE keep the suffixes the app has always used.
const FIELD_SUFFIX={load:'w',reps:'r',rpe:'p',time:'t',distance:'d'};
// Chart series: the track names in the order they first appear in the plan.
function trackSeries(plan){const out=[];
  for(let w=1;w<=plan.weeks;w++)for(const dd of DAYID){const x=plan.days['w'+w+'-'+dd];
    if(x&&x.type==='train')for(const it of x.items)if(it.track&&!out.includes(it.track))out.push(it.track)}
  return out}
function planBlock(id,plan,source){
  const meta=w=>{const m=(plan.weekMeta||{})[w]||{};const k={label:m.label||'Week '+w,ph:PHASES.includes(m.ph)?m.ph:'vol',deload:!!m.deload,test:!!m.test,rule:m.rule||'',scheme:m.scheme||''};
    if(Number.isInteger(m.n))k.n=m.n;return k};
  const items=Object.values(plan.days).flatMap(d=>d.type==='train'?d.items:[]);
  const has=f=>items.some(it=>(it.fields||DEFAULT_FIELDS).includes(f));
  return {id,name:plan.name,prefix:id===HLM_ID&&!S.migration.hlmLogs?'':id+'~',start:parseDate(plan.start),weeks:plan.weeks,plan,source,
    units:plan.units,distanceUnit:plan.distanceUnit||'km',series:trackSeries(plan),checkin:plan.checkin||[],
    has:{volume:has('load')&&has('reps'),distance:has('distance'),time:has('time')},
    wk:meta,rule:w=>meta(w).rule,scheme:w=>meta(w).scheme,warmup:day=>day.warmup||plan.warmup||[],
    day:(w,d)=>{const x=plan.days['w'+w+'-'+DAYID[d]];
      if(!x||x.type==='rest')return {type:'rest',title:(x&&x.title)||'Rest',text:(x&&x.text)||'Rest day.'};
      if(x.type==='recovery')return {type:'recovery',title:x.title||'Active recovery',text:x.text||''};
      return {type:'train',title:x.title||'Training',warmup:x.warmup,items:x.items.map(it=>{const fields=it.fields||DEFAULT_FIELDS;
        return {id:it.id,name:it.name,rpe:it.rpe||'',note:it.note||'',track:it.track||null,singles:!!it.singles,estimate:it.estimate||null,
          extra:it.extra||[],fields,need:fields.filter(f=>f!=='rpe').map(f=>LOG_KEY[f]),
          sets:it.sets.map(st=>({load:resolveLoad(st.load,plan),spec:st.load,reps:st.reps,time:st.time,distance:st.distance,rpe:st.rpe,opt:!!st.opt}))}})}}}}
// All usable blocks in date order, plus programs that failed validation.
function allBlocks(){const list=[],bad=[];
  for(const [id,p] of Object.entries(S.programs)){const e=validateProgram(id,p);
    if(e.length)bad.push({id,name:isObj(p)?p.name:'',errors:e});
    else list.push(p.version===2?planBlock(id,p,'plan'):planBlock(id,upgradeV1(p,orm()),'v1'))}
  list.sort((a,b)=>a.start-b.start);return {list,bad}}
// Copies the HLM block's logs from their original IDs (w4-mon, w4) to standard ones (hlm~w4-mon, hlm~w4), checks the
// copy against the server, then records settings/migration {hlmLogs:true}, which switches the app to the copies.
// The originals are never changed or deleted: they stay as a backup. Bar speed and trap notes move into extra.
// The copy only adds fields the copy lacks, so it is safe to repeat. It runs on every load, which also picks up
// sets logged since by a device still running the old app. A value that device changed is not copied over a newer one.
const LEGACY_LOG=/^w\d+(-(mon|tue|wed|thu|fri|sat|sun))?$/;
function legacyToStandard(col,d){if(col!=='sessions')return d;const x=Object.assign({},d),extra={};
  for(const f of ['speed','trap'])if(isObj(x[f])){for(const [ex,v] of Object.entries(x[f]))(extra[ex]=extra[ex]||{})[f]=v;delete x[f]}
  if(Object.keys(extra).length)x.extra=merge(extra,x.extra||{});
  return x}
// The fields of src that dst does not have, as a fragment for a merge write.
function missingIn(src,dst){const out={};
  for(const k in src){const v=src[k],t=isObj(dst)?dst[k]:undefined;
    if(isObj(v)){const m=missingIn(v,t);if(Object.keys(m).length)out[k]=m}else if(t===undefined)out[k]=v}
  return out}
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
    if(!S.migration.hlmLogs)await setDoc(doc(fs,'users',uid,'settings','migration'),{hlmLogs:true,at:serverTimestamp()},{merge:true});
    hlmLogsChecked=true;
  }catch(e){console.warn('HLM log copy not finished yet:',e.code||e.message)}
  finally{migrating=false}}
// 1RM inputs for version 1 programs. One not set yet is null, so its percentage loads show as percentages.
const ormFrom=d=>{const v=x=>+x>0?+x:null;return {s:v(d.s),b:v(d.b),d:v(d.d)}};
// The chosen block, else the one running today, else the last one already started, else the first.
function pickBlock(list){
  const chosen=list.find(b=>b.id===S.view.block);if(chosen)return chosen;
  const t=new Date();t.setHours(0,0,0,0);
  return list.find(b=>{const x=todayIn(b);return x.w>=1&&x.w<=b.weeks})||[...list].reverse().find(b=>b.start<=t)||list[0]}
function applyBlock(b){
  const changed=!B||B.id!==b.id;B=b;TODAY=todayIn(b);if(!changed)return;
  if(TODAY.w>=1&&TODAY.w<=b.weeks){S.view.week=TODAY.w;S.view.day=TODAY.d}else{S.view.week=TODAY.w>b.weeks?b.weeks:1;S.view.day=0}}
function nextFreeMonday(list){let t=new Date();t.setHours(0,0,0,0);
  for(const b of list){const e=new Date(b.start);e.setDate(e.getDate()+b.weeks*7);if(e>t)t=e}
  while(t.getDay()!==1)t.setDate(t.getDate()+1);return t}
const phaseLabel=k=>(k.n!=null?'Phase '+k.n+' ':'')+k.label;
// Day index and heaviest numeric target of a tracked series in week w. load is null on a singles day.
function seriesTarget(w,name){for(let d=0;d<7;d++){const day=dayOf(w,d);if(day.type!=='train')continue;
  const ex=day.items.filter(e=>e.track===name);if(!ex.length)continue;
  if(ex.some(e=>e.singles))return {d,load:null};
  const v=ex.flatMap(e=>e.sets.map(x=>x.load)).filter(x=>typeof x==='number');return {d,load:v.length?Math.max(...v):null}}
  return null}

// ---------- State ----------
const S={sessions:{},weeks:{},programs:{},settings:ormFrom({}),migration:{},user:null,authReady:false,view:{tab:'train',week:1,day:0}};
// Set by applyBlock once a block is chosen, which also moves the view to today.
let TODAY=null;
try{const v=JSON.parse(localStorage.getItem('hlm-view')||'null');if(v&&v.tab)S.view.tab=v.tab}catch(e){}

// ---------- Firebase store ----------
let fs=null, auth=null, uid=null;
const CONFIGURED=firebaseConfig&&firebaseConfig.apiKey&&!/^REPLACE/.test(firebaseConfig.apiKey);
const pending={}, timers={};
let inflight=0;
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function setSync(t){$('sync').textContent=t}
function sessKey(w,d){return B.prefix+'w'+w+'-'+DAYID[d]}
function weekKey(w){return B.prefix+'w'+w}
function getSess(w,d,create){const k=sessKey(w,d);if(!S.sessions[k]&&create)S.sessions[k]={sets:{},warm:{},extra:{},notes:'',done:false};return S.sessions[k]}
function getWeek(w,create){const k=weekKey(w);if(!S.weeks[k]&&create)S.weeks[k]={};return S.weeks[k]}
function orm(){return S.settings}
function merge(t,s){for(const k in s){if(isObj(s[k])){if(!isObj(t[k]))t[k]={};merge(t[k],s[k])}else t[k]=s[k]}return t}

// Apply a fragment locally and queue a merge-write of ONLY that fragment.
function patch(col,id,frag){
  const target=col==='settings'?S.settings:(S[col][id]=S[col][id]||{});
  merge(target,JSON.parse(JSON.stringify(frag)));
  if(!uid)return;
  const k=col+'/'+id;pending[k]=merge(pending[k]||{},JSON.parse(JSON.stringify(frag)));
  setSync('Saving…');clearTimeout(timers[k]);timers[k]=setTimeout(()=>flush(col,id),500);
}
function flush(col,id){
  const k=col+'/'+id;timers[k]=null;const frag=pending[k];delete pending[k];if(!frag)return;
  frag.updatedAt=serverTimestamp();inflight++;
  if(!navigator.onLine)setSync('Saved offline – syncs when online');
  setDoc(doc(fs,'users',uid,col,id),frag,{merge:true})
    .then(()=>{inflight--;if(!inflight&&!Object.keys(pending).length)setSync('Saved')})
    .catch(e=>{inflight--;setSync('Not saved – '+(e.code||'error'));console.warn(e)});
}
const patchSess=(w,d,f)=>patch('sessions',sessKey(w,d),f);
const patchWeek=(w,f)=>patch('weeks',weekKey(w),f);

// deferred render while typing
let pendingRender=false;
function requestRender(){const a=document.activeElement;if(a&&$('app').contains(a)&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)){pendingRender=true;return}render()}
document.addEventListener('focusout',()=>setTimeout(()=>{if(pendingRender){const a=document.activeElement;if(!(a&&$('app').contains(a)&&/INPUT|TEXTAREA|SELECT/.test(a.tagName))){pendingRender=false;render()}}},50));

let unsubs=[];const loaded=new Set();
function clean(d){const x=Object.assign({},d);delete x.updatedAt;return JSON.parse(JSON.stringify(x))}
function subscribe(){
  unsubs.forEach(u=>u());unsubs=[];loaded.clear();
  for(const col of ['sessions','weeks','settings','programs']){
    unsubs.push(onSnapshot(collection(fs,'users',uid,col),{includeMetadataChanges:false},snap=>{
      for(const ch of snap.docChanges()){const id=ch.doc.id,k=col+'/'+id;if(pending[k])continue;
        if(ch.type==='removed'){if(col!=='settings')delete S[col][id];continue}
        const d=clean(ch.doc.data());
        if(col==='settings'){if(id==='main')S.settings=ormFrom(d);else if(id==='migration')S.migration=d}else S[col][id]=d}
      if(!snap.metadata.fromCache&&!inflight&&!Object.keys(pending).length)setSync('Synced');
      // The HLM log copy reads what it depends on from the server, so the first snapshots (cached or not) are enough.
      loaded.add(col);
      if(loaded.size===4)migrateHLMLogs();
      requestRender();
    },e=>{setSync('Sync error – '+(e.code||'reload'));console.warn(e)}));
  }
}
function initStore(){
  if(!CONFIGURED){setSync('Not configured');render();return}
  const app=initializeApp(firebaseConfig);
  fs=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
  auth=getAuth(app);
  onAuthStateChanged(auth,u=>{
    S.user=u?{email:u.email,name:u.displayName}:null;uid=u?u.uid:null;
    S.sessions={};S.weeks={};S.programs={};S.settings=ormFrom({});S.migration={};loaded.clear();hlmLogsChecked=false;
    if(u){setSync('Syncing…');subscribe()}else{unsubs.forEach(x=>x());unsubs=[];setSync('Signed out')}
    S.authReady=true;render();
  });
}
async function signIn(){try{await signInWithPopup(auth,new GoogleAuthProvider())}catch(e){setSync('Sign-in failed – '+(e.code||'error'));console.warn(e)}}
async function exportJSON(){
  const data={app:'hlm-tracker',exportedAt:new Date().toISOString(),settings:S.settings,sessions:S.sessions,weeks:S.weeks,programs:S.programs};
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
function dayProgress(w,d){const day=dayOf(w,d);const s=getSess(w,d);
  if(day.type!=='train'){return {total:1,done:s&&s.done?1:0}}
  let total=0,done=0;for(const ex of day.items){ex.sets.forEach((st,i)=>{if(st.opt)return;total++;if(s&&s.sets[ex.id]&&s.sets[ex.id][i]&&s.sets[ex.id][i].done)done++})}
  if(s&&s.done)done=total;return {total,done}}
function weekProgress(w){let t=0,d=0;for(let i=0;i<7;i++){const day=dayOf(w,i);if(day.type!=='train')continue;const p=dayProgress(w,i);t+=p.total;d+=p.done}return {t,d}}
// Heaviest ticked set in week w among the exercises that match, with the session it was logged in.
function bestFor(w,match){let best=null;
  for(let d=0;d<7;d++){const day=dayOf(w,d),s=getSess(w,d);if(day.type!=='train'||!s)continue;
    for(const ex of day.items.filter(match)){
      for(const x of Object.values((s.sets||{})[ex.id]||{})){if(!x||!x.done)continue;const wt=parseFloat(x.w),r=parseFloat(x.r),rp=parseFloat(x.rpe);if(isNaN(wt))continue;
        if(!best||wt>best.w)best={w:wt,r:isNaN(r)?'':r,rpe:isNaN(rp)?'':rp,ex,s}}}}
  return best}
const bestSet=(w,name)=>bestFor(w,e=>e.track===name);
// Extra fields (bar speed, notes…) of one exercise in a session. Bar speed and trap notes logged before plans had
// extra fields sit at speed:{exerciseId} and trap:{exerciseId}; they are read from there until something new is saved.
function extraVal(s,exId,fid){if(!s)return '';const v=((s.extra||{})[exId]||{})[fid];if(v!=null)return v;
  return (fid==='speed'||fid==='trap')&&isObj(s[fid])?s[fid][exId]||'':''}
// "1:05:00" / "25:30" → seconds; a plain number is minutes. null when it can't be read.
function parseTime(v){const t=String(v??'').trim();if(!t)return null;
  if(/^\d+(\.\d+)?$/.test(t))return Math.round(parseFloat(t)*60);
  const m=/^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(t);return m?(+(m[1]||0))*3600+(+m[2])*60+(+m[3]):null}
const fmtTime=s=>{s=Math.round(s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=String(s%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${x}`:`${m}:${x}`};
// A prescribed value as text: loads in the plan's units, time as m:ss, distance in the plan's distance unit.
function targetText(st,f,strong){const v=f==='load'?st.load:st[f];
  if(f==='load'&&v===null){const r=(B.plan.refs||{})[st.spec.of];return `${fmt(+(st.spec.pct*100).toFixed(2))}% ${esc(r?r.name:st.spec.of)}`}
  if(v==null||v==='')return '';
  if(typeof v!=='number')return esc(v);
  const n=f==='time'?fmtTime(v):fmt(v);return strong?`<strong>${n}</strong>`:n}
// Same exercise and set on the same weekday of the previous week, or null.
function prevEntry(w,d,ex,si){if(w<2)return null;const s=getSess(w-1,d);const x=s&&((s.sets||{})[ex.id]||{})[si];return x&&ex.fields.some(f=>f!=='rpe'&&x[LOG_KEY[f]])?x:null}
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
// Everything the progress views need about one week, derived from logged data only.
function weekStats(w){
  const {t,d}=weekProgress(w);let vol=0,dist=0,secs=0;
  for(let i=0;i<7;i++){const day=dayOf(w,i);const s=getSess(w,i);if(day.type!=='train'||!s)continue;
    for(const ex of day.items){const arr=(s.sets||{})[ex.id]||{};
      for(const x of Object.values(arr)){if(!x||!x.done)continue;const kg=parseFloat(x.w),km=parseFloat(x.dist),sec=parseTime(x.time);
        if(!isNaN(kg)&&/^\d+(\.\d+)?$/.test(String(x.r||'').trim()))vol+=kg*parseFloat(x.r);
        if(!isNaN(km))dist+=km;if(sec)secs+=sec}}}
  const top={};for(const n of B.series){const b=bestSet(w,n);top[n]=b?b.w:null}
  const wl=getWeek(w)||{};const ck={};
  for(const c of B.checkin){if(c.type==='number'){const v=parseFloat(wl[c.id]);ck[c.id]=isNaN(v)?null:v}else if(c.type==='scale')ck[c.id]=wl[c.id]||null}
  return {total:t,done:d,pct:t?Math.round(d/t*100):0,vol:Math.round(vol),dist:+dist.toFixed(2),mins:Math.round(secs/60),top,ck}}
const fmtVol=v=>B.units==='kg'&&v>=1000?(v/1000).toFixed(1)+' t':v+' '+B.units;
const scaleRange=c=>[c.min??1,c.max??5];
// Encouraging summary built only from what was actually logged: no praise for work that isn't there.
function weekPraise(w){
  const st=weekStats(w),k=B.wk(w);
  if(!st.done){return TODAY.w<w?{big:`Week ${w} hasn't started yet.`,lines:[]}:{big:'Nothing logged for this week yet.',lines:['Fill in your sets on the Train tab and this card adds them up.']}}
  const lines=[];let big;
  if(st.done>=st.total)big=`All ${st.total} sets done. A complete week.`;
  else if(st.pct>=75)big=`${st.done} of ${st.total} sets done. Solid week.`;
  else big=`${st.done} sets done this week. Every one counts toward week ${B.weeks}.`;
  if(k.deload)lines.push('Deload respected. Recovery is part of the training.');
  if(st.vol)lines.push(`You moved ${fmtVol(st.vol)} in total.`);
  if(st.dist)lines.push(`You covered ${fmt(st.dist)} ${B.distanceUnit}.`);
  const pv=w>1?weekStats(w-1):null;
  if(pv&&pv.vol&&st.vol>pv.vol&&!k.deload&&!B.wk(w-1).deload)lines.push(`That's ${Math.round((st.vol/pv.vol-1)*100)}% more volume than week ${w-1}.`);
  if(pv)for(const n of B.series){if(st.top[n]!=null&&pv.top[n]!=null&&st.top[n]>pv.top[n])lines.push(`${n} top set up ${fmt(st.top[n]-pv.top[n])} ${B.units} on last week.`)}
  const logged=B.checkin.filter(c=>c.type!=='text');
  if(logged.length&&logged.every(c=>st.ck[c.id]!=null))lines.push('Recovery fully logged. That keeps the plan honest.');
  return {big,lines}}
// Small SVG charts across every week of the block. The selected week is drawn in the accent colour.
const CW=330,CH=120,PL=30,PR=8,PT=14,PB=18;
const cx=i=>PL+(i-0.5)*(CW-PL-PR)/B.weeks;
function chartFrame(lo,hi,fmtY){let g='';for(const v of [lo,hi]){const y=cy(v,lo,hi);g+=`<line x1="${PL}" x2="${CW-PR}" y1="${y}" y2="${y}" style="stroke:var(--line)"/><text x="${PL-4}" y="${y+3}" text-anchor="end" font-size="9" style="fill:var(--muted)">${fmtY(v)}</text>`}
  for(let i=1;i<=B.weeks;i++)g+=`<text x="${cx(i)}" y="${CH-4}" text-anchor="middle" font-size="9" style="fill:var(--muted)">W${i}</text>`;return g}
function cy(v,lo,hi){return PT+(CH-PT-PB)*(1-(hi===lo?0.5:(v-lo)/(hi-lo)))}
function barChart(vals,sel,fmtY,fmtV){const hi=Math.max(1,...vals.map(v=>v||0));let g=chartFrame(0,hi,fmtY);const bw=(CW-PL-PR)/B.weeks*0.6;
  vals.forEach((v,i)=>{if(!v)return;const y=cy(v,0,hi);g+=`<rect x="${cx(i+1)-bw/2}" y="${y}" width="${bw}" height="${CH-PB-y}" rx="2" style="fill:${i+1===sel?'var(--accent)':'var(--sunk)'};stroke:var(--line)"/>`;
    if(i+1===sel)g+=`<text x="${cx(i+1)}" y="${y-3}" text-anchor="middle" font-size="9.5" font-weight="600" style="fill:var(--ink)">${fmtV(v)}</text>`});
  return `<svg viewBox="0 0 ${CW} ${CH}" role="img">${g}</svg>`}
function lineChart(series,sel,fmtY,fixed){const all=series.flatMap(s=>s.vals).filter(v=>v!=null);if(!all.length)return '<p class="note">Nothing logged yet.</p>';
  let lo=fixed?fixed[0]:Math.min(...all),hi=fixed?fixed[1]:Math.max(...all);if(!fixed){const pad=Math.max(1,(hi-lo)*0.15);lo=Math.floor(lo-pad);hi=Math.ceil(hi+pad)}
  let g=chartFrame(lo,hi,fmtY);g+=`<line x1="${cx(sel)}" x2="${cx(sel)}" y1="${PT-6}" y2="${CH-PB}" style="stroke:var(--accent);stroke-dasharray:2 3"/>`;
  for(const s of series){const pts=s.vals.map((v,i)=>v==null?null:[cx(i+1),cy(v,lo,hi)]);
    const path=pts.reduce((a,p,i)=>p?a+(a&&pts[i-1]?' L':' M')+p[0].toFixed(1)+' '+p[1].toFixed(1):a,'');
    g+=`<path d="${path}" fill="none" style="stroke:${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
    pts.forEach((p,i)=>{if(p)g+=`<circle cx="${p[0]}" cy="${p[1]}" r="${i+1===sel?3.5:2.2}" style="fill:${s.color}"><title>W${i+1} ${esc(s.name)}: ${s.vals[i]}</title></circle>`})}
  return `<svg viewBox="0 0 ${CW} ${CH}" role="img">${g}</svg>${series.length>1?`<div class="legend">${series.map(s=>`<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`:''}`}
const SERIES_COLORS=['var(--vol)','var(--int)','var(--test)','var(--accent)','var(--done)','var(--warn)','var(--ink)'];
const SCALE_COLORS=['var(--accent)','var(--done)','var(--warn)','var(--vol)','var(--int)','var(--test)','var(--ink)'];
// Scale check-in fields grouped by range, so each chart has one fixed axis.
function scaleGroups(){const g={};for(const c of B.checkin)if(c.type==='scale'){const r=scaleRange(c);(g[r.join('–')]=g[r.join('–')]||{range:r,fields:[]}).fields.push(c)}return Object.values(g)}
function renderProgress(w){
  const st=[];for(let i=1;i<=B.weeks;i++)st.push(weekStats(i));const pr=weekPraise(w);
  let h=`<div class="card praise"><p class="big">${esc(pr.big)}</p>${pr.lines.length?`<ul>${pr.lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>`:''}</div>`;
  const chart=(title,svg)=>`<div class="chart"><div class="eyebrow">${esc(title)}</div>${svg}</div>`;
  let c=chart('Sets done',barChart(st.map(x=>x.done?x.pct:0),w,v=>v+'%',v=>v+'%'));
  if(B.has.volume)c+=chart(`Volume (${B.units} × reps)`,barChart(st.map(x=>x.vol),w,fmtVol,fmtVol));
  if(B.has.distance)c+=chart(`Distance (${B.distanceUnit})`,barChart(st.map(x=>x.dist),w,v=>fmt(v),v=>fmt(v)));
  if(B.has.time)c+=chart('Time (min)',barChart(st.map(x=>x.mins),w,v=>v,v=>v));
  if(B.series.length)c+=chart(`Top set per main lift (${B.units})`,lineChart(B.series.map((n,i)=>({name:n,color:SERIES_COLORS[i%SERIES_COLORS.length],vals:st.map(x=>x.top[n])})),w,v=>v));
  for(const f of B.checkin.filter(x=>x.type==='number'))c+=chart(f.label+(f.unit?` (${f.unit})`:''),lineChart([{name:f.label,color:'var(--ink)',vals:st.map(x=>x.ck[f.id])}],w,v=>v));
  for(const g of scaleGroups())c+=chart(`Recovery markers (${g.range.join('–')})`,lineChart(g.fields.map((f,i)=>({name:f.label,color:SCALE_COLORS[i%SCALE_COLORS.length],vals:st.map(x=>x.ck[f.id])})),w,v=>v,g.range));
  return h+`<div class="card"><h3>Block progress</h3><div class="charts">${c}</div></div>`}
// All weeks side by side. Each cell shows the change from the previous week that has a value.
function renderCompare(){
  const st=[null];for(let i=1;i<=B.weeks;i++)st.push(weekStats(i));
  const wks=[...Array(B.weeks)].map((_,i)=>i+1);const cur=w=>TODAY.w===w?' curw':'';
  const row=(label,get,show,opt={})=>{let h=`<tr><td>${esc(label)}</td>`;let last=null;
    for(const w of wks){const v=get(st[w]);let ch='';
      if(v!=null&&last!=null&&v!==last&&!opt.noDelta){const d=v-last;ch=`<small class="${d>0&&!opt.neutral?'up':''}">${d>0?'▲ +':'▼ '}${opt.dfmt?opt.dfmt(Math.abs(d)):fmt(+Math.abs(d).toFixed(2))}</small>`}
      h+=`<td class="num${cur(w)}">${v==null?'–':show(v,st[w])}${ch}</td>`;if(v!=null)last=v}
    return h+'</tr>'};
  const U=' '+B.units;
  let h=`<div class="head"><div class="eyebrow">Weeks 1–${B.weeks}</div><h2>Week by week</h2><p class="rule">Each cell shows the change from the last week that has a value. Tap a week to open it.</p></div>`;
  h+=`<div class="card tbl cmp"><table><thead><tr><th>Metric</th>${wks.map(w=>`<th class="num ph-${B.wk(w).ph}${cur(w)}"><button data-goto="${w}" style="color:var(--ph)">W${w}<br>${esc(B.wk(w).label)}</button></th>`).join('')}</tr></thead><tbody>`;
  h+=row('Sets done',x=>x.done?x.pct:null,(v,x)=>`${x.done}/${x.total}<small>${v}%</small>`,{noDelta:1});
  if(B.has.volume)h+=row('Volume',x=>x.vol||null,v=>fmtVol(v),{dfmt:fmtVol});
  if(B.has.distance)h+=row('Distance',x=>x.dist||null,v=>fmt(v)+' '+B.distanceUnit,{dfmt:d=>fmt(+d.toFixed(2))+' '+B.distanceUnit});
  if(B.has.time)h+=row('Time',x=>x.mins||null,v=>v+' min',{dfmt:d=>d+' min'});
  for(const n of B.series)h+=row(n+' top set',x=>x.top[n],v=>fmt(v)+U,{dfmt:d=>fmt(d)+U});
  for(const f of B.checkin.filter(x=>x.type==='number')){const u=f.unit?' '+esc(f.unit):'';h+=row(f.label,x=>x.ck[f.id],v=>fmt(v)+u,{neutral:1,dfmt:d=>fmt(+d.toFixed(1))+u})}
  for(const f of B.checkin.filter(x=>x.type==='scale'))h+=row(f.label,x=>x.ck[f.id],v=>v+'/'+scaleRange(f)[1]);
  h+=`</tbody></table></div>`;
  return h}
function fmtSet(b){return b?`${fmt(b.w)} × ${b.r}${b.rpe!==''?' @ '+b.rpe:''}`:'–'}

// ---------- Render ----------
function renderEmptyHeader(){document.querySelector('h1').firstChild.nodeValue='Training tracker';$('sub').textContent='';const pk=$('bpick');if(pk)pk.remove()}
// No usable plan: while the first snapshots are on their way, say so; after that, offer the upload and the data tools.
function renderEmpty(){
  if(loaded.size<4)return `<div class="card"><p class="muted" style="margin:0">Loading your plans…</p></div>`;
  const {bad}=allBlocks();
  return `<div class="head"><h2>No plan yet</h2></div>${renderBad(bad)}<div class="card"><p style="margin:0">Upload a program as a CSV below, or ask Claude to create one through the tracker's MCP connector.</p></div>${renderUpload()}${renderData()}`}
const renderBad=bad=>bad.map(x=>`<div class="alert">Program "${esc(x.name||x.id)}" can't be used:<ul class="ol" style="margin-top:6px">${x.errors.slice(0,8).map(m=>`<li>${esc(m)}</li>`).join('')}</ul></div>`).join('');
function renderBlockHeader(list){
  const h1=document.querySelector('h1');h1.firstChild.nodeValue=B.name;
  $('sub').textContent=`${B.weeks} weeks · from ${dstr(B.start)} ${B.start.getFullYear()}`;
  let pk=$('bpick');
  if(list.length<2){if(pk)pk.remove();return}
  if(!pk){pk=document.createElement('select');pk.id='bpick';pk.setAttribute('aria-label','Block');pk.style.width='auto';h1.after(pk)}
  pk.innerHTML=list.map(b=>`<option value="${esc(b.id)}"${b.id===B.id?' selected':''}>${esc(b.name)} · ${dstr(b.start)}</option>`).join('')}
function render(){
  const v=S.view;
  const gated=!CONFIGURED||!S.user;
  document.querySelector('.tabs').hidden=gated;
  if(gated){$('weeks').hidden=true;$('days').hidden=true;$('app').innerHTML=renderGate();return}
  const {list}=allBlocks();
  if(!list.length){document.querySelector('.tabs').hidden=true;$('weeks').hidden=true;$('days').hidden=true;renderEmptyHeader();$('app').innerHTML=renderEmpty();return}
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
  if(v.tab==='train')app.innerHTML=renderDay(v.week,v.day);
  else if(v.tab==='week')app.innerHTML=renderWeekLog(v.week);
  else if(v.tab==='compare')app.innerHTML=renderCompare();
  else if(v.tab==='block')app.innerHTML=renderBlock();
  else app.innerHTML=renderRules();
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

function renderWeekLog(w){
  const k=B.wk(w),wl=getWeek(w)||{};
  let h=`<div class="head ph-${k.ph}"><div class="eyebrow">${weekRange(w)}<span class="chip">${esc(phaseLabel(k))}</span></div><h2>Week ${w} log</h2>${B.series.length?'<p class="rule">Main lifts fill in from the heaviest ticked set of each session.</p>':''}</div>`;
  h+=renderProgress(w);
  const rows=B.series.map(n=>({n,t:seriesTarget(w,n)})).filter(x=>x.t);
  if(rows.length){
    const xf=[];for(let d=0;d<7;d++){const day=dayOf(w,d);if(day.type==='train')for(const e of day.items)if(e.track)for(const f of e.extra)if(!xf.some(x=>x.id===f.id))xf.push(f)}
    h+=`<div class="card tbl"><table><thead><tr><th>Lift</th><th class="num">Target</th><th class="num">Done</th>${xf.map(f=>`<th>${esc(f.label)}</th>`).join('')}</tr></thead><tbody>`;
    for(const {n,t} of rows){const b=bestSet(w,n);
      h+=`<tr><td>${esc(n)} (${DAYN[t.d]})</td><td class="num">${t.load!=null?fmt(t.load):'Singles'}</td><td class="num">${fmtSet(b)}</td>${xf.map(f=>`<td>${esc(b?extraVal(b.s,b.ex.id,f.id):'')||'–'}</td>`).join('')}</tr>`}
    h+=`</tbody></table></div>`}
  const rate=c=>{const [lo,hi]=scaleRange(c),ns=[];for(let n=lo;n<=hi;n++)ns.push(n);
    return `<label class="f">${esc(c.label)}<div class="rate" role="group" aria-label="${esc(c.label)}">${ns.map(n=>`<button id="rt-${esc(c.id)}-${n}" data-rate="${esc(c.id)}" data-n="${n}" aria-pressed="${wl[c.id]===n}">${n}</button>`).join('')}</div></label>`};
  const num=c=>`<label class="f" for="ck-${esc(c.id)}-${w}">${esc(c.label)}${c.unit?` (${esc(c.unit)})`:''}<input type="text" inputmode="decimal" id="ck-${esc(c.id)}-${w}" data-wf="${esc(c.id)}" value="${esc(wl[c.id])}"></label>`;
  const text=c=>`<label class="f" for="ck-${esc(c.id)}-${w}" style="margin-top:10px">${esc(c.label)}<textarea id="ck-${esc(c.id)}-${w}" data-wf="${esc(c.id)}">${esc(wl[c.id])}</textarea></label>`;
  if(B.checkin.length){const top=B.checkin.filter(c=>c.type!=='text');
    h+=`<div class="card">${top.length?`<div class="grid2">${top.map(c=>c.type==='scale'?rate(c):num(c)).join('')}</div>`:''}
    ${B.checkin.filter(c=>c.type==='text').map(text).join('')}</div>`}
  return h;
}
// Every exercise in the plan with its week number.
function planItems(){const out=[];for(const [k,d] of Object.entries(B.plan.days)){const w=+/^w(\d+)/.exec(k)[1];if(d.type==='train')for(const it of d.items)out.push({w,it})}return out}

function renderBlock(){
  const plan=B.plan,refs=plan.refs||{};
  const {bad}=allBlocks();
  let h=`<div class="head"><div class="eyebrow">${esc(B.name)} · starts Mon ${dstr(B.start)} ${B.start.getFullYear()}</div><h2>${B.weeks}-week overview</h2></div>`;
  h+=renderBad(bad);
  h+=`<div class="card tbl"><table><thead><tr><th>Wk</th><th>Dates</th><th>Phase</th><th>Scheme</th>${B.series.map(n=>`<th class="num">${esc(n)}</th>`).join('')}<th>Done</th></tr></thead><tbody>`;
  for(let w=1;w<=B.weeks;w++){const k=B.wk(w),p=weekProgress(w);const pct=p.t?Math.round(p.d/p.t*100):0;
    const cell=n=>{const lt=seriesTarget(w,n);if(!lt)return '–';const b=bestSet(w,n);return `${lt.load!=null?fmt(lt.load):'Est.'}${b?`<br><span class="muted small">${fmtSet(b)}</span>`:''}`};
    h+=`<tr class="${TODAY.w===w?'cur':''}"><td><button class="tick ph-${k.ph}" style="padding:2px 8px" data-goto="${w}" id="go-${w}">W${w}</button></td><td>${dstr(dateOf(w,0))} – ${dstr(dateOf(w,6))}</td><td><span style="color:var(--${k.ph});font-weight:600">${esc(k.n!=null?k.n+' '+k.label:k.label)}</span></td><td>${esc(B.scheme(w))}</td>${B.series.map(n=>`<td class="num">${cell(n)}</td>`).join('')}<td><div class="bar" title="${p.d}/${p.t} sets"><i style="width:${pct}%"></i></div></td></tr>`}
  h+=`</tbody></table></div>${B.series.length?'<p class="note">Top-set targets, with your heaviest ticked set underneath.</p>':''}`;
  const refList=Object.entries(refs);
  if(refList.length){
    h+=`<div class="card"><h3>Reference values</h3><p class="note" style="margin-bottom:10px">Percentage loads in this plan are calculated from these. Rounded to ${fmt(plan.rounding)} ${B.units}.</p><div class="grid2">
    ${refList.map(([id,r])=>`<label class="f" for="ref-${esc(id)}">${esc(r.name)} (${B.units})<input type="text" inputmode="decimal" id="ref-${esc(id)}" data-ref="${esc(id)}" value="${r.value==null?'':fmt(r.value)}"></label>`).join('')}
    </div></div>`}
  // max estimate
  const est=planItems().filter(x=>x.it.estimate);
  if(est.length){const weeks=[...new Set(est.map(x=>x.w))].sort((a,b)=>a-b);
    h+=`<div class="card"><h3>${weeks.length<=3?'Week '+weeks.join(', ')+' max':'Max'} estimate</h3><table><thead><tr><th>Lift</th><th class="num">Heaviest single</th><th class="num">Est. max</th><th class="num">Change</th></tr></thead><tbody>`;
    for(const ref of Object.keys(refs).filter(r=>est.some(x=>x.it.estimate===r))){
      let b=null;for(const w of weeks){const x=bestFor(w,e=>e.estimate===ref);if(x&&(!b||x.w>b.w))b=x}
      const e=b&&b.rpe!==''?estimateMax(b.w,b.rpe,plan):null,v=refs[ref].value,ch=e!=null&&typeof v==='number'?e-v:null;
      h+=`<tr><td>${esc(est.find(x=>x.it.estimate===ref).it.track||refs[ref].name)}</td><td class="num">${fmtSet(b)}</td><td class="num">${e?fmt(e):'–'}</td><td class="num">${ch!=null?(ch>=0?'+':'')+fmt(ch):'–'}</td></tr>`}
    h+=`</tbody></table><p class="note" style="margin-top:8px">RPE chart: ${[...plan.rpeTable].sort((a,b)=>a.rpe-b.rpe).map(x=>`${x.rpe} = ${fmt(+(x.pct*100).toFixed(1))}%`).join(', ')}. Copy each estimate into the reference values for the next block.</p></div>`}
  h+=renderUpload();
  h+=renderData();
  return h;
}
const renderData=()=>`<div class="card"><h3>Your data</h3><p class="note" style="margin-bottom:10px">Signed in as ${esc(S.user.email)}. Logs sync through Firestore and keep working offline.</p><div class="flex"><button class="btn ghost" id="export">Export JSON</button><label class="btn ghost" for="import-file" style="display:inline-block">Import JSON</label><input type="file" id="import-file" accept="application/json" hidden><button class="btn ghost" id="signout">Sign out</button></div></div>`;
// Parse and check an upload in progress. Nothing is written until the lifter presses Save.
function uploadResult(u,list){
  const r=csvToProgram(u.text,u.name,u.start);if(r.errors.length)return {errors:r.errors};
  const id=programId(u.name,u.start);
  return {id,program:r.program,errors:validateProgram(id,r.program).concat(overlapErrors(id,r.program,list)),replaces:!!S.programs[id]}}
function renderUpload(){
  const u=S.upload;
  let h=`<div class="card upl"><h3>Load next program</h3><p class="note" style="margin-bottom:10px">Upload a CSV with one row per exercise per day. Required columns: week, day, exercise, sets, reps, load. Load is kg (100), a percent of a 1RM (75%bench) or text (RPE 8). Optional: type (train, recovery, rest), day_title, lift, rpe, note, week_label, phase, week_rule. The template shows each one.</p>
    <div class="flex"><label class="btn ghost" for="csv-file" style="display:inline-block">Choose CSV</label><input type="file" id="csv-file" accept=".csv,text/csv" hidden><button class="btn ghost" id="csv-template">Download template</button></div>`;
  if(S.uploadMsg)h+=`<div class="${S.uploadMsg.ok?'ok-msg':'alert'}" style="margin-top:12px">${esc(S.uploadMsg.text)}</div>`;
  if(u){const r=uploadResult(u,allBlocks().list);
    h+=`<p class="small" style="margin:12px 0 6px">File: <strong>${esc(u.fileName)}</strong></p>
    <div class="grid2"><label class="f" for="up-name">Program name<input type="text" id="up-name" data-up="name" value="${esc(u.name)}"></label><label class="f" for="up-start">Start date (a Monday)<input type="date" id="up-start" data-up="start" value="${esc(u.start)}"></label></div>`;
    if(r.errors.length)h+=`<div class="alert" style="margin-top:12px">Fix these and choose the file again:<ul class="ol" style="margin-top:6px">${r.errors.slice(0,12).map(m=>`<li>${esc(m)}</li>`).join('')}${r.errors.length>12?`<li>…and ${r.errors.length-12} more</li>`:''}</ul></div>`;
    else{const p=r.program,dk=Object.values(p.days),st=parseDate(p.start),end=new Date(st);end.setDate(end.getDate()+p.weeks*7-1);
      h+=`<dl><dt>Dates</dt><dd>${dstr(st)} ${st.getFullYear()} – ${dstr(end)} ${end.getFullYear()} · ${p.weeks} week${p.weeks>1?'s':''}</dd>
        <dt>Training days</dt><dd>${dk.filter(d=>d.type==='train').length}</dd><dt>Exercises</dt><dd>${dk.reduce((n,d)=>n+(d.items||[]).length,0)} across all days, ${dk.reduce((n,d)=>n+(d.items||[]).reduce((m,i)=>m+i.sets.length,0),0)} sets</dd></dl>
        ${r.replaces?`<p class="alert" style="margin:0 0 10px">A program with this name and start date exists. Saving replaces it. Logs are kept and stay matched by exercise.</p>`:''}`}
    h+=`<div class="flex" style="margin-top:10px"><button class="btn" id="up-save"${r.errors.length?' disabled':''}>Save program</button><button class="btn ghost" id="up-cancel">Cancel</button></div>`}
  return h+'</div>'}
async function saveUpload(){
  const r=uploadResult(S.upload,allBlocks().list);if(r.errors.length)return;
  try{setSync('Saving…');await setDoc(doc(fs,'users',uid,'programs',r.id),Object.assign({},r.program,{updatedAt:serverTimestamp()}));
    S.programs[r.id]=r.program;S.upload=null;
    S.uploadMsg={ok:true,text:`Saved "${r.program.name}". It opens by itself from ${dstr(parseDate(r.program.start))}. To see it now, pick it in the header.`};setSync('Saved')}
  catch(e){S.uploadMsg={ok:false,text:'Not saved – '+(e.code||e.message)};setSync('Not saved');console.warn(e)}
  render()}
function downloadText(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
function renderGate(){
  if(!CONFIGURED)return `<div class="head"><h2>Finish setup</h2></div><div class="card"><p style="margin:0">Paste your Firebase web config into <code>config.js</code>, then reload. The README has the steps.</p></div>`;
  if(!S.authReady)return `<div class="card"><p class="muted" style="margin:0">Loading…</p></div>`;
  return `<div class="head"><h2>Sign in to load your logs</h2></div><div class="card restcard"><p>Your training log is private to your Google account and syncs across devices.</p><button class="btn" id="signin">Sign in with Google</button></div>`;
}
// The plan's rules and notes. An item's first line is the rule; further lines are shown smaller underneath.
function renderRules(){const secs=B.plan.sections||[];
  let h=`<div class="head"><div class="eyebrow">${esc(B.name)}</div><h2>Rules and notes</h2></div>`;
  if(!secs.length)return h+`<div class="card"><p class="muted" style="margin:0">This plan has no rules or notes.</p></div>`;
  return h+secs.map(sec=>`<div class="card"><h3>${esc(sec.title)}</h3><ol class="ol">${sec.items.map(t=>{const [first,...rest]=t.split('\n');
    return `<li>${esc(first)}${rest.length?`<span>${esc(rest.join(' '))}</span>`:''}</li>`}).join('')}</ol></div>`).join('')}

// ---------- Events ----------
function persistView(){try{localStorage.setItem('hlm-view',JSON.stringify({tab:S.view.tab}))}catch(e){}}
// A set ticks itself once every logged field except RPE holds a value (kg and reps for strength work,
// time and distance for cardio), and unticks when the lifter clears one of them.
// Clearing is the only untick trigger: a set ticked by hand without kg (bodyweight work) must stay ticked while reps are typed.
// Returns the new done state, or null for no change.
function autoDone(s,ex,si,key,value){
  if(!ex.need.includes(key))return null;
  const cur=((s.sets||{})[ex.id]||{})[si]||{};const next=Object.assign({},cur,{[key]:value});
  if(value===''&&cur.done)return false;
  if(ex.need.every(k=>next[k])&&!cur.done)return true;
  return null}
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
  if(t.id==='signout'){signOut(auth);return}
  if(t.id==='export'){exportJSON();return}
  if(t.id==='csv-template'){downloadText('program-template.csv',CSV_TEMPLATE,'text/csv');return}
  if(t.id==='up-save'){saveUpload();return}
  if(t.id==='up-cancel'){S.upload=null;S.uploadMsg=null;render();return}
  if(t.dataset.goto){S.view.week=+t.dataset.goto;S.view.tab='train';S.view.day=TODAY.w===S.view.week?TODAY.d:0;persistView();render();window.scrollTo(0,0);return}
  if(t.dataset.rate){const wl=getWeek(w,true);const n=+t.dataset.n;patchWeek(w,{[t.dataset.rate]:wl[t.dataset.rate]===n?null:n});render();return}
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
  if(el.dataset.wf){patchWeek(w,{[el.dataset.wf]:el.value});return}
  if(el.dataset.ref){setRef(el.dataset.ref,parseFloat(el.value));return}
});
app.addEventListener('change',e=>{const el=e.target;const {week:w,day:d}=S.view;
  if(el.dataset.xf&&el.tagName==='SELECT'){patchSess(w,d,{extra:{[el.dataset.ex]:{[el.dataset.xf]:el.value}}})}
  if(el.id==='import-file'&&el.files[0]){importJSON(el.files[0]);el.value=''}
  if(el.id==='csv-file'&&el.files[0]){const f=el.files[0];el.value='';
    f.text().then(text=>{S.upload={fileName:f.name,text,name:f.name.replace(/\.csv$/i,'').replace(/[_-]+/g,' '),start:isoDate(nextFreeMonday(allBlocks().list))};S.uploadMsg=null;render()})}
  if(el.dataset.up&&S.upload){S.upload[el.dataset.up]=el.value;render()}
  if(el.dataset.ref||el.dataset.wf)requestRender();
});

initStore();
})();
