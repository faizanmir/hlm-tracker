// Program model shared by the web app (index.html) and the MCP server (functions/).
// Pure functions only: no DOM, no Firebase, no clock. functions/ gets a copy at deploy time (see firebase.json predeploy).

// The built-in HLM block's dates, for overlap checks. Its loads live in index.html (buildDay).
export const HLM_SPAN={id:'hlm',name:'HLM Block',start:'2026-10-05',weeks:11};

export const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function dstr(x){return x.getDate()+' '+MON[x.getMonth()]}
export const LIFTS=['squat','bench','dead'];
export const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
// Blocks are program documents in users/{uid}/programs/{id}. Their logs use document IDs prefixed "{id}~",
// except id "hlm" (the HLM block made editable), whose logs keep the original unprefixed IDs.
// Shape: {name, start:"YYYY-MM-DD" (a Monday), weeks, notes?, warmup?:[text],
//   weekMeta?:{"1":{label, ph:"vol|int|del|test", n?, deload?, test?, rule?, scheme?}},
//   days:{"w1-mon":{type:"train|recovery|rest", title?, text?, warmup?:[text], items?:[{id, name, lift?, main?, singles?, rpe?, note?,
//     sets:[{load: kg number | {pct, of:"squat|bench|dead", plus?: kg} | text, reps, rpe?, opt?}]}]}}}
// A percent load is MROUND(1RM × pct, 2.5) + plus.
// Days that are not listed are rest days.
export const PROGRAM_ID=/^[a-z0-9-]{1,40}$/;
export const DAYKEY=/^w(\d+)-(mon|tue|wed|thu|fri|sat|sun)$/;
export const PHASES=['vol','int','del','test'];
export function parseDate(v){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v||'');if(!m)return null;const x=new Date(+m[1],m[2]-1,+m[3]);return x.getDate()===+m[3]?x:null}
export function loadError(l){
  if(typeof l==='number')return l>0&&l<1000?null:'kg must be between 0 and 1000';
  if(typeof l==='string')return l.trim()?null:'load is empty';
  if(isObj(l)){
    if(!LIFTS.includes(l.of)||typeof l.pct!=='number'||!(l.pct>0&&l.pct<=1.5))return 'a percent load needs pct (0–1.5) and of (squat, bench or dead)';
    if(l.plus!=null&&(typeof l.plus!=='number'||Math.abs(l.plus)>100))return 'plus must be a kg number between -100 and 100';
    return null}
  return 'load is required'}
// Returns a list of problems; an empty list means the program can be used. Version 2 plans are checked by validatePlanV2.
export function validateProgram(id,p){
  if(isObj(p)&&p.version===2)return validatePlanV2(id,p);
  const e=[];
  if(!PROGRAM_ID.test(id))e.push('id must be 1–40 lowercase letters, digits or dashes');
  if(!isObj(p))return e.concat('program is not an object');
  if(typeof p.name!=='string'||!p.name.trim())e.push('name is required');
  const st=parseDate(p.start);if(!st)e.push('start must be a date like 2026-12-21');else if(st.getDay()!==1)e.push('start must be a Monday');
  if(!Number.isInteger(p.weeks)||p.weeks<1||p.weeks>52)e.push('weeks must be a whole number from 1 to 52');
  if(!isObj(p.days)){e.push('days is required');return e}
  for(const [k,day] of Object.entries(p.days)){
    const m=DAYKEY.exec(k);if(!m){e.push(`${k}: day key must look like w1-mon`);continue}
    if(+m[1]<1||+m[1]>p.weeks)e.push(`${k}: week is outside 1–${p.weeks}`);
    if(!isObj(day)||!['train','recovery','rest'].includes(day.type)){e.push(`${k}: type must be train, recovery or rest`);continue}
    if(day.type!=='train')continue;
    if(day.warmup!=null&&(!Array.isArray(day.warmup)||!day.warmup.every(t=>typeof t==='string')))e.push(`${k}: warmup must be a list of text lines`);
    if(!Array.isArray(day.items)||!day.items.length){e.push(`${k}: a train day needs at least one exercise`);continue}
    const ids=new Set();
    day.items.forEach((it,i)=>{const at=`${k} exercise ${i+1}`;
      if(!isObj(it)){e.push(`${at}: not an object`);return}
      if(!PROGRAM_ID.test(it.id||''))e.push(`${at}: id must be lowercase letters, digits or dashes`);else if(ids.has(it.id))e.push(`${at}: duplicate id ${it.id}`);else ids.add(it.id);
      if(typeof it.name!=='string'||!it.name.trim())e.push(`${at}: name is required`);
      if(it.lift!=null&&!LIFTS.includes(it.lift))e.push(`${at}: lift must be squat, bench or dead`);
      if(!Array.isArray(it.sets)||!it.sets.length||it.sets.length>20){e.push(`${at}: needs 1–20 sets`);return}
      it.sets.forEach((x,j)=>{const le=loadError(x&&x.load);if(le)e.push(`${at} set ${j+1}: ${le}`);
        if(!x||!['number','string'].includes(typeof x.reps)||x.reps==='')e.push(`${at} set ${j+1}: reps is required`)})})}
  return e}
