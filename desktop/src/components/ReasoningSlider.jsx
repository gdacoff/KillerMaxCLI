import React from 'react';
import './ReasoningSlider.css';
const labels={default:'Авто',none:'Нет',minimal:'Мин.',low:'Низкий',medium:'Средний',high:'Высокий',xhigh:'Очень высокий',max:'Макс.',ultra:'Ультра',persistent:'Длительный'};
const short={default:'Авто',none:'Нет',minimal:'Min',low:'Low',medium:'Med',high:'High',xhigh:'XHigh',max:'Max',ultra:'Ultra',persistent:'Long'};
const planNames={plus:'Plus',free:'Free',go:'Go',pro:'Pro',prolite:'Pro Lite',promax:'Pro Max',business:'Business',team:'Business / Team',self_serve_business_prolite:'Business Premium',enterprise:'Enterprise',ent26:'Enterprise',edu:'Edu',education:'Edu'};
export function CodexPlanBadge({account}){
 if(!account||account.type==='unknown'||account.plan==='unknown')return <small className="km-plan-note">Тариф Codex не подтверждён</small>;
 if(account.type==='signed-out')return <small className="km-plan-note">Вход не подтверждён</small>;
 if(account.type==='apiKey')return <small className="km-plan-note">API-ключ · отдельная оплата API</small>;
 return <small className="km-plan-note">Подписка ChatGPT: <b>{planNames[account.plan]||account.plan}</b></small>;
}
export function ReasoningSlider({id,tool,model,meta,account,value,onChange,onCommit,disabled=false}){
 const val=value||'default',options=['default',...(meta?.levels||[])];
 const native=tool==='codex'||tool==='Codex';
 const missing=val!=='default'&&!options.includes(val);
 const idx=Math.max(0,options.indexOf(val));
 return <div className="km-reasoning">
  {native&&<CodexPlanBadge account={meta?.account||account}/>}
  <div className="km-reasoning-heading"><label htmlFor={id}>Уровень размышления</label><strong>{labels[val]||val}{missing?(meta?.blocked?.[val]==='plan'?' (не входит в тариф)':' (доступ не подтверждён)'):''}</strong></div>
  {native&&model&&options.length>1?<><input className="km-reasoning-range" type="range" id={id} min={0} max={options.length-1} step={1} value={idx} disabled={disabled} aria-label={id.startsWith('lead')?'Уровень размышления архитектора':'Уровень размышления разработчика'} aria-valuetext={labels[val]||val} onChange={e=>onChange(options[Number(e.target.value)])} onPointerUp={e=>onCommit?.(options[Number(e.currentTarget.value)])} onKeyUp={e=>{if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End","PageUp","PageDown"].includes(e.key))onCommit?.(options[Number(e.currentTarget.value)]);}}/>
   <div className="km-reasoning-ticks" style={{gridTemplateColumns:'repeat('+options.length+',minmax(0,1fr))'}}>{options.map(x=><button type="button" className={x===val?'active':''} key={x} disabled={disabled} onClick={()=>{onChange(x);onCommit?.(x);}} title={labels[x]}>{short[x]||x}</button>)}</div>
   <small>{val==='default'?'Авто: настройка Codex'+(meta.default?' (в каталоге: '+labels[meta.default]+')':'')+'.':'Передаётся непосредственно в Codex. Высокие уровни могут увеличить время и расход лимитов.'}</small></>:<small>{!native?'Для этого CLI отдельный уровень не подтверждён. Используется настройка самого CLI или вариант модели.':!model?'Сначала выберите модель.':['auto','default'].includes(model)?'Авто использует настройки Codex. Выберите конкретную модель для ручного уровня.':'CLI не сообщил поддерживаемые уровни этой модели.'}</small>}
  {meta?.blocked?.ultra&&<small className="km-plan-restricted">{meta.blocked.ultra==="plan"?"Ultra недоступен на текущей подписке.":"Ultra скрыт: доступ аккаунта или рабочего пространства не подтверждён."}</small>}
  {native&&meta&&<small>Тариф учтён. Серверный доступ и остаток лимитов отдельно не проверены.</small>}
  {missing&&<button type="button" className="pill ghost" disabled={disabled} onClick={()=>{onChange('default');onCommit?.('default');}}>Сбросить на Авто</button>}
 </div>;
}
