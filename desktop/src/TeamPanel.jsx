import React,{useState} from 'react';
import {ArrowRight,Check,FlaskConical,Terminal,Play,LoaderCircle} from 'lucide-react';
import {api} from './api';

export function TeamPanel({ModalShell,close,settings,setSettings}){
  const [results,setResults]=useState(null);
  const [connections,setConnections]=useState(null);
  const [checkingConnections,setCheckingConnections]=useState(false);
  const [connectionError,setConnectionError]=useState('');
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  async function run(){
    setPending(true);setError('');setResults(null);
    try {
      const current=await api('team');setSettings(current);
      setResults(await api('team/check',{}));
    }catch(error){setError(error.message);}
    finally{setPending(false);}
  }
  async function runConnectivity(){
    setCheckingConnections(true); setConnectionError('');setConnections(null);
    try {setConnections(await api('team/connectivity',{}));}
    catch(error){setConnectionError(error.message);}
    finally{setCheckingConnections(false);}
  }
  async function setMode(compact){
    setPending(true);setError('');
    try{setSettings(await api('team',{compact}));}
    catch(error){setError(error.message);}
    finally{setPending(false);}
  }
  const hasStandalone=results?.rows?.every(row=>Number.isFinite(row.independent));
  return <ModalShell isOpen title="Связка двух CLI" icon={<FlaskConical size={20}/>} onClose={close} width="790px"
    footer={<div className="kt-actions">
      <button className="pill ghost" onClick={runConnectivity} disabled={checkingConnections||pending}>{checkingConnections?<LoaderCircle size={16}/>:<Terminal size={15}/>}Проверить реальные подключения</button>
      <button className="pill solid" onClick={run} disabled={pending||checkingConnections}>{pending?<LoaderCircle size={16}/>:<Play size={15}/>}Проверить без токенов</button>
    </div>}>
    <p className="km-context-help">Lead составляет план, затем Coder реализует его. «Проверить без токенов» проверяет передачу задачи на локальных имитациях. «Проверить реальные подключения» запрашивает состояние входа и каталог моделей в установленных CLI, без генерации ответа.</p>
    <div className="kt-pair">{settings?.roles?.map((r,i)=><React.Fragment key={r.name}>
      {i>0&&<ArrowRight size={18}/>}
      <div>
        <strong><Terminal size={16}/> {i===0?'Lead':'Coder'} · {r.tool}</strong>
        <small>{r.model}</small>
        <span className={r.available?'kt-ok':''}>{r.available?'CLI найден':r.available===false?'CLI не найден':'Наличие не проверено'}</span>
      </div>
    </React.Fragment>)}</div>
    {!settings && <p className="kt-note">Загружаю текущие настройки…</p>}
    <div className="kt-setting"><label><input disabled={pending||!settings} type="checkbox" checked={!!settings?.compact}
      onChange={e=>setMode(e.target.checked)}/>Компактный режим команды</label>
      <p>Короткие инструкции для агентов. Повторяющиеся строки явно ограждённых логов сворачиваются с количеством. Задача, код и уникальные строки остаются.</p>
    </div>
    {error && <p role="alert">{error}</p>}
    {connectionError && <p role="alert">{connectionError}</p>}
    {checkingConnections && <p role="status">Проверяю установленные CLI, вход и каталог моделей…</p>}
    {connections && <section className="kt-connect" aria-label="Результаты проверки реальных подключений">
      <h3>Реальные подключения</h3>
      <p className="km-context-help">Эта проверка не посылает задачу модели. Доступность генерации и платные запросы остаются непроверенными.</p>
      {(connections.roles||[]).map(r=>{
        const auth={'signed-in':'Вход подтверждён','not-signed-in':'Вход не выполнен','configured':'Учётные данные настроены','unconfigured':'Учётные данные не настроены','unknown':'Не удалось проверить','unsupported':'CLI не поддерживает проверку'}[r.authentication]||'Не удалось проверить';
        const catalog={listed:'Выбранная модель найдена',missing:'Выбранной модели нет в каталоге',unknown:'Не удалось получить каталог',unsupported:'Каталог не поддерживается'}[r.catalog]||'Не удалось получить каталог';
        return <div key={r.name} className="kt-connect-role">
          <strong>{r.name==='lead'?'Lead — архитектор':r.name==='coder'?'Coder — разработчик':r.name}: {r.tool}</strong>
          <div className="kt-connect-line"><span>Установка</span><b>{r.available===true?'CLI найден':r.available===false?'CLI не найден':'Наличие не проверено'}</b></div>
          <div className="kt-connect-line"><span>Авторизация</span><b className={r.authentication==='signed-in'?'kt-ok':''}>{auth}</b></div>
          <div className="kt-connect-line"><span>Модель: {r.model}</span><b className={r.catalog==='listed'?'kt-ok':r.catalog==='missing'?'kt-warn':''}>{catalog}</b></div>
          {r.catalog==='missing'&&<small>Открой «Выбрать модели» в настройках и выбери одну из доступных в каталоге CLI.</small>}
          {r.version&&<small>Версия: {r.version}</small>}
          {Array.isArray(r.notes)&&r.notes.map((note,i)=><small key={i}>{note}</small>)}
        </div>;
      })}
    </section>}
    {results ? <div className="kt-result">
      <strong className="kt-ok"><Check size={17}/>Передача плана и проверка файла прошли</strong>
      <p>Два тестовых процесса проверили форматы Antigravity и OpenCode, обмен меткой и сумму {results.verification.sum} в sum.json. Запросы к моделям не выполнялись.</p>
      <h3>Входные токены по примерам</h3>
      <table><thead><tr><th>Задача</th><th>Два текста*</th>{hasStandalone&&<th>Раздельно</th>}<th>Полная связка</th><th>Компактно</th>{hasStandalone&&<th>Экономия</th>}</tr></thead>
      <tbody>{results.rows.map(row=><tr key={row.label}><td>{row.label}</td><td>{row.bare}</td>{hasStandalone&&<td>{row.independent}</td>}<td>{row.full}</td><td>{row.compact}</td>{hasStandalone&&<td>{row.compact>0?(row.independent/row.compact).toFixed(2)+'×':'—'}</td>}</tr>)}</tbody></table>
      <p>* Два текста задачи без инструкций. Раздельно — два реальных промпта самостоятельных ролей KillerMax, если доступно; связка передаёт план. Подсчёт по {results.encoding} не учитывает ответы, внутренние инструкции CLI и вызовы инструментов. Это лабораторный замер, а не гарантированная экономия в реальной работе.</p>
    </div> : <p className="kt-note">Проверка запускает два локальных тестовых процесса во временной папке. Ваши файлы и ключи API не нужны.</p>}
  </ModalShell>;
}
