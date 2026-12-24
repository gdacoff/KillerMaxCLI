import { useState, useEffect, useRef } from 'react';
import { api, emptySession, sessionView } from './api.js';

export function useDialogs(setNotice, busyRef) {
  const [sessions, setSessions] = useState(() => [emptySession()]);
  const [activeId, setActiveId] = useState(sessions[0].id);
  const [initializing, setInitializing] = useState(true);
  const [retry, setRetry] = useState(0);
  const [historyError, setHistoryError] = useState(false);
  const activeSession = sessions.find(s => s.id === activeId) || sessions[0];
  const mutation = useRef(0);
  const current = useRef({sessions,activeId});
  current.current = {sessions,activeId};

  useEffect(() => {
    const controller = new AbortController();
    api('sessions?workspace=current', undefined, {signal:controller.signal}).then(({ sessions: list }) => {
      if (!list.length) return;
      const saved = localStorage.getItem('killermax_active_session_id');
      const items = list.map(sessionView);
      setSessions(items);
      setActiveId(items.some(item => item.id === saved) ? saved : items[0].id);
    }).catch(error => {
      if (controller.signal.aborted) return;
      setNotice(error.message);
      // Never restore another workspace's legacy browser cache. Poll the authoritative local server on reconnect.
    }).finally(() => { if (!controller.signal.aborted) setInitializing(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (initializing) return;
    try { localStorage.setItem('killermax_active_session_id', activeId); } catch {}
    setHistoryError(false);
    if (!activeSession?.pending) return;
    const controller = new AbortController();
    const id = activeSession.id;
    api('sessions/' + encodeURIComponent(id), undefined, {signal: controller.signal}).then(({session}) => {
      setSessions(list => list.map(s => s.id === id && s.pending ? sessionView(session) : s));
    }).catch(error => {
      if (!controller.signal.aborted) { setHistoryError(true); setNotice(error.message); }
    });
    return () => controller.abort();
  }, [initializing, activeId, activeSession?.pending, retry]);

  // Poll the shared workspace store, not browser-local cached copies. Never
  // replace optimistic messages while this window is submitting a task.
  useEffect(() => {
    if (initializing) return;
    let cancelled=false, timer;
    const controller=new AbortController();
    async function poll() {
      const generation=mutation.current;
      try {
        const {sessions: remote}=await api('sessions?workspace=current',undefined,{signal:controller.signal});
        if(cancelled) return;
        const {sessions:local,activeId:id}=current.current;
        const row=remote.find(x=>x.id===id);
        const prior=local.find(x=>x.id===id);
        let full=null;
        if(row && busyRef.current!==id && (!prior || prior.pending || prior.stamp!==sessionView(row).stamp)) {
          const result=await api('sessions/'+encodeURIComponent(id),undefined,{signal:controller.signal});
          full={...sessionView(result.session),busy:row.busy};
        }
        if(cancelled || generation!==mutation.current) return;
        setSessions(prev=>{
          const byId=new Map(prev.map(x=>[x.id,x]));
          const next=remote.map(item=>{
            const old=byId.get(item.id);
            if(busyRef.current===item.id && old) return old;
            if(full?.id===item.id) return full;
            const view=sessionView(item);
            return old?.stamp===view.stamp && !old.pending ? (old.busy===view.busy?old:{...old,busy:view.busy}) : view;
          });
          for(const old of prev) if((!old.persisted || busyRef.current===old.id) && !next.some(x=>x.id===old.id)) next.unshift(old);
          if(!next.length) next.push(emptySession());
          return prev.length===next.length && next.every((item,i)=>item===prev[i]) ? prev : next;
        });
      } catch(error) { if(!cancelled && error.name!=='AbortError') { /* retry offline */ } }
      finally {if(!cancelled) timer=setTimeout(poll,1200);}
    }
    poll();
    return ()=>{cancelled=true; controller.abort(); clearTimeout(timer);};
  },[initializing]);

  useEffect(()=>{if(!initializing && !sessions.some(s=>s.id===activeId) && sessions.length)setActiveId(sessions[0].id);},[sessions,activeId,initializing]);

  async function newSession() {
    const fresh = emptySession();
    try {
      const {session}=await api('sessions',{id:fresh.id,title:fresh.title});
      mutation.current++;
      setSessions(prev=>[sessionView(session),...prev.filter(s=>s.id!==fresh.id && (s.persisted||s.messages.length))]);
      setActiveId(fresh.id);
    } catch(error) {setNotice(error.message);}
  }

  async function deleteSession(id) {
    const entry=current.current.sessions.find(s=>s.id===id);if(!entry||!entry.persisted)return;
    if (!window.confirm('Удалить диалог и его историю?')) return;
    try {
      await api('sessions/' + encodeURIComponent(id), undefined, {method: 'DELETE'});
      mutation.current++;
      const next = current.current.sessions.filter(s => s.id !== id);
      if (!next.length) next.push(emptySession());
      setSessions(prev => prev.length === 1 && prev[0].id === id ? next : prev.filter(s => s.id !== id));
      setActiveId(curr => curr === id ? next[0].id : curr);
    } catch (error) { setNotice(error.message); }
  }

  async function clearSession() {
    const id=activeSession?.id;if(!id||!activeSession.persisted){setNotice('В этом диалоге ещё нет истории.');return;}
    if (!window.confirm('Очистить историю этого диалога?')) return;
    try {
      const {session}=await api('sessions/' + encodeURIComponent(id) + '/reset', {});
      mutation.current++;
      setSessions(prev => prev.map(s => s.id === id && session ? sessionView(session) : s));
    } catch (error) { setNotice(error.message); }
  }
  return {sessions, setSessions, activeSession, activeId, setActiveId, newSession, deleteSession,
    clearSession, loading:initializing || activeSession?.pending, historyError, retry:() => setRetry(i=>i+1)};
}
