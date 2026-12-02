import {addDay,local,language,sections,presets,currencies,currencyScale,scheduled,score,type User,type State,type Detail,type Challenge,type Task,type Log,type Period,type Goal,type Wellness,type Milestone,type Section,type Transaction,type Budget,type Recurring} from '../shared/core';

export interface Env {
  DB:D1Database; MEDIA?:R2Bucket; APP_URL:string; BOT_USERNAME:string;
  BOT_TOKEN:string; WEBHOOK_SECRET:string; OWNER_ID:string;
}
export class Problem extends Error {
  constructor(public status=400){super('invalid');}
}
export const statement=(env:Env,sql:string,...params:unknown[])=>env.DB.prepare(sql).bind(...params);
export async function all<T>(env:Env,sql:string,...params:unknown[]){
  return (await statement(env,sql,...params).all<T>()).results;
}
export const one=<T>(env:Env,sql:string,...params:unknown[])=>statement(env,sql,...params).first<T>();
export const run=(env:Env,sql:string,...params:unknown[])=>statement(env,sql,...params).run();
export const id=()=>crypto.randomUUID();
export function object(value:unknown):Record<string,unknown>{
  if (!value||typeof value!=='object'||Array.isArray(value)) throw new Problem();
  return value as Record<string,unknown>;
}
export function str(value:unknown,max=200,min=1){
  if(typeof value!=='string'||value.trim().length<min||value.length>max) throw new Problem();
  return value.trim();
}
export function num(value:unknown,min=0,max=1e9,integer=false){
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value))) throw new Problem();
  return value;
}
export function date(value:unknown){
  const day=str(value,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||addDay(day,0)!==day||day<'1970-01-01'||day>'2100-12-31') throw new Problem();
  return day;
}
function choice<T extends string>(value:unknown,choices:readonly T[]):T {
  if(!choices.includes(value as T)) throw new Problem();
  return value as T;
}
function toggle(x:unknown){if(typeof x!=='boolean') throw new Problem();return Number(x);}
function money(value:unknown,currency:string,minimum=0){
  const scale=currencyScale(currency);
  const scaled=num(value,minimum,-1+1e12)*scale;
  if(Math.abs(scaled-Math.round(scaled))>1e-4) throw new Problem();
  return Math.round(scaled);
}
const challengeRow=(row:Omit<Challenge,'sections'>&{sections:string}):Challenge=>({...row,sections:JSON.parse(row.sections)});
type ChallengeRow=Parameters<typeof challengeRow>[0];