// ---------- CSV program import ----------
// RFC 4180: quoted fields, doubled quotes, commas and newlines inside quotes, CRLF, optional BOM.
export function parseCSV(text){
  const rows=[];let row=[],f='',q=false;text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c;continue}
    if(c==='"')q=true;else if(c===','){row.push(f);f=''}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f=''}
    else f+=c}
  if(f!==''||row.length){row.push(f);rows.push(row)}
  return rows.filter(r=>r.some(x=>x.trim()!==''))}
export const CSV_DAYS={mon:'mon',monday:'mon',tue:'tue',tues:'tue',tuesday:'tue',wed:'wed',wednesday:'wed',thu:'thu',thur:'thu',thurs:'thu',thursday:'thu',fri:'fri',friday:'fri',sat:'sat',saturday:'sat',sun:'sun',sunday:'sun'};
export const slug=t=>String(t).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40);
// "90" → 90 · "RPE 8", "Light" → text. A percentage is refused: the plan carries final numbers.
export function parseLoad(v){const t=v.trim();return /^\d+(\.\d+)?$/.test(t)?+t:t}
export const parseReps=v=>/^\d+$/.test(v.trim())?+v.trim():v.trim();
// Columns version 1 CSV files had, and what replaces them.
const CSV_OLD_COLUMNS={lift:'use track, any series name such as Bench',phase:'put the phase name in week_label'};
// Builds a version 2 plan from CSV text. Errors name the CSV line so the lifter can find it in the spreadsheet.
// The CSV can't describe check-in fields, per-exercise notes or views, so a CSV plan gets the ones the app has always
// shown: the classic weekly check-in, bar speed and trap notes on tracked lifts, and the matching charts and rows.
export function csvToProgram(text,name,start){
  const rows=parseCSV(text),errors=[];
  if(rows.length<2)return {errors:['The file has no data rows.']};
  const head=rows[0].map(h=>h.trim().toLowerCase().replace(/\s+/g,'_'));
  const need=['week','day','exercise','sets','reps','load'];
  const missing=need.filter(c=>!head.includes(c));
  if(missing.length)return {errors:[`Missing column${missing.length>1?'s':''}: ${missing.join(', ')}. The first row must hold column names.`]};
  const old=Object.keys(CSV_OLD_COLUMNS).filter(c=>head.includes(c));
  if(old.length)return {errors:old.map(c=>`Column ${c} is no longer used: ${CSV_OLD_COLUMNS[c]}.`)};
  const days={},weekMeta={};let weeks=0;
  rows.slice(1).forEach((r,i)=>{const line=i+2,at=`Line ${line}`;const g=c=>{const j=head.indexOf(c);return j<0?'':(r[j]||'').trim()};
    const w=g('week');if(!/^\d+$/.test(w)||+w<1||+w>52){errors.push(`${at}: week must be a whole number from 1 to 52`);return}
    const day=CSV_DAYS[g('day').toLowerCase()];if(!day){errors.push(`${at}: day "${g('day')}" is not a weekday`);return}
    weeks=Math.max(weeks,+w);const key=`w${+w}-${day}`;
    const wm=weekMeta[+w]=weekMeta[+w]||{};
    if(g('week_label')&&!wm.label)wm.label=g('week_label');
    if(g('week_rule')&&!wm.rule)wm.rule=g('week_rule');
    const type=(g('type')||'train').toLowerCase();
    if(!['train','recovery','rest'].includes(type)){errors.push(`${at}: type must be train, recovery or rest`);return}
    if(type!=='train'){if(days[key]&&days[key].type==='train'){errors.push(`${at}: ${key} already has exercises`);return}
      days[key]={type};if(g('note'))days[key].text=g('note');if(g('day_title'))days[key].title=g('day_title');return}
    const dd=days[key]=days[key]||{type:'train',items:[]};
    if(dd.type!=='train'){errors.push(`${at}: ${key} is already a ${dd.type} day`);return}
    if(g('day_title')&&!dd.title)dd.title=g('day_title');
    const ex=g('exercise');if(!ex){errors.push(`${at}: exercise is empty`);return}
    const id=slug(g('id')||ex);if(!id){errors.push(`${at}: can't make an id from "${ex}"`);return}
    const n=g('sets');if(!/^\d+$/.test(n)||+n<1||+n>20){errors.push(`${at}: sets must be a whole number from 1 to 20`);return}
    const reps=g('reps');if(!reps){errors.push(`${at}: reps is empty`);return}
    const load=g('load');if(!load){errors.push(`${at}: load is empty`);return}
    if(load.includes('%')){errors.push(`${at}: load "${load}" must be the final weight, e.g. 102.5; percentages are not worked out`);return}
    const ld=parseLoad(load);
    let it=dd.items.find(x=>x.id===id);
    if(!it){it={id,name:ex,sets:[]};if(g('track')){it.track=g('track');it.extra=CLASSIC_EXTRA}if(g('rpe'))it.rpe=g('rpe');if(g('note'))it.note=g('note');dd.items.push(it)}
    else if(it.name!==ex){errors.push(`${at}: id "${id}" is already used by "${it.name}" on ${key}`);return}
    for(let k=0;k<+n;k++){const st={load:ld,reps:parseReps(reps)};if(g('rpe'))st.rpe=g('rpe');it.sets.push(st)}
    if(it.sets.length>20)errors.push(`${at}: ${ex} on ${key} has more than 20 sets`)});
  const program={version:2,name:(name||'').trim(),start,weeks,units:'kg',checkin:CLASSIC_CHECKIN,days};
  if(Object.keys(weekMeta).some(k=>Object.keys(weekMeta[k]).length))program.weekMeta=weekMeta;
  program.views=classicViews(program);
  return {program,errors}}
