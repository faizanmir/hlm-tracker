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
// Returns a list of problems; an empty list means the program can be used.
export function validateProgram(id,p){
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
export const CSV_LIFTS={squat:'squat',bench:'bench','bench press':'bench',dead:'dead',deadlift:'dead'};
export const CSV_PHASES={vol:'vol',volume:'vol',int:'int',intensity:'int',del:'del',deload:'del',test:'test'};
export const slug=t=>String(t).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40);
// "90" → 90 kg · "75%bench" / "75 % deadlift" → percent of that 1RM · anything else → text target.
export function parseLoad(v){const t=v.trim();
  if(/^\d+(\.\d+)?$/.test(t))return +t;
  const m=/^(\d+(?:\.\d+)?)\s*%\s*(?:of\s+)?([a-z ]+)$/i.exec(t);
  if(m){const of=CSV_LIFTS[m[2].trim().toLowerCase()];return of?{pct:+(+m[1]/100).toFixed(4),of}:t}
  return t}
export const parseReps=v=>/^\d+$/.test(v.trim())?+v.trim():v.trim();
// Builds a program from CSV text. Errors name the CSV line so the lifter can find it in the spreadsheet.
export function csvToProgram(text,name,start){
  const rows=parseCSV(text),errors=[];
  if(rows.length<2)return {errors:['The file has no data rows.']};
  const head=rows[0].map(h=>h.trim().toLowerCase().replace(/\s+/g,'_'));
  const need=['week','day','exercise','sets','reps','load'];
  const missing=need.filter(c=>!head.includes(c));
  if(missing.length)return {errors:[`Missing column${missing.length>1?'s':''}: ${missing.join(', ')}. The first row must hold column names.`]};
  const days={},weekMeta={};let weeks=0;
  rows.slice(1).forEach((r,i)=>{const line=i+2,at=`Line ${line}`;const g=c=>{const j=head.indexOf(c);return j<0?'':(r[j]||'').trim()};
    const w=g('week');if(!/^\d+$/.test(w)||+w<1||+w>52){errors.push(`${at}: week must be a whole number from 1 to 52`);return}
    const day=CSV_DAYS[g('day').toLowerCase()];if(!day){errors.push(`${at}: day "${g('day')}" is not a weekday`);return}
    weeks=Math.max(weeks,+w);const key=`w${+w}-${day}`;
    const wm=weekMeta[+w]=weekMeta[+w]||{};
    if(g('week_label')&&!wm.label)wm.label=g('week_label');
    if(g('phase')&&!wm.ph){const ph=CSV_PHASES[g('phase').toLowerCase()];if(ph){wm.ph=ph;if(ph==='del')wm.deload=true}else errors.push(`${at}: phase must be volume, intensity, deload or test`)}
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
    const ld=parseLoad(load);if(typeof ld==='string'&&/%/.test(ld)){errors.push(`${at}: load "${load}" needs a lift after the %, e.g. 75%bench`);return}
    let lift=null;if(g('lift')){lift=CSV_LIFTS[g('lift').toLowerCase()];if(!lift){errors.push(`${at}: lift must be squat, bench or deadlift`);return}}
    let it=dd.items.find(x=>x.id===id);
    if(!it){it={id,name:ex,sets:[]};if(lift){it.lift=lift;it.main=true}if(g('rpe'))it.rpe=g('rpe');if(g('note'))it.note=g('note');dd.items.push(it)}
    else if(it.name!==ex){errors.push(`${at}: id "${id}" is already used by "${it.name}" on ${key}`);return}
    for(let k=0;k<+n;k++){const st={load:ld,reps:parseReps(reps)};if(g('rpe'))st.rpe=g('rpe');it.sets.push(st)}
    if(it.sets.length>20)errors.push(`${at}: ${ex} on ${key} has more than 20 sets`)});
  const program={name:(name||'').trim(),start,weeks,days};
  if(Object.keys(weekMeta).some(k=>Object.keys(weekMeta[k]).length))program.weekMeta=weekMeta;
  return {program,errors}}
// Program id from name and start date, e.g. "next-block-20261221". Re-uploading the same name and start replaces it.
export const programId=(name,start)=>(slug(name).slice(0,28)||'program')+'-'+String(start).replace(/-/g,'');
// Problems that depend on the other blocks: dates must not overlap any block except the one being replaced.
export function overlapErrors(id,p,list){const st=parseDate(p.start);if(!st||!p.weeks)return [];
  const end=new Date(st);end.setDate(end.getDate()+p.weeks*7);
  return list.filter(b=>b.id!==id).filter(b=>{const be=new Date(b.start);be.setDate(be.getDate()+b.weeks*7);return st<be&&b.start<end})
    .map(b=>`Dates overlap "${b.name}" (${dstr(b.start)} – ${dstr(new Date(b.start.getTime()+(b.weeks*7-1)*864e5))}). Pick a later start.`)}
export const isoDate=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export const CSV_TEMPLATE=`week,day,type,day_title,exercise,lift,sets,reps,load,rpe,note,week_label,phase,week_rule
1,Mon,train,Upper,Bench Press,bench,1,5,77.5%bench,7-8,2ct pause,Base,volume,Stay under RPE 8.
1,Mon,train,Upper,Bench Press backoff,,2,5,65%bench,7,,,,
1,Mon,train,Upper,T-bar rows,,4,10,RPE 8,8,Straps,,,
1,Tue,train,Lower,Deadlift,dead,1,4,75%deadlift,7-8,Double overhand + straps,,,
1,Tue,train,Lower,Leg curls,,3,12,Moderate,7,,,,
1,Wed,recovery,Active recovery,,,,,,,20-30 min LISS + stretch,,,
1,Sat,train,Lower,Low Bar Squat,squat,1,4,75%squat,7-8,,,,
1,Sat,train,Lower,Leg press,,3,12,100,7,,,,
`;

// Every block's dates, built-in HLM first, then valid programs. Input: {programId: programDoc}.
export function blockSpans(programs){
  const list=[];
  for(const [id,p] of Object.entries(programs||{}))if(!validateProgram(id,p).length)list.push({id,name:p.name,start:parseDate(p.start),weeks:p.weeks});
  // A valid programs/hlm document replaces the built-in HLM block's dates.
  if(!list.some(b=>b.id===HLM_SPAN.id))list.push({id:HLM_SPAN.id,name:HLM_SPAN.name,start:parseDate(HLM_SPAN.start),weeks:HLM_SPAN.weeks});
  return list.sort((a,b)=>a.start-b.start)}
