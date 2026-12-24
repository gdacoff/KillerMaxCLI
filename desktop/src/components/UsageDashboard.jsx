import React,{useEffect,useState} from 'react';
import {Activity,Clock,Wallet,Database,ShieldCheck} from 'lucide-react';
import './UsageDashboard.css';

const num=(n,d=2)=>Number.isFinite(n)?n.toLocaleString('ru-RU',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const count=n=>Number.isFinite(n)?n.toLocaleString('ru-RU',{maximumFractionDigits:0}):'—';
const cash=(value,currency='USD')=>value==null?'Нет данных':num(Number(value),Math.abs(Number(value))>0&&Math.abs(Number(value))<0.01?4:2)+' '+currency;
const statusText={ 'not-configured':'Ключ не настроен','unauthorized':'Ключ не прошёл авторизацию (401)','forbidden':'Нет доступа к показателю (403)','rate-limited':'Источник временно ограничил запросы (429)','unavailable':'Источник не ответил или не сообщил данные','not-reported':'Остаток не предоставляется этим источником' };
const status=s=>statusText[s]||'Нет данных';
function resetText(value,now){
  const time=Date.parse(value);
  if(!Number.isFinite(time))return null;
  const left=Math.max(0,Math.ceil((time-now)/60000));
  const parts=[Math.floor(left/1440)?Math.floor(left/1440)+' дн.':'',Math.floor(left%1440/60)?Math.floor(left%1440/60)+' ч.':'',(left%60)+' мин.'].filter(Boolean).join(' ');
  return {countdown:left?'Через '+parts:'Время обновления наступило',date:new Date(time).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})};
}
function Quota({label,value,reset,now}){
  const valid=Number.isFinite(value)&&value>=0&&value<=100;
  const time=resetText(reset,now);
  return <div className="kmq-quota">
    <div className="kmq-quota-top"><span>{label}</span><strong className={valid?(value<=20?'kmq-critical':value<=50?'kmq-warn':'kmq-good'):''}>{valid?num(value)+'%':'—'}</strong></div>
    <div className="kmq-quota-track" role="progressbar" aria-label={label+' — остаток'} aria-valuemin={0} aria-valuemax={100} {...(valid?{'aria-valuenow':value}:{'aria-valuetext':'Нет данных'})}>
      {valid&&<div style={{width:value+'%',background:value<=20?'#ff5369':value<=50?'#f0b857':'#55d59c'}}/>}
    </div>
    <div className="kmq-quota-meta"><span>{valid?'Осталось '+num(value)+'%':'Нет данных'}</span><span>{valid?'Израсходовано '+num(100-value)+'%':'Источник не сообщил лимит'}</span></div>
    <div className="kmq-reset"><Clock size={12}/><span>{time?<><b>{time.countdown}</b><small>{time.date} · местное время</small></>:valid&&value===100?'Лимит полный; время сброса не сообщается':'Время сброса не сообщается'}</span></div>
  </div>;
}
function Metric({label,value}){return <div className="kmq-metric"><span>{label}</span><strong>{value}</strong></div>}
function Spend({label,stats}){
  return <div className="kmq-spend"><h4>{label}</h4>{!stats?<p>Нет данных</p>:<>
    <Metric label="Запросы" value={count(stats.prompts)}/><Metric label="Шаги" value={count(stats.steps)}/>
    <Metric label="Входные токены" value={count(stats.input)}/><Metric label="Выходные токены" value={count(stats.output)}/>
    <Metric label="Чтение кэша" value={count(stats.cacheRead)}/><Metric label="Расход по отчёту" value={cash(stats.cost)}/>
  </>}</div>;
}
export function UsageDashboard({data={},loading,error,showEmail,onToggleEmail,maskEmail}){
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer)},[]);
  const g=data.antigravity?.gemini||{},c=data.antigravity?.claudeGpt||{};
  const ds=data.apiBalances?.deepseek||data.deepseek||{},or=data.apiBalances?.openrouter||{},account=or.account||{};
  const balances=ds.balances?.length?ds.balances:ds.balance!=null?[{balance:ds.balance,currency:ds.currency}]:[];
  const stamp=Number.isFinite(data.fetchedAt)&&data.fetchedAt>0?new Date(data.fetchedAt).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'medium'}):null;
  return <div className="kmq-dashboard" aria-busy={loading}>
    <div className="kmq-overview">
      <div><span className="kmq-kicker">API / CLI · только чтение</span><h3>Остатки и расходы</h3><span>{loading?'Получаем данные…':stamp?'Обновлено: '+stamp:'Данные ещё не получены'}</span>{error&&<p role="alert" className="kmq-critical">Не удалось обновить. Показаны последние доступные данные.</p>}</div>
      <div className="kmq-quick"><div><span>DeepSeek · баланс</span><strong className={ds.balance==null?"kmq-muted":Number(ds.balance)<=0?"kmq-critical":"kmq-good"}>{ds.balance==null?"Нет данных":cash(ds.balance,ds.currency)}</strong></div><div><span>OpenRouter · баланс</span><strong className={account.balance==null?"kmq-muted":"kmq-good"}>{account.balance==null?(account.status==="forbidden"?"Нет доступа (403)":"Нет данных"):cash(account.balance)}</strong></div></div>
      {data.accountEmail&&<button type="button" className="pill ghost kmq-email" onClick={onToggleEmail} title="Показать или скрыть email">{showEmail?data.accountEmail:maskEmail(data.accountEmail)}</button>}
    </div>
    <header className="kmq-section-heading"><Activity size={18}/><div><h3>Лимиты подписки Antigravity</h3><p>Остаток лимита, а не процент расхода. Квоты действуют на группы моделей; число оставшихся запросов API не сообщает.</p></div></header>
    <div className="kmq-grid">
      <section className="kmq-card"><h4>Gemini <span className="kmq-label">Antigravity</span></h4>
        <Quota label="Gemini · 5 часов" value={g.fiveHour} reset={g.fiveHourReset} now={now}/>
        <Quota label="Gemini · неделя" value={g.weekly} reset={g.weeklyReset} now={now}/></section>
      <section className="kmq-card"><h4>Claude / GPT <span className="kmq-label">Antigravity</span></h4>
        <Quota label="Claude / GPT · 5 часов" value={c.fiveHour} reset={c.fiveHourReset} now={now}/>
        <Quota label="Claude / GPT · неделя" value={c.weekly} reset={c.weeklyReset} now={now}/></section>
    </div>
    <header className="kmq-section-heading"><Wallet size={18}/><div><h3>Баланс API и лимиты ключей</h3><p>Деньги на аккаунте и ограничение отдельного ключа — разные значения. Ключи не отображаются и не отправляются моделям.</p></div></header>
    <div className="kmq-grid">
      <section className="kmq-card"><h4>DeepSeek API <span className="kmq-label">Аккаунт</span></h4>
        {balances.length?balances.map((b,i)=><div key={b.currency+i} className="kmq-balance"><span>Доступный баланс</span><strong className={Number(b.balance)<=0?'kmq-critical':'kmq-good'}>{cash(b.balance,b.currency)}</strong><Metric label="Бонусный остаток" value={cash(b.granted,b.currency)}/><Metric label="Остаток пополнений" value={cash(b.toppedUp,b.currency)}/></div>):<p className="kmq-muted">{status(ds.status)}</p>}
        {ds.isAvailable===false&&<p className="kmq-critical">Провайдер сообщает: недостаточно средств для API.</p>}
        {ds.isAvailable===true&&<p className="kmq-good">API доступен по балансу.</p>}
        <small className="kmq-muted">{data.deepseekSources?.length?'Источник: '+data.deepseekSources.join(', '):'Источник: DeepSeek /user/balance'}</small>
      </section>
      <section className="kmq-card"><h4>OpenRouter <span className="kmq-label">Кредиты</span></h4>
        <div className="kmq-balance"><span>Баланс аккаунта</span><strong className={account.balance==null?'kmq-muted':'kmq-good'}>{cash(account.balance)}</strong>{account.status!=='ok'&&<small>{status(account.status)}</small>}</div>
        {or.keys?.map((key,i)=><div className="kmq-key" key={key.source+i}><h5>Лимит ключа <span>{key.source}</span></h5>
          {key.status==='ok'?<><Metric label="Остаток" value={key.limitSet===false?'Без ограничения ключа':cash(key.remaining)}/><Metric label="Лимит" value={key.limitSet===false?'Не задан':cash(key.limit)}/><Metric label="Расход ключа" value={cash(key.usage)}/>{key.reset&&<Metric label="Период сброса" value={key.reset}/>}</>:<p className="kmq-warn">{status(key.status)}</p>}</div>)}
        {(!or.keys||!or.keys.length)&&<p className="kmq-muted">Ключ для OpenRouter не обнаружен.</p>}
        {account.status==='forbidden'&&<small className="kmq-muted">Для баланса аккаунта OpenRouter требует management key. Обычный API-ключ может показать только собственный лимит.</small>}
      </section>
      {data.apiBalances?.other?.map(item=><section className="kmq-card" key={item.source}><h4>{item.provider}</h4><p>{status(item.status)}</p><small>{item.source}</small></section>)}
    </div>
    <header className="kmq-section-heading"><Database size={18}/><div><h3>OpenCode — статистика использования</h3><p>Фактические счётчики за период; это не оставшиеся лимиты и не баланс API.</p></div></header>
    <section className="kmq-card kmq-grid kmq-stats"><Spend label="Сегодня" stats={data.opencode?.daily}/><Spend label="Последние 7 дней" stats={data.opencode?.weekly}/></section>
    {data.opencodeAuth?.length>0&&<p className="kmq-muted">Провайдеры OpenCode: {data.opencodeAuth.map(x=>x.provider).join(', ')}</p>}
    {data.adapters?.length>0&&<section className="kmq-card kmq-adapters"><h4><ShieldCheck size={16}/> Движки CLI на компьютере</h4><p>Наличие программы не означает авторизацию или доступ к квоте. Если источник не сообщает лимит, мы его не придумываем.</p><div>{data.adapters.map(ad=><span className="kmq-label" key={ad.tool}>{ad.tool.toUpperCase()}: {ad.installed?'установлен':'не установлен'}</span>)}</div></section>}
  </div>;
}