// The charts and Compare rows the app has always drawn for a plan with load and reps, its tracks and the classic check-in.
function classicViews(p){
  const tracks=[];for(const d of Object.values(p.days))for(const it of d.items||[])if(it.track&&!tracks.includes(it.track))tracks.push(it.track);
  const charts=[{title:'Sets done',metrics:['sets']},{title:`Volume (${p.units} × reps)`,metrics:['volume']}];
  if(tracks.length)charts.push({title:`Top set per main lift (${p.units})`,metrics:tracks.map(t=>'top:'+t)});
  charts.push({title:'Bodyweight (kg)',metrics:['checkin:bw']},{title:'Recovery markers (1–5)',metrics:['checkin:sleep','checkin:appetite','checkin:motivation'],range:{min:1,max:5}});
  const compare=[{label:'Sets done',metric:'sets'},{label:'Volume',metric:'volume'},...tracks.map(t=>({label:t+' top set',metric:'top:'+t})),
    {label:'Bodyweight',metric:'checkin:bw'},{label:'Sleep',metric:'checkin:sleep'},{label:'Appetite',metric:'checkin:appetite'},{label:'Motivation',metric:'checkin:motivation'}];
  return {charts,compare}}
// Program id from name and start date, e.g. "next-block-20261221". Re-uploading the same name and start replaces it.
export const programId=(name,start)=>(slug(name).slice(0,28)||'program')+'-'+String(start).replace(/-/g,'');
// Problems that depend on the other blocks: dates must not overlap any block except the one being replaced.
export function overlapErrors(id,p,list){const st=parseDate(p.start);if(!st||!p.weeks)return [];
  const end=new Date(st);end.setDate(end.getDate()+p.weeks*7);
  return list.filter(b=>b.id!==id).filter(b=>{const be=new Date(b.start);be.setDate(be.getDate()+b.weeks*7);return st<be&&b.start<end})
    .map(b=>`Dates overlap "${b.name}" (${dstr(b.start)} – ${dstr(new Date(b.start.getTime()+(b.weeks*7-1)*864e5))}). Pick a later start.`)}
