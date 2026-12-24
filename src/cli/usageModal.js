import { dockWriter } from './terminalLayout.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { query } from '../process.js';
import { paint, ACCENT, BOLD, DIM, RESET } from './ui.js';

export function renderProgressBar(percentage, width = 46) {
  if (!Number.isFinite(percentage)) return 'нет данных';
  const p = Math.max(0, Math.min(100, Number(percentage) || 0));
  const filled = Math.round((p / 100) * width);
  const empty = Math.max(0, width - filled);

  let color = '\x1b[32m'; // green
  if (p <= 25) color = '\x1b[31m'; // red
  else if (p <= 50) color = '\x1b[33m'; // yellow
  else if (p <= 75) color = '\x1b[36m'; // cyan

  const bar = `${color}${'█'.repeat(filled)}\x1b[90m${'░'.repeat(empty)}\x1b[0m`;
  return `[${bar}] ${color}${p.toFixed(2)}%\x1b[0m`;
}

export function detectUserEmail() {
  try {
    const logDir = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'log');
    if (fs.existsSync(logDir)) {
      const files = fs.readdirSync(logDir).sort().reverse();
      for (const file of files.slice(0, 5)) {
        const content = fs.readFileSync(path.join(logDir, file), 'utf8');
        const match = content.match(/email=([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
        if (match) return match[1];
      }
    }
  } catch {}
  return '';
}

import {fetchApiBalances,fetchOpenCodeStats,fetchOpenCodeAuthIntegrations,detectDeepSeekKeySources} from './providerUsage.js';
export {getDeepSeekKey,detectDeepSeekKeySources,fetchLiveDeepSeekBalance,fetchOpenCodeStats,fetchOpenCodeAuthIntegrations} from './providerUsage.js';
const noBalance={balance:null,cents:null,currency:null,isAvailable:null,status:'not-configured',balances:[]};

export function formatCountdown(isoString,now=Date.now()) {
  const target=Date.parse(isoString);
  if(!Number.isFinite(target))return '';
  const mins=Math.max(0,Math.ceil((target-now)/60000));
  const days=Math.floor(mins/1440),hours=Math.floor((mins%1440)/60),minutes=mins%60;
  return days+'d '+hours+'h '+minutes+'m';
}
export function parseAntigravityUsage(rawText) {
  const result = {
    gemini: { weekly: null, weeklyReset: '', fiveHour: null, fiveHourReset: '' },
    claudeGpt: { weekly: null, weeklyReset: '', fiveHour: null, fiveHourReset: '' },
  };

  if (!rawText || typeof rawText !== 'string') return result;

  // 1. Try parsing structured JSON (--output-format json)
  try {
    const data = JSON.parse(rawText);
    const groups = data?.command?.data?.groups || data?.groups || [];
    if (Array.isArray(groups) && groups.length > 0) {
      for (const group of groups) {
        const gName = (group.name || '').toLowerCase();
        const buckets = group.buckets || [];
        for (const b of buckets) {
          const bId = (b.id || '').toLowerCase();
          const bWindow = (b.window || '').toLowerCase();
          const bName = (b.name || '').toLowerCase();
          const fraction = typeof b.remaining_fraction === 'number'
            ? b.remaining_fraction
            : typeof b.remainingFraction === 'number'
              ? b.remainingFraction
              : null;
          const pct = Number.isFinite(fraction) && fraction >= 0 && fraction <= 1 ? Number((fraction * 100).toFixed(2)) : null;
          const reset = b.reset_time || b.resetTime || '';

          if (gName.includes('gemini')) {
            if (bId.includes('weekly') || bWindow === 'weekly' || bName.includes('weekly')) {
              if (pct !== null) result.gemini.weekly = pct;
              if (reset) result.gemini.weeklyReset = reset;
            } else if (bId.includes('5h') || bWindow.includes('5') || bName.includes('5') || bName.includes('five')) {
              if (pct !== null) result.gemini.fiveHour = pct;
              if (reset) result.gemini.fiveHourReset = reset;
            }
          } else if (gName.includes('claude') || gName.includes('gpt') || gName.includes('3p')) {
            if (bId.includes('weekly') || bWindow === 'weekly' || bName.includes('weekly')) {
              if (pct !== null) result.claudeGpt.weekly = pct;
              if (reset) result.claudeGpt.weeklyReset = reset;
            } else if (bId.includes('5h') || bWindow.includes('5') || bName.includes('5') || bName.includes('five')) {
              if (pct !== null) result.claudeGpt.fiveHour = pct;
              if (reset) result.claudeGpt.fiveHourReset = reset;
            }
          }
        }
      }
      return result;
    }
  } catch {}

  // 2. Fallback to tab-separated plain text
  const lines = rawText.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const parts = line.split('\t').map((p) => p.trim());
    if (parts.length < 3) continue;

    const group = parts[0].toLowerCase();
    const type = parts[1].toLowerCase();
    const percentMatch = parts[2].match(/(\d+(?:\.\d+)?)/);
    const percent = percentMatch ? parseFloat(percentMatch[1]) : null;
    if(percent===null||percent<0||percent>100)continue;
    const resetTime = parts[3] || '';

    if (group.includes('gemini')) {
      if (type.includes('weekly')) {
        result.gemini.weekly = percent;
        result.gemini.weeklyReset = resetTime;
      } else if (type.includes('five') || type.includes('5')) {
        result.gemini.fiveHour = percent;
        result.gemini.fiveHourReset = resetTime;
      }
    } else if (group.includes('claude') || group.includes('gpt')) {
      if (type.includes('weekly')) {
        result.claudeGpt.weekly = percent;
        result.claudeGpt.weeklyReset = resetTime;
      } else if (type.includes('five') || type.includes('5')) {
        result.claudeGpt.fiveHour = percent;
        result.claudeGpt.fiveHourReset = resetTime;
      }
    }
  }

  return result;
}

export async function fetchLiveAntigravityQuota() {
  return parseAntigravityUsage(await query('agy', ['usage', '--json']));
}

export class UsageModal {
  constructor({ registry = null, config = null } = {}) {
    this.registry = registry;
    this.config = config;
    this.isOpen = false;
    this.scrollOffset = 0;
    this.maxScroll = 100;
    this.lastTopRow = 0;
    this.accountEmail = detectUserEmail();
    this.deepseekInfo = noBalance;
    this.apiBalances={deepseek:noBalance,openrouter:{status:'not-configured',keys:[],account:{status:'not-configured'}},other:[]};
    this.deepseekSources = [];
    this.openCodeStats = {};
    this.openCodeAuth = [];
    this.antigravityQuota = parseAntigravityUsage('');
    this.lastFetched = 0;
  }

  getRoleConfig(roleName) {
    if (this.config) {
      if (typeof this.config.getRole === 'function') {
        const r = this.config.getRole(roleName);
        if (r) return r;
      }
      if (typeof this.config.getConfig === 'function') {
        const cfg = this.config.getConfig();
        if (cfg?.roles?.[roleName]) return cfg.roles[roleName];
      }
      if (this.config.roles?.[roleName]) {
        return this.config.roles[roleName];
      }
    }
    if (roleName === 'lead') {
      return { tool: 'antigravity', model: 'gemini-3.8-flash-high' };
    }
    return { tool: 'opencode', model: 'opencode/longcat-2.5-free' };
  }

  async open({force=false}={}) {
    this.isOpen = true;
    this.scrollOffset = 0;
    this.accountEmail = detectUserEmail();

    // Cache balance and stats queries for 15s to avoid redundant execution
    if (force || Date.now() - this.lastFetched > 15000) {
      try {
        const [dsBalance, dsSources, ocStats, ocAuth, agyQuota] = await Promise.allSettled([
          fetchApiBalances(),
          Promise.resolve(detectDeepSeekKeySources()),
          Promise.resolve(fetchOpenCodeStats()),
          Promise.resolve(fetchOpenCodeAuthIntegrations()),
          Promise.resolve(fetchLiveAntigravityQuota()),
        ]);

        if (dsBalance.status === 'fulfilled') {this.apiBalances=dsBalance.value;this.deepseekInfo=dsBalance.value.deepseek;}
        if (dsSources.status === 'fulfilled') this.deepseekSources = dsSources.value;
        if (ocStats.status === 'fulfilled') this.openCodeStats = ocStats.value;
        if (ocAuth.status === 'fulfilled') this.openCodeAuth = ocAuth.value;
        if (agyQuota.status === 'fulfilled') this.antigravityQuota = agyQuota.value;

        this.lastFetched = Date.now();
      } catch {}
    }
  }

  close() {
    this.isOpen = false;
    this.scrollOffset = 0;
    this.lastTopRow = 0;
  }

  scrollUp(step = 1) {
    if (this.scrollOffset > 0) {
      this.scrollOffset = Math.max(0, this.scrollOffset - step);
    }
  }

  scrollDown(maxScroll = null) {
    const limit = typeof maxScroll === 'number' ? maxScroll : this.maxScroll;
    if (this.scrollOffset < limit) {
      this.scrollOffset += 1;
    }
  }

  scrollPageUp(step = 5) {
    if (this.scrollOffset > 0) {
      this.scrollOffset = Math.max(0, this.scrollOffset - step);
    }
  }

  scrollPageDown(step = 5) {
    const limit = this.maxScroll;
    if (this.scrollOffset < limit) {
      this.scrollOffset = Math.min(limit, this.scrollOffset + step);
    }
  }

  renderToolQuota(title, { tool, model }, width) {
    const lines = [title + ' · ' + tool + ' / ' + model];
    if (tool === 'agy' || tool === 'antigravity') {
      const bucket = /claude|gpt/i.test(model) ? this.antigravityQuota.claudeGpt : this.antigravityQuota.gemini;
      lines.push('  5 ч    ' + renderProgressBar(bucket.fiveHour, width) + ' ' + formatCountdown(bucket.fiveHourReset),
        '  Неделя ' + renderProgressBar(bucket.weekly, width) + ' ' + formatCountdown(bucket.weeklyReset));
    } else if (tool === 'opencode') {
      lines.push('  ' + (this.openCodeStats.sessions ?? 'нет данных'), ...[this.openCodeStats.activity, this.openCodeStats.reliability].filter(Boolean));
    } else lines.push('  CLI не сообщает квоту.');
    return lines;
  }

  getLines(cols = 80) {
    const width=Math.max(2,Math.min(24,cols-43));
    const pct=(name,value,reset)=>[
      '  '+name+': '+(Number.isFinite(value)?value.toFixed(2)+'% left / '+(100-value).toFixed(2)+'% used':'No data'),
      ...(Number.isFinite(value)?['  '+renderProgressBar(value,width)]:[]),
      ...(reset?['  Reset: '+new Date(reset).toLocaleString()+' ('+formatCountdown(reset)+')']:[])];
    const g=this.antigravityQuota.gemini,c=this.antigravityQuota.claudeGpt;
    const ds=this.deepseekInfo,router=this.apiBalances.openrouter;
    const stats=(name,x)=>x?[name+': '+(x.prompts??'?')+' prompts / '+(x.steps??'?')+' steps',
      '  Input '+(x.input??'?')+' / output '+(x.output??'?')+' / cache '+(x.cacheRead??'?'),
      '  Reported spend: '+(x.cost==null?'No data':'$'+x.cost.toFixed(4))]:[name+': No data'];
    return ['QUOTAS & API BALANCES',this.lastFetched?'Updated: '+new Date(this.lastFetched).toLocaleString():'Loading...', '',
      'ANTIGRAVITY - GEMINI',...pct('5 hour',g.fiveHour,g.fiveHourReset),...pct('Weekly',g.weekly,g.weeklyReset),'',
      'ANTIGRAVITY - CLAUDE / GPT',...pct('5 hour',c.fiveHour,c.fiveHourReset),...pct('Weekly',c.weekly,c.weeklyReset),'',
      'API ACCOUNT BALANCES (not model quota)',
      'DeepSeek: '+(ds.balance==null?'No data ('+ds.status+')':ds.balance+' '+ds.currency+(ds.isAvailable===false?' - insufficient balance':'')),
      ...ds.balances.map(x=>'  '+x.currency+' granted '+(x.granted??'?')+' / topped up '+(x.toppedUp??'?')),
      'OpenRouter account: '+(router.account.balance==null?'No data ('+router.account.status+')':router.account.balance+' USD'),
      ...router.keys.flatMap(key=>['  Key: '+key.source+' - '+(key.status==='ok'?(key.limitSet===false?'No per-key cap':key.remaining==null?'Remaining not reported':'$'+key.remaining.toFixed(2)+' remaining'):key.status),
      ...(key.status==='ok'&&key.usage!=null?['  Spent $'+key.usage.toFixed(4)+(key.reset?' / reset '+key.reset:'')]:[])]),
      ...this.apiBalances.other.map(x=>x.provider+' ('+x.source+'): balance not reported'),'',
      'OPENCODE ACTIVITY (not remaining quota)',...stats('Today',this.openCodeStats.daily),...stats('7 days',this.openCodeStats.weekly),'',
      'Other CLIs: quota not reported by verified source.'];
  }

  render({ rows, cols, footerRight = '', sep = '' }) {
    if (!this.isOpen) return;
    const write = dockWriter(rows,cols);

    const visibleHeight = Math.max(4, Math.min(rows, 38));
    const topRow = Math.max(1, rows - visibleHeight + 1);

    if (this.lastTopRow && this.lastTopRow < topRow) {
      for (let r = this.lastTopRow; r < topRow; r += 1) {
        write(`\x1b[${r};1H\x1b[2K`);
      }
    }
    this.lastTopRow = topRow;

    const allLines = this.getLines(cols);
    this.maxScroll = Math.max(0, allLines.length - (visibleHeight - 3));
    this.scrollOffset = Math.min(this.scrollOffset, this.maxScroll);

    const slice = allLines.slice(this.scrollOffset, this.scrollOffset + visibleHeight - 3);

    write('\x1b7'); // Save cursor

    // 1. Top separator
    write(`\x1b[${topRow};1H\x1b[2K${sep}`);

    // 2. Content rows
    for (let i = 0; i < visibleHeight - 3; i += 1) {
      const r = topRow + 1 + i;
      const line = slice[i] ?? '';
      write(`\x1b[${r};1H\x1b[2K${line}`);
    }

    // 3. Navigation shortcuts bar
    const totalLines = allLines.length;
    const currentStart = Math.min(totalLines, this.scrollOffset + 1);
    const currentEnd = Math.min(totalLines, this.scrollOffset + visibleHeight - 3);
    const scrollInfo = totalLines > (visibleHeight - 3)
      ? ` (${currentStart}-${currentEnd}/${totalLines})`
      : '';
    const shortcuts = paint(DIM, `↑/↓ Scroll${scrollInfo}  esc Close`);
    write(`\x1b[${rows - 1};1H\x1b[2K${shortcuts}`);

    // 4. Footer on dock bottom
    const escText = paint(DIM, 'esc to close');
    const footerLeftLen = 12;
    const rightPlain = footerRight.replace(/\x1b\[[0-9;]*m/g, '');
    const gap = footerRight ? Math.max(1, cols - footerLeftLen - rightPlain.length - 1) : 0;
    const footer = footerRight ? `${escText}${' '.repeat(gap)}${footerRight}` : escText;
    write(`\x1b[${rows};1H\x1b[2K${footer}`);

    // Cursor position at footer
    write(`\x1b[${rows};1H\x1b[?25l`);
  }
}

export default UsageModal;
