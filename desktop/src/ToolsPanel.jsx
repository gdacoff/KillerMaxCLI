import React, { useEffect, useState } from "react";
import { ShieldCheck, Layers, Zap } from "lucide-react";
import { api } from "./api";

export function ToolsPanel({ModalShell, isBusy, setNotice, setJudgeScore, sessionId}) {
  const [panel,setPanel] = useState(null);
  const [court,setCourt] = useState(null);
  const [checking,setChecking] = useState(false);
  const [extensions,setExtensions] = useState(null);
  const [creating,setCreating] = useState(false);
  const [pending,setPending] = useState(false);
  const [duration,setDuration] = useState(30);
  const [budget,setBudget] = useState("0.50");
  const [goal,setGoal] = useState("");
  const [work,setWork] = useState(null);
  const [workOffline,setWorkOffline]=useState(false);
  const close = () => setPanel(null);

  async function check() {
    setChecking(true);
    try {
      const result = await api("judge",{});
      setCourt(result);
      setJudgeScore(result.score);
    } catch (error) { setCourt(null); setNotice(error.message); }
    finally { setChecking(false); }
  }

  async function loadExtensions() {
    const {skills,plugins} = await api("skills");
    setExtensions([...skills.map(s => ({...s,type:"skill"})), ...plugins.map(p => ({...p,type:"plugin"}))]);
  }

  async function changeExtension(endpoint,payload) {
    setPending(true);
    try {
      await api("skills/" + endpoint, payload);
      setCreating(false);
      await loadExtensions();
    } catch (error) { setNotice(error.message); }
    finally { setPending(false); }
  }

  useEffect(() => {
    const open = ({detail}) => {
      const name = detail?.name || detail;
      if (name === "court") check();
      if (name === "skills") loadExtensions().catch(error => {setExtensions([]); setNotice(error.message);});
      if (name === "deepwork" && detail.goal) setGoal(detail.goal);
      setPanel(name);
    };
    window.addEventListener("km-open-expansion",open);
    return () => window.removeEventListener("km-open-expansion",open);
  },[]);

  useEffect(() => {
    if (panel !== "deepwork") return;
    let cancelled = false, timer;
    async function refresh() {
      try {
        const status = await api("deepwork/status");
        if (cancelled) return;
        setWork(status);setWorkOffline(false);
      } catch (error) { if (!cancelled) setWorkOffline(true); }
      finally{if(!cancelled)timer=setTimeout(refresh,1200);}
    }
    refresh();
    return () => { cancelled=true; clearTimeout(timer); };
  },[panel,pending]);

  async function toggleWork() {
    setPending(true);
    try {
      if (work?.active) {const result=await api("deepwork/stop",{});if(result.stopping)setWork(prev=>({...prev,stopping:true}));}
      else await api("deepwork/start",{durationMinutes:duration, budgetUsd:Number(budget), goal, sessionId,lang:window.__KM_RESPONSE_LANG__||"ru"});
    } catch (error) { setNotice(error.message); }
    finally { setPending(false); }
  }

  if (panel === "court") return (
    <ModalShell isOpen onClose={close} title="Проверка изменений" icon={<ShieldCheck size={18}/>}
      footer={<button disabled={checking} className="pill solid" onClick={check}>Проверить ещё раз</button>}>
      <p className="km-context-help">Локальная проверка добавленных строк: конфликты слияния, отладочный код и пробелы. Она не доказывает, что программа работает правильно.</p>
      <p role="status">{checking ? "Проверяю добавленные строки…" : court?.summary || "Проверка не завершена"}</p>
      {court?.checks?.map(c => <div key={c.id} className="km-tool-row">
        <strong style={{color:c.passed?"var(--s-done)":"#ff7186"}}>{c.name}</strong>
        <span>{c.details}</span>
      </div>)}
    </ModalShell>
  );
  if (panel === "deepwork") return (
    <ModalShell isOpen onClose={close} title="DeepWork" icon={<Zap size={18}/>}
      footer={<button className="pill solid" onClick={toggleWork} disabled={pending || workOffline || !work || work.stopping || (!work.active && (isBusy || !goal.trim()))}>
        {work?.stopping?"Останавливается…":work?.active ? "Остановить цикл" : "Запустить DeepWork"}</button>}>
      <p className="km-context-help">Lead и Coder будут выполнять задачу итерациями. Запуск может расходовать токены и изменять файлы проекта. Укажи предел времени и бюджета.</p>
      {workOffline&&<p role="status">Связь с MAX прервана. Статус перепроверяется автоматически.</p>}
      <div className="km-tool-form">
        {work?.active ? <strong>Итерация {work.currentIteration} · осталось {Math.ceil(work.remainingSeconds/60)} мин</strong> :
          <>
            <label>Задача<textarea value={goal} onChange={e=>setGoal(e.target.value)} rows={4} placeholder="Что нужно сделать и как проверить результат?" /></label>
            <label>Время в минутах<select value={duration} onChange={e=>setDuration(Number(e.target.value))}>{[15,30,60,120].map(n=><option key={n}>{n}</option>)}</select></label>
            <label>Бюджет в долларах<select value={budget} onChange={e=>setBudget(e.target.value)}>{["0.25","0.50","1.00","2.00"].map(n=><option key={n}>{n}</option>)}</select></label>
          </>}
        <span>Если CLI не передаёт стоимость, расходы рассчитываются приблизительно.</span>
        {work?.output && <pre>{work.output}</pre>}
        {work?.logs?.length > 0 && <pre role="status">{work.logs.slice(-4).join("\n").slice(-1300)}</pre>}
      </div>
    </ModalShell>
  );
  if (panel === "skills") return (
    <ModalShell isOpen onClose={close} title="Скилы и плагины" icon={<Layers size={18}/>}
      footer={<button className="pill ghost" onClick={()=>setCreating(v=>!v)}>{creating ? "Отмена" : "Новый скил проекта"}</button>}>
      <p className="km-context-help">Скил — инструкция для агента. Плагин расширяет доступные инструменты; включай только понятные и доверенные расширения.</p>
      {creating ? <form className="km-tool-form" onSubmit={e=>{
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.currentTarget));
        changeExtension("create",data);
      }}>
        <label>Название<input name="name" required maxLength={60} pattern="[a-z0-9_\-]+" placeholder="code-review" /></label>
        <label>Ключевые слова через запятую<input name="triggers" required placeholder="ревью, проверка" /></label>
        <label>Инструкции<textarea name="instructions" required rows={6} /></label>
        <button className="pill solid" disabled={pending}>Сохранить</button>
      </form> : !extensions ? "Загрузка…" : !extensions.length ? "Пока нет скилов или плагинов." :
        extensions.map(item=><div key={item.type+":"+item.id} className="km-tool-row">
          <div><strong>{item.name}</strong><p>{item.description || (item.type==="plugin"?"Плагин":"Скил")}</p></div>
          <button className="pill ghost" aria-pressed={item.enabled} disabled={pending || item.trustRequired} title={item.trustRequired ? 'Project plugin is not trusted. See README.' : undefined}
            onClick={()=>changeExtension("toggle",{id:item.id,type:item.type,enabled:!item.enabled})}>
            {item.trustRequired ? 'Trust required' : item.enabled?"Выключить":"Включить"}
          </button>
        </div>)}
    </ModalShell>
  );
  return null;
}