export const isoDate=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const CSV_TEMPLATE=`week,day,type,day_title,exercise,track,sets,reps,load,rpe,note,week_label,week_rule
1,Mon,train,Upper,Bench Press,Bench,1,5,90,7-8,2ct pause,Base,Stay under RPE 8.
1,Mon,train,Upper,Bench Press backoff,,2,5,77.5,7,,,
1,Mon,train,Upper,T-bar rows,,4,10,RPE 8,8,Straps,,
1,Tue,train,Lower,Deadlift,Deadlift,1,4,150,7-8,Double overhand + straps,,
1,Tue,train,Lower,Leg curls,,3,12,Moderate,7,,,
1,Wed,recovery,Active recovery,,,,,,,20-30 min LISS + stretch,,
1,Sat,train,Lower,Low Bar Squat,Squat,1,4,105,7-8,,,
1,Sat,train,Lower,Leg press,,3,12,100,7,,,
`;

// ---------- Plan format, version 2 ----------
// A plan carries all of its own numbers: reference values (maxes), units, rounding, check-in fields and rules.
// The app and the MCP server only validate, display and log; they hold no training logic of their own.
//
// {version:2, name, start:"YYYY-MM-DD" (a Monday), weeks (1-52),
//  units:"kg"|"lb", rounding (load step, e.g. 2.5), distanceUnit?:"km"|"mi"|"m",
//  refs?: {"<refId>": {name, value: number | null}}        e.g. {"squat_tm": {name:"Squat training max", value:128}}
//  rpeTable?: [{rpe, pct: fraction of max}]               used by items with estimate, e.g. [{rpe:8,pct:0.922},{rpe:9,pct:0.955}]
//    (objects, not [rpe, fraction] pairs: Firestore cannot store an array directly inside an array)
//  sections?: [{title, items:[text]}]                       rules, warnings and notes for the whole plan
//  warmup?: [text],
//  checkin?: [{id, label, type:"number"|"scale"|"text", unit?, min?, max?}]   the weekly check-in form
//  weekMeta?: {"1": {label, ph?:"vol|int|del|test", n?, deload?, test?, rule?, scheme?}},
//  views?: {charts?: [{title, metrics:[metric], range?: {min, max}}], compare?: [{label, metric}]}
//    what the Week log charts and the Compare tab show. metric: "sets" | "volume" | "distance" | "time" (weekly totals,
//    drawn as bars, one per chart) | "top:<track>" (heaviest ticked set of that track) | "checkin:<id>" (a check-in
//    field); "top:" and "checkin:" metrics are drawn as lines and can share a chart.
//  days: {"w1-mon": {type:"train"|"recovery"|"rest", title?, text?, warmup?:[text],
//    items?: [{id, name, note?, rpe?, track?: series name for charts (exercises with the same name form one line, e.g. "Bench"),
//      singles?: true for heavy singles,
//      estimate?: refId   (estimated max from the heaviest logged set and rpeTable, compared with that ref),
//      fields?: subset of ["load","reps","time","distance","rpe"]   what is logged per set; default load, reps, rpe,
//      extra?: [{id, label, type:"text"|"choice", options?:[text]}]   per-exercise notes, e.g. bar speed,
//      sets: [{load?, reps?, time?, distance?, rpe?, opt?: true if optional}]}]}}}
// load: a number in units | {pct, of: refId, plus?} | text. A percent load is round(ref × pct ÷ rounding) × rounding + plus.
// time: seconds or text ("20:00"). distance: a number in distanceUnit, or text. reps: a number or text ("8-10", "30s").
// Days that are not listed are rest days.
export const SET_FIELDS=['load','reps','time','distance','rpe'];
export const TOTAL_METRICS=['sets','volume','distance','time'];
// Problems that stop a plan being saved, on top of validateProgram: version 1, and the fields the app used to work
// numbers out from. Stored plans may still hold those fields; the app ignores them.
export function strictPlanErrors(p){
  if(!isObj(p))return ['the program must be an object'];
  if(p.version!==2)return ['version must be 2: see program_format'];
  const e=[];
  if(p.refs!=null)e.push('refs is no longer part of the format: give every load as a final number');
  if(p.rounding!=null)e.push('rounding is no longer part of the format: give every load as a final number');
  if(p.rpeTable!=null)e.push('rpeTable is no longer part of the format: the app no longer estimates maxes');
  if(isObj(p.weekMeta))for(const [w,m] of Object.entries(p.weekMeta))if(isObj(m))for(const f of ['ph','n','deload','test'])
    if(m[f]!=null)e.push(`weekMeta.${w}.${f} is no longer part of the format: put the phase name in label`);
  if(isObj(p.days))for(const [k,d] of Object.entries(p.days))if(isObj(d)&&Array.isArray(d.items))d.items.forEach((it,i)=>{
    if(!isObj(it))return;const at=`${k} exercise ${i+1}`;
    if(it.estimate!=null)e.push(`${at}: estimate is no longer part of the format: the app no longer estimates maxes`);
    if(Array.isArray(it.sets))it.sets.forEach((x,j)=>{if(isObj(x)&&isObj(x.load))e.push(`${at} set ${j+1}: load must be a final number or text; percentages are not worked out`)})});
  return e}
