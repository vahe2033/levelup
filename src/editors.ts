import {currencies,presets,sections,currencyScale,type Task,type Section,type Language,type Kind} from '../shared/core';
import {label,t,type Key} from '../shared/i18n';
import {locale} from './platform';
import {button,card,check,details,el,field,input,number,select,toggleField} from './ui';

export const sectionEmoji:Record<Section,string>={body:'💪',learn:'🧠',habits:'🚫',mind:'🧘',money:'💰',other:'➕'};
export const languages=[['en','English'],['ru','Русский'],['hy','Հայերեն']] as const;
export function currencyPicker(lang:Language,value:string){
  const display=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(locale(lang),{type:'currency'}):null;
  return select(currencies.map(code=>[code,code+' · '+(code==='AMD'?'֏ · ':'')+(display?.of(code)??code)]),value);
}
export function sectionChoice(lang:Language,enabled:Section[]){
  const boxes=sections.map(s=>[s,check(enabled.includes(s))] as const);
  return {nodes:boxes.map(([s,b])=>toggleField(sectionEmoji[s]+' '+t(lang,s),b)),
    read:()=>boxes.filter(([,b])=>b.checked).map(([s])=>s),boxes};
}
export function presetTask(row:typeof presets[number]){
  const [section,name,emoji,kind,unit,target]=row;
  return {section,name,emoji,kind,unit,target,preset:name,weekdays:127,reminder:null,habit_cost:0,habit_minutes:0};
}
export type TaskFields=Pick<Task,'section'|'name'|'emoji'|'kind'|'unit'|'target'|'weekdays'|'reminder'|'preset'|'habit_cost'|'habit_minutes'>;
export const customTask=(section:Section='other'):TaskFields=>({section,name:'',emoji:'✨',kind:'count',unit:'',target:1,weekdays:127,reminder:null,preset:null,habit_cost:0,habit_minutes:0});
export function taskEditor(lang:Language,task:TaskFields,currency:string){
  const isLanguage=task.preset==='languageTask';
  const name=input('text',task.preset===task.name?'':task.name,{maxLength:100,required:!task.preset});
  name.placeholder=task.preset?t(lang,task.preset as Key):'';
  const nameField=field(t(lang,isLanguage?'targetLanguage':'name'),name);
  if(isLanguage){
    const list=el('datalist');
    list.id='language-'+Math.random().toString(36).slice(2);
    const names=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames(locale(lang),{type:'language'}):null;
    const fallback={
      en:['English','German','French','Spanish','Russian','Armenian','Italian','Chinese','Japanese','Korean','Arabic','Persian','Greek','Georgian'],
      ru:['Английский','Немецкий','Французский','Испанский','Русский','Армянский','Итальянский','Китайский','Японский','Корейский','Арабский','Персидский','Греческий','Грузинский'],
      hy:['Անգլերեն','Գերմաներեն','Ֆրանսերեն','Իսպաներեն','Ռուսերեն','Հայերեն','Իտալերեն','Չինարեն','Ճապոներեն','Կորեերեն','Արաբերեն','Պարսկերեն','Հունարեն','Վրացերեն']
    };
    for(const [i,code] of ['en','de','fr','es','ru','hy','it','zh','ja','ko','ar','fa','el','ka'].entries()){
      const option=el('option');option.value=names?.of(code)??fallback[lang][i];list.append(option);
    }
    name.setAttribute('list',list.id);
    name.required=true;
    name.placeholder='';
    nameField.append(list);
  }
  const emoji=input('text',task.emoji,{maxLength:24});
  const kind=select((['time','count','yes','limit'] as const).map(k=>[k,t(lang,k)]),task.kind);
  const originalUnit=label(lang,task.unit);
  const unit=input('text',originalUnit,{required:true,maxLength:40});
  const timeUnit=select([['min',t(lang,'min')],['hours',t(lang,'hours')]],task.unit==='hours'?'hours':'min');
  const target=number(task.target,.000001);
  const reminder=input('time',task.reminder??'');
  const timeField=field(t(lang,'unit'),timeUnit),unitField=field(t(lang,'unit'),unit),targetField=field(t(lang,'target'),target);
  function kindSync(){
    timeField.hidden=kind.value!=='time';
    unitField.hidden=kind.value==='time'||kind.value==='yes';
    targetField.hidden=kind.value==='yes';
    unit.disabled=unitField.hidden;
    target.disabled=targetField.hidden;
  }
  kind.onchange=kindSync;kindSync();
  const everyday=check(task.weekdays===127);
  const weekday=new Intl.DateTimeFormat(locale(lang),{weekday:'short',timeZone:'UTC'});
  const days=Array.from({length:7},(_,i)=>check(!!(task.weekdays&(1<<i))));
  const week=el('div','week',...days.map((box,i)=>el('label','',box,weekday.format(new Date(Date.UTC(2024,0,i+1))))));
  week.hidden=everyday.checked;
  everyday.onchange=()=>{week.hidden=everyday.checked;};
  const cost=number(task.habit_cost/currencyScale(currency));
  const minutes=number(task.habit_minutes,0,1440);
  const node=el('div','stack',nameField,el('div','grid',field(t(lang,'emoji'),emoji),field(t(lang,'kind'),kind)),
    timeField,unitField,targetField,field(t(lang,'reminder'),reminder),
    details(t(lang,'schedule'),toggleField(t(lang,'every'),everyday),week),
    ...(task.section==='habits'?[field(t(lang,'perDayCost'),cost),field(t(lang,'perDayTime'),minutes)]:[]));
  return {node,read:():TaskFields=>({...task,name:name.value.trim()||task.preset||'',emoji:emoji.value,kind:kind.value as Kind,
    unit:kind.value==='time'?timeUnit.value:kind.value==='yes'?'':unit.value===originalUnit?task.unit:unit.value,
    target:kind.value==='yes'?1:target.valueAsNumber,
    weekdays:everyday.checked?127:days.reduce((mask,day,i)=>mask|(day.checked?1<<i:0),0),
    reminder:reminder.value||null,habit_cost:cost.valueAsNumber,habit_minutes:minutes.valueAsNumber})};
}
export function taskChooser(lang:Language,enabled:Section[],currency:string){
  const items:{node:HTMLElement;read:()=>TaskFields;included:()=>boolean}[]=[];
  const groups=enabled.map(section=>{
    const list=el('div','stack');
    const rows=presets.filter(x=>x[0]===section);
    for(const row of rows){
      const task=presetTask(row), include=check(true),edit=taskEditor(lang,task,currency);
      const item=card(toggleField(task.emoji+' '+label(lang,task.name),include),details(t(lang,'edit'),edit.node));
      const toggle=()=>item.querySelectorAll<HTMLInputElement|HTMLSelectElement>('details input, details select').forEach(x=>{
        if(!include.checked){x.dataset.disabled=String(x.disabled);x.disabled=true;}
        else x.disabled=x.dataset.disabled==='true';
      });
      include.onchange=toggle;
      list.append(item);
      items.push({node:item,read:edit.read,included:()=>include.checked});
    }
    const add=button(t(lang,'add')+' · '+t(lang,'task'),()=>{
      const edit=taskEditor(lang,customTask(section),currency);
      const item=card(edit.node);
      item.append(button(t(lang,'remove'),()=>item.remove(),'quiet'));
      list.append(item);
      items.push({node:item,read:edit.read,included:()=>item.isConnected});
    },'quiet');
    return details(sectionEmoji[section]+' '+t(lang,section),list,add);
  });
  return {nodes:groups,read:()=>items.filter(x=>x.node.isConnected&&x.included()).map(x=>x.read())};
}
