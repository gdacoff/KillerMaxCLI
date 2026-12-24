import React,{useEffect,useRef,useState} from 'react';
import {Settings,Terminal,Plug,RefreshCw,CheckCircle2,AlertCircle,ArrowRight,Copy,Cpu,Layers,Activity,Sparkles,Wallet} from 'lucide-react';
import {api} from '../api.js';
import './SetupPanel.css';
import {ReasoningSlider} from './ReasoningSlider.jsx';

const names={lead:'Lead · Архитектор',coder:'Coder · Разработчик'};
const descriptions={lead:'Анализирует задачу и составляет план',coder:'Выполняет план и меняет код'};
const authLabel={ 'signed-in':'Вы вошли — подтверждено CLI','configured':'Учётные данные сохранены локально','not-signed-in':'Вход не выполнен','unconfigured':'Нет сохранённых учётных данных','unknown':'Статус входа неизвестен','unsupported':'Автоматическая проверка входа недоступна' };
const labelStatus=(d,r)=>{
 if(!r)return {text:'Не проверено',kind:'muted'};
 if(r.available===false)return {text:'CLI не установлен',kind:'warn'};
 if(['not-signed-in','unconfigured'].includes(r.authentication))return {text:'Нужен вход',kind:'warn'};
 if(r.authentication==='signed-in'){
   if(r.catalogCount!=null)return {text:r.catalog==='missing'&&r.model===d.model?'Вход подтверждён · модель не в каталоге':'Вы вошли · '+r.catalogCount+' моделей в каталоге',kind:'good'};
   return {text:'Вы вошли · каталог не получен',kind:'good'};
 }
 if(r.authentication==='configured')return {text:r.catalogCount!=null?'Ключ настроен · '+r.catalogCount+' моделей':'Учётные данные сохранены · доступ не проверен',kind:'good'};
 return {text:r.catalogCount!=null?r.catalogCount+' моделей · вход не подтверждён':'Статус входа не подтверждён',kind:'muted'};
};
const shortError=error=>error?.message||String(error);
const draftFrom=roles=>Object.fromEntries(['lead','coder'].map(name=>{const role=roles.find(r=>r.name===name);return [name,{tool:role?.tool==='antigravity'?'agy':role?.tool||'',model:role?.model||'',reasoningEffort:role?.reasoningEffort||'default'}];}));

const roleNames=['lead','coder'];
const sameRole=(a,b)=>a?.tool===b?.tool&&a?.model===b?.model&&(a?.reasoningEffort||'default')===(b?.reasoningEffort||'default');