// Problems with a plan's views, given its check-in fields.
function viewErrors(v,checkin){
  const e=[];if(!isObj(v))return ['views must be an object'];
  const ids=new Set(Array.isArray(checkin)?checkin.filter(isObj).map(c=>c.id):[]);
  const metricError=m=>{if(typeof m!=='string')return 'a metric must be text';
    if(TOTAL_METRICS.includes(m))return null;
    if(/^top:./.test(m))return null;
    if(/^checkin:/.test(m))return ids.has(m.slice(8))?null:`${m}: no check-in field with that id`;
    return `${m}: must be sets, volume, distance, time, top:<track> or checkin:<id>`};
  if(v.charts!=null){
    if(!Array.isArray(v.charts))e.push('views.charts must be a list');
    else v.charts.forEach((c,i)=>{const at=`views chart ${i+1}`;
      if(!isObj(c)){e.push(`${at}: not an object`);return}
      if(!isText(c.title))e.push(`${at}: title is required`);
      if(!Array.isArray(c.metrics)||!c.metrics.length){e.push(`${at}: metrics must be a non-empty list`);return}
      for(const m of c.metrics){const me=metricError(m);if(me)e.push(`${at}: ${me}`)}
      if(c.metrics.some(m=>TOTAL_METRICS.includes(m))&&c.metrics.length>1)e.push(`${at}: a weekly total (${TOTAL_METRICS.join(', ')}) must be the chart's only metric`);
      if(c.range!=null&&!(isObj(c.range)&&typeof c.range.min==='number'&&typeof c.range.max==='number'&&c.range.min<c.range.max))e.push(`${at}: range must be {min, max} with min below max`)})}
  if(v.compare!=null){
    if(!Array.isArray(v.compare))e.push('views.compare must be a list');
    else v.compare.forEach((r,i)=>{const at=`views compare row ${i+1}`;
      if(!isObj(r)){e.push(`${at}: not an object`);return}
      if(!isText(r.label))e.push(`${at}: label is required`);
      const me=metricError(r.metric);if(me)e.push(`${at}: ${me}`)})}
  return e}
export const DEFAULT_FIELDS=['load','reps','rpe'];
export const REF_ID=/^[a-z0-9_-]{1,40}$/;
const UNITS=['kg','lb'],DIST_UNITS=['km','mi','m'],CHECKIN_TYPES=['number','scale','text'],EXTRA_TYPES=['text','choice'];
const isText=v=>typeof v==='string'&&v.trim()!=='';
const isTextList=v=>Array.isArray(v)&&v.every(t=>typeof t==='string');
const posNum=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;
// Path of the first list that sits directly inside another list, or null. Firestore rejects such documents.
function nestedListAt(v,path){
  if(Array.isArray(v)){for(let i=0;i<v.length;i++){const at=`${path}[${i}]`;if(Array.isArray(v[i]))return at;const x=nestedListAt(v[i],at);if(x)return x}return null}
  if(isObj(v))for(const [k,x] of Object.entries(v)){const r=nestedListAt(x,path?path+'.'+k:k);if(r)return r}
  return null}