export async function user(env:Env,uid:number,lang?:string,bot=false,deviceZone?:string){
  const now=Date.now();
  let timezone='UTC',zoneSet=0;
  if(deviceZone&&deviceZone.length<=100){
    try {local(new Date(),deviceZone);timezone=deviceZone;zoneSet=1;} catch { /* Retain the default until a valid zone is supplied. */ }
  }
  await run(env,`INSERT INTO users(id,language,timezone,timezone_set,last_seen,created,bot_active) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,bot_active=max(users.bot_active,excluded.bot_active),
    timezone=CASE WHEN users.timezone_set=0 AND excluded.timezone_set=1 THEN excluded.timezone ELSE users.timezone END,
    timezone_set=max(users.timezone_set,excluded.timezone_set)
    WHERE users.deleting=0`,uid,language(lang),timezone,zoneSet,now,now,Number(bot));
  const result=await one<User>(env,'SELECT * FROM users WHERE id=?',uid);
  if(!result) throw new Problem(409);
  return result;
}
export async function current(env:Env,uid:number){
  const row=await one<ChallengeRow>(env,'SELECT * FROM challenges WHERE user_id=? AND closed IS NULL',uid);
  return row?challengeRow(row):null;
}
export async function detail(env:Env,challenge:Challenge):Promise<Detail>{
  const c=challenge.id;
  const [tasks,logs,periods,goals,wellness,milestones,relapses]=await Promise.all([
    all<Task>(env,'SELECT * FROM tasks WHERE challenge_id=? ORDER BY added,rowid',c),
    all<Log>(env,'SELECT l.* FROM logs l JOIN tasks t ON t.id=l.task_id WHERE t.challenge_id=? ORDER BY l.day',c),
    all<Period>(env,'SELECT section,start,end FROM section_periods WHERE challenge_id=?',c),
    all<Goal>(env,'SELECT id,label,target,saved,deadline FROM goals WHERE challenge_id=? ORDER BY deadline',c),
    all<Wellness>(env,"SELECT id,day,kind,name,value,CASE WHEN kind='photo' THEN NULL ELSE content END AS content FROM wellness WHERE challenge_id=? ORDER BY day,rowid",c),
    all<Milestone>(env,'SELECT id,label,achieved FROM milestones WHERE challenge_id=? ORDER BY rowid',c),
    all<Omit<Log,'value'>>(env,'SELECT r.* FROM relapses r JOIN tasks t ON t.id=r.task_id WHERE t.challenge_id=? ORDER BY r.day',c)
  ]);
  return {challenge,tasks,logs,periods,goals,wellness,milestones,relapses};
}
export function accrueStatement(env:Env,today:string,scope:{uid:number}|{timezone:string}){
  const isUser='uid' in scope;
  return statement(env,`WITH RECURSIVE months(id,user_id,amount,note,monthday,month) AS (
    SELECT r.id,r.user_id,r.amount,r.note,r.monthday,r.first_month FROM recurring r
    JOIN users u ON u.id=r.user_id WHERE ${isUser?'u.id':'u.timezone'}=? AND u.deleting=0 AND r.first_month<=substr(?,1,7)
    UNION ALL SELECT id,user_id,amount,note,monthday,strftime('%Y-%m',month||'-01','+1 month')
    FROM months WHERE month<substr(?,1,7)
  ), due AS (
    SELECT *,month||'-'||printf('%02d',min(monthday,CAST(strftime('%d',month||'-01','+1 month','-1 day') AS INTEGER))) AS day FROM months
  )
  INSERT OR IGNORE INTO transactions(id,user_id,kind,amount,category,note,day)
    SELECT 'r:'||id||':'||month,user_id,'income',amount,'',note,day FROM due WHERE day<=?`,
  isUser?scope.uid:scope.timezone,today,today,today);
}
export async function accrue(env:Env,uid:number,today:string){
  await accrueStatement(env,today,{uid}).run();
}
export async function state(env:Env,u:User,today:string):Promise<State>{
  const challenge=await current(env,u.id);
  if (challenge?.sections.includes('money')) await accrue(env,u.id,today);
  const [active,history,budgets,recurring,transactions]=await Promise.all([
    challenge?detail(env,challenge):null,
    all<ChallengeRow>(env,'SELECT * FROM challenges WHERE user_id=? ORDER BY start DESC,rowid DESC',u.id),
    all<Budget>(env,'SELECT id,name,amount FROM budgets WHERE user_id=? ORDER BY name',u.id),
    all<Recurring>(env,'SELECT id,note,amount,monthday FROM recurring WHERE user_id=? ORDER BY monthday',u.id),
    all<Transaction>(env,'SELECT id,kind,amount,category,note,day FROM transactions WHERE user_id=? AND day<=? AND deleted=0 ORDER BY day DESC,rowid DESC',u.id,today)
  ]);
  const {id,language,timezone,currency,plan,reminders,evening,balance}=u;
  return {user:{id,language,timezone,currency,plan,reminders,evening,balance},today,active,history:history.map(challengeRow),money:{budgets,recurring,transactions}};
}
function sectionList(value:unknown){
  if(!Array.isArray(value)||value.length>sections.length) throw new Problem();
  return [...new Set(value.map(v=>choice(v,sections)))];
}
function taskData(value:unknown,enabled:Section[],currency:string){
  const x=object(value);
  const section=choice(x.section,enabled);
  const kind=choice(x.kind,['time','count','limit','yes'] as const);
  const preset=x.preset==null?null:choice(x.preset,presets.filter(p=>p[0]===section).map(p=>p[1]));
  const reminder=x.reminder?str(x.reminder,5):null;
  if(reminder&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(reminder)) throw new Problem();
  return {section,kind,preset,reminder,name:str(x.name,100),emoji:str(x.emoji,24,0),
    unit:kind==='yes'?'':kind==='time'?choice(x.unit,['min','hours'] as const):str(x.unit,40),
    target:kind==='yes'?1:num(x.target,0.000001),weekdays:num(x.weekdays,1,127,true),
    cost:section==='habits'?money(x.habit_cost??0,currency):0,
    minutes:section==='habits'?num(x.habit_minutes??0,0,1440):0};
}
function insertTask(env:Env,c:string,task:ReturnType<typeof taskData>,added:string,group:string=id(),key:string=id()){
  return statement(env,`INSERT INTO tasks(id,challenge_id,section,name,emoji,kind,unit,target,weekdays,reminder,added,preset,group_id,habit_cost,habit_minutes)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,key,c,task.section,task.name,task.emoji,task.kind,task.unit,task.target,
    task.weekdays,task.reminder,added,task.preset,group,task.cost,task.minutes);
}
export async function record(env:Env,uid:number,taskId:string,day:string,value:number,today:string,relapse=false){
  if(day!==today&&day!==addDay(today,-1)) throw new Problem(403);
  const row=await one<Task&{challenge_id:string;start:string;end:string;closed:string|null}>(env,`SELECT t.*,c.start,c.end,c.closed FROM tasks t
    JOIN challenges c ON c.id=t.challenge_id JOIN users u ON u.id=c.user_id
    WHERE t.id=? AND c.user_id=? AND u.deleting=0`,taskId,uid);
  if(!row||day<row.start||day>row.end||(row.closed&&day>row.closed)) throw new Problem(403);
  const periods=await all<Period>(env,'SELECT section,start,end FROM section_periods WHERE challenge_id=?',row.challenge_id);
  if(!scheduled(row,day,periods)) throw new Problem(403);
  if(row.kind==='yes') num(value,0,1,true); else num(value);
  if(relapse&&(row.section!=='habits'||row.kind!=='yes')) throw new Problem();
  await env.DB.batch([
    statement(env,`INSERT INTO logs VALUES(?,?,?) ON CONFLICT(task_id,day) DO UPDATE SET value=excluded.value`,taskId,day,value),
    relapse?statement(env,'INSERT OR IGNORE INTO relapses VALUES(?,?)',taskId,day):
      statement(env,'DELETE FROM relapses WHERE task_id=? AND day=? AND ?=1',taskId,day,value)
  ]);
  return score(row,value);
}

export async function mutation(env:Env,u:User,today:string,path:string,x:Record<string,unknown>){
  const uid=u.id;
  const c=await current(env,uid);
  const key=()=>str(x.id,100);
  if(path==='profile'){
    const timezone=str(x.timezone,100);
    try {local(new Date(),timezone);} catch {throw new Problem();}
    const currency=choice(x.currency,currencies);
    const old=currencyScale(u.currency), scale=currencyScale(currency);
    const statements=[];
    if(currency!==u.currency&&old!==scale){
      for(const [table,column] of [['transactions','amount'],['budgets','amount'],['recurring','amount'],['goals','target'],['goals','saved']]){
        const rounding=column==='saved'?'round('+column+' * ?,0)':'max(1,round('+column+' * ?,0))';
        statements.push(statement(env,`UPDATE ${table} SET ${column}=${rounding} WHERE user_id=?`,scale/old,uid));
      }
      statements.push(statement(env,'UPDATE tasks SET habit_cost=round(habit_cost * ?,0) WHERE challenge_id IN (SELECT id FROM challenges WHERE user_id=?)',scale/old,uid));
    }
    statements.push(statement(env,'UPDATE users SET language=?,timezone=?,timezone_set=1,currency=?,reminders=?,evening=?,balance=round(balance*?,0) WHERE id=?',
      choice(x.language,['en','ru','hy']),timezone,currency,toggle(x.reminders),toggle(x.evening),scale/old,uid));
    await env.DB.batch(statements);
    return;
  }
  if(path==='challenge'){
    const start=date(x.start),days=num(x.days,7,365,true),end=addDay(start,days-1);
    if(end<today||end>'2100-12-31'||(c&&today<=c.end&&x.restart!==true)) throw new Problem(409);
    const enabled=sectionList(x.sections), challenge=id();
    if(!Array.isArray(x.tasks)||x.tasks.length>40) throw new Problem();
    const currency=choice(x.currency??u.currency,currencies);
    if(currency!==u.currency&&c) throw new Problem();
    const tasks=x.tasks.map(input=>taskData(input,enabled,currency));
    await env.DB.batch([
      statement(env,'UPDATE challenges SET closed=min(end,?) WHERE user_id=? AND id=? AND closed IS NULL',today,uid,c?.id??''),
      statement(env,'UPDATE users SET language=?,currency=? WHERE id=?',choice(x.language,['en','ru','hy']),currency,uid),
      statement(env,'INSERT INTO challenges(id,user_id,start,end,days,sections) VALUES(?,?,?,?,?,?)',challenge,uid,start,end,days,JSON.stringify(enabled)),
      ...enabled.map(s=>statement(env,'INSERT INTO section_periods VALUES(?,?,?,NULL)',challenge,s,start)),
      ...tasks.map(task=>insertTask(env,challenge,task,start))
    ]);
    return;
  }
  if(path==='log'||path==='relapse'){
    await record(env,uid,key(),date(x.day),path==='relapse'?0:num(x.value),today,path==='relapse');
    return;
  }
  if(!c||c.closed) throw new Problem(403);
  if(today>c.end&&['sections','task','wellness','milestone','goal'].includes(path)) throw new Problem(403);
  const added=today<c.start?c.start:today;
  if(path==='sections'){
    const enabled=sectionList(x.sections);
    await env.DB.batch([
      statement(env,'UPDATE challenges SET sections=? WHERE id=?',JSON.stringify(enabled),c.id),
      ...c.sections.filter(s=>!enabled.includes(s)).map(s=>statement(env,`UPDATE section_periods SET end=CASE WHEN EXISTS(SELECT 1 FROM logs l JOIN tasks t ON t.id=l.task_id
        WHERE t.challenge_id=? AND t.section=? AND l.day=?) THEN ? ELSE ? END WHERE challenge_id=? AND section=? AND end IS NULL`,c.id,s,added,addDay(added,1),added,c.id,s)),
      ...enabled.filter(s=>!c.sections.includes(s)).flatMap(s=>[
        statement(env,'UPDATE section_periods SET end=NULL WHERE challenge_id=? AND section=? AND end>=?',c.id,s,added),
        statement(env,`INSERT INTO section_periods SELECT ?,?,?,NULL WHERE NOT EXISTS
          (SELECT 1 FROM section_periods WHERE challenge_id=? AND section=? AND end IS NULL)`,c.id,s,added,c.id,s)
      ])
    ]);
    return;
  }
  if(path==='task'){
    const old=x.id?await one<Task>(env,'SELECT * FROM tasks WHERE id=? AND challenge_id=? AND removed IS NULL',key(),c.id):null;
    if(x.id&&!old) throw new Problem(404);
    const task=x.remove===true?null:taskData(x,c.sections,u.currency);
    if(!task&&!old) throw new Problem();
    const count=await one<{n:number}>(env,'SELECT count(*) n FROM tasks WHERE challenge_id=?',c.id);
    if(!old&&count&&count.n>=80) throw new Problem(409);
    const steps=[];
    if(old) steps.push(statement(env,'UPDATE tasks SET removed=? WHERE id=?',added,old.id));
    if(task){
      const next=id();
      const todayLog=old?await one<Log>(env,'SELECT * FROM logs WHERE task_id=? AND day=?',old.id,added):null;
      if(old&&todayLog){
        steps.length=0;
        steps.push(statement(env,'UPDATE tasks SET removed=? WHERE id=?',addDay(added,1),old.id));
        steps.push(insertTask(env,c.id,task,addDay(added,1),old.group_id,next));
      } else steps.push(insertTask(env,c.id,task,added,old?.group_id,next));
    } else if(old) {
      steps[0]=statement(env,'UPDATE tasks SET removed=CASE WHEN EXISTS(SELECT 1 FROM logs WHERE task_id=? AND day=?) THEN ? ELSE ? END WHERE id=?',
        old.id,added,addDay(added,1),added,old.id);
    }
    await env.DB.batch(steps);
    return;
  }
  if(path==='wellness'){
    const kind=choice(x.kind,['weight','measurement','journal','mood']);
    if(!c.sections.includes(kind==='mood'||kind==='journal'?'mind':'body')) throw new Problem(403);
    const day=date(x.day);
    if(day<c.start||day>today) throw new Problem();
    await run(env,'INSERT INTO wellness VALUES(?,?,?,?,?,?,?)',id(),c.id,day,kind,str(x.name??kind,100),
      kind==='journal'?null:num(x.value,kind==='mood'?1:.01,kind==='mood'?5:1500,kind==='mood'),
      kind==='journal'?str(x.content,8000):null);
    return;
  }
  if(path==='milestone'){
    if(!c.sections.includes('learn')) throw new Problem(403);
    if(x.id) await run(env,'UPDATE milestones SET achieved=? WHERE id=? AND challenge_id=?',x.achieved===true?today:null,key(),c.id);
    else await run(env,'INSERT INTO milestones VALUES(?,?,?,NULL)',id(),c.id,str(x.label,160));
    return;
  }
  if(!c.sections.includes('money')) throw new Problem(403);
  const positive=(value:unknown)=>Math.max(1,money(value,u.currency,.000001));
  if(path==='balance'){
    const total=money(num(x.amount,-1e10,1e10)+1e10,u.currency)-money(1e10,u.currency);
    await accrue(env,uid,today);
    await run(env,`UPDATE users SET balance=?-COALESCE((SELECT sum(CASE kind WHEN 'income' THEN amount ELSE -amount END)
      FROM transactions WHERE user_id=? AND day<=? AND deleted=0),0) WHERE id=?`,total,uid,today,uid);
  } else if(path==='transaction'){
    if(x.remove===true) await run(env,'UPDATE transactions SET deleted=1 WHERE id=? AND user_id=?',key(),uid);
    else {
      const kind=choice(x.kind,['income','expense']), day=date(x.day), note=str(x.note??'',300,0);
      if(day>today) throw new Problem();
      const data=[kind,positive(x.amount),kind==='expense'?str(x.category,80):'',note,day];
      if(x.id) await run(env,'UPDATE transactions SET kind=?,amount=?,category=?,note=?,day=? WHERE id=? AND user_id=? AND deleted=0',...data,key(),uid);
      else await run(env,'INSERT INTO transactions(id,user_id,kind,amount,category,note,day) VALUES(?,?,?,?,?,?,?)',id(),uid,...data);
    }
  } else if(path==='budget'){
    if(x.remove===true) await run(env,'DELETE FROM budgets WHERE id=? AND user_id=?',key(),uid);
    else await run(env,`INSERT INTO budgets VALUES(?,?,?,?) ON CONFLICT(user_id,name) DO UPDATE SET amount=excluded.amount`,id(),uid,str(x.name,80),positive(x.amount));
  } else if(path==='recurring'){
    if(x.remove===true){
      await accrue(env,uid,today);
      await run(env,'DELETE FROM recurring WHERE id=? AND user_id=?',key(),uid);
    } else {
      await run(env,'INSERT INTO recurring VALUES(?,?,?,?,?,?)',id(),uid,positive(x.amount),str(x.note,120),num(x.monthday,1,31,true),today.slice(0,7));
      await accrue(env,uid,today);
    }
  } else if(path==='goal'){
    if(x.remove===true) await run(env,'DELETE FROM goals WHERE id=? AND challenge_id=? AND user_id=?',key(),c.id,uid);
    else if(x.id) await run(env,'UPDATE goals SET saved=? WHERE id=? AND challenge_id=? AND user_id=?',money(x.saved,u.currency),key(),c.id,uid);
    else await run(env,'INSERT INTO goals VALUES(?,?,?,?,?,?,?)',id(),uid,c.id,str(x.label,100),positive(x.target),0,date(x.deadline));
  } else throw new Problem(404);
}
export async function ownedChallenge(env:Env,uid:number,key:string){
  const row=await one<ChallengeRow>(env,'SELECT * FROM challenges WHERE id=? AND user_id=?',key,uid);
  if(!row) throw new Problem(404);
  return challengeRow(row);
}
