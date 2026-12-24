import { ConfigManager } from '../config.js';
import { recentHistory } from '../session/manager.js';
import { randomUUID } from 'node:crypto';
import { stripVTControlCharacters } from 'node:util';
import { TeamPipeline } from '../orchestrator/pipeline.js';
import { EnsembleOrchestrator } from '../orchestrator/ensemble.js';
import { BudgetGuard } from '../orchestrator/budgetGuard.js';
import { claimSessionLock, releaseSessionLock, watchSessionAbort } from '../session/processLock.js';
import {claimWorkspaceLock,releaseWorkspaceLock} from '../session/workspaceLock.js';
import {languagePrompt} from '../orchestrator/language.js';

const modes = new Set(['lead', 'coder', 'team', 'ensemble']);
const clean = value => stripVTControlCharacters(String(value ?? '')).trim();

export async function runTask(server, body, res) {
  const { registry, sessionManager, workspacePath, skillRegistry, pluginManager } = server;
  const config = new ConfigManager(workspacePath);
  const { sessionId, mode = 'team' } = body;
  const content = (body.content ?? body.prompt);
  const send = (status, data) => server.sendJson(res, status, { ok: status === 200, ...data });
  if (!modes.has(mode) || typeof content !== 'string' || !content.trim()) {
    return send(400, { error: 'Укажи текст задачи и поддерживаемый режим.' });
  }
  if (server.workspaceBusy()) return send(409, { error: 'Уже выполняется задача.' });
  const lease=claimWorkspaceLock(workspacePath,'desktop-task');
  if(!lease)return send(409,{error:'Workspace is busy in another MAX task.'});
  try {
  // Recheck legacy per-session locks after acquiring our workspace lease.
  if(sessionManager.listSessions().some(s=>s.isCurrentWorkspace&&s.busy))return send(409,{error:'Workspace is busy in another MAX task.'});
  const session = (sessionId && sessionManager.getSession(sessionId)) ||
    sessionManager.createSession({ config, id: sessionId, customTitle: 'Новый диалог' });
  sessionManager.assertCurrentWorkspace(session);
  const lock = { session, sessionManager };
  if (!claimSessionLock(lock)) return send(409, { error: 'Диалог уже открыт для записи в другом окне.' });
  const controller = new AbortController();
  const { signal } = controller;
  const stopWatching=watchSessionAbort(lock,()=>controller.abort());
  const task = { sessionId: session.id, abortController: controller };
  server.activeTask = task;
  const cancel = () => { if (!res.writableEnded) controller.abort(); };
  res.once('close', cancel);
  const started = Date.now();
  const logs = [];
  const onLog = chunk => {
    if (signal.aborted) return;
    if (logs.length >= 100) logs.shift();
    logs.push(clean(chunk).slice(-2000));
  };
  try {
    config.load();
    const updated = sessionManager.appendMessage(session.id, { role: 'user', author: 'User', content: content.trim() });
    await server.loadExtensions();
    signal.throwIfAborted();
    const prompt=languagePrompt(content,body.lang);
    const options = { prompt, history:recentHistory(updated, workspacePath), config, registry, workspacePath, skillRegistry, pluginManager, signal, onLog };
    const pipeline = new TeamPipeline();
    let reply, author, engine, transfer;
    if (mode === 'ensemble') {
      const ensemble = config.getEnsemble();
      const runner = new EnsembleOrchestrator({ registry });
      const result = await runner.runParallel({ ...options, members: ensemble.members, mode: ensemble.mode,
        budgetGuard: new BudgetGuard(ensemble.budget) });
      reply = result.responses.map(r => '### ' + r.member.role + '\n' + r.output).join('\n\n');
      author = 'Ансамбль';
      engine = ensemble.members.map(m => m.tool).join(' + ');
    } else if (mode === 'team') {
      const result = await pipeline.runTeamTask(options);
      transfer = result.transfer;
      reply = ['### Lead', result.leadOutput, '### Coder', result.coderOutput].join('\n\n');
      author = 'Команда';
      engine = ['lead', 'coder'].map(role => config.getRole(role).tool).join(' → ');
    } else {
      const result = mode === 'lead' ? await pipeline.runLeadTask(options) : await pipeline.runCoderTask(options);
      reply = result.output;
      author = mode === 'lead' ? 'Lead' : 'Coder';
      engine = [config.getRole(mode).tool, result.model || config.getRole(mode).model].join(' · ');
    }
    signal.throwIfAborted();
    if (!clean(reply)) throw new Error('CLI завершился без ответа.');
    const message = {
      id: randomUUID(), role: 'assistant', agent: mode, author, agentLabel: author,
      metadata: transfer ? {transfer} : {}, cliEngine: engine, content: clean(reply), thoughtDuration: ((Date.now() - started) / 1000).toFixed(1) + 's',
    };
    sessionManager.appendMessage(session.id, message);
    return send(200, { sessionId: session.id, title:updated?.title, message, logs });
  } catch (error) {
    const reason = signal.aborted ? 'Задача остановлена.' : clean(error.message).slice(0, 2000);
    sessionManager.appendMessage(session.id, { role: 'assistant', author: 'KillerMax', content: reason,
      metadata: { status: signal.aborted ? 'aborted' : 'error' } });
    return send(signal.aborted ? 409 : 502, { sessionId: session.id, aborted: signal.aborted, error: reason });
  } finally {
    res.off('close', cancel);
    server.activeTask = null;
    stopWatching();
    releaseSessionLock(lock);
  }
  }finally{releaseWorkspaceLock(lease);}
}