export const roundTo=(x,step)=>Math.round(x/step)*step;
// Where each logged field is stored in a session's sets: {"<exerciseId>": {"<setIndex>": {w, r, rpe, time, dist, done}}}.
// Extra fields are stored as extra: {"<exerciseId>": {"<fieldId>": value}}.
export const LOG_KEY={load:'w',reps:'r',rpe:'rpe',time:'time',distance:'dist'};
// Estimated max from a set's load and RPE: load ÷ the fraction for the highest table RPE at or below it, rounded to the plan step.
export function estimateMax(load,rpe,plan){let f=null;
  for(const x of [...(plan.rpeTable||[])].sort((a,b)=>a.rpe-b.rpe))if(rpe>=x.rpe)f=x.pct;
  return f?roundTo(load/f,plan.rounding):null}
// A set's load as a number or text, or null when it depends on a reference value that is not set yet.
export function resolveLoad(load,plan){
  if(!isObj(load))return load;
  const ref=(plan.refs||{})[load.of];if(!ref||!posNum(ref.value))return null;
  return roundTo(ref.value*load.pct,plan.rounding)+(load.plus||0)}

function planLoadError(l,refs){
  if(posNum(l))return l<10000?null:'load is too large';
  if(isText(l))return null;
  if(isObj(l)){
    if(!(l.of in refs))return `load refers to "${l.of}", which is not in refs`;
    if(!posNum(l.pct)||l.pct>2)return 'pct must be a number above 0 and at most 2';
    if(l.plus!=null&&(typeof l.plus!=='number'||!Number.isFinite(l.plus)||Math.abs(l.plus)>1000))return 'plus must be a number';
    return null}
  return 'load must be a number, text, or {pct, of}'}

