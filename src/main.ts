import {currencyScale,presets,type Language,type Section,type State,type Detail,type Task} from '../shared/core';
import {t,type Key} from '../shared/i18n';
import {api,ApiError,applyPlatform,autoLanguage,botLink,configured,deviceZone,haptic,locale,tg} from './platform';
import {button,card,dateInput,details,el,field,form,heading,number,select,text,check,toggleField,input} from './ui';
import {currencyPicker,languages,sectionChoice,sectionEmoji,taskChooser,taskEditor,presetTask,customTask} from './editors';
import {moneyPage} from './money';
import {progressPage,selectedDay,taskName,todayPage} from './track';
import type {Context} from './context';
import './style.css';

const root=document.querySelector<HTMLElement>('#app')!;
const toast=el('div','toast');
toast.setAttribute('role','status');
toast.hidden=true;
document.body.append(toast);
type Tab='today'|'progress'|'money'|'profile';
let tab:Tab='today',lastTab:Tab='today',yesterday=false;
let state:State|null=null,history:Detail|null=null;
let lang=autoLanguage,busy=false,reset=false,step=0,toastTimer=0,initialError=false,deleted=false;
let draft={lang,days:180,start:'',sections:[] as Section[],currency:'AMD'};
const tr=(key:Key,vars?:Record<string,string|number>)=>t(lang,key,vars);
function notify(message:string){
  toast.textContent=message;toast.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=window.setTimeout(()=>{toast.hidden=true;},3500);
}
function report(error:unknown){notify(tr(error instanceof ApiError?error.key:'error'));}
async function refresh(){
  state=await api<State>('state');
  if(!reset)lang=state.user.language;
}
function change(path:string,payload:unknown,after?:()=>void){
  if(busy)return;
  busy=true;
  root.setAttribute('aria-busy','true');
  void api(path,payload).then(refresh).then(()=>{
    after?.();
    haptic();
    render(false);
    notify(tr('saved'));
  }).catch(report).finally(()=>{busy=false;root.removeAttribute('aria-busy');});
}
function setup(){
  if(!state)return;
  lang=state.user.language;
  draft={lang,days:180,start:state.today,sections:[],currency:state.user.currency};
  step=0;
}
function startNew(){
  if(!state)return;
  if(state.active&&state.today<=state.active.challenge.end&&!confirm(tr('restartConfirm'))) return;
  setup();reset=true;history=null;render();
}
function context():Context {
  const s=state!;
  const formatter=new Intl.NumberFormat(locale(lang),{style:'currency',currency:s.user.currency});
  const numeric=new Intl.NumberFormat(locale(lang),{maximumFractionDigits:2});
  const scale=currencyScale(s.user.currency);
  return {state:s,lang,tr,pretty:n=>numeric.format(n),cash:n=>s.user.currency==='AMD'?numeric.format(n/scale)+' ֏':formatter.format(n/scale),
    toMajor:n=>n/scale,report,change};
}
function onboarding(){
  const title=heading(tr('start'));
  const shell=el('div','stack',title);
  const next=()=>{step++;render();};
  if(step===0){
    const picker=select(languages,draft.lang);
    picker.onchange=()=>{draft.lang=picker.value as Language;lang=draft.lang;render(false);};
    shell.append(card(form(tr('next'),next,field(tr('language'),picker))));
  } else if(step===1){
    const length=number(draft.days,7,365,'1'),start=dateInput(draft.start,'1970-01-01','2099-12-31');
    shell.append(card(form(tr('next'),()=>{draft.days=length.valueAsNumber;draft.start=start.value;next();},
      field(tr('length'),length),field(tr('startDate'),start))));
  } else if(step===2){
    const choose=sectionChoice(lang,draft.sections);
    shell.append(card(heading(tr('sections')),form(tr('next'),()=>{draft.sections=choose.read();next();},...choose.nodes)));
  } else {
    const existingMoney=!!state?.active;
    const currency=currencyPicker(lang,draft.currency);
    const currencyNode=draft.sections.includes('money')?field(tr('currency'),currency):null;
    currency.disabled=existingMoney;
    const choices=taskChooser(lang,draft.sections,draft.currency);
    shell.append(card(form(tr('start'),()=>{
      draft.currency=currency.value;
      const tasks=choices.read();
      if(tasks.some(task=>!task.weekdays||!task.name||task.preset==='languageTask'&&task.name==='languageTask')){
        report(new ApiError('invalid'));return;
      }
      change('challenge',{language:draft.lang,days:draft.days,start:draft.start,sections:draft.sections,currency:draft.currency,tasks,restart:reset},
        ()=>{reset=false;step=0;tab='today';yesterday=false;lang=state!.user.language;window.scrollTo(0,0);});
    },...(currencyNode?[currencyNode]:[]),...choices.nodes)));
  }
  if(step>0||reset) shell.append(button(tr(step>0?'back':'cancel'),back,'quiet'));
  return shell;
}
function profile(ctx:Context){
  const {user,active}=ctx.state;
  const today=ctx.state.today;
  const language=select(languages,user.language),currency=currencyPicker(lang,user.currency);
  const tz=typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('timeZone'):[user.timezone,deviceZone,'UTC'];
  const zones=el('datalist');zones.id='timezones';
  for(const zone of new Set([user.timezone,deviceZone,'UTC',...tz])){
    const option=el('option');option.value=zone;zones.append(option);
  }
  const timezone=input('text',user.timezone,{maxLength:100,required:true});timezone.setAttribute('list',zones.id);
  const reminders=check(!!user.reminders),evening=check(!!user.evening);
  const wrap=el('div','stack',card(form(tr('save'),()=>change('profile',{language:language.value,currency:currency.value,timezone:timezone.value,
    reminders:reminders.checked,evening:evening.checked}),field(tr('language'),language),field(tr('currency'),currency),
    field(tr('timezone'),timezone),zones,toggleField(tr('reminders'),reminders),toggleField(tr('evening'),evening))));
  if(active&&today<=active.challenge.end){
    const choose=sectionChoice(lang,active.challenge.sections);
    wrap.append(card(heading(tr('sections')),form(tr('save'),()=>change('sections',{sections:choose.read()}),...choose.nodes)));
    function edit(section:Section,existing?:Task,preset?:typeof presets[number]){
      const editor=taskEditor(lang,existing??(preset?presetTask(preset):customTask(section)),user.currency);
      return form(tr('save'),()=>{
        const payload=editor.read();
        if(!payload.weekdays){report(new ApiError('invalid'));return;}
        change('task',{...payload,id:existing?.id});
      },editor.node);
    }
    if(active.challenge.sections.length)wrap.append(card(heading(tr('tasks')),...active.challenge.sections.map(section=>{
      const tasks=active.tasks.filter(task=>task.section===section&&!task.removed);
      const additions=presets.filter(p=>p[0]===section&&!tasks.some(task=>task.preset===p[1]));
      return details(sectionEmoji[section]+' '+tr(section),...tasks.map(task=>details(taskName(lang,task),edit(section,task),
        button(tr('remove'),()=>{if(confirm(tr('remove')+'?')) change('task',{id:task.id,remove:true});},'danger'))),
        ...additions.map(p=>details(tr('add')+' · '+tr(p[1]),edit(section,undefined,p))),
        details(tr('add')+' · '+tr('task'),edit(section)));
    })));
  }
  const archived=ctx.state.history.filter(c=>c.closed||today>c.end);
  if(archived.length)wrap.append(card(heading(tr('history')),...archived.map(c=>button(
    c.start+' – '+(c.closed??c.end),()=>void api<Detail>('history/'+c.id).then(reportData=>{history=reportData;render();}).catch(report),'row'))));
  wrap.append(card(button(tr('restart'),startNew),button(tr('delete'),()=>{
    if(busy||!confirm(tr('deleteConfirm')))return;
    busy=true;
    void api('data',undefined,'DELETE').then(()=>{
      state=null;history=null;deleted=true;render();
    }).catch(report).finally(()=>{busy=false;});
  },'danger')),card(heading(tr('about')),text(tr('medical'))));
  return wrap;
}
function back(){
  const modal=document.querySelector<HTMLDialogElement>('dialog[open]');
  if(modal){if(typeof modal.close==='function')modal.close();else modal.remove();return;}
  if(history)history=null;
  else if((reset||!state?.active)&&step>0)step--;
  else if(reset){reset=false;lang=state!.user.language;}
  else if(tab!=='today'){tab=tab===lastTab?'today':lastTab;lastTab='today';}
  else if(yesterday)yesterday=false;
  render();
}
function render(top=true){
  document.documentElement.lang=lang;
  if(top)window.scrollTo(0,0);
  const title=el('h1','brand','Level Up');
  const frame=el('div','frame',title);
  root.replaceChildren(frame);
  const backButton=tg?.isVersionAtLeast('6.1')?tg.BackButton:undefined;
  const onboardingVisible=!!state&&(reset||!state.active);
  if(history||(onboardingVisible&&step>0)||reset||tab!=='today'||yesterday)backButton?.show();else backButton?.hide();
  if(!state){
    if(!tg?.initData){
      const link=el('a','primary action',tr('open'));link.href=botLink;
      frame.append(card(text(tr('telegram')),link));
    }else if(deleted){
      frame.append(card(text(tr('deleted')),button(tr('start'),()=>void boot(),'primary')));
    }else if(!configured||initialError){
      frame.append(card(text(tr('error')),button(tr('open'),()=>void boot(),'primary')));
    }else frame.append(card(text(tr('loading'))));
    return;
  }
  if(onboardingVisible){frame.append(onboarding());return;}
  const ctx=context(),active=state.active!;
  if(history){
    frame.append(button('← '+tr('back'),back,'quiet'),progressPage(ctx,history,true));
    return;
  }
  const enabled=active.challenge.sections.includes('money');
  if(tab==='money'&&!enabled)tab='today';
  const ended=state.today>active.challenge.end;
  if(tab==='profile')frame.append(profile(ctx));
  else if(tab==='money')frame.append(moneyPage(ctx));
  else if(ended){
    frame.append(progressPage(ctx,active,true,startNew));
    if(tab==='today'&&selectedDay(state.today,true)===active.challenge.end&&yesterday)frame.append(todayPage(ctx,active,active.challenge.end,showYesterday));
    else if(tab==='today'&&selectedDay(state.today,true)===active.challenge.end)frame.append(button(tr('yesterday'),()=>showYesterday(true),'quiet'));
  } else if(tab==='progress')frame.append(progressPage(ctx,active));
  else frame.append(todayPage(ctx,active,selectedDay(state.today,yesterday),showYesterday));
  const tabs:Tab[]=enabled?['today','progress','money','profile']:['today','progress','profile'];
  const icons={today:'◉',progress:'▥',money:'◈',profile:'●'};
  frame.append(el('nav','tabs',...tabs.map(key=>{
    const b=button('',()=>{lastTab=tab;tab=key;render();},tab===key?'active':'');
    b.append(el('span','tab-icon',icons[key]),el('span','',tr(key)));
    if(tab===key)b.setAttribute('aria-current','page');
    return b;
  })));
}
function showYesterday(value:boolean){yesterday=value;render();}
async function boot(){
  initialError=false;deleted=false;render();
  if(!tg?.initData||!configured)return;
  try{await refresh();setup();render();}
  catch(error){initialError=true;render();report(error);}
}
applyPlatform();
if(tg?.isVersionAtLeast('6.1')) tg.BackButton?.onClick(back);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState!=='visible'||!state||reset||busy)return;
  const knownDay=state.today;
  void refresh().then(()=>{if(state?.today!==knownDay){yesterday=false;render();}}).catch(report);
});
void boot();