export function SetupPanel({ModalShell,close,onSaved,onOpenRoles,onOpenModels,onOpenUsage,onOpenVisual,onOpenStudio,onOpenDiagnostics}){
 const [providers,setProviders]=useState([]),[draft,setDraft]=useState(null),[committed,setCommitted]=useState(null),[revision,setRevision]=useState(null);
 const [report,setReport]=useState(null),[checking,setChecking]=useState(false),[saving,setSaving]=useState(false);
 const [opening,setOpening]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [waitingTool,setWaitingTool]=useState(null),[networkLost,setNetworkLost]=useState(false);
 const [tab,setTab]=useState('connect'),[allStatus,setAllStatus]=useState(null),[checkingAll,setCheckingAll]=useState(false),[manualModels,setManualModels]=useState({});
 const active=useRef(true),generation=useRef(0),latestDraft=useRef(null),retryTimer=useRef(null),savingRef=useRef(false);
 latestDraft.current=draft;
 async function probe(selection=draft){
   if(!selection)return;
   const seq=++generation.current;clearTimeout(retryTimer.current);setChecking(true);setError('');
   try {const result=await api('setup/probe',selection);if(active.current&&seq===generation.current){setReport({...result,selection});setNetworkLost(false);}}
   catch(e){if(active.current&&seq===generation.current){setError(shortError(e));if(e.network){setNetworkLost(true);retryTimer.current=setTimeout(()=>{if(active.current)probe(latestDraft.current||selection);},3500);}}}
   finally{if(active.current&&seq===generation.current)setChecking(false);}
 }
 async function load(){
   setError('');
   try{const data=await api('setup');if(!active.current)return;setProviders(data.providers);const baseline=draftFrom(data.roles);let next=baseline;setCommitted(baseline);try{const saved=JSON.parse(sessionStorage.getItem('km_setup_draft_v2')||'null');if(saved?.revision===data.revision&&['lead','coder'].every(n=>saved.draft?.[n]&&data.providers.some(p=>p.tool===saved.draft[n].tool)&&typeof saved.draft[n].model==='string'))next=saved.draft;}catch{}setDraft(next);setRevision(data.revision);await probe(next);}
   catch(e){if(active.current)setError(shortError(e));}
 }
 useEffect(()=>{active.current=true;load();return()=>{active.current=false;generation.current++;clearTimeout(retryTimer.current);};},[]);
 useEffect(()=>{if(revision&&draft)try{sessionStorage.setItem('km_setup_draft_v2',JSON.stringify({revision,draft}));}catch{}},[revision,draft]);
 function chooseTool(name,tool){
   if(savingRef.current||tool===draft[name].tool)return;
   // Selecting a CLI is explicit: persist the role immediately using its native default (not a guessed or paid model ID).
   const next={...draft,[name]:{tool,model:'default',reasoningEffort:'default'}};
   setDraft(next);setManualModels(prev=>({...prev,[name]:false}));setMessage('');persist(next,[name],true);
 }
 function chooseModel(name,model,apply=false){
   const next={...draft,[name]:{...draft[name],model,reasoningEffort:draft[name].model===model?draft[name].reasoningEffort:'default'}};
   setDraft(next);setMessage('');if(apply&&model&&model!==draft[name].model)persist(next,[name]);
 }
 async function launch(tool,force=false){
   if(opening)return;
   if(force&&!window.confirm('В этом CLI уже есть сохранённый вход. Открыть официальный выбор другого аккаунта или провайдера? MAX не будет выполнять выход из аккаунта.'))return;
   setOpening(tool);setError('');setMessage('');
   try{
     const result=await api('setup/login',{tool,force});
     if(result.alreadyConnected){setMessage('CLI уже сообщает сохранённый вход. Повторно входить не нужно.');await probe(latestDraft.current);return;}
     if(!result.opened)throw new Error('Терминал не был открыт. Выполните команду вручную.');
     setMessage('Отдельный терминал входа открыт. Завершите вход у провайдера; MAX проверит статус автоматически. Окно терминала останется открытым.');setWaitingTool(tool);
   }catch(e){setError(shortError(e));}finally{setOpening('');}
 }
 async function checkAll(){
   setCheckingAll(true);setError('');
   try{const result=await api('setup/all');if(active.current)setAllStatus(result);}
   catch(e){if(active.current)setError(shortError(e));}
   finally{if(active.current)setCheckingAll(false);}
 }
 useEffect(()=>{
   if(!waitingTool)return;
   let cancelled=false,timer,attempts=0;
   async function poll(){
     if(cancelled)return;
     try{
       const result=await api('setup/auth?tool='+encodeURIComponent(waitingTool));
       if(cancelled)return;
       setNetworkLost(false);
       setReport(prev=>prev?{...prev,roles:prev.roles.map(x=>x.tool===waitingTool?{...x,authentication:result.authentication,credentialCount:result.credentialCount,available:result.available}:x)}:prev);
       if(['signed-in','configured'].includes(result.authentication)){
         setWaitingTool(null);setMessage(result.authentication==='signed-in'?'Вход подтверждён самим CLI. Ваш аккаунт остаётся подключённым.':'CLI сообщает сохранённые учётные данные. Теперь выберите нужную модель.');
         await probe(latestDraft.current);return;
       }
       if(result.authentication==='unsupported'){setWaitingTool(null);setMessage('Этот CLI не предоставляет автоматическую проверку входа. Завершите вход в его терминале и проверьте подключение вручную.');return;}
     }catch(e){if(!cancelled&&e.network)setNetworkLost(true);}
     if(!cancelled&&++attempts<75)timer=setTimeout(poll,4000);
     else if(!cancelled){setWaitingTool(null);setMessage('Вход ещё не подтверждён. Терминал не закрывали — закончите вход и проверьте ещё раз.');}
   }
   timer=setTimeout(poll,2000);
   return()=>{cancelled=true;clearTimeout(timer);};
 },[waitingTool]);
 async function copy(command){try{await navigator.clipboard.writeText(command);setMessage('Команда скопирована. Выполните её в терминале.');}catch{setMessage('Выделите команду и скопируйте вручную.');}}
 const isMissing=(name)=>{
   const d=draft?.[name],r=report?.roles?.find(x=>x.name===name&&x.tool===d?.tool);
   if(!d||['default','auto'].includes(d.model)||d.tool==='codex'&&manualModels[name])return false;
   return Boolean(r&&r.catalogCount!=null&&((r.model===d.model&&r.catalog==='missing')||(!r.modelsPreview?.includes(d.model)&&d.model!==r.model)));
 };
 const dirty=roleNames.filter(n=>draft&&committed&&!sameRole(draft[n],committed[n]));
 const invalid=!draft||!committed||dirty.some(name=>!draft[name]?.tool||!draft[name]?.model?.trim()||isMissing(name));
 async function persist(next,names,probeAfter=false){
   if(savingRef.current||!revision||!names.length)return;
   savingRef.current=true;setSaving(true);setError('');setMessage('');
   try{
     const result=await api('roles?cached=1',{revision,...Object.fromEntries(names.map(n=>[n,next[n]]))});
     const baseline=draftFrom(result.roles);
     if(!names.every(n=>sameRole(next[n],baseline[n])))throw new Error('Сервер не подтвердил выбранную роль. Проверьте настройки.');
     // Update the shared main-app snapshot directly; no expensive catalogue refresh is required to acknowledge a save.
     await onSaved?.(result);
     if(!active.current)return;
     const merged=Object.fromEntries(roleNames.map(n=>[n,names.includes(n)||sameRole(next[n],committed[n])?baseline[n]:next[n]]));
     setCommitted(baseline);setRevision(result.revision);setDraft(merged);
     setMessage('Настройки сохранены. CLI и Desktop используют одни роли и модели.');
     if(probeAfter)void probe(merged);
   }catch(e){
     if(active.current){
       if(e.status===409){
         try{
           const fresh=await api('setup'),baseline=draftFrom(fresh.roles);
           if(active.current){setDraft(Object.fromEntries(roleNames.map(n=>[n,sameRole(next[n],committed[n])?baseline[n]:next[n]])));setCommitted(baseline);setRevision(fresh.revision);}
         }catch{}
         setError('Настройки изменились в другом окне MAX. Черновик сохранён. Нажмите «Сохранить подключение», чтобы применить его явно.');
       }else setError(shortError(e));
     }
   }finally{savingRef.current=false;if(active.current)setSaving(false);}
 }
 function save(){if(!invalid&&!checking&&dirty.length)persist(draft,dirty);}
 function closePanel(){if(savingRef.current)return false;if(dirty.length&&!window.confirm("Остались несохранённые изменения. Закрыть настройки и оставить черновик?"))return false;close();return true;}

 const shortcuts=[{label:'Роли и ансамбль',desc:'Промпты ролей, состав команды, параллельный режим',icon:Layers,action:onOpenRoles},{label:'Выбор моделей',desc:'Модели и reasoning для Lead и Coder',icon:Cpu,action:onOpenModels},{label:'Лимиты и баланс',desc:'Квоты подписок, расход и бюджет',icon:Wallet,action:onOpenUsage},{label:'Оформление',desc:'Фон, цвета, звук, загрузочная анимация',icon:Sparkles,action:onOpenVisual},{label:'2D/3D-сцены',desc:'Редактор объектов, анимации и обоев',icon:Sparkles,action:onOpenStudio},{label:'Диагностика',desc:'Проверка связки двух CLI без генерации',icon:Activity,action:onOpenDiagnostics}];
 return <ModalShell isOpen title="Настройки MAX" icon={<Settings size={19}/>} onClose={closePanel} width="900px"
   headerActions={<button type="button" className="pill ghost" onClick={()=>probe()} disabled={!draft||checking||saving}><RefreshCw size={14}/>{checking?'Проверяем…':'Проверить ещё раз'}</button>}
   footer={tab==='connect'?<div className="kms-footer"><span>{invalid?'Выберите существующую модель для изменённой роли.':saving?'Применяем выбор в общей конфигурации…':dirty.length?'Есть несохранённые изменения. Нажмите «Сохранить подключение».':'Выбор сохранён для консоли и Desktop.'}</span><button type="button" className="pill solid" disabled={invalid||!dirty.length||saving||checking||!!opening} onClick={save}><CheckCircle2 size={16}/>{saving?'Сохранение…':'Сохранить подключение'}</button></div>:<button type="button" className="pill solid" disabled={saving} onClick={closePanel}>Готово</button>}>
   <div className="kms-body">
   <div className="kms-tabs" role="tablist" aria-label="Настройки"><button role="tab" aria-selected={tab==='connect'} onClick={()=>setTab('connect')}><Plug size={16}/> Подключение двух CLI</button><button role="tab" aria-selected={tab==='general'} onClick={()=>setTab('general')}><Settings size={16}/> Остальные настройки</button></div>
   {error&&<div className="kms-alert" role="alert"><AlertCircle size={16}/><div>{error}{networkLost&&<div>Сохраняем выбранные роли и модели. MAX повторяет проверку при восстановлении сервера.</div>}<button className="pill ghost" onClick={()=>draft?probe():load()} disabled={checking||saving}>Повторить проверку</button></div></div>}
   {waitingTool&&<div className="kms-wait" role="status"><RefreshCw size={15}/> Ожидаем вход в официальный CLI. Не закрывайте его окно до завершения.</div>}
   {message&&<div className="kms-message" role="status"><CheckCircle2 size={16}/>{message}</div>}
   {tab==='connect'?<>
     <div className="kms-intro"><div><span className="kms-kicker">ПЕРВЫЙ ЗАПУСК · 3 ШАГА</span><h2>Подключите команду</h2><p>Выберите движки, войдите в их аккаунты, затем назначьте доступные модели.</p></div><div className="kms-steps"><span>1 · CLI</span><ArrowRight size={14}/><span>2 · Вход</span><ArrowRight size={14}/><span>3 · Модель</span></div></div>
     <p className="kms-explain">MAX не просит пароли и API-ключи. Окно входа открывает официальный CLI, где вы сами выбираете провайдера. Проверка не отправляет задач моделям.</p>
     {!draft?<p role="status">Загружаем настройки…</p>:<div className="kms-pair">
       {['lead','coder'].map(name=>{
         const d=draft[name],provider=providers.find(p=>p.tool===d.tool);
         const checked=report?.roles?.find(x=>x.name===name&&x.tool===d.tool);
         const models=checked?.modelsPreview||[],st=labelStatus(d,checked);
         const missing=isMissing(name);
         const isListed=models.includes(d.model)||(checked?.model===d.model&&checked?.catalog==='listed');
         const already=['signed-in','configured'].includes(checked?.authentication);
         const defaultChosen=['default','auto'].includes(d.model);
         const manual=manualModels[name]===true||(manualModels[name]===undefined&&d.tool==='codex'&&d.model&&!defaultChosen&&!models.includes(d.model)&&checked?.catalogCount!=null);
         return <section className="kms-role" key={name}>
           <header><span className="kms-role-icon">{name==='lead'?<Sparkles size={20}/>:<Cpu size={20}/>}</span><div><h3>{names[name]}</h3><span>{descriptions[name]}</span></div><span className={'kms-badge '+st.kind}>{st.text}</span></header>
           <div className="kms-checkline" role="status"><span>Активный CLI</span><b className={sameRole(d,committed?.[name])?"good":"warn"}>{providers.find(p=>p.tool===committed?.[name]?.tool)?.name||committed?.[name]?.tool||"Загрузка"}{sameRole(d,committed?.[name])?" · сохранено":" · изменения не применены"}</b></div>
           <label className="kms-field-label" htmlFor={name+'-tool'}>1. Выберите CLI</label>
           <select id={name+'-tool'} aria-label={names[name]+' — CLI'} value={d.tool} onChange={e=>chooseTool(name,e.target.value)} disabled={checking||saving}>
             {providers.map(p=><option key={p.tool} value={p.tool}>{p.name}</option>)}
           </select>
           <div className="kms-checkline"> <span>Установка</span><b className={checked?.available===true?'good':checked?.available===false?'warn':''}>{checking?'Проверяем…':checked?.available===true?'CLI найден':checked?.available===false?'Не установлен':'Нет данных'}{checked?.version?' · '+checked.version:''}</b></div>
           {checked?.available===false&&<div className="kms-alert small">Установите {provider?.name} на компьютер. {provider?.docs&&<a href={provider.docs} target="_blank" rel="noopener noreferrer">Официальная инструкция ↗</a>} После установки перезапустите MAX.</div>}
           <label className="kms-field-label">2. Войдите в аккаунт или подключите провайдера</label>
           <div className="kms-command"><code>{provider?.displayCommand||'Команда недоступна'}</code>{provider&&<button type="button" className="pill ghost" aria-label={'Скопировать команду '+name} onClick={()=>copy(provider.displayCommand)}><Copy size={14}/></button>}</div>
           <div className="kms-checkline"><span>Учётные данные</span><b className={checked?.authentication==='signed-in'||checked?.authentication==='configured'?'good':''}>{checking?'Проверяем…':authLabel[checked?.authentication]||'Не проверено'}</b></div>
           {already&&<div className="kms-signed" role="status"><CheckCircle2 size={15}/><span>{checked.authentication==='signed-in'?'Вы уже вошли. Повторный вход не нужен.':'Учётные данные уже настроены. Повторный вход не обязателен.'}</span></div>}
           <button type="button" className={already?"pill ghost kms-login kms-relogin":"pill kms-login"} disabled={checking||saving||!!opening||checked?.available!==true||!provider?.canOpenTerminal} onClick={()=>launch(d.tool,already)}><Terminal size={15}/>{opening===d.tool?'Открываем…':already?(d.tool==='opencode'?'Добавить другого провайдера OpenCode':'Сменить аккаунт '+(provider?.name||'CLI')):(d.tool==='opencode'?'Подключить провайдера OpenCode':'Войти в '+(provider?.name||'CLI'))}</button>
           {provider&&!provider.canOpenTerminal&&<small>Откройте терминал и выполните показанную команду.</small>}
           {d.tool==='opencode'&&<small>OpenCode: выберите провайдера внутри терминала. Для некоторых бесплатных моделей отдельный API-ключ не нужен. Наличие локальных данных не доказывает авторизацию на сервере.</small>}
           <label className="kms-field-label" htmlFor={name+'-model'}>3. Назначьте модель</label>
           {models.length>0&&!manual?<select id={name+'-model'} aria-label={names[name]+' — модель'} value={d.model} onChange={e=>chooseModel(name,e.target.value,true)} disabled={checking||saving}>
             <option value="">Выберите модель из каталога</option>
             {!models.includes("default")&&<option value="default">Модель CLI по умолчанию</option>}
             {d.model==="auto"&&!models.includes("auto")&&<option value="auto">Автоматический выбор CLI</option>}
             {d.model&&!defaultChosen&&!models.includes(d.model)&&<option value={d.model} disabled>{d.model} {missing?'(не найдена в каталоге)':'(текущая)'}</option>}
             {models.map(m=><option key={m} value={m}>{m}</option>)}
           </select>:<input id={name+'-model'} aria-label={names[name]+' — модель'} value={d.model} onChange={e=>chooseModel(name,e.target.value)} placeholder="ID модели из вашего CLI" disabled={checking||saving}/>}
           <div className="kms-checkline"><span>Каталог CLI</span><b className={missing?'warn':isListed?'good':''}>{checking?'Проверяем…':missing?'Выбранной модели нет':isListed?'Модель найдена · '+(checked?.catalogCount??models.length):defaultChosen?'Нативная модель по умолчанию':checked?.catalogCount?'Доступно моделей: '+checked.catalogCount:'Каталог не получен'}</b></div>
           {!models.length&&!checking&&!defaultChosen&&<button type="button" className="pill ghost" disabled={saving} onClick={()=>chooseModel(name,'default',true)}>{d.tool==='codex'?'Использовать модель Codex по умолчанию':'Использовать модель CLI по умолчанию'}</button>}
           {d.tool==='codex'&&models.length>0&&<button className="pill ghost" type="button" disabled={checking||saving} onClick={()=>setManualModels(prev=>({...prev,[name]:!manual}))}>{manual?'Выбрать из настоящего каталога Codex':'Ввести другой ID модели Codex вручную'}</button>}
           {missing&&<div className="kms-alert small">Текущий ID не найден. Выберите модель из списка или модель по умолчанию. MAX не подставляет платные модели автоматически.</div>}
           {manual&&!defaultChosen&&!isListed&&<small>Ручной ID не подтверждён каталогом. Допуск и стоимость генерации не проверены.</small>}
           {!models.length&&!checking&&<small>CLI не сообщил каталог. Можно использовать известный ID или нативную модель по умолчанию.</small>}
           {d.tool==="codex"&&d.model==="gpt-6.3-astra"&&checked?.account?.type==="chatgpt"&&checked?.version&&(()=>{const v=checked.version.split(".").map(Number);return v[0]===0&&(v[1]<177||v[1]===177&&v[2]<1);})()&&<div className="kms-alert small">Для GPT-6.3 Astra с ChatGPT требуется Codex CLI 0.177.1 или новее. Сейчас установлен {checked.version}. Обновите официальный CLI перед запуском. <a href="https://help.openai.com/en/articles/20001354-choosing-a-model-in-chatgpt" target="_blank" rel="noopener noreferrer">Документация</a></div>}
           <ReasoningSlider id={name+"-reasoning"} tool={d.tool} model={d.model} account={checked?.account} meta={checked?.reasoning?.[d.model]} value={d.reasoningEffort} disabled={checking||saving} onChange={reasoningEffort=>{setDraft(prev=>({...prev,[name]:{...prev[name],reasoningEffort}}));setMessage("");}} onCommit={reasoningEffort=>{const next={...draft,[name]:{...d,reasoningEffort}};setDraft(next);if(!sameRole(next[name],committed?.[name]))persist(next,[name]);}}/>
         </section>;
       })}
     </div>}
     <div className="kms-all"><div className="kms-bottom"><strong>Все семь CLI</strong><button type="button" className="pill ghost" onClick={checkAll} disabled={checkingAll}>{checkingAll?"Проверяем…":"Проверить все CLI"}</button></div>{allStatus&&<div className="kms-all-grid">{allStatus.providers.map(p=><div key={p.tool}><strong>{p.name}</strong><span>{p.available===false?"Не установлен":authLabel[p.authentication]||"Статус неизвестен"}</span></div>)}</div>}<small>Проверка не открывает вход и не завершает существующие сессии.</small></div>
     <div className="kms-bottom"><span>Проверено: {report?.checkedAt?new Date(report.checkedAt).toLocaleTimeString('ru-RU'):'—'}. Генерация и стоимость не проверялись.</span><button type="button" className="pill ghost" onClick={()=>probe()} disabled={checking||saving||!draft}><RefreshCw size={14}/> Проверить подключения</button></div>
   </>:<div className="kms-shortcuts">{shortcuts.map(x=><button type="button" key={x.label} disabled={saving} onClick={()=>{if(closePanel())x.action?.();}}><x.icon size={20}/><div><strong>{x.label}</strong><small>{x.desc}</small></div><ArrowRight size={15}/></button>)}</div>}
   </div>
 </ModalShell>;
}