export function validatePlanV2(id,p){
  const e=[];
  if(!PROGRAM_ID.test(id))e.push('id must be 1–40 lowercase letters, digits or dashes');
  if(typeof p.name!=='string'||!p.name.trim())e.push('name is required');
  const st=parseDate(p.start);if(!st)e.push('start must be a date like 2026-12-21');else if(st.getDay()!==1)e.push('start must be a Monday');
  if(!Number.isInteger(p.weeks)||p.weeks<1||p.weeks>52)e.push('weeks must be a whole number from 1 to 52');
  if(!UNITS.includes(p.units))e.push('units must be kg or lb');
  // rounding only applies to percent loads, so a plan with final numbers needs none.
  const usesPercent=isObj(p.days)&&Object.values(p.days).some(d=>isObj(d)&&Array.isArray(d.items)&&d.items.some(it=>isObj(it)&&Array.isArray(it.sets)&&it.sets.some(x=>isObj(x)&&isObj(x.load))));
  if(p.rounding!=null||usesPercent){if(!posNum(p.rounding)||p.rounding>100)e.push('rounding must be a number above 0, e.g. 2.5')}
  if(p.distanceUnit!=null&&!DIST_UNITS.includes(p.distanceUnit))e.push('distanceUnit must be km, mi or m');
  const nested=nestedListAt(p,'');if(nested)e.push(`${nested}: a list directly inside a list can't be stored (use a list of objects)`);
  const refs=p.refs==null?{}:p.refs;
  if(!isObj(refs))e.push('refs must be an object');
  else for(const [k,r] of Object.entries(refs)){
    if(!REF_ID.test(k))e.push(`refs: "${k}" must be lowercase letters, digits, _ or -`);
    if(!isObj(r)||!isText(r.name))e.push(`refs.${k}: name is required`);
    else if(r.value!==null&&!posNum(r.value))e.push(`refs.${k}: value must be a positive number, or null if not known yet`)}
  if(p.rpeTable!=null&&(!Array.isArray(p.rpeTable)||!p.rpeTable.every(x=>isObj(x)&&typeof x.rpe==='number'&&posNum(x.pct)&&x.pct<=1)))
    e.push('rpeTable must be a list of {rpe, pct}, pct a fraction of the max, at most 1');
  if(p.sections!=null&&(!Array.isArray(p.sections)||!p.sections.every(x=>isObj(x)&&isText(x.title)&&isTextList(x.items))))
    e.push('sections must be a list of {title, items:[text]}');
  if(p.warmup!=null&&!isTextList(p.warmup))e.push('warmup must be a list of text lines');
  if(p.checkin!=null){
    if(!Array.isArray(p.checkin))e.push('checkin must be a list of fields');
    else{const ids=new Set();p.checkin.forEach((c,i)=>{const at=`checkin field ${i+1}`;
      if(!isObj(c)){e.push(`${at}: not an object`);return}
      if(!REF_ID.test(c.id||''))e.push(`${at}: id must be lowercase letters, digits, _ or -`);else if(ids.has(c.id))e.push(`${at}: duplicate id ${c.id}`);else ids.add(c.id);
      if(!isText(c.label))e.push(`${at}: label is required`);
      if(!CHECKIN_TYPES.includes(c.type))e.push(`${at}: type must be number, scale or text`);
      if(c.type==='scale'&&(c.min!=null||c.max!=null)&&!(Number.isInteger(c.min)&&Number.isInteger(c.max)&&c.min<c.max&&c.max-c.min<=10))e.push(`${at}: a scale needs whole-number min < max, at most 10 apart`)})}}
  if(p.views!=null)e.push(...viewErrors(p.views,p.checkin));
  if(!isObj(p.days)){e.push('days is required');return e}
  for(const [k,day] of Object.entries(p.days)){
    const m=DAYKEY.exec(k);if(!m){e.push(`${k}: day key must look like w1-mon`);continue}
    if(+m[1]<1||+m[1]>p.weeks)e.push(`${k}: week is outside 1–${p.weeks}`);
    if(!isObj(day)||!['train','recovery','rest'].includes(day.type)){e.push(`${k}: type must be train, recovery or rest`);continue}
    if(day.warmup!=null&&!isTextList(day.warmup))e.push(`${k}: warmup must be a list of text lines`);
    if(day.type!=='train')continue;
    if(!Array.isArray(day.items)||!day.items.length){e.push(`${k}: a train day needs at least one exercise`);continue}
    const ids=new Set();
    day.items.forEach((it,i)=>{const at=`${k} exercise ${i+1}`;
      if(!isObj(it)){e.push(`${at}: not an object`);return}
      if(!PROGRAM_ID.test(it.id||''))e.push(`${at}: id must be lowercase letters, digits or dashes`);else if(ids.has(it.id))e.push(`${at}: duplicate id ${it.id}`);else ids.add(it.id);
      if(!isText(it.name))e.push(`${at}: name is required`);
      if(it.track!=null&&!isText(it.track))e.push(`${at}: track must be a series name`);
      const fields=it.fields==null?DEFAULT_FIELDS:it.fields;
      if(!Array.isArray(fields)||!fields.length||!fields.every(f=>SET_FIELDS.includes(f)))e.push(`${at}: fields must be a list drawn from ${SET_FIELDS.join(', ')}`);
      if(it.estimate!=null&&(!isObj(refs)||!(it.estimate in refs)))e.push(`${at}: estimate refers to "${it.estimate}", which is not in refs`);
      if(it.estimate!=null&&!p.rpeTable)e.push(`${at}: estimate needs an rpeTable`);
      if(it.extra!=null){
        if(!Array.isArray(it.extra))e.push(`${at}: extra must be a list`);
        else it.extra.forEach((x,j)=>{if(!isObj(x)||!REF_ID.test(x.id||'')||!isText(x.label)||!EXTRA_TYPES.includes(x.type)||(x.type==='choice'&&!(isTextList(x.options)&&x.options.length)))
          e.push(`${at} extra ${j+1}: needs id, label, type text or choice, and options for a choice`)})}
      if(!Array.isArray(it.sets)||!it.sets.length||it.sets.length>50){e.push(`${at}: needs 1–50 sets`);return}
      it.sets.forEach((x,j)=>{const as=`${at} set ${j+1}`;
        if(!isObj(x)){e.push(`${as}: not an object`);return}
        for(const f of Object.keys(x)){if(f==='opt')continue;
          if(!SET_FIELDS.includes(f)){e.push(`${as}: unknown field ${f}`);continue}
          if(Array.isArray(fields)&&!fields.includes(f))e.push(`${as}: ${f} is not in this exercise's fields`)}
        if(x.load!=null){const le=planLoadError(x.load,isObj(refs)?refs:{});if(le)e.push(`${as}: ${le}`)}
        for(const f of ['reps','time','distance','rpe'])if(x[f]!=null&&!posNum(x[f])&&!isText(x[f])&&!(f==='rpe'&&x[f]===0))e.push(`${as}: ${f} must be a number or text`)})})}
  return e}

