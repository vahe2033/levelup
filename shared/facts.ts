import {habit, type Detail,type Task,type Language,type Section} from './core';
import {t,label,translate,type Text} from './i18n';

interface Fact { key:string; day:number; source:string; text:Text }
const cdcSmoking='https://www.cdc.gov/tobacco/about/benefits-of-quitting.html';
const whoAlcohol='https://www.who.int/news-room/fact-sheets/detail/alcohol';
export const facts:Fact[] = [
  {key:'smoking',day:1,source:cdcSmoking,text:['Around 24 hours after quitting cigarettes, nicotine levels in the blood fall to zero.','Примерно через сутки после отказа от сигарет уровень никотина в крови падает до нуля.','Ծխախոտը թողնելուց մոտ 24 ժամ անց արյան մեջ նիկոտինի մակարդակը հասնում է զրոյի։']},
  {key:'smoking',day:7,source:cdcSmoking,text:['Within several days of quitting cigarettes, carbon monoxide in the blood falls to the level of someone who does not smoke.','Через несколько дней после отказа от сигарет уровень угарного газа в крови снижается до уровня некурящего человека.','Ծխախոտը թողնելուց մի քանի օր անց արյան մեջ ածխածնի մոնօքսիդը նվազում է մինչև չծխող մարդու մակարդակ։']},
  {key:'smoking',day:30,source:cdcSmoking,text:['Coughing and shortness of breath tend to decrease in the first 1–12 months after quitting.','В первые 1–12 месяцев после отказа от курения кашель и одышка обычно уменьшаются.','Ծխելը թողնելուց հետո առաջին 1–12 ամիսներին հազն ու շնչահեղձությունը սովորաբար նվազում են։']},
  {key:'alcohol',day:1,source:whoAlcohol,text:['Alcohol consumption increases the risk of several types of cancer.','Употребление алкоголя повышает риск нескольких видов рака.','Ալկոհոլի օգտագործումը բարձրացնում է քաղցկեղի մի քանի տեսակների վտանգը։']},
  {key:'alcohol',day:30,source:'https://pubmed.ncbi.nlm.nih.gov/29730627/',text:['In one observational study of moderate-to-heavy drinkers, a month without alcohol was associated with lower blood pressure.','В одном наблюдательном исследовании среди умеренно и много пьющих месяц без алкоголя был связан со снижением давления.','Դիտարկման մի ուսումնասիրությունում չափավորից շատ խմողների մոտ առանց ալկոհոլի մեկ ամիսը կապված էր ցածր արյան ճնշման հետ։']},
  {key:'sugar',day:1,source:'https://www.who.int/publications/i/item/9789241549028',text:['Reducing free sugars can lower the risk of tooth decay.','Сокращение свободных сахаров может снизить риск кариеса.','Ազատ շաքարների քանակի նվազեցումը կարող է նվազեցնել ատամների կարիեսի վտանգը։']},
  {key:'workout',day:0,source:'https://www.who.int/news-room/fact-sheets/detail/physical-activity',text:['Regular physical activity is associated with lower risk of cardiovascular disease.','Регулярная физическая активность связана с меньшим риском сердечно-сосудистых заболеваний.','Կանոնավոր ֆիզիկական ակտիվությունը կապված է սրտանոթային հիվանդությունների ավելի ցածր վտանգի հետ։']},
  {key:'sleep',day:0,source:'https://www.cdc.gov/sleep/about/index.html',text:['Adults aged 18–60 generally need at least seven hours of sleep per night.','Взрослым 18–60 лет обычно нужно не менее семи часов сна за ночь.','18–60 տարեկան մեծահասակներին սովորաբար անհրաժեշտ է առնվազն յոթ ժամ գիշերային քուն։']},
  {key:'water',day:0,source:'https://www.cdc.gov/healthy-weight-growth/water-healthy-drinks/',text:['Water helps your body regulate its temperature.','Вода помогает организму регулировать температуру.','Ջուրն օգնում է մարմնին կարգավորել ջերմաստիճանը։']},
  {key:'steps',day:0,source:'https://pubmed.ncbi.nlm.nih.gov/35247352/',text:['A review of 15 cohorts linked higher daily step counts to a lower risk of death.','Обзор 15 когорт связал большее число шагов в день с меньшим риском смерти.','15 խմբերի տվյալների վերլուծությամբ օրական ավելի շատ քայլերը կապված էին մահվան ավելի ցածր ռիսկի հետ։']},
  {key:'reading',day:0,source:'https://www.oecd.org/en/publications/pisa-2018-results-volume-i_5f07c754-en.html',text:['In PISA, reading literacy includes understanding, evaluating, and reflecting on texts.','В PISA читательская грамотность включает понимание, оценку и осмысление текстов.','PISA-ում ընթերցանության գրագիտությունը ներառում է տեքստը հասկանալը, գնահատելը և վերլուծելը։']},
  {key:'meditation',day:0,source:'https://www.nccih.nih.gov/health/meditation-and-mindfulness-effectiveness-and-safety',text:['Some studies suggest mindfulness practices may reduce symptoms of anxiety.','Некоторые исследования показывают, что практики осознанности могут уменьшать симптомы тревоги.','Որոշ ուսումնասիրություններում գիտակցվածության վարժությունները կարող են թեթևացնել տագնապի ախտանիշները։']},
  {key:'money',day:0,source:'https://www.consumerfinance.gov/consumer-tools/saving/',text:['A specific savings goal gives you a target to track.','Конкретная цель накоплений даёт ориентир для отслеживания прогресса.','Խնայողության հստակ նպատակը թույլ է տալիս հետևել առաջընթացին։']}
];
export const quotes:Record<Section,Text[]> = {
  body:[['Make room for movement today.','Найдите сегодня время для движения.','Այսօր ժամանակ հատկացրեք շարժվելուն։'],['A short session still counts.','Даже короткая тренировка важна.','Կարճ մարզումն էլ է հաշվվում։']],
  learn:[['Put one thing you learned into practice.','Примените одну новую вещь на практике.','Կիրառեք ձեր սովորածից գոնե մեկը։'],['Review a page before turning to the next.','Повторите страницу перед тем, как перейти к следующей.','Հաջորդ էջին անցնելուց առաջ կրկնեք նախորդը։']],
  habits:[['You can choose what to do with the next hour.','Вы можете решить, как провести следующий час.','Դուք կարող եք ընտրել, թե ինչպես անցկացնել հաջորդ ժամը։'],['Notice what made yesterday easier.','Заметьте, что помогло вчера.','Նկատեք, թե ինչն օգնեց երեկ։']],
  mind:[['Take a moment to notice how you feel.','Найдите минуту, чтобы заметить, как вы себя чувствуете.','Մի պահ նկատեք, թե ինչպես եք զգում։'],['Write down one thing worth remembering.','Запишите одну вещь, которую стоит запомнить.','Գրեք մի բան, որն արժե հիշել։']],
  money:[['Check where your money went this week.','Посмотрите, на что ушли деньги за неделю.','Տեսեք, թե ուր ծախսվեցին ձեր գումարները այս շաբաթ։'],['Give one savings goal your attention today.','Уделите сегодня внимание одной цели накоплений.','Այսօր ուշադրություն դարձրեք խնայողության մեկ նպատակի։']],
  other:[['Pick one step you can finish today.','Выберите один шаг, который можно сделать сегодня.','Ընտրեք մի քայլ, որը կարող եք ավարտել այսօր։'],['Make time for what you chose.','Выделите время на выбранную задачу.','Ժամանակ հատկացրեք ձեր ընտրած առաջադրանքին։']]
};
export function dailyQuote(lang:Language, section:Section,day:string){
  const lines=quotes[section];
  return translate(lang,lines[Math.floor(Date.parse(day)/86400000)%lines.length]);
}
export function motivation(lang:Language,data:Detail,task:Task,day:string) {
  const key=task.preset==='running'||task.preset==='pushups'?'workout':task.preset??task.section;
  const versions=data.tasks.filter(x=>x.group_id===task.group_id);
  const amount=data.logs.filter(x=>x.day<=day&&versions.some(v=>v.id===x.task_id)).reduce((n,x)=>n+x.value,0);
  const format=(n:number)=>new Intl.NumberFormat(lang,{maximumFractionDigits:1}).format(n);
  if(task.section==='learn'&&task.kind==='time'&&amount)
    return {message:t(lang,'studyLine',{name:label(lang,task.name),n:format(versions.reduce((sum,version)=>
      sum+data.logs.filter(x=>x.task_id===version.id&&x.day<=day).reduce((n,x)=>n+x.value,0)/(version.unit==='hours'?1:60),0))}),source:''};
  const clean=task.section==='habits'&&task.kind==='yes'?habit(data,task,day).current:0;
  const relevant=facts.filter(f=>f.key===key&&f.day<=clean);
  const fact=relevant[relevant.length-1];
  if(!fact) return {message:dailyQuote(lang,task.section,day),source:''};
  const line=translate(lang,fact.text);
  return {message:clean?t(lang,'cleanLine',{n:clean,fact:line}):
    amount?t(lang,'factLine',{n:format(amount),unit:label(lang,task.unit),fact:line}):line,source:fact.source};
}
