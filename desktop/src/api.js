let online=true;
export const apiOnline=()=>online;
function connection(value){
  if(online===value)return;online=value;
  if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('km-api-connection',{detail:{online}}));
}
export async function api(endpoint, body, options = {}) {
  let response;
  try {response = await fetch('/api/' + endpoint, {
    ...(body === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
    ...options,
  });}catch(error){
    if(error.name==='AbortError')throw error;
    connection(false);throw Object.assign(new Error('Локальный сервер MAX недоступен. Повторите проверку — вход и настройки не сбрасываются.'),{network:true,cause:error});
  }
  connection(true);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) {
    throw Object.assign(new Error(result?.error || result?.errors?.join(', ') || 'Нет ответа от сервера KillerMax (' + response.status + ')'),{status:response.status});
  }
  return result;
}

export const emptySession = () => ({
  id: 'session-' + crypto.randomUUID(), title: 'Новый диалог', updatedAt: 'Только что', messages: [],
});

export function sessionView(session) {
  return {
    id:session.id, title:session.title || 'Диалог',
    updatedAt: new Date(session.updatedAt).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'}),
    messages:session.messages?.map((message, index) => ({
      ...message.metadata, ...message,
      id:message.id || session.id + '-' + index,
      role:message.role === 'user' || message.author === 'User' ? 'user' : 'assistant',
      agent:message.agent || (message.author === 'Coder' || message.role === 'coder' ? 'coder' : 'lead'),
      agentLabel:message.agentLabel || message.author,
    })) ?? [],
    stamp: session.updatedAt + ':' + (session.messageCount ?? session.messages?.length ?? 0),
    persisted:true, busy:Boolean(session.busy),
    pending: !session.messages,
  };
}