// Weekly check-in and per-exercise notes the app has always shown, used when upgrading a version 1 program.
export const CLASSIC_CHECKIN=[{id:'bw',label:'Bodyweight',type:'number',unit:'kg'},{id:'sleep',label:'Sleep',type:'scale',min:1,max:5},
  {id:'appetite',label:'Appetite',type:'scale',min:1,max:5},{id:'motivation',label:'Motivation',type:'scale',min:1,max:5},{id:'note',label:'Week notes',type:'text'}];
export const CLASSIC_EXTRA=[{id:'speed',label:'Bar speed',type:'choice',options:['Fast','Normal','Slow','Grind']},{id:'trap',label:'Left trap status / notes',type:'text'}];
// The RPE chart the HLM block has always used for its max estimate.
export const CLASSIC_RPE=[[7,.892],[7.5,.907],[8,.922],[8.5,.939],[9,.955],[9.5,.978],[10,1]].map(([rpe,pct])=>({rpe,pct}));
const V1_REFS={squat:'Squat 1RM',bench:'Bench 1RM',dead:'Deadlift 1RM'};
const V1_SERIES={squat:'Squat',bench:'Bench',dead:'Deadlift'};
// A version 1 program as a version 2 plan. orm is the app's 1RM settings {s, b, d}, which version 1 loads were relative to.
// Every load resolves to the same number it did before: refs keep the lift names as ids and rounding stays 2.5 kg.
export function upgradeV1(p,orm){
  const refs={};for(const l of LIFTS)refs[l]={name:V1_REFS[l],value:orm[l[0]]};
  const days={};
  for(const [k,d] of Object.entries(p.days)){
    if(d.type!=='train'){days[k]={type:d.type};if(d.title)days[k].title=d.title;if(d.text)days[k].text=d.text;continue}
    days[k]={type:'train',items:d.items.map(it=>{
      const x={id:it.id,name:it.name,sets:it.sets.map(st=>{const y={load:st.load,reps:st.reps};if(st.rpe!=null)y.rpe=st.rpe;if(st.opt)y.opt=true;return y})};
      if(it.rpe)x.rpe=it.rpe;if(it.note)x.note=it.note;if(it.singles)x.singles=true;
      if(it.main&&it.lift){x.track=V1_SERIES[it.lift];x.extra=CLASSIC_EXTRA;if(it.singles)x.estimate=it.lift}
      return x})};
    if(d.title)days[k].title=d.title;if(d.warmup)days[k].warmup=d.warmup}
  const out={version:2,name:p.name,start:p.start,weeks:p.weeks,units:'kg',rounding:2.5,refs,checkin:CLASSIC_CHECKIN,days};
  if(Object.values(days).some(d=>(d.items||[]).some(it=>it.estimate)))out.rpeTable=CLASSIC_RPE;
  if(p.weekMeta)out.weekMeta=p.weekMeta;if(p.warmup)out.warmup=p.warmup;if(p.notes)out.sections=[{title:'Notes',items:[p.notes]}];
  return out}

// Every block's dates, built-in HLM first, then valid programs. Input: {programId: programDoc}.
export function blockSpans(programs){
  const list=[];
  for(const [id,p] of Object.entries(programs||{}))if(!validateProgram(id,p).length)list.push({id,name:p.name,start:parseDate(p.start),weeks:p.weeks});
  // A valid programs/hlm document replaces the built-in HLM block's dates.
  if(!list.some(b=>b.id===HLM_SPAN.id))list.push({id:HLM_SPAN.id,name:HLM_SPAN.name,start:parseDate(HLM_SPAN.start),weeks:HLM_SPAN.weeks});
  return list.sort((a,b)=>a.start-b.start)}
