import '@fontsource-variable/onest';
import './studio/studio.css';
import { LiveArt } from './studio/Stage.jsx';
import { normalizeScene, preset } from './studio/scene.js';
import { ENGLISH_UI } from './english.js';
import { TeamPanel } from './TeamPanel.jsx';
const Studio = React.lazy(() => import('./studio/Studio.jsx'));

import { useSettings } from './useSettings.js';
import { themeValues } from './theme.js';
import { ToolsPanel } from './ToolsPanel.jsx';
import { UsageDashboard } from './components/UsageDashboard.jsx';
import { SetupPanel } from './components/SetupPanel.jsx';
import { ReasoningSlider } from './components/ReasoningSlider.jsx';
import { api , sessionView, apiOnline } from './api.js';
import { useDialogs } from './useDialogs.js';
import { parseAgentMessage } from './cliMessageParser.js';
import React, { useState, useEffect, useRef } from "react";
import {
  Plus,
  Trash2,
  FolderGit2,
  Settings,
  Sparkles,
  Cpu,
  ChevronDown,
  ChevronRight,
  Users,
  Paperclip,
  ArrowUp,
  SlidersVertical,
  X,
  RotateCcw,
  FileDiff,
  BookOpen,
  ShieldCheck,
  Layers,
  Zap,
  Square,
  Command,
  Activity,
  GitBranch,
  Check,
  RefreshCw,
  Eye,
  EyeOff,
} from "lucide-react";

const CLI_ENGINES = [
  "Antigravity",
  "Claude Code",
  "Codex",
  "Copilot CLI",
  "Cursor Agent",
  "OpenCode",

  "Kimi Work CLI",
];

const DEFAULT_CLI_MODELS = {
  Antigravity: "gemini-3.8-flash-high",
  OpenCode: "opencode/deepseek-v4.1-flash-free",
  "Claude Code": "claude-3-7-sonnet",

  Codex: "default",
  "Cursor Agent": "auto",
  "Copilot CLI": "gpt-4o",
  "Kimi Work CLI": "kimi-k2.5",
};

function engineToTool(engine = "") {
  const e = String(engine || "").toLowerCase().trim();
  if (e.includes("antigravity") || e === "agy") return "agy";
  if (e.includes("opencode")) return "opencode";
  if (e.includes("deepseek") || e === "dsh") return "opencode";
  if (e.includes("claude")) return "claude";
  if (e.includes("codex")) return "codex";
  if (e.includes("cursor")) return "cursor";
  if (e.includes("copilot")) return "copilot";
  if (e.includes("kimi")) return "kimi";
  return "opencode";
}

function maskEmail(email) {
  if (!email || typeof email !== "string") return "********";
  const atIdx = email.indexOf("@");
  if (atIdx > 0) {
    const userPart = email.slice(0, atIdx);
    const domainPart = email.slice(atIdx + 1);
    const visibleStart = userPart.slice(0, 1);
    const visibleEnd = userPart.length > 2 ? userPart.slice(-1) : "";
    const maskedUser = visibleStart + "*".repeat(Math.max(userPart.length - 2, 4)) + visibleEnd;
    const dotIdx = domainPart.lastIndexOf(".");
    if (dotIdx > 0) {
      const domName = domainPart.slice(0, dotIdx);
      const domExt = domainPart.slice(dotIdx);
      const maskedDom =
        domName.slice(0, 1) +
        "*".repeat(Math.max(domName.length - 2, 3)) +
        (domName.length > 2 ? domName.slice(-1) : "") +
        domExt;
      return `${maskedUser}@${maskedDom}`;
    }
    return `${maskedUser}@${domainPart}`;
  }
  return "*".repeat(Math.max(email.length, 8));
}

const SLASH_COMMANDS = [
  { cmd: "/setup", args: "", desc: "Подключить оба CLI, войти и выбрать модели" },
  { cmd: "/connect", args: "", desc: "Настройки подключения CLI" },
  { cmd: "/help", args: "", desc: "Объяснение всех инструментов и режимов" },
  { cmd: "/ensemble", args: "<задача>", desc: "Запуск ансамбля" },
  { cmd: "/team", args: "<задача>", desc: "Связка Lead Architect + Autonomous Coder" },
  { cmd: "/lead", args: "<задача>", desc: "Отправить задачу только Lead Architect" },
  { cmd: "/coder", args: "<задача>", desc: "Прямой запуск Autonomous Coder" },
  { cmd: "/models", args: "", desc: "Открыть окно выбора моделей и движков" },
  { cmd: "/usage", args: "", desc: "Открыть квоты, баланс API и лимит бюджета" },
  { cmd: "/roles", args: "", desc: "Настроить системные промпты ролей и ансамбль" },
  { cmd: "/durer", args: "", desc: "Открыть архив контрольных точек Git Sandbox" },
  { cmd: "/checkpoint", args: "[метка]", desc: "Создать новую точку отката" },
  { cmd: "/undo", args: "", desc: "Откатить рабочее дерево к последней точке" },
  { cmd: "/diff", args: "", desc: "Показать нескоммиченные изменения (Git Diff)" },
  { cmd: "/judge", args: "", desc: "Проверить добавленные строки" },
  { cmd: "/audit", args: "", desc: "Проверить HTML в локальном браузере" },
  { cmd: "/docs", args: "<запрос>", desc: "Поиск документации на MDN" },
  { cmd: "/studio", args: "", desc: "Мастерская 2D и 3D сцен" },
  { cmd: "/teamcheck", args: "", desc: "Проверка связки двух CLI без токенов" },
  { cmd: "/visual", args: "", desc: "Конструктор визуального стиля и тем" },
  { cmd: "/skills", args: "", desc: "Универсальные скилы и плагины" },
  { cmd: "/deepwork", args: "", desc: "Режим фокусной работы DeepWork" },
  { cmd: "/court", args: "", desc: "Проверить изменения" },
  { cmd: "/clear", args: "", desc: "Очистить текущий диалог" },
];

function CoreStyles() {
  return (
    <style>{`
      :root {
        --ink: #0e0408;
        --bg-dark: #0e0408;
        --bg-soft: #1a0810;
        --wine: #3a0b19;
        --blood: #e11231;
        --chrome: #dfe2ea;
        --bone: #f1e9e4;
        --smoke: #b3a5ab;
        --line: rgba(241, 233, 228, 0.14);
        --line-strong: rgba(225, 18, 49, 0.42);
        --s-beta: #e6b34a;
        --s-dev: #7db4ff;
        --s-done: #55c98f;
        --s-hold: #9a8f94;
        --display: "Bricolage Grotesque", "Onest", "Inter", system-ui, sans-serif;
        --text: "Onest", "Inter", system-ui, sans-serif;
        --mono: "JetBrains Mono", ui-monospace, monospace;
        --ease: cubic-bezier(0.16, 1, 0.3, 1);
      }
      @keyframes kmSpin { to { transform: rotate(360deg); } }
      @keyframes kmStepIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes kmCursorBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0.2; } }
      @keyframes kmModalIn { from { opacity: 0; transform: scale(0.96) translateY(6px); } to { opacity: 1; transform: scale(1) translateY(0); } }
      @keyframes kmStopPulse {
        0%, 100% { box-shadow: 0 0 14px rgba(225, 18, 49, 0.55), inset 0 1px 0 rgba(255,255,255,0.25); }
        50% { box-shadow: 0 0 26px rgba(225, 18, 49, 0.9), inset 0 1px 0 rgba(255,255,255,0.38); }
      }
    `}</style>
  );
}

// Keep chat usable while the optional WebGL bundle is loading.
function lazyScene(name) {
  const Component = React.lazy(() => import("./Scenes.jsx").then(m => ({ default:m[name] }))
    .catch(() => ({default:() => null})));
  return props => <React.Suspense fallback={null}><Component {...props}/></React.Suspense>;
}
const Scene3D = lazyScene("Scene3D");
const SceneBackground = lazyScene("SceneBackground");
const MiniGeass3D = lazyScene("MiniGeass3D");
const BootSequence3D = lazyScene("BootSequence3D");

/* ---------------- 3. SHARED MODAL WRAPPER ---------------- */
function ModalShell({ isOpen, onClose, icon, title, headerActions, footer, width = "660px", children }) {
  const dialog = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement;
    const root = dialog.current;
    const focusable = () => [...root.querySelectorAll("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex='0']")]
      .filter(el => el.getClientRects().length > 0);
    root.focus();
    const key = e => {
      const top=[...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].filter(el=>el.getClientRects().length).at(-1);
      if(top!==root)return;
      if (e.key === "Escape") { e.preventDefault();closeRef.current(); return; }
      if (e.key !== "Tab") return;
      const items = focusable();
      const first = items[0], last = items.at(-1);
      if (!first) { e.preventDefault(); return; }
      if (document.activeElement === root || !root.contains(document.activeElement) ||
          document.activeElement === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener("keydown",key);
    return () => { window.removeEventListener("keydown",key); previous?.focus?.(); };
  },[isOpen]);
  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 500,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(14, 4, 8, 0.78)",
        backdropFilter: "blur(16px)",
      }}
      onClick={onClose}
    >
      <div
        ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="glass km-modal"
        style={{
          width,
          maxWidth: "94vw",
          maxHeight: "88vh",
          borderRadius: "24px",
          background: "rgba(18, 6, 12, 0.95)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          animation: "kmModalIn 0.18s var(--ease) both",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: "18px 26px",
            borderBottom: "1px solid var(--line)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            {icon}
            <span style={{ font: "700 1.18rem/1 var(--display)", color: "var(--bone)" }}>{title}</span>
            {headerActions}
          </div>
          <button aria-label="Закрыть" onClick={onClose} className="pill ghost" style={{ width: "32px", height: "32px", padding: 0 }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: "22px 26px", overflowY: "auto", flex: 1, display: "flex", flexDirection: "column", gap: "20px" }}>
          {children}
        </div>

        {footer && (
          <div
            style={{
              padding: "16px 26px",
              borderTop: "1px solid var(--line)",
              display: "flex",
              justifyContent: "flex-end",
              gap: "10px",
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- 4. SIDEBAR ---------------- */
function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession, onOpenSettings, onCloseSidebar,
  workspacePath, branch,
}) {
  return (
    <aside
      className="glass-panel"
      style={{
        width: "276px",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        borderRight: "1px solid var(--line)",
        zIndex: 10,
        position: "relative",
        userSelect: "none",
      }}
    >
      <div
        style={{
          padding: "16px 20px 14px",
          display: "flex",
          alignItems: "center",
          gap: "12px",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <MiniGeass3D />
        <span style={{ font: "800 1.08rem/1.1 var(--display)", letterSpacing: "-0.02em", color: "var(--bone)" }}>
          KillerMaxCLI Exterm
        </span>
        <button type="button" className="pill ghost km-sidebar-close" aria-label="Закрыть диалоги" onClick={onCloseSidebar}><X size={15}/></button>
      </div>

      <div style={{ padding: "16px 20px 10px" }}>
        <button onClick={onNewSession} className="pill solid" style={{ width: "100%", justifyContent: "center" }}>
          <Plus size={16} strokeWidth={2.4} />
          <span>Новый диалог</span>
        </button>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "8px 20px", display: "flex", flexDirection: "column" }}>
        <div
          style={{
            padding: "6px 0 10px",
            font: "500 0.8rem/1 var(--display)",
            color: "var(--smoke)",
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <span>Сессии</span>
          <span>{sessions.length}</span>
        </div>

        {sessions.length === 0 ? (
          <div style={{ padding: "24px 0", fontSize: "0.9rem", color: "var(--smoke)" }}>Архив пуст</div>
        ) : (
          <div style={{ borderBottom: "1px solid var(--line)" }}>
            {sessions.map((item) => {
              const active = item.id === activeSessionId;
              return (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    padding: "12px 4px",
                    borderTop: "1px solid var(--line)",
                    cursor: "pointer",
                    color: active ? "var(--bone)" : "var(--smoke)",
                    transition: "padding-left 0.25s var(--ease), color 0.2s",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.paddingLeft = "10px";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.paddingLeft = "4px";
                  }}
                >
                  <button type="button" onClick={()=>onSelectSession(item.id)} aria-current={active?"true":undefined} aria-label={"Открыть диалог: "+(item.title||"Новый диалог")} style={{display:"flex",alignItems:"center",gap:"10px",minWidth:0,flex:1,border:0,background:"transparent",color:"inherit",textAlign:"left",cursor:"pointer",padding:0}}>
                    <span
                      style={{
                        width: "7px",
                        height: "7px",
                        borderRadius: "50%",
                        flexShrink: 0,
                        background: active ? "var(--blood)" : "rgba(241, 233, 228, 0.22)",
                        boxShadow: active ? "0 0 10px var(--blood)" : "none",
                      }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div data-km-session-title
                        style={{
                          font: active ? "700 0.94rem/1.15 var(--display)" : "500 0.92rem/1.15 var(--display)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.title || "Новый диалог"}
                      </div>
                      {item.updatedAt && (
                        <div style={{ fontSize: "0.78rem", color: "var(--smoke)", opacity: 0.72, marginTop: "2px" }}>
                          {item.updatedAt}
                        </div>
                      )}
                    </div>
                  </button>

                  {item.persisted&&<button type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(item.id);
                    }}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--smoke)",
                      padding: "4px",
                      borderRadius: "999px",
                      cursor: "pointer",
                      display: "flex",
                    }}
                    title="Удалить"
                  >
                    <Trash2 size={14} />
                  </button>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div
        style={{
          padding: "14px 20px",
          borderTop: "1px solid var(--line)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
        }}
      >
        <div
          style={{
            font: "400 0.74rem/1.3 var(--mono)",
            color: "var(--smoke)",
            opacity: 0.75,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={workspacePath}
        >
          {workspacePath}
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="pill ghost"
          style={{ padding: "4px 8px", fontSize: "0.72rem" }}
          title="Настройки и подключение CLI" aria-label="Настройки"
        >
          <Settings size={13} />
          <span>Настройки</span>
        </button>
        <span style={{ font: "600 0.74rem/1 var(--mono)", color: "var(--bone)", flexShrink: 0 }}>{branch || "—"}</span>
      </div>
    </aside>
  );
}

/* ---------------- 5. TOP BAR ---------------- */
function Header({ onTeamCheck, onHelp, onOpenSettings, title = "Новый диалог", messageCount = 0, onOpenUsage, onSnapshots }) {
  return (
    <header
      className="glass-panel km-action-header"
      style={{
        minHeight: "56px",
        borderBottom: "1px solid var(--line)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "9px 22px",
        zIndex: 5,
        userSelect: "none",
      }}
    >
      <div className="km-header-title" style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <h1 style={{ margin: 0, font: "700 1.15rem/1 var(--display)", letterSpacing: "-0.015em", color: "var(--bone)" }}>
          {title}
        </h1>
        {messageCount > 0 && (
          <span className="tag-pill" style={{ color: "var(--smoke)" }}>
            {messageCount} сообщ.
          </span>
        )}
        <button type="button" className="pill km-setup-main" onClick={onOpenSettings} title="Подключить CLI и выбрать модели" aria-label="Настройки CLI"><Settings size={14}/><span>Настройки CLI</span></button>
        <button type="button" className="pill ghost km-help-button" onClick={onHelp} title="Что делает каждый инструмент" aria-label="Инструкция"><BookOpen size={14}/><span>Инструкция</span></button>
      </div>

      <div className="km-header-actions" role="group" aria-label="Инструменты проекта" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <button type="button" className="pill ghost" onClick={onTeamCheck} title="Проверка двух CLI без токенов" aria-label="Проверка двух CLI"><Activity size={13}/><span>Проверить CLI</span></button>
        <button type="button" className="pill ghost km-snapshots" title="Открыть точки восстановления" onClick={onSnapshots}>
          <GitBranch size={13} color="var(--s-dev)" /><span>Снимки файлов</span>
        </button>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("km-open-expansion", { detail: "deepwork" }))}
          className="pill ghost"
          style={{ padding: "6px 12px", fontSize: "0.76rem" }}
          title="Режим DeepWork (/deepwork)"
        >
          <Zap size={13} color="var(--s-done)" />
          <span>Глубокая работа</span>
        </button>

        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("km-open-expansion", { detail: "skills" }))}
          className="pill ghost"
          style={{ padding: "6px 12px", fontSize: "0.76rem" }}
          title="Универсальные скилы и плагины (/skills)"
        >
          <Layers size={13} color="var(--s-dev)" />
          <span>Расширения</span>
        </button>

        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("km-open-expansion", { detail: "court" }))}
          className="pill ghost"
          style={{ padding: "6px 12px", fontSize: "0.76rem" }}
          title="Проверка изменений (/court)"
        >
          <ShieldCheck size={13} color="var(--s-beta)" />
          <span>Проверка кода</span>
        </button>

        <button type="button" onClick={onOpenUsage} className="pill ghost" title="Квоты, лимиты и баланс API (/usage)">
          <span className="state-badge" style={{ "--c": "var(--s-beta)" }}>
            Лимиты и баланс
          </span>
        </button>
        <button type="button" className="pill ghost" onClick={()=>window.dispatchEvent(new CustomEvent("km-open-visual"))} title="Цвета, фон, звук и шрифты" aria-label="Оформление"><Settings size={14}/><span>Оформление</span></button>
        <button type="button" className="pill ghost" onClick={()=>window.dispatchEvent(new CustomEvent("km-open-studio"))} title="Редактор 2D и 3D сцен" aria-label="Мастерская сцен"><Sparkles size={14}/><span>2D/3D-сцены</span></button>
      </div>
    </header>
  );
}

/* ---------------- 6. EMPTY SESSION SCREEN ---------------- */
function WelcomeView({ onSelectPrompt, onOpenSettings, leadCli, coderCli, scene }) {
  const presets = [
    {
      title: "Спланировать задачу",
      kind: "Проектирование",
      state: "var(--s-dev)",
      desc: "Разобрать модули, определить границы изменений и составить план.",
      prompt: "Спроектируй архитектуру и API контракты для новой подсистемы. Сделай упор на читаемость и отсутствие узких мест.",
    },
    {
      title: "Доработать код",
      kind: "Разработка",
      state: "var(--s-done)",
      desc: "Внести правки и покрыть тестами пограничные случаи.",
      prompt: "Реализуй модуль с чистой архитектурой. Проверь краевые случаи, обработку ошибок и напиши тесты.",
    },
    {
      title: "Проверить изменения",
      kind: "Аудит кода",
      state: "var(--s-beta)",
      desc: "Найти маркеры конфликтов, отладочные команды и лишние пробелы в новых строках.",
      prompt: "/judge",
    },
  ];

  return (
    <div className="km-welcome"
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "36px 48px",
        maxWidth: "980px",
        margin: "0 auto",
        width: "100%",
        zIndex: 2,
        userSelect: "none",
      }}
    >
      <div className="km-intro">
        {scene ? <LiveArt scene={scene} placement="welcome" /> : <Scene3D />}
        <h2
          style={{
            margin: "0 0 12px",
            font: "800 clamp(2.6rem, 5vw, 4.4rem)/0.9 var(--display)",
            letterSpacing: "-0.03em",
            color: "var(--bone)",
          }}
        >
          KillerMaxCLI Exterm
        </h2>
        <p style={{ margin: 0, maxWidth: "52ch", fontSize: "1.06rem", lineHeight: 1.5, color: "var(--smoke)" }}>
          Lead готовит план, Coder пишет код. Опиши задачу или введи <kbd>/</kbd>, чтобы открыть команды.
        </p>
      </div>

      <button type="button" className="kms-welcome" onClick={onOpenSettings}><div><strong><Settings size={16}/> Подключение команды</strong><small>Lead: {leadCli||"не выбран"} · Coder: {coderCli||"не выбран"} — текущие роли; подключение и модели можно изменить.</small></div><span>Настроить CLI <ChevronRight size={16}/></span></button>
      <ul className="ruled-index">
        {presets.map((item) => (
          <li key={item.title} className="ruled-row" tabIndex={0} role="button" onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectPrompt(item.prompt); } }} onClick={() => onSelectPrompt(item.prompt)}>
            <div>
              <h3>{item.title}</h3>
              <div style={{ marginTop: "6px" }}>
                <span className="state-badge" style={{ "--c": item.state }}>
                  {item.kind}
                </span>
              </div>
            </div>
            <p>{item.desc}</p>
            <div>
              <span
                style={{
                  font: "600 0.86rem/1 var(--display)",
                  color: "var(--bone)",
                  borderBottom: "1px solid var(--blood)",
                  paddingBottom: "3px",
                }}
              >
                {item.prompt.startsWith("/") ? "Проверить" : "Вставить"}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- 7. SEQUENTIAL AGENT STEPS AND REASONING DISPLAY ---------------- */
function StepStatusIcon({ status }) {
  if (status === "running") {
    return (
      <span
        style={{
          width: "15px",
          height: "15px",
          borderRadius: "50%",
          border: "2px solid rgba(241, 233, 228, 0.2)",
          borderTopColor: "var(--bone)",
          display: "inline-block",
          animation: "kmSpin 0.7s linear infinite",
          flexShrink: 0,
        }}
      />
    );
  }
  if (status === "error") {
    return (
      <span
        style={{
          width: "15px",
          height: "15px",
          borderRadius: "50%",
          background: "rgba(225, 18, 49, 0.16)",
          border: "1px solid var(--blood)",
          color: "var(--blood)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "10px",
          fontWeight: 800,
          boxShadow: "0 0 10px rgba(225, 18, 49, 0.45)",
          flexShrink: 0,
        }}
      >
        ✕
      </span>
    );
  }
  if (status === "warn") {
    return (
      <span
        style={{
          width: "15px",
          height: "15px",
          borderRadius: "50%",
          background: "rgba(230, 179, 74, 0.16)",
          border: "1px solid var(--s-beta)",
          color: "var(--s-beta)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "10px",
          fontWeight: 800,
          boxShadow: "0 0 10px rgba(230, 179, 74, 0.4)",
          flexShrink: 0,
        }}
      >
        !
      </span>
    );
  }
  return (
    <span
      style={{
        width: "15px",
        height: "15px",
        borderRadius: "50%",
        background: "rgba(85, 201, 143, 0.15)",
        border: "1px solid var(--s-done)",
        color: "var(--s-done)",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "10px",
        fontWeight: 800,
        boxShadow: "0 0 10px rgba(85, 201, 143, 0.35)",
        flexShrink: 0,
      }}
    >
      ✓
    </span>
  );
}

function renderFormattedDetail(text) {
  return String(text || "")
    .split("\n")
    .map((line, i) => {
      if (line.startsWith("+") && !line.startsWith("+++")) {
        return (
          <div
            key={i}
            style={{
              color: "var(--s-done)",
              background: "rgba(85, 201, 143, 0.08)",
              padding: "0 6px",
              borderRadius: "4px",
            }}
          >
            {line}
          </div>
        );
      }
      if (line.startsWith("-") && !line.startsWith("---")) {
        return (
          <div
            key={i}
            style={{
              color: "var(--blood)",
              background: "rgba(225, 18, 49, 0.08)",
              padding: "0 6px",
              borderRadius: "4px",
            }}
          >
            {line}
          </div>
        );
      }
      if (line.startsWith("Размышление:")) {
        return (
          <div key={i} style={{ color: "var(--bone)", fontFamily: "var(--text)", marginBottom: "4px" }}>
            {line}
          </div>
        );
      }
      return <div key={i}>{line || " "}</div>;
    });
}

function AgentStepRow({ step, forceOpen }) {
  const [open, setOpen] = useState(Boolean(step.defaultOpen || step.status === "running"));

  useEffect(() => {
    if (forceOpen !== null) setOpen(forceOpen);
  }, [forceOpen]);

  useEffect(() => {
    if (step.status === "running") setOpen(true);
  }, [step.status]);

  const actionColors = {
    read: "var(--s-dev)",
    edit: "var(--s-done)",
    bash: "var(--bone)",
    test: "var(--s-done)",
    thought: "var(--smoke)",
    warn: "var(--s-beta)",
    quota: "var(--s-beta)",
    audit: "var(--blood)",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", animation: "kmStepIn 0.28s var(--ease) both" }}>
      <div
        onClick={() => setOpen(!open)}
        role="button" tabIndex={0} aria-expanded={open} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setOpen(v=>!v);}}}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",
          padding: "7px 10px",
          borderRadius: "10px",
          cursor: "pointer",
          background:
            step.status === "running"
              ? "rgba(255, 255, 255, 0.06)"
              : open
              ? "rgba(255, 255, 255, 0.035)"
              : step.status === "error"
              ? "rgba(225, 18, 49, 0.08)"
              : step.status === "warn"
              ? "rgba(230, 179, 74, 0.08)"
              : "transparent",
          transition: "background-color 0.2s",
        }}
      >
        <StepStatusIcon status={step.status} />

        <span
          style={{
            font: "700 0.75rem/1 var(--mono)",
            textTransform: "lowercase",
            padding: "3px 9px",
            borderRadius: "999px",
            border: "1px solid var(--line)",
            background: "rgba(255, 255, 255, 0.03)",
            color: actionColors[step.action] || "var(--bone)",
            flexShrink: 0,
          }}
        >
          {step.action}
        </span>

        <span
          style={{
            font: step.action === "thought" ? "500 0.88rem/1.3 var(--text)" : "400 0.82rem/1.3 var(--mono)",
            color:
              step.status === "error"
                ? "var(--blood)"
                : step.status === "warn"
                ? "var(--s-beta)"
                : step.status === "running" || open
                ? "var(--bone)"
                : "var(--smoke)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            flex: 1,
          }}
        >
          {step.target}
        </span>

        {step.duration && (
          <span
            style={{
              font: "400 0.74rem/1 var(--mono)",
              color: step.status === "running" ? "var(--bone)" : "var(--smoke)",
              opacity: step.status === "running" ? 0.9 : 0.65,
              flexShrink: 0,
            }}
          >
            {step.duration}
          </span>
        )}

        <span style={{ color: "var(--smoke)", display: "flex", opacity: 0.75 }}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
      </div>

      <div
        style={{
          maxHeight: open ? "420px" : "0px",
          opacity: open ? 1 : 0,
          overflow: "hidden",
          transition: "max-height 0.28s var(--ease), opacity 0.2s ease",
          marginLeft: "17px",
          borderLeft: "1px solid var(--line)",
          paddingLeft: open ? "14px" : "0px",
        }}
      >
        <div
          style={{
            padding: "8px 10px 10px",
            margin: "4px 0 6px",
            borderRadius: "10px",
            background: "rgba(14, 4, 8, 0.55)",
            border: "1px solid rgba(241, 233, 228, 0.08)",
            font: step.action === "thought" ? "400 0.88rem/1.55 var(--text)" : "400 0.78rem/1.55 var(--mono)",
            color: "var(--smoke)",
            whiteSpace: "pre-wrap",
          }}
        >
          {renderFormattedDetail(step.detail)}
        </div>
      </div>
    </div>
  );
}

function renderInlineMarkdown(text) {
  const parts = String(text || "").split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          style={{
            fontFamily: "var(--mono)",
            fontSize: "0.86em",
            padding: "2px 6px",
            borderRadius: "6px",
            background: "rgba(255, 255, 255, 0.06)",
            border: "1px solid var(--line)",
            color: "var(--chrome)",
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} style={{ color: "var(--bone)", fontWeight: 700 }}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

function renderRichMarkdown(text) {
  const blocks = String(text || "").split(/(```[\s\S]*?```)/g);
  return blocks.map((block, bIdx) => {
    if (block.startsWith("```") && block.endsWith("```")) {
      const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, "");
      return (
        <pre
          key={bIdx}
          style={{
            margin: "10px 0",
            padding: "12px 14px",
            borderRadius: "12px",
            background: "rgba(14, 4, 8, 0.85)",
            border: "1px solid var(--line)",
            font: "400 0.82rem/1.55 var(--mono)",
            color: "var(--chrome)",
            overflowX: "auto",
          }}
        >
          {inner.trim()}
        </pre>
      );
    }

    const lines = block.split("\n");
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const heading = line.match(/^#{1,6}\s+(.+)/);
      if (heading) {
        out.push(<h3 key={"heading-"+i} className="km-heading">{renderInlineMarkdown(heading[1])}</h3>);
        continue;
      }
      if (line.trim().startsWith("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|/.test(lines[i + 1])) {
        const parseRow = (r) =>
          r
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((c) => c.trim());
        const headers = parseRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().startsWith("|")) {
          rows.push(parseRow(lines[i]));
          i++;
        }
        i--;
        out.push(
          <div key={`tbl-${bIdx}-${i}`} style={{ overflowX: "auto", margin: "12px 0" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", font: "400 0.88rem/1.4 var(--text)" }}>
              <thead>
                <tr>
                  {headers.map((h, hi) => (
                    <th
                      key={hi}
                      style={{
                        textAlign: "left",
                        padding: "8px 12px",
                        borderBottom: "1px solid var(--line-strong)",
                        font: "700 0.82rem/1.2 var(--display)",
                        color: "var(--bone)",
                      }}
                    >
                      {renderInlineMarkdown(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td
                        key={ci}
                        style={{
                          padding: "8px 12px",
                          borderBottom: "1px solid var(--line)",
                          color: "var(--smoke)",
                        }}
                      >
                        {renderInlineMarkdown(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      } else {
        out.push(
          <div key={`ln-${bIdx}-${i}`} style={{ minHeight: line.trim() ? "auto" : "8px" }}>
            {renderInlineMarkdown(line)}
          </div>
        );
      }
    }
    return <React.Fragment key={bIdx}>{out}</React.Fragment>;
  });
}

function MessageItem({ message }) {
  const isUser = message.role === "user";
  const [expandAll, setExpandAll] = useState(null);

  if (isUser) {
    return (
      <div style={{ display: "flex", justifyContent: "flex-end", padding: "10px 28px", width: "100%", maxWidth: "960px", margin: "0 auto" }}>
        <div className="glass km-selectable" style={{ maxWidth: "720px", borderRadius: "22px 22px 4px 22px", padding: "14px 20px", color: "var(--bone)", font: "400 1rem/1.55 var(--text)" }}>
          {message.content}
        </div>
      </div>
    );
  }

  const isLead = message.agent === "lead" || !message.agent;
  const { steps, cleanText } = parseAgentMessage(message);

  return (
    <div style={{ display: "flex", flexDirection: "column", padding: "10px 28px", width: "100%", maxWidth: "960px", margin: "0 auto" }}>
      <div className="glass-panel" style={{ width: "100%", borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", padding: "20px 18px", borderRadius: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: steps.length > 0 ? "12px" : "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span className="state-badge" style={{ "--c": isLead ? "var(--s-dev)" : "var(--blood)", font: "700 1.02rem/1 var(--display)" }}>
              {message.agentLabel || (isLead ? "Lead Architect" : "Autonomous Coder")}
            </span>
            {message.cliEngine && (
              <span style={{ font: "500 0.82rem/1 var(--display)", color: "var(--smoke)" }}>{message.cliEngine}</span>
            )}
          </div>

          {steps.length > 0 && (
            <button type="button" onClick={() => setExpandAll((prev) => !prev)} className="pill ghost" style={{ padding: "5px 12px", fontSize: "0.76rem" }}>
              <span>{expandAll ? "Свернуть шаги" : `Развернуть все (${steps.length})`}</span>
            </button>
          )}
        </div>

        {steps.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "3px", marginBottom: cleanText ? "16px" : "0px", padding: "6px 0", borderBottom: cleanText ? "1px solid var(--line)" : "none" }}>
            {steps.map((step, idx) => (
              <AgentStepRow key={idx} step={step} forceOpen={expandAll} />
            ))}
          </div>
        )}

        {cleanText && (
          <div className="km-selectable" style={{ font: "400 1rem/1.62 var(--text)", color: "var(--bone)" }}>
            {renderRichMarkdown(cleanText)}
            {message.isStreaming && (
              <span
                style={{
                  display: "inline-block",
                  width: "7px",
                  height: "15px",
                  marginLeft: "5px",
                  verticalAlign: "text-bottom",
                  background: isLead ? "var(--s-dev)" : "var(--blood)",
                  boxShadow: `0 0 10px ${isLead ? "var(--s-dev)" : "var(--blood)"}`,
                  animation: "kmCursorBlink 0.9s ease-in-out infinite",
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- 8. COMMAND PALETTE, INPUT, AND ADD MENU ---------------- */
function Composer({
  target,
  setTarget,
  activePool = [],
  leadCli,
  coderCli,
  judgeScore,
  checkpoints = [],
  watchdogActive,
  onOpenModels,
  onOpenUsage,
  onOpenRoles,
  onOpenDurer,
  onOpenDiffModal,
  onRunJudge,
  onRunAudit,
  onRollback,
  onToggleWatchdog,
  onSendMessage,
  onSlashCommand,
  onAbort,
  onDocsSearch,
  isBusy = false,
}) {
  const [text, setText] = useState("");
  const [slashOpen, setSlashOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const textareaRef = useRef(null);
  const containerRef = useRef(null);
  const attachment = useRef(null);
  useEffect(() => {
    const insert = e => { setText(e.detail); textareaRef.current?.focus(); };
    window.addEventListener("km-draft", insert);
    return () => window.removeEventListener("km-draft", insert);
  }, []);
  const insertTextFile = async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      if (file.size > 12000) throw new Error("Выбери текстовый файл до 12 КБ или вставь нужный фрагмент.");
      const text = await file.text();
      if (text.includes("\0")) throw new Error("Нужен текстовый файл.");
      setText(previous => previous + "\n\n" + file.name + "\n" + text);
      textareaRef.current.focus();
    } catch (error) { window.alert(error.message); }
  };

  const filteredCommands = text.startsWith("/")
    ? SLASH_COMMANDS.filter((c) => c.cmd.toLowerCase().startsWith(text.trim().split(" ")[0].toLowerCase()))
    : SLASH_COMMANDS;

  useEffect(() => {
    if (text.startsWith("/") && !text.includes(" ")) {
      setSlashOpen(true);
      setPlusMenuOpen(false);
      setSelectedIdx(0);
    } else if (!text.startsWith("/")) {
      setSlashOpen(false);
    }
  }, [text]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setSlashOpen(false);
        setPlusMenuOpen(false);
      }
    };
    const escape = e=>{if(e.key==="Escape"){setSlashOpen(false);setPlusMenuOpen(false);}};
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown",escape);
    return () => {window.removeEventListener("mousedown", handleOutside);window.removeEventListener("keydown",escape);};
  }, []);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
    }
  }, [text]);

  const executeOrFillCommand = (cmdObj) => {
    if (!cmdObj) return;
    setSlashOpen(false);
    if (cmdObj.args) {
      setText(`${cmdObj.cmd} `);
      textareaRef.current?.focus();
    } else {
      setText("");
      onSlashCommand(cmdObj.cmd);
    }
  };

  const submit = (e) => {
    if (e) e.preventDefault();
    if (!text.trim() || isBusy) return;
    const trimmed = text.trim();
    setSlashOpen(false);
    setPlusMenuOpen(false);
    setText("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    if (trimmed.startsWith("/")) {
      const handled = onSlashCommand(trimmed);
      if (handled) return;
    }
    onSendMessage({ content: trimmed, target });
  };

  const onKeyDown = (e) => {
    if (slashOpen && filteredCommands.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((i) => (i + 1) % filteredCommands.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((i) => (i - 1 + filteredCommands.length) % filteredCommands.length);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey && !text.includes(" "))) {
        e.preventDefault();
        executeOrFillCommand(filteredCommands[selectedIdx]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setSlashOpen(false);
        return;
      }
    }

    if (e.key === "Escape" && plusMenuOpen) {
      setPlusMenuOpen(false);
      return;
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const targets = [
    { id: "team", label: "Команда — план и код", desc: "Lead составляет план, Coder выполняет его. Два помощника работают последовательно.", icon: <Users size={13} /> },
    { id: "lead", label: "Только архитектор", desc: "Только Lead: обсуждение, анализ и планирование без передачи задачи Coder.", icon: <Sparkles size={13} color="var(--s-dev)" /> },
    { id: "coder", label: "Только разработчик", desc: "Только Coder: отвечает и выполняет задачу напрямую, без этапа планирования Lead.", icon: <Cpu size={13} color="var(--blood)" /> },
    { id: "ensemble", label: "Ансамбль — параллельно", desc: "Несколько выбранных CLI работают над одной задачей параллельно; расход может вырасти.", icon: <Layers size={13} color="var(--s-beta)" /> },
    { id: "deepwork", label: "Глубокая работа", desc: "Открывает настройку самостоятельного цикла с временем, бюджетом и задачей.", icon: <Zap size={13} color="var(--s-done)" /> },
  ];

  const activeTargetObj = targets.find((t) => t.id === target) || targets[0];

  return (
    <div
      ref={containerRef} className="km-composer"
      style={{
        padding: "10px 28px 20px",
        width: "100%",
        maxWidth: "960px",
        margin: "0 auto",
        zIndex: 20,
        position: "relative",
      }}
    >
      {/* 1. Pop-up menu opened by the add button [+] */}
      {plusMenuOpen && (
        <div
          className="glass"
          style={{
            position: "absolute",
            bottom: "calc(100% - 4px)",
            left: "28px",
            width: "520px",
            maxWidth: "calc(100vw - 56px)",
            background: "rgba(18, 5, 12, 0.96)",
            border: "1px solid var(--line-strong)",
            borderRadius: "20px",
            padding: "16px",
            boxShadow: "0 -16px 44px rgba(0, 0, 0, 0.8), 0 0 24px rgba(225, 18, 49, 0.14)",
            animation: "kmModalIn 0.16s var(--ease) both",
            zIndex: 45,
            display: "flex",
            flexDirection: "column",
            gap: "14px",
          }}
        >
          {/* Section 1: execution modes */}
          <div>
            <div style={{ font: "600 0.74rem/1 var(--display)", color: "var(--smoke)", marginBottom: "8px" }}>
              Режим запуска выбирается в поле чата
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {targets.map((item) => {
                const active = target === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTarget(item.id)}
                    aria-pressed={active} title={item.desc}
                    className="pill ghost"
                    style={{
                      padding: "7px 12px",
                      color: active ? "var(--bone)" : "var(--smoke)",
                      background: active ? "rgba(225, 18, 49, 0.18)" : "rgba(255, 255, 255, 0.03)",
                      borderColor: active ? "var(--line-strong)" : "var(--line)",
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: tools and checks */}
          <div style={{ paddingTop: "12px", borderTop: "1px solid var(--line)" }}>
            <div style={{ font: "600 0.74rem/1 var(--display)", color: "var(--smoke)", marginBottom: "8px" }}>
              Инструменты проекта
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "7px" }}>
              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  onRunJudge();
                }}
                disabled={isBusy}
                className="pill ghost"
                style={{ justifyContent: "space-between", padding: "9px 13px" }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "7px" }}>
                  <ShieldCheck size={14} color="var(--s-dev)" />
                  <span title="Проверяет типовые ошибки в изменённых строках">Проверить код</span>
                </span>
                {typeof judgeScore === "number" && (
                  <span style={{ color: judgeScore >= 90 ? "var(--s-done)" : "var(--blood)", fontSize: "0.76rem" }}>
                    {judgeScore}/100
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  onRunAudit();
                }}
                disabled={isBusy}
                className="pill ghost"
                style={{ justifyContent: "flex-start", padding: "9px 13px" }}
              >
                <Sparkles size={14} color="var(--blood)" />
                <span title="Проверяет HTML-сборку в браузере">Проверить вёрстку</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  onOpenDiffModal();
                }}
                className="pill ghost"
                style={{ justifyContent: "space-between", padding: "9px 13px" }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "7px" }}>
                  <FileDiff size={14} color="var(--blood)" />
                  <span title="Сравнить рабочие файлы с исходной версией проекта">Изменённые файлы</span>
                </span>
                <ChevronRight size={14} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  onOpenDurer();
                }}
                className="pill ghost"
                style={{ justifyContent: "space-between", padding: "9px 13px" }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "7px" }}>
                  <GitBranch size={14} color="var(--s-dev)" />
                  <span title="Создать снимок проекта или вернуть прежнее состояние">Снимки и откат</span>
                </span>
                <span style={{ fontFamily: "var(--mono)", fontSize: "0.74rem", color: "var(--smoke)" }}>
                  {checkpoints.length}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleWatchdog}
                className="pill ghost"
                style={{ justifyContent: "space-between", padding: "9px 13px" }}
              >
                <span title="Автоматический запуск тестов при изменении файлов">Тесты после правок</span>
                <span
                  className="state-badge"
                  style={{ "--c": watchdogActive ? "var(--s-done)" : "var(--s-hold)", fontSize: "0.74rem" }}
                >
                  {watchdogActive ? "Вкл" : "Выкл"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  onDocsSearch(text);
                }}
                className="pill ghost"
                style={{ justifyContent: "flex-start", padding: "9px 13px" }}
              >
                <BookOpen size={14} color="var(--s-dev)" />
                <span>Найти документацию</span>
              </button>

              <button
                type="button"
                title="Выбрать движок и модель двух основных агентов"
                onClick={()=>{setPlusMenuOpen(false);onOpenModels();}}
                className="pill ghost" style={{justifyContent:"flex-start",padding:"9px 13px"}}><Cpu size={14}/><span>Выбрать модели</span></button>
              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  onOpenRoles();
                }}
                className="pill ghost"
                style={{ justifyContent: "flex-start", padding: "9px 13px" }}
              >
                <Settings size={14} />
                <span>Настроить роли и модели</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  setSlashOpen(true);
                }}
                className="pill ghost"
                style={{ justifyContent: "flex-start", padding: "9px 13px" }}
              >
                <Command size={14} color="var(--blood)" />
                <span>Список команд (/)</span>
              </button>
            </div>

            {checkpoints.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPlusMenuOpen(false);
                  onRollback(checkpoints[0].id);
                }}
                className="pill ghost"
                style={{
                  width: "100%",
                  marginTop: "7px",
                  borderColor: "var(--line-strong)",
                  color: "var(--bone)",
                }}
              >
                <RotateCcw size={13} color="var(--blood)" />
                <span>Быстрый откат к {checkpoints[0]?.label || "точке"}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. Slash-command palette opened by typing / */}
      {slashOpen && filteredCommands.length > 0 && (
        <div
          className="glass"
          style={{
            position: "absolute",
            bottom: "calc(100% - 4px)",
            left: "28px",
            right: "28px",
            maxWidth: "640px",
            background: "rgba(18, 5, 12, 0.96)",
            border: "1px solid var(--line-strong)",
            borderRadius: "18px",
            padding: "8px",
            boxShadow: "0 -14px 40px rgba(0, 0, 0, 0.75), 0 0 24px rgba(225, 18, 49, 0.15)",
            animation: "kmModalIn 0.16s var(--ease) both",
            zIndex: 45,
          }}
        >
          <div
            style={{
              padding: "6px 12px 8px",
              font: "600 0.74rem/1 var(--display)",
              color: "var(--smoke)",
              borderBottom: "1px solid var(--line)",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>Палитра команд</span>
            <span style={{ fontFamily: "var(--mono)", fontSize: "0.7rem" }}>↑↓ выбор · Enter · Esc</span>
          </div>

          <div style={{ maxHeight: "260px", overflowY: "auto", overflowX: "hidden", paddingTop: "4px" }}>
            {filteredCommands.map((item, idx) => {
              const active = idx === selectedIdx;
              return (
                <div
                  key={item.cmd}
                  onClick={() => executeOrFillCommand(item)}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "14px",
                    padding: "9px 12px",
                    borderRadius: "10px",
                    cursor: "pointer",
                    background: active ? "rgba(225, 18, 49, 0.16)" : "transparent",
                    transform: active ? "translateX(4px)" : "none",
                    transition: "background-color 0.15s, transform 0.18s var(--ease)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ font: "700 0.86rem/1 var(--mono)", color: active ? "var(--blood)" : "var(--bone)" }}>
                      {item.cmd}
                    </span>
                    {item.args && (
                      <span
                        style={{
                          font: "400 0.72rem/1 var(--mono)",
                          color: "var(--smoke)",
                          padding: "2px 7px",
                          borderRadius: "999px",
                          border: "1px solid var(--line)",
                        }}
                      >
                        {item.args}
                      </span>
                    )}
                  </div>
                  <span style={{ font: "400 0.84rem/1.2 var(--text)", color: "var(--smoke)" }}>{item.desc}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. Message composer */}
      <div
        className="glass"
        style={{
          borderRadius: "24px",
          padding: "14px 16px 10px",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        <div className="km-mode-strip">
          <label><span>Режим запуска</span><select aria-label="Режим запуска" value={target} onChange={e=>setTarget(e.target.value)}>{targets.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <p aria-live="polite">{activeTargetObj.desc}</p>
        </div>
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Задача" placeholder="Опиши задачу или введи / для выбора команды"
          rows={1}
          style={{
            width: "100%",
            background: "transparent",
            border: "none",
            outline: "none",
            color: "var(--bone)",
            font: "400 1rem/1.5 var(--text)",
            resize: "none",
            maxHeight: "180px",
            overflowY: "auto",
            padding: "0 4px",
          }}
        />

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            paddingTop: "8px",
            borderTop: "1px solid var(--line)",
          }}
        >
          {/* LEFT: Add button [+] followed by the attachment button [📎] */}
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <button
              type="button"
              onClick={() => {
                setSlashOpen(false);
                setPlusMenuOpen((v) => !v);
              }}
              className="pill ghost"
              style={{
                minWidth: "36px",
                height: "36px",
                padding: "0 9px",
                color: plusMenuOpen ? "var(--bone)" : "var(--smoke)",
                background: plusMenuOpen ? "rgba(225, 18, 49, 0.22)" : "rgba(255, 255, 255, 0.05)",
                borderColor: plusMenuOpen ? "var(--line-strong)" : "var(--line)",
                transform: "none",
              }}
              title="Открыть меню инструментов и режимов" aria-label="Инструменты и настройки" aria-expanded={plusMenuOpen}
            >
              <Plus size={17} strokeWidth={2.4} /><span>Инструменты</span>
            </button>

            <button
              type="button"
              className="pill ghost"
              style={{ minWidth: "36px", height: "36px", padding: "0 9px" }}
              title="Вставить текст из файла" aria-label="Вставить текст из файла" onClick={() => attachment.current.click()}
            >
              <Paperclip size={15} /><span>Файл</span>
            </button>
            <input ref={attachment} type="file" hidden onChange={insertTextFile} />
          </div>

          <div className="km-agents km-model-chips" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", flexWrap: "wrap" }}>
            {target === "ensemble" && Array.isArray(activePool) && activePool.length > 0 ? (
              activePool.map((agent, aIdx) => (
                <button
                  key={agent.id || aIdx}
                  type="button"
                  onClick={onOpenRoles}
                  className="pill ghost"
                  style={{ padding: "6px 11px", fontSize: "0.78rem" }}
                  title={`Слот ${aIdx + 1}: ${agent.title} (${agent.cli})`}
                >
                  <Layers size={12} color="var(--s-beta)" />
                  <span style={{ color: "var(--smoke)" }}>{agent.title || `Слот ${aIdx + 1}`}:</span>
                  <b style={{ color: "var(--bone)" }}>{agent.cli || "CLI"}</b>
                </button>
              ))
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenModels}
                  className="pill ghost"
                  style={{ padding: "6px 13px", fontSize: "0.78rem" }}
                  title="Сменить ведущую модель (/models)"
                >
                  <Sparkles size={12} color="var(--s-dev)" />
                  <span style={{ color: "var(--smoke)" }}>Архитектор:</span>
                  <b style={{ color: "var(--bone)" }}>{leadCli}</b>
                </button>

                <button
                  type="button"
                  onClick={onOpenModels}
                  className="pill ghost"
                  style={{ padding: "6px 13px", fontSize: "0.78rem" }}
                  title="Сменить кодер-модель (/models)"
                >
                  <Cpu size={12} color="var(--blood)" />
                  <span style={{ color: "var(--smoke)" }}>Разработчик:</span>
                  <b style={{ color: "var(--bone)" }}>{coderCli}</b>
                </button>
              </>
            )}

           </div>

          {/* RIGHT: Send or Stop */}
          <div style={{ display: "flex", alignItems: "center" }}>
            {isBusy ? (
              <button
                type="button"
                aria-label="Стоп" onClick={onAbort}
                className="pill"
                style={{
                  padding: "9px 18px",
                  background: "var(--blood)",
                  color: "#fff",
                  animation: "kmStopPulse 1.4s ease-in-out infinite",
                }}
              >
                <Square size={13} fill="#fff" />
                <span>Стоп</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={submit}
                disabled={!text.trim()}
                className="pill solid"
                style={{
                  padding: "9px 18px",
                  opacity: text.trim() ? 1 : 0.4,
                  cursor: text.trim() ? "pointer" : "default",
                }}
              >
                <span>Отправить</span>
                <ArrowUp size={15} strokeWidth={2.5} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- VISUAL DESIGNER, DRAGGABLE CONTROLS, FONTS, AND BORDERS ---------------- */
const UI_TRANSLATIONS = {
  en: {
    "Новый диалог": "New Session",
    "Сессии": "Sessions",
    "Архив пуст": "Archive is empty",
    "Автозапуск тестов": "Watch tests",
    "Вкл": "On",
    "Выкл": "Off",
    "Чисто": "Clean",
    "Правки": "Modified",
    "Отправить": "Send",
    "Стоп": "Stop",
    "Команда": "Team",
    "Ансамбль": "Ensemble",
    "Суд качества": "Code Judge",
    "Аудит интерфейса": "UI Audit (Camoufox)",
    "Точки отката": "Checkpoints",
    "Роли и Ансамбль": "Roles & Ensemble",
    "Все слэш-команды (/)": "Slash Commands (/)",
    "Поиск в Docs (/docs)": "Docs Search (/docs)",
    "Режим работы агента": "Agent Execution Mode",
    "Инструменты и контроль": "Tools & Quality Control",
    "Палитра команд": "Command Palette",
    "Применить": "Apply",
    "Сохранить лимит": "Save Limit",
    "Сохранить конфигурацию пула": "Save Pool Config",
    "Создать точку": "Create Checkpoint",
    "Откатить сюда": "Rollback Here",
    "Откат": "Rollback",
    "Настройки и Визуал": "Visual Studio",
    "Готово": "Done",
    "Проверка окружения": "Environment Check",
    "Сегодня": "Today",
    "Только что": "Just now",
    "Размышление и планирование": "Reasoning & Planning",
    "Опишите задачу или введите / для вызова команд...": "Describe a task or type / for commands...",
    "Архитектура и контракты": "Architecture & Contracts",
    "Написание и рефакторинг кода": "Coding & Refactoring",
    "Суд качества кода (/judge)": "Code Quality Court (/judge)",
    "Визуальный E2E-аудит (/audit)": "Visual E2E Audit (/audit)",
    "Проектирование": "Architecture",
    "Разработка": "Development",
    "Аудит кода": "Code Audit",
    "Запустить": "Run",
  },
};

const SOUND_SLOTS = [
  { id: "boot", label: "Запуск десктопа (Boot Intro)", desc: "Звук при сборке 3D-печати на старте" },
  { id: "click", label: "Клик по интерфейсу", desc: "Нажатие на пилюли и переключатели" },
  { id: "send", label: "Отправка задачи", desc: "Старт работы оркестратора по Enter" },
  { id: "step", label: "Завершение шага (read / bash)", desc: "Когда шаг агента загорается зелёным" },
  { id: "complete", label: "Ответ готов", desc: "Финал генерации ответа модели" },
  { id: "error", label: "Ошибка / Экстренный Стоп", desc: "Прерывание задачи или сбой теста" },
  { id: "mascot", label: "Голос / Клик по 2D-персонажу", desc: "Реакция компаньона на нажатие мышкой" },
];

const MASCOT_STATES = [
  { id: "idle", label: "Сидит / Спокоен (Idle)", desc: "Основное состояние, когда просто сидит на панели" },
  { id: "walk", label: "Ходьба (Walk)", desc: "Анимация прогулки вдоль грани окна" },
  { id: "jump", label: "Прыжок / Падение (Jump)", desc: "Когда подпрыгивает или падает после перетаскивания" },
  { id: "click", label: "Реакция на клик (Interact)", desc: "Эмоция при нажатии мышкой по персонажу" },
  { id: "working", label: "Режим кодинга (Agent Busy)", desc: "Анимация, пока CLI-агенты выполняют задачу" },
];

function playSoundEffect(slotId = "click", customAudioMap = {}, volume = 0.7) {
  try {
    const customSrc = customAudioMap?.[slotId]?.dataUrl;
    if (customSrc) {
      const audio = new Audio(customSrc);
      audio.volume = Math.min(1, Math.max(0, volume));
      audio.play().catch(() => {});
      return;
    }

    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    const v = 0.08 * volume;

    if (slotId === "click") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.04);
      gain.gain.setValueAtTime(v, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      osc.start(now);
      osc.stop(now + 0.045);
    } else if (slotId === "send" || slotId === "step") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(310, now);
      osc.frequency.exponentialRampToValueAtTime(690, now + 0.1);
      gain.gain.setValueAtTime(v, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (slotId === "complete") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.22);
      gain.gain.setValueAtTime(v, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (slotId === "error") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.linearRampToValueAtTime(110, now + 0.18);
      gain.gain.setValueAtTime(v, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    } else if (slotId === "boot") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.65);
      gain.gain.setValueAtTime(v * 1.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      osc.start(now);
      osc.stop(now + 0.75);
    } else if (slotId === "mascot") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.09);
      gain.gain.setValueAtTime(v, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  } catch {}
}

/* 2D companion with drag physics, gravity, and states */
function SmartCompanion({ cfg, isBusy, onSound }) {
  const [pos, setPos] = useState({ x: 68, y: 96 });
  const [state, setState] = useState("idle");
  const [dir, setDir] = useState(-1);
  const [dragging, setDragging] = useState(false);

  const behavior = cfg.mascotBehavior || "smart";

  useEffect(() => {
    if (!cfg.mascotEnabled) return;
    if (isBusy) setState("working");
    else setState("idle");
  }, [isBusy, cfg.mascotEnabled]);

  useEffect(() => {
    if (!cfg.mascotEnabled || dragging || isBusy || behavior === "sit_only") return;
    const decisionTimer = setInterval(() => {
      if (Math.random() < 0.72) {
        setState("idle");
      } else {
        setState("walk");
        setDir(Math.random() > 0.5 ? 1 : -1);
      }
    }, 4500);
    return () => clearInterval(decisionTimer);
  }, [cfg.mascotEnabled, dragging, isBusy, behavior]);

  useEffect(() => {
    if (!cfg.mascotEnabled || state !== "walk" || dragging) return;
    const stepTimer = setInterval(() => {
      setPos((p) => {
        let nx = p.x + dir * 0.14;
        if (nx > 82) {
          setDir(-1);
          nx = 82;
        } else if (nx < 26) {
          setDir(1);
          nx = 26;
        }
        return { ...p, x: nx };
      });
    }, 30);
    return () => clearInterval(stepTimer);
  }, [cfg.mascotEnabled, state, dir, dragging]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e) => {
      const xVw = Math.min(92, Math.max(5, (e.clientX / window.innerWidth) * 100));
      const yBottom = Math.min(window.innerHeight - 80, Math.max(96, window.innerHeight - e.clientY - 32));
      setPos({ x: xVw, y: yBottom });
    };
    const onUp = () => {
      setDragging(false);
      setState("jump");
      setPos((p) => ({ ...p, y: 96 }));
      setTimeout(() => setState(isBusy ? "working" : "idle"), 450);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging, isBusy]);

  if (!cfg.mascotEnabled) return null;

  const sprites = cfg.mascotSprites || {};
  const activeSprite = sprites[state]?.dataUrl || sprites.idle?.dataUrl || cfg.mascotGifUrl || null;

  return (
    <div
      onPointerDown={(e) => {
        e.preventDefault();
        setDragging(true);
        setState("jump");
      }}
      onClick={() => {
        if (dragging) return;
        onSound("mascot");
        setState("click");
        setPos((p) => ({ ...p, y: 128 }));
        setTimeout(() => setPos((p) => ({ ...p, y: 96 })), 260);
        setTimeout(() => setState(isBusy ? "working" : "idle"), 900);
      }}
      title="Перетащи мышкой или кликни"
      style={{
        position: "fixed",
        left: `${pos.x}vw`,
        bottom: `${pos.y}px`,
        zIndex: 35,
        cursor: dragging ? "grabbing" : "grab",
        userSelect: "none",
        transition: dragging ? "none" : "bottom 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.3)",
        transform: `scaleX(${dir})`,
        filter: "drop-shadow(0 8px 18px rgba(0,0,0,0.8))",
      }}
    >
      {activeSprite ? (
        <img
          src={activeSprite}
          alt={state}
          style={{
            width: `${cfg.mascotSize || 72}px`,
            height: `${cfg.mascotSize || 72}px`,
            objectFit: "contain",
            pointerEvents: "none",
          }}
        />
      ) : (
        <div
          style={{
            padding: "6px 12px",
            borderRadius: "999px",
            background: "rgba(18, 5, 12, 0.9)",
            border: "1px solid var(--line-strong)",
            color: "var(--bone)",
            font: "600 0.72rem/1 var(--mono)",
            transform: `scaleX(${dir})`,
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <span
            style={{
              width: "7px",
              height: "7px",
              borderRadius: "50%",
              background: state === "working" ? "var(--blood)" : "var(--s-done)",
              boxShadow: "0 0 8px currentColor",
            }}
          />
          <span>{state.toUpperCase()} · Загрузи GIF в настройках</span>
        </div>
      )}
    </div>
  );
}

/* Local file upload area with drag-and-drop and Explorer selection */
function AssetDropPicker({ category, currentAsset, accept, label, onSelectFile, onClear }) {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result;
      try {
        const {url} = await api("assets/upload", {category, filename:file.name, dataUrl});
        onSelectFile({ name:file.name, dataUrl:url, type:file.type });
      } catch (error) { window.alert(error.message); }
    };
    reader.readAsDataURL(file);
  };

  const openFolderInExplorer = async () => {
    try {
      await fetch("/api/assets/open-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category }),
      });
    } catch {}
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer?.files?.[0];
        if (f) handleFile(f);
      }}
      style={{
        padding: "10px 14px",
        borderRadius: "var(--km-radius, 14px)",
        border: `1px dashed ${dragOver ? "var(--blood)" : "var(--line-strong)"}`,
        background: dragOver ? "rgba(225, 18, 49, 0.14)" : "rgba(255, 255, 255, 0.025)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "10px",
        flexWrap: "wrap",
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        style={{ display: "none" }}
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ font: "600 0.82rem/1.2 var(--display)", color: "var(--bone)" }}>
          {currentAsset?.name ? `Файл: ${currentAsset.name}` : label}
        </div>
        <div style={{ fontSize: "0.74rem", color: "var(--smoke)", marginTop: "2px" }}>
          Перетащи файл из папки сюда или выбери с диска
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="pill solid"
          style={{ padding: "6px 13px", fontSize: "0.76rem" }}
        >
          Выбрать файл
        </button>

        <button
          type="button"
          onClick={openFolderInExplorer}
          className="pill ghost"
          style={{ padding: "6px 11px", fontSize: "0.75rem" }}
          title="Открыть папку ассетов в Проводнике"
        >
          <FolderGit2 size={13} />
          <span>Папка</span>
        </button>

        {currentAsset?.dataUrl && (
          <button
            type="button"
            onClick={onClear}
            className="pill ghost"
            style={{ width: "28px", height: "28px", padding: 0 }}
            title="Сбросить файл"
          >
            <Trash2 size={13} color="var(--blood)" />
          </button>
        )}
      </div>
    </div>
  );
}

function VisualConstructor({ isBusy, setNotice, onScene }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("frames");
  const [studioOpen, setStudioOpen] = useState(false);const studioFromChat=useRef(false);
  const [showSplash, setShowSplash] = useState(false);
  const [layoutEditMode, setLayoutEditMode] = useState(false);

  const [packName, setPackName] = useState("My Geass Theme");
  const [packAuthor, setPackAuthor] = useState("");
  const [packBusy, setPackBusy] = useState(false);
  const [packStatus, setPackStatus] = useState(null);
  const [packDragOver, setPackDragOver] = useState(false);
  const importPackRef = useRef(null);

  const DEFAULT_VISUAL_CFG = {
    bgMode: "3d",
    scene: null,
    wallpaperAsset: null,
    customBgUrl: "",
    accentColor: "#e11231",
    bgColor: "#0e0408",
    textColor: "#f1e9e4",
    glassOpacity: 0.64,
    glassBlur: 16,
    borderRadius: 20,
    pillRadius: 999,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#f1e9e4",
    borderOpacity: 0.15,
    glowIntensity: 0.55,
    sidebarSide: "left",
    buttonOffsets: {},
    fontPreset: "default",
    customFontAsset: null,
    fontSizeScale: 100,
    customCss: "",
    soundEnabled: true,
    soundVolume: 0.75,
    customSounds: {},
    bootSplashEnabled: true,
    bootMode: "3d",
    bootAsset: null,
    bootText: "KILLERMAXCLI EXTERM",
    mascotEnabled: false,
    mascotBehavior: "smart",
    mascotSize: 72,
    mascotSprites: {},
    lang: "ru",
  };

  const [cfg, setCfg] = useState(() => {
    try {
      const saved = localStorage.getItem("km_visual_cfg_v3");
      if (saved) return { ...DEFAULT_VISUAL_CFG, ...JSON.parse(saved) };
    } catch {}
    return DEFAULT_VISUAL_CFG;
  });

  useEffect(() => {
    const onOpen = () => setOpen(true);
    const onStudio = () => {studioFromChat.current=true;setTab("theme");setOpen(true);setStudioOpen(true);};
    window.addEventListener("km-open-visual", onOpen);
    window.addEventListener("km-open-studio", onStudio);
    return () => {window.removeEventListener("km-open-visual", onOpen);window.removeEventListener("km-open-studio", onStudio);};
  }, []);

  const scene = React.useMemo(() => {
    try {return cfg.scene ? normalizeScene(cfg.scene) : null;} catch {return null;}
  }, [cfg.scene]);
  useEffect(() => onScene(scene), [scene, onScene]);

  const editedKeys=useRef(new Set()),pendingVisual=useRef({}),visualSaving=useRef(null),visualRetry=useRef(null);
  const mounted=useRef(true);
  function flushVisual(){
    if(visualSaving.current)return visualSaving.current;
    if(!mounted.current||!Object.keys(pendingVisual.current).length)return Promise.resolve(true);
    let failed=false;
    visualSaving.current=(async()=>{
    try{
      while(mounted.current&&Object.keys(pendingVisual.current).length){
        const patch=pendingVisual.current;pendingVisual.current={};
        try{
          await api("visual-config",patch,{keepalive:new Blob([JSON.stringify(patch)]).size<60000});
        }catch(error){
          pendingVisual.current={...patch,...pendingVisual.current};
          failed=true;setNotice("Стиль пока не сохранён на диске. Повторяем после восстановления связи.");
          break;
        }
      }
    }finally{
      visualSaving.current=null;
      if(failed&&mounted.current){clearTimeout(visualRetry.current);visualRetry.current=setTimeout(flushVisual,1800);}
    }
    return !failed;
    })();return visualSaving.current;
  }
  useEffect(() => {
    mounted.current=true;
    api("visual-config").then(({config}) => {
      if(mounted.current){setCfg(prev=>({...prev,...config,...Object.fromEntries([...editedKeys.current].map(key=>[key,prev[key]]))}));
        const url=new URL(location.href);if(url.searchParams.get('studio')==='1'){url.searchParams.delete('studio');history.replaceState(null,'',url.pathname+url.search+url.hash);studioFromChat.current=true;setTab('theme');setOpen(true);setStudioOpen(true);}
      }
    }).catch(error => setNotice(error.message));
    return ()=>{mounted.current=false;clearTimeout(visualRetry.current);};
  }, []);
  useEffect(()=>{
    try{localStorage.setItem("km_visual_cfg_v3",JSON.stringify(cfg));}catch{}
  },[cfg]);


  const clearAllButtonDOMOffsets = () => {
    document.querySelectorAll("button[data-km-drag-key]").forEach(btn=>{btn.style.translate="";});
  };

  const updateCfg = (patch, replaceAll = false) => {
    const delta=replaceAll?{...DEFAULT_VISUAL_CFG,...patch}:patch;
    if (replaceAll || (patch.buttonOffsets && Object.keys(patch.buttonOffsets).length === 0)) clearAllButtonDOMOffsets();
    for(const key of Object.keys(delta))editedKeys.current.add(key);
    pendingVisual.current={...pendingVisual.current,...delta};
    setCfg(prev=>({...prev,...delta}));
    clearTimeout(visualRetry.current);return flushVisual();
  };

  function handleExportTheme() {
    const data = { format:"killermax-theme-v1", name:packName, author:packAuthor, settings:themeValues(cfg) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], {type:"application/json"}));
    const a = document.createElement("a");
    a.href = url;
    a.download = (packName.replace(/[^a-zа-яё0-9_-]+/gi,"-") || "theme") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    setPackStatus({type:"ok",text:"Настройки темы экспортированы."});
  }
  async function handleImportTheme(file) {
    if (!file) return;
    setPackBusy(true);
    try {
      if (file.size > 65536) throw new Error("Слишком большой файл темы.");
      const data = JSON.parse(await file.text());
      if (data.format !== "killermax-theme-v1") throw new Error("Неизвестный формат темы.");
      const patch = themeValues(data.settings);
      if (!Object.keys(patch).length) throw new Error("В файле нет настроек оформления.");
      updateCfg(patch);
      setPackStatus({type:"ok",text:"Тема применена."});
    } catch (error) { setPackStatus({type:"err",text:error.message}); }
    finally { setPackBusy(false); }
  }

  useEffect(() => {
    if (!cfg.customFontAsset?.dataUrl) return;
    let cancelled=false,font;
    try {
      font=new FontFace("KMCustomUserFont",`url(${cfg.customFontAsset.dataUrl})`);
      font.load().then(loaded=>{
        if(cancelled)return;
        document.fonts.add(loaded);
        document.documentElement.style.setProperty("--display", '"KMCustomUserFont", sans-serif');
        document.documentElement.style.setProperty("--text", '"KMCustomUserFont", sans-serif');
      }).catch(()=>{if(!cancelled)setNotice("Не удалось загрузить выбранный шрифт.");});
    }catch{setNotice("Не удалось прочитать выбранный шрифт.");}
    return ()=>{cancelled=true;if(font)document.fonts.delete(font);};
  }, [cfg.customFontAsset]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.kmSidebar=cfg.sidebarSide||"left";
    root.style.setProperty("--blood", cfg.accentColor || "#e11231");
    root.style.setProperty("--ink", cfg.bgColor || "#0e0408");
    root.style.setProperty("--bone", cfg.textColor || "#f1e9e4");

    const hex = (cfg.borderColor || "#f1e9e4").replace("#", "");
    const r = parseInt(hex.substring(0, 2) || "f1", 16);
    const g = parseInt(hex.substring(2, 4) || "e9", 16);
    const b = parseInt(hex.substring(4, 6) || "e4", 16);
    root.style.setProperty("--line", `rgba(${r}, ${g}, ${b}, ${cfg.borderOpacity ?? 0.15})`);
    root.style.setProperty("--line-strong", `${cfg.accentColor || "#e11231"}88`);

    if (!cfg.customFontAsset?.dataUrl) {
      if (cfg.fontPreset === "mono") {
        root.style.setProperty("--display", '"JetBrains Mono", monospace');
        root.style.setProperty("--text", '"JetBrains Mono", monospace');
      } else if (cfg.fontPreset === "clean") {
        root.style.setProperty("--display", '"Onest", "Inter", sans-serif');
        root.style.setProperty("--text", '"Inter", sans-serif');
      } else {
        root.style.setProperty("--display", '"Bricolage Grotesque", "Onest", sans-serif');
        root.style.setProperty("--text", '"Onest", "Inter", sans-serif');
      }
    }
    window.__KM_RESPONSE_LANG__ = cfg.lang;
  }, [cfg]);

  // Layout editing applies only to stable, non-destructive toolbar controls.
  // Never clear React's inline transforms or shift modal close/confirm/delete buttons.
  useEffect(()=>{
    const offsets=cfg.buttonOffsets||{};
    const selector='.km-action-header button, .km-composer button[aria-label]:not([aria-label="Стоп"])';
    const keyOf=b=>b?.getAttribute("aria-label")||b?.getAttribute("title")||"";
    const eligible=b=>b?.matches(selector)&&!b.hasAttribute("data-km-no-drag")&&keyOf(b);
    const bounded=(btn,x,y)=>{
      // Compute relative to the original (untranslated) position; leave a visible margin.
      const prev=btn.style.translate;btn.style.translate="";
      const r=btn.getBoundingClientRect();btn.style.translate=prev;
      const clamp=(n,lo,hi)=>lo>hi?0:Math.min(hi,Math.max(lo,n));
      return {x:Math.round(clamp(Number(x)||0,Math.max(-120,4-r.left),Math.min(120,innerWidth-4-r.right))),y:Math.round(clamp(Number(y)||0,Math.max(-100,4-r.top),Math.min(100,innerHeight-4-r.bottom)))};
    };
    const position=(btn,v)=>{btn.style.translate=v.x||v.y?v.x+"px "+v.y+"px":"";};
    const apply=()=>document.querySelectorAll(selector).forEach(btn=>{
      if(!eligible(btn))return;
      const key=keyOf(btn);btn.dataset.kmDragKey=key;
      const off=offsets[key]||offsets[btn.textContent?.trim()]||{x:0,y:0};
      if(btn.getClientRects().length)position(btn,innerWidth<=900||(!off.x&&!off.y)?{x:0,y:0}:bounded(btn,off.x,off.y));
    });
    apply();
    let frame=0;const refresh=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;apply();});};
    const observer=new MutationObserver(refresh);observer.observe(document.body,{childList:true,subtree:true});window.addEventListener("resize",refresh);
    let active=null,startX=0,startY=0,base={x:0,y:0},last={x:0,y:0};
    const down=e=>{
      if(!layoutEditMode||innerWidth<=900)return;const b=e.target.closest("button");if(!eligible(b))return;
      e.preventDefault();e.stopPropagation();active=b;startX=e.clientX;startY=e.clientY;
      const off=offsets[keyOf(b)]||offsets[b.textContent?.trim()]||{x:0,y:0};base=bounded(b,off.x,off.y);last=base;
    };
    const move=e=>{if(active){last=bounded(active,base.x+e.clientX-startX,base.y+e.clientY-startY);position(active,last);}};
    const up=()=>{if(!active)return;const key=keyOf(active);active=null;updateCfg({buttonOffsets:{...offsets,[key]:last}});};
    const cancel=()=>{if(active){position(active,base);active=null;}};
    const block=e=>{const btn=e.target.closest("button");if(layoutEditMode&&btn&&!btn.hasAttribute("data-km-no-drag")){e.preventDefault();e.stopPropagation();}};
    const key=e=>{if(layoutEditMode&&e.key==="Escape"){e.preventDefault();e.stopPropagation();cancel();setLayoutEditMode(false);}};
    if(layoutEditMode){window.addEventListener("pointerdown",down,true);window.addEventListener("pointermove",move,true);window.addEventListener("pointerup",up,true);window.addEventListener("pointercancel",cancel,true);window.addEventListener("click",block,true);window.addEventListener("keydown",key,true);}
    return ()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener("resize",refresh);window.removeEventListener("pointerdown",down,true);window.removeEventListener("pointermove",move,true);window.removeEventListener("pointerup",up,true);window.removeEventListener("pointercancel",cancel,true);window.removeEventListener("click",block,true);window.removeEventListener("keydown",key,true);};
  },[layoutEditMode,cfg.buttonOffsets]);

  // Local translation preserves original labels so switching back to Russian restores them immediately.
  useEffect(() => {
    const localDict = cfg.lang === "en" ? { ...UI_TRANSLATIONS.en, ...ENGLISH_UI } : UI_TRANSLATIONS[cfg.lang] || {};

    const syncLanguage = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const writeNode = (node,value) => {
        node.__kmLast=value;
        if(node.nodeValue!==value)node.nodeValue=value;
      };
      let node;
      while ((node = walker.nextNode())) {
        if (node.parentElement?.closest(".km-selectable, pre, code")) continue;
        if (node.parentElement?.closest("aside [data-km-session-title]") && !["Новый диалог", "New Session"].includes(node.__kmOrig?.trim() || node.nodeValue?.trim())) continue;
        // React may update the same text node (for example 93.5% or a balance).
        // The last translation is not the original after a React render.
        if (node.__kmOrig === undefined || node.nodeValue !== node.__kmLast) node.__kmOrig=node.nodeValue;
        node.__kmLast=node.nodeValue;
        const orig=node.__kmOrig?.trim();
        if(!orig || orig.length<2)continue;
        if(cfg.lang==="ru"){writeNode(node,node.__kmOrig);continue;}
        if(Object.hasOwn(localDict,orig))writeNode(node,node.__kmOrig.replace(orig,localDict[orig]));
        else writeNode(node,node.__kmOrig);
      }
      document.querySelectorAll("input[placeholder], textarea[placeholder]").forEach(el=>{
        const current=el.getAttribute("placeholder");
        if(el.__kmOrigPh===undefined||current!==el.__kmLastPh)el.__kmOrigPh=current;
        const value=cfg.lang==="ru"?el.__kmOrigPh:localDict[el.__kmOrigPh]||el.__kmOrigPh;
        el.__kmLastPh=value;if(current!==value)el.setAttribute("placeholder",value);
      });
      // Localize exact, app-owned accessibility labels and tooltips, not user input.
      document.querySelectorAll("[aria-label], [title]").forEach(el => {
        for (const attr of ["aria-label","title"]) {
          if (!el.hasAttribute(attr)) continue;
          const current=el.getAttribute(attr);
          el.__kmAttr ||= {}; const old=el.__kmAttr[attr];
          const orig=old && current===old.last ? old.orig : current;
          const value=cfg.lang==="ru"?orig:localDict[orig]||orig;
          el.__kmAttr[attr]={orig,last:value}; if(current!==value)el.setAttribute(attr,value);
        }
      });

    };

    syncLanguage();
    const obs = new MutationObserver(() => syncLanguage());
    obs.observe(document.body, { childList: true, characterData: true, subtree: true });
    return () => obs.disconnect();
  }, [cfg.lang]);

  useEffect(() => {
    if (!cfg.soundEnabled) return;
    const onClick = (e) => {
      if (e.target.closest("button")) playSoundEffect("click", cfg.customSounds, cfg.soundVolume);
    };
    window.addEventListener("click", onClick);
    return () => window.removeEventListener("click", onClick);
  }, [cfg.soundEnabled, cfg.customSounds, cfg.soundVolume]);

  // Play the startup 3D intro only once per application launch, not when restoring a checkpoint.
  useEffect(() => {
    if (cfg.bootSplashEnabled && !matchMedia("(prefers-reduced-motion: reduce)").matches && !sessionStorage.getItem("km_booted_once")) {
      sessionStorage.setItem("km_booted_once", "1");
      setShowSplash(true);
      if (cfg.soundEnabled) playSoundEffect("boot", cfg.customSounds, cfg.soundVolume);
    }
  }, []);

  const activeWallpaperSrc = cfg.wallpaperAsset?.dataUrl || cfg.customBgUrl;
  const bWidth = cfg.borderWidth ?? 1;
  const bStyle = cfg.borderStyle || "solid";
  const bRadius = cfg.borderRadius ?? 20;
  const pRadius = cfg.pillRadius ?? 999;

  return (
    <>
      <style>{`
        html, body, #root {
          background-color: ${cfg.bgColor || "#0e0408"} !important;
          font-size: ${cfg.fontSizeScale || 100}% !important;
        }
        .km-app { background-color: ${cfg.bgColor} !important; }
        main { order: 1 !important; }
        .glass-panel {
          background: rgba(14, 4, 8, ${cfg.glassOpacity ?? 0.64}) !important;
          backdrop-filter: blur(${cfg.glassBlur ?? 16}px) saturate(135%) !important;
          -webkit-backdrop-filter: blur(${cfg.glassBlur ?? 16}px) saturate(135%) !important;
          border-width: ${bWidth}px !important;
          border-style: ${bStyle} !important;
          border-radius: ${bRadius}px !important;
        }
        aside.glass-panel {
          border-radius: 0px !important;
          display: ${cfg.sidebarSide === "hidden" ? "none" : "flex"} !important;
          order: ${cfg.sidebarSide === "right" ? 2 : 0} !important;
          border-right: ${cfg.sidebarSide === "left" ? `${bWidth}px ${bStyle} var(--line)` : "none"} !important;
          border-left: ${cfg.sidebarSide === "right" ? `${bWidth}px ${bStyle} var(--line)` : "none"} !important;
        }
        header.glass-panel {
          border-radius: 0px !important;
          border-bottom: ${bWidth}px ${bStyle} var(--line) !important;
        }
        .glass {
          backdrop-filter: blur(${cfg.glassBlur ?? 16}px) saturate(140%) !important;
          -webkit-backdrop-filter: blur(${cfg.glassBlur ?? 16}px) saturate(140%) !important;
          border: ${bWidth}px ${bStyle} var(--line) !important;
          border-radius: ${bRadius}px !important;
        }
        .pill, .pill.ghost, .tag-pill {
          border-radius: ${pRadius}px !important;
        }
        .pill.ghost, .tag-pill {
          border: ${bWidth}px ${bStyle} var(--line) !important;
        }
        .pill.solid {
          box-shadow: 0 14px 34px -10px ${cfg.accentColor || "#e11231"}${Math.round((cfg.glowIntensity ?? 0.55) * 255).toString(16).padStart(2, "0")} !important;
        }
        ${layoutEditMode ? `button[data-km-drag-key] { outline: 1px dashed var(--blood) !important; cursor: move !important; }` : ""}
      `}</style>

      {cfg.bgMode === "3d" && scene?.placement !== "wall" && <SceneBackground accentColor={cfg.accentColor} bgColor={cfg.bgColor}/> }
      {cfg.bgMode !== "3d" && (
        <div style={{ position: "fixed", inset: 0, zIndex: 1, pointerEvents: "none", background: cfg.bgColor || "#0e0408" }}>
          {cfg.bgMode === "custom" &&
            activeWallpaperSrc &&
            (cfg.wallpaperAsset?.type?.startsWith("video") || /\.mp4|\.webm/i.test(activeWallpaperSrc) ? (
              <video src={activeWallpaperSrc} autoPlay loop muted style={{ width: "100%", height: "100%", objectFit: "cover", opacity: 0.55 }} />
            ) : (
              <img src={activeWallpaperSrc} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", opacity: 0.55 }} />
            ))}
          <div className="vignette" />
        </div>
      )}

      {layoutEditMode && (
        <div
          className="glass"
          style={{
            position: "fixed",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            maxWidth:"90vw",flexWrap:"wrap",justifyContent:"center",
            zIndex: 180,
            padding: "8px 16px",
            background: "rgba(18, 5, 12, 0.96)",
            border: "1px solid var(--blood)",
            display: "flex",
            alignItems: "center",
            gap: "12px",
            boxShadow: "0 12px 32px rgba(0,0,0,0.85)",
          }}
        >
          <span className="state-badge" style={{ "--c": "var(--blood)", fontSize: "0.8rem" }}>
            Режим конструктора: перетаскивай выделенные кнопки (Esc — выход)
          </span>
          <button type="button" data-km-no-drag="true" onClick={() => updateCfg({ buttonOffsets: {} })} className="pill ghost" style={{ padding: "5px 11px", fontSize: "0.74rem" }}>
            Сбросить позиции
          </button>
          <button type="button" data-km-no-drag="true" onClick={() => setLayoutEditMode(false)} className="pill solid" style={{ padding: "5px 13px", fontSize: "0.74rem" }}>
            Готово
          </button>
        </div>
      )}

      {showSplash && (
        <BootSequence3D
          onComplete={() => setShowSplash(false)}
          bootText={cfg.bootText || "KILLERMAXCLI EXTERM"}
          customMediaUrl={cfg.bootMode === "custom" ? cfg.bootAsset?.dataUrl : null}
        />
      )}

      <SmartCompanion cfg={cfg} isBusy={isBusy} onSound={(slot) => cfg.soundEnabled && playSoundEffect(slot, cfg.customSounds, cfg.soundVolume)} />

      {studioOpen && <React.Suspense fallback={<div role="status" style={{position:"fixed",inset:0,zIndex:18000,display:"grid",placeItems:"center",background:"#19141a",color:"#fff3ec"}}><span>Открываю мастерскую… <button className="pill ghost" onClick={()=>setStudioOpen(false)}>Назад</button></span></div>}>
        <Studio lang={cfg.lang} initial={scene || preset(0,cfg.lang)} close={()=>{setStudioOpen(false);if(studioFromChat.current)setOpen(false);}} save={async next=>{if(!await updateCfg({scene:next}))throw new Error("Сцена ожидает сохранения. Проверьте соединение и повторите.");}} apply={async next=>{
          if(!await updateCfg({scene:next}))throw new Error("Сцена ожидает сохранения. Проверьте соединение и повторите.");
          setStudioOpen(false);
          setOpen(false);
          setNotice("Сцена сохранена");
        }}/>
      </React.Suspense>}
      <ModalShell
        isOpen={open && !studioOpen}
        onClose={() => setOpen(false)}
        icon={<Settings size={18} color="var(--blood)" />}
        title="Оформление приложения"
        width="840px"
        headerActions={
          <div style={{ display: "flex", gap: "5px", marginLeft: "6px", flexWrap: "wrap" }}>
            {[
              { id: "frames", label: "Размеры и рамки", desc:"Положение панели, размер и прозрачность кнопок и рамок." },
              { id: "theme", label: "Фон, 2D и 3D", desc:"Мастерская сцен, обои, заставка запуска." },
              { id: "fonts", label: "Шрифт и язык", desc:"Шрифт, размер текста и язык ответов." },
              { id: "sounds", label: "Звуки", desc:"Звуки событий и громкость." },
              { id: "mascot", label: "2D-персонаж", desc:"Анимированный персонаж и спрайты его состояний." },
              { id: "export", label: "Экспорт / Импорт", desc:"Сохранить или загрузить тему JSON." },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                data-km-no-drag="true"
                onClick={() => setTab(t.id)} aria-pressed={tab===t.id} title={t.desc}
                className={tab === t.id ? "pill solid" : "pill ghost"}
                style={{ padding: "5px 11px", fontSize: "0.73rem" }}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
        footer={
          <div style={{ display: "flex", justifyContent: "space-between", width: "100%", alignItems: "center" }}>
            <button type="button" data-km-no-drag="true" onClick={() => {if(window.confirm("Вернуть стандартное оформление? Текущие визуальные настройки будут заменены.")) updateCfg(DEFAULT_VISUAL_CFG,true);}} className="pill ghost" style={{ padding: "7px 14px", fontSize: "0.76rem" }}>
              Сбросить визуал по умолчанию
            </button>
            <button data-km-no-drag="true" onClick={() => setOpen(false)} className="pill solid">
              Готово
            </button>
          </div>
        }
      >
        <p className="km-context-help">Изменения оформления сохраняются автоматически. В мастерской сцен нажми «Применить», чтобы сохранить композицию.</p>
        {tab === "frames" && (
          <>
            <div style={{ padding: "14px 16px", borderRadius: "16px", background: "rgba(225, 18, 49, 0.08)", border: "1px solid var(--line-strong)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "14px" }}>
              <div>
                <div style={{ font: "700 0.96rem/1.2 var(--display)", color: "var(--bone)" }}>
                  Свободное перемещение кнопок мышкой (Drag & Drop UI)
                </div>
                <div style={{ fontSize: "0.8rem", color: "var(--smoke)", marginTop: "3px" }}>
                  В режиме перетаскивания кнопки не срабатывают при отпускании мыши.
                </div>
              </div>
              <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
                <button type="button" data-km-no-drag="true" onClick={() => updateCfg({ buttonOffsets: {} })} className="pill ghost" style={{ padding: "8px 12px", fontSize: "0.76rem" }}>
                  Сброс позиций
                </button>
                <button type="button" data-km-no-drag="true" onClick={() => { if(innerWidth<=900){setNotice("Перетаскивание кнопок доступно в широком окне Desktop.");return;}setLayoutEditMode(true);setOpen(false); }} className="pill solid" style={{ padding: "8px 16px", fontSize: "0.8rem" }}>
                  Двигать кнопки мышкой
                </button>
              </div>
            </div>

            <div>
              <div style={{ font: "600 0.8rem/1 var(--display)", color: "var(--smoke)", marginBottom: "8px" }}>
                Расположение боковой панели (Sidebar)
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                {[
                  { id: "left", label: "Слева (Стандарт)" },
                  { id: "right", label: "Справа" },
                  { id: "hidden", label: "Скрыть панель" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    data-km-no-drag="true"
                    onClick={() => updateCfg({ sidebarSide: s.id })}
                    className={(cfg.sidebarSide || "left") === s.id ? "pill solid" : "pill ghost"}
                    style={{ flex: 1, padding: "9px 0" }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ paddingTop: "14px", borderTop: "1px solid var(--line)", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px 22px" }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ fontSize: "0.8rem", color: "var(--smoke)" }}>Закруглённость рамок</span>
                  <span style={{ fontFamily: "var(--mono)", fontSize: "0.78rem" }}>{cfg.borderRadius ?? 20}px</span>
                </div>
                <input aria-label="Радиус рамок"  type="range" min="0" max="36" step="2" value={cfg.borderRadius ?? 20} onChange={(e) => updateCfg({ borderRadius: parseInt(e.target.value, 10) })} style={{ width: "100%", accentColor: "var(--blood)" }} />
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ fontSize: "0.8rem", color: "var(--smoke)" }}>Закруглённость кнопок</span>
                  <span style={{ fontFamily: "var(--mono)", fontSize: "0.78rem" }}>{(cfg.pillRadius ?? 999) > 40 ? "999px" : `${cfg.pillRadius}px`}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="50"
                  step="2"
                  value={(cfg.pillRadius ?? 999) > 50 ? 50 : cfg.pillRadius}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    updateCfg({ pillRadius: v >= 48 ? 999 : v });
                  }}
                  style={{ width: "100%", accentColor: "var(--blood)" }}
                />
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ fontSize: "0.8rem", color: "var(--smoke)" }}>Толщина обводки</span>
                  <span style={{ fontFamily: "var(--mono)", fontSize: "0.78rem" }}>{cfg.borderWidth ?? 1}px</span>
                </div>
                <input aria-label="Толщина рамки"  type="range" min="0" max="4" step="0.5" value={cfg.borderWidth ?? 1} onChange={(e) => updateCfg({ borderWidth: parseFloat(e.target.value) })} style={{ width: "100%", accentColor: "var(--blood)" }} />
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ fontSize: "0.8rem", color: "var(--smoke)" }}>Прозрачность обводки</span>
                  <span style={{ fontFamily: "var(--mono)", fontSize: "0.78rem" }}>{Math.round((cfg.borderOpacity ?? 0.15) * 100)}%</span>
                </div>
                <input aria-label="Прозрачность рамки"  type="range" min="0.02" max="0.9" step="0.03" value={cfg.borderOpacity ?? 0.15} onChange={(e) => updateCfg({ borderOpacity: parseFloat(e.target.value) })} style={{ width: "100%", accentColor: "var(--blood)" }} />
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ fontSize: "0.8rem", color: "var(--smoke)" }}>Размытие стекла (Blur)</span>
                  <span style={{ fontFamily: "var(--mono)", fontSize: "0.78rem" }}>{cfg.glassBlur ?? 16}px</span>
                </div>
                <input aria-label="Размытие стекла"  type="range" min="0" max="40" step="2" value={cfg.glassBlur ?? 16} onChange={(e) => updateCfg({ glassBlur: parseInt(e.target.value, 10) })} style={{ width: "100%", accentColor: "var(--blood)" }} />
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                  <span style={{ fontSize: "0.8rem", color: "var(--smoke)" }}>Затемнение панелей</span>
                  <span style={{ fontFamily: "var(--mono)", fontSize: "0.78rem" }}>{Math.round((cfg.glassOpacity ?? 0.64) * 100)}%</span>
                </div>
                <input aria-label="Прозрачность стекла"  type="range" min="0.1" max="0.98" step="0.04" value={cfg.glassOpacity ?? 0.64} onChange={(e) => updateCfg({ glassOpacity: parseFloat(e.target.value) })} style={{ width: "100%", accentColor: "var(--blood)" }} />
              </div>
            </div>

            <div style={{ paddingTop: "14px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
              <div style={{ display: "flex", gap: "6px" }}>
                {[{ id: "solid", label: "Сплошная" }, { id: "dashed", label: "Пунктир" }, { id: "dotted", label: "Точки" }, { id: "double", label: "Двойная" }].map((st) => (
                  <button key={st.id} type="button" data-km-no-drag="true" onClick={() => updateCfg({ borderStyle: st.id })} className={(cfg.borderStyle || "solid") === st.id ? "pill solid" : "pill ghost"} style={{ padding: "6px 12px", fontSize: "0.76rem" }}>
                    {st.label}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", color: "var(--smoke)" }}>
                  <span>Акцент</span>
                  <input type="color" value={cfg.accentColor || "#e11231"} onChange={(e) => updateCfg({ accentColor: e.target.value })} style={{ width: "26px", height: "26px", border: "none", background: "none", cursor: "pointer" }} />
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", color: "var(--smoke)" }}>
                  <span>Рамки</span>
                  <input type="color" value={cfg.borderColor || "#f1e9e4"} onChange={(e) => updateCfg({ borderColor: e.target.value })} style={{ width: "26px", height: "26px", border: "none", background: "none", cursor: "pointer" }} />
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", color: "var(--smoke)" }}>
                  <span>Фон</span>
                  <input type="color" value={cfg.bgColor || "#0e0408"} onChange={(e) => updateCfg({ bgColor: e.target.value })} style={{ width: "26px", height: "26px", border: "none", background: "none", cursor: "pointer" }} />
                </label>
              </div>
            </div>
          </>
        )}

        {tab === "theme" && (
          <>
            <section className="ks-launcher">
              <div><span className="ks-launcher-icon"><Sparkles size={24}/></span></div>
              <div><h3>Мастерская сцен</h3><p>Создавай свои композиции из 2D и 3D-слоёв: модели GLB, спрайты, геометрия, освещение и движение.</p>
              <small>{scene ? scene.name + " • " + scene.layers.length + " слоёв" : "Стандартная сцена"}</small></div>
              <div className="ks-launcher-actions"><button type="button" data-km-no-drag="true" className="pill solid" onClick={()=>{studioFromChat.current=false;setStudioOpen(true);}}>Открыть мастерскую</button>
              {scene && <button type="button" data-km-no-drag="true" className="pill ghost" onClick={()=>updateCfg({scene:null})}>Стандартная сцена</button>}</div>
            </section>
            <div>
              <div style={{ font: "600 0.82rem/1 var(--display)", color: "var(--smoke)", marginBottom: "8px" }}>Фон рабочего пространства</div>
              <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
                {[{ id: "3d", label: "3D Geass Сцена" }, { id: "custom", label: "Свой файл (GIF / Видео / Арт)" }, { id: "minimal", label: "Чистый фон" }].map((m) => (
                  <button key={m.id} type="button" data-km-no-drag="true" onClick={() => updateCfg({ bgMode: m.id })} className={cfg.bgMode === m.id ? "pill solid" : "pill ghost"} style={{ flex: 1, padding: "9px 0" }}>
                    {m.label}
                  </button>
                ))}
              </div>
              {cfg.bgMode === "custom" && (
                <AssetDropPicker category="wallpapers" currentAsset={cfg.wallpaperAsset} accept="image/*,video/mp4,video/webm" label="Обои не выбраны" onSelectFile={(asset) => updateCfg({ wallpaperAsset: asset })} onClear={() => updateCfg({ wallpaperAsset: null })} />
              )}
            </div>

            <div style={{ paddingTop: "14px", borderTop: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: "10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ font: "700 0.94rem/1.2 var(--display)", color: "var(--bone)" }}>Анимация загрузки десктопа (Boot Sequence)</div>
                  <div style={{ fontSize: "0.8rem", color: "var(--smoke)", marginTop: "2px" }}>Играет только при открытии программы.</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <button type="button" data-km-no-drag="true" onClick={() => { setShowSplash(true); if (cfg.soundEnabled) playSoundEffect("boot", cfg.customSounds, cfg.soundVolume); }} className="pill solid" style={{ padding: "6px 14px", fontSize: "0.76rem" }}>
                    ▶ Запустить 3D-интро
                  </button>
                  <input type="checkbox" checked={cfg.bootSplashEnabled} onChange={(e) => updateCfg({ bootSplashEnabled: e.target.checked })} style={{ width: "18px", height: "18px", accentColor: "var(--blood)" }} />
                </div>
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button type="button" data-km-no-drag="true" onClick={() => updateCfg({ bootMode: "3d" })} className={cfg.bootMode !== "custom" ? "pill solid" : "pill ghost"} style={{ flex: 1, padding: "8px 0" }}>3D Сборка Печати</button>
                <button type="button" data-km-no-drag="true" onClick={() => updateCfg({ bootMode: "custom" })} className={cfg.bootMode === "custom" ? "pill solid" : "pill ghost"} style={{ flex: 1, padding: "8px 0" }}>Свой видео / GIF файл</button>
              </div>
              {cfg.bootMode === "custom" && (
                <AssetDropPicker category="boot" currentAsset={cfg.bootAsset} accept="image/*,video/mp4,video/webm" label="Загрузочная GIF или MP4" onSelectFile={(asset) => updateCfg({ bootAsset: asset })} onClear={() => updateCfg({ bootAsset: null })} />
              )}
            </div>
          </>
        )}

        {tab === "fonts" && (
          <>
            <div>
              <div style={{ font: "600 0.82rem/1 var(--display)", color: "var(--smoke)", marginBottom: "8px" }}>Загрузить свой файл шрифта (.ttf, .otf, .woff, .woff2)</div>
              <AssetDropPicker category="fonts" currentAsset={cfg.customFontAsset} accept=".ttf,.otf,.woff,.woff2,font/*" label="Шрифт с компьютера не выбран" onSelectFile={(asset) => updateCfg({ customFontAsset: asset })} onClear={() => updateCfg({ customFontAsset: null })} />
            </div>

            <div style={{ paddingTop: "12px", borderTop: "1px solid var(--line)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                <span style={{ fontSize: "0.8rem", color: "var(--smoke)" }}>Шрифтовой пресет и масштаб</span>
                <span style={{ fontFamily: "var(--mono)", fontSize: "0.78rem" }}>{cfg.fontSizeScale || 100}%</span>
              </div>
              <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
                {[{ id: "default", label: "Bricolage + Onest" }, { id: "clean", label: "Inter Geometric" }, { id: "mono", label: "JetBrains Mono" }].map((f) => (
                  <button key={f.id} type="button" data-km-no-drag="true" onClick={() => updateCfg({ fontPreset: f.id, customFontAsset: null })} className={!cfg.customFontAsset && cfg.fontPreset === f.id ? "pill solid" : "pill ghost"} style={{ flex: 1, padding: "8px 0" }}>
                    {f.label}
                  </button>
                ))}
              </div>
              <input aria-label="Масштаб текста"  type="range" min="85" max="120" step="5" value={cfg.fontSizeScale || 100} onChange={(e) => updateCfg({ fontSizeScale: parseInt(e.target.value, 10) })} style={{ width: "100%", accentColor: "var(--blood)" }} />
            </div>

            <div style={{ paddingTop: "12px", borderTop: "1px solid var(--line)" }}>
              <div style={{ font: "600 0.82rem/1 var(--display)", color: "var(--smoke)", marginBottom: "8px" }}>Язык ответов и основных элементов интерфейса</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "8px" }}>
                {[{ id: "ru", label: "Русский" }, { id: "en", label: "English" }, { id: "zh", label: "中文" }, { id: "ja", label: "日本語" }, { id: "de", label: "Deutsch" }].map((l) => (
                  <button key={l.id} type="button" data-km-no-drag="true" onClick={() => updateCfg({ lang: l.id })} className={cfg.lang === l.id ? "pill solid" : "pill ghost"} style={{ padding: "9px 0" }}>
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {tab === "sounds" && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "10px", borderBottom: "1px solid var(--line)" }}>
              <span style={{ font: "700 0.94rem/1.2 var(--display)", color: "var(--bone)" }}>Звуковая панель событий (7 слотов)</span>
              <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <input aria-label="Громкость звуков"  type="range" min="0.1" max="1" step="0.05" value={cfg.soundVolume ?? 0.75} onChange={(e) => updateCfg({ soundVolume: parseFloat(e.target.value) })} style={{ width: "90px", accentColor: "var(--blood)" }} />
                <input type="checkbox" checked={cfg.soundEnabled} onChange={(e) => updateCfg({ soundEnabled: e.target.checked })} style={{ width: "18px", height: "18px", accentColor: "var(--blood)" }} />
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {SOUND_SLOTS.map((slot) => {
                const customFile = cfg.customSounds?.[slot.id];
                return (
                  <div key={slot.id} style={{ padding: "9px 12px", borderRadius: "12px", border: "1px solid var(--line)", background: "rgba(255,255,255,0.02)", display: "grid", gridTemplateColumns: "1fr auto", alignItems: "center", gap: "12px" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ font: "700 0.88rem/1.1 var(--display)", color: "var(--bone)" }}>{slot.label}</span>
                        <span className="tag-pill" style={{ fontSize: "0.68rem", padding: "2px 8px" }}>{customFile ? customFile.name : "Стандартный"}</span>
                      </div>
                      <div style={{ fontSize: "0.74rem", color: "var(--smoke)", marginTop: "2px" }}>{slot.desc}</div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <button type="button" data-km-no-drag="true" onClick={() => playSoundEffect(slot.id, cfg.customSounds, cfg.soundVolume)} className="pill ghost" style={{ padding: "5px 10px", fontSize: "0.74rem" }}>▶ Тест</button>
                      <label className="pill solid" style={{ padding: "5px 12px", fontSize: "0.74rem", cursor: "pointer" }}>
                        <span>Свой файл</span>
                        <input type="file" accept="audio/*" style={{ display: "none" }} onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const r = new FileReader();
                          r.onload = () => updateCfg({ customSounds: { ...(cfg.customSounds || {}), [slot.id]: { name: f.name, dataUrl: r.result } } });
                          r.readAsDataURL(f);
                        }} />
                      </label>
                      {customFile && (
                        <button type="button" data-km-no-drag="true" onClick={() => { const n = { ...(cfg.customSounds || {}) }; delete n[slot.id]; updateCfg({ customSounds: n }); }} className="pill ghost" style={{ width: "26px", height: "26px", padding: 0 }}>
                          <Trash2 size={12} color="var(--blood)" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === "mascot" && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "10px", borderBottom: "1px solid var(--line)" }}>
              <div>
                <div style={{ font: "700 0.94rem/1.2 var(--display)", color: "var(--bone)" }}>Интерактивный 2D-Компаньон</div>
                <div style={{ fontSize: "0.78rem", color: "var(--smoke)", marginTop: "2px" }}>Спрайты под каждое состояние и перетаскивание мышкой.</div>
              </div>
              <input type="checkbox" checked={cfg.mascotEnabled} onChange={(e) => updateCfg({ mascotEnabled: e.target.checked })} style={{ width: "18px", height: "18px", accentColor: "var(--blood)" }} />
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              {[{ id: "smart", label: "Умный" }, { id: "sit_only", label: "Только сидит" }, { id: "active", label: "Активный" }].map((b) => (
                <button key={b.id} type="button" data-km-no-drag="true" onClick={() => updateCfg({ mascotBehavior: b.id })} className={(cfg.mascotBehavior || "smart") === b.id ? "pill solid" : "pill ghost"} style={{ flex: 1, padding: "8px 6px", fontSize: "0.76rem" }}>
                  {b.label}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {MASCOT_STATES.map((st) => {
                const currentSprite = cfg.mascotSprites?.[st.id];
                return (
                  <div key={st.id} style={{ padding: "9px 12px", borderRadius: "12px", border: "1px solid var(--line)", background: "rgba(255,255,255,0.02)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      {currentSprite?.dataUrl ? (
                        <img src={currentSprite.dataUrl} alt={st.id} style={{ width: "32px", height: "32px", objectFit: "contain", borderRadius: "6px" }} />
                      ) : (
                        <div style={{ width: "32px", height: "32px", borderRadius: "6px", border: "1px dashed var(--line-strong)", display: "grid", placeItems: "center", font: "700 0.6rem/1 var(--mono)", color: "var(--smoke)" }}>GIF</div>
                      )}
                      <div>
                        <div style={{ font: "700 0.86rem/1.1 var(--display)", color: "var(--bone)" }}>{st.label}</div>
                        <div style={{ fontSize: "0.73rem", color: "var(--smoke)" }}>{currentSprite?.name || st.desc}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <label className="pill solid" style={{ padding: "5px 11px", fontSize: "0.74rem", cursor: "pointer" }}>
                        <span>Выбрать GIF/PNG</span>
                        <input type="file" accept="image/gif,image/png,image/webp" style={{ display: "none" }} onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const r = new FileReader();
                          r.onload = () => updateCfg({ mascotEnabled: true, mascotSprites: { ...(cfg.mascotSprites || {}), [st.id]: { name: f.name, dataUrl: r.result } } });
                          r.readAsDataURL(f);
                        }} />
                      </label>
                      {currentSprite && (
                        <button type="button" data-km-no-drag="true" onClick={() => { const n = { ...(cfg.mascotSprites || {}) }; delete n[st.id]; updateCfg({ mascotSprites: n }); }} className="pill ghost" style={{ width: "26px", height: "26px", padding: 0 }}>
                          <Trash2 size={12} color="var(--blood)" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {tab === "export" && (
          <>
            {packStatus && (
              <div style={{ padding: "11px 16px", borderRadius: "14px", border: `1px solid ${packStatus.type === "ok" ? "rgba(85,201,143,0.45)" : "var(--line-strong)"}`, background: packStatus.type === "ok" ? "rgba(85,201,143,0.1)" : "rgba(225,18,49,0.12)", color: "var(--bone)", font: "500 0.85rem/1.35 var(--text)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                <span className="state-badge" style={{ "--c": packStatus.type === "ok" ? "var(--s-done)" : "var(--blood)" }}>{packStatus.text}</span>
                <button type="button" data-km-no-drag="true" onClick={() => setPackStatus(null)} className="pill ghost" style={{ width: "26px", height: "26px", padding: 0 }}><X size={13} /></button>
              </div>
            )}
            <div style={{ padding: "16px", borderRadius: "16px", border: "1px solid var(--line)", background: "rgba(255,255,255,0.025)", display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ font: "700 0.98rem/1.2 var(--display)", color: "var(--bone)" }}>Сохранить и поделиться темой (.json)</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 220px auto", gap: "10px", alignItems: "center" }}>
                <input type="text" value={packName} onChange={(e) => setPackName(e.target.value)} placeholder="Название темы..." style={{ padding: "10px 14px", borderRadius: "999px", background: "rgba(14,4,8,0.82)", border: "1px solid var(--line)", color: "var(--bone)", font: "500 0.86rem/1 var(--text)", outline: "none" }} />
                <input type="text" value={packAuthor} onChange={(e) => setPackAuthor(e.target.value)} placeholder="Автор..." style={{ padding: "10px 14px", borderRadius: "999px", background: "rgba(14,4,8,0.82)", border: "1px solid var(--line)", color: "var(--smoke)", font: "500 0.84rem/1 var(--display)", outline: "none" }} />
                <button type="button" data-km-no-drag="true" disabled={packBusy} onClick={handleExportTheme} className="pill solid" style={{ padding: "10px 18px" }}>
                  <Check size={14} />
                  <span>{packBusy ? "Сохранение..." : "Экспорт .json"}</span>
                </button>
              </div>
            </div>
            <div
              onDragOver={(e) => { e.preventDefault(); setPackDragOver(true); }}
              onDragLeave={() => setPackDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setPackDragOver(false); const f = e.dataTransfer?.files?.[0]; if (f) handleImportTheme(f); }}
              style={{ padding: "26px 20px", borderRadius: "18px", border: `1px dashed ${packDragOver ? "var(--blood)" : "var(--line-strong)"}`, background: packDragOver ? "rgba(225,18,49,0.14)" : "rgba(14,4,8,0.55)", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: "10px" }}
            >
              <input ref={importPackRef} type="file" accept=".json" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) handleImportTheme(f); }} />
              <div style={{ font: "700 1.02rem/1.2 var(--display)", color: "var(--bone)" }}>Импортировать тему (.json)</div>
              <div style={{ fontSize: "0.82rem", color: "var(--smoke)", maxWidth: "46ch" }}>Перетащи файл .json сюда или выбери с диска. Переносятся цвета, шрифт и размеры. Файлы и пользовательский CSS остаются на устройстве.</div>
              <button type="button" data-km-no-drag="true" disabled={packBusy} onClick={() => importPackRef.current?.click()} className="pill solid" style={{ marginTop: "4px", padding: "10px 22px" }}>
                <FolderGit2 size={15} />
                <span>{packBusy ? "Проверка..." : "Выбрать файл .json"}</span>
              </button>
            </div>
          </>
        )}
      </ModalShell>
    </>
  );
}



export default function App() {
  const [notice,setNotice] = useState("");
  const [serverOnline,setServerOnline]=useState(apiOnline);
  useEffect(()=>{const changed=e=>setServerOnline(e.detail.online);window.addEventListener('km-api-connection',changed);return()=>window.removeEventListener('km-api-connection',changed);},[]);
  const [sidebarOpen,setSidebarOpen] = useState(false);
  const [helpOpen,setHelpOpen] = useState(false);
  const [scene,setScene] = useState(null);
  const [teamOpen,setTeamOpen] = useState(false);
  const [setupOpen,setSetupOpen] = useState(false);
  const openSetup=()=>{setSidebarOpen(false);setSetupOpen(true);};
  const [teamSettings,setTeamSettings] = useState(null);
  const openTeamCheck = () => {setTeamOpen(true);api("team").then(setTeamSettings).catch(error=>setNotice(error.message));};
  const [status,setStatus] = useState({});
  const [targetMode,setTargetMode] = useState("team");
  const [modelsOpen,setModelsOpen] = useState(false);
  const [usageOpen,setUsageOpen] = useState(false);
  const [rolesOpen,setRolesOpen] = useState(false);
  const [durerOpen,setDurerOpen] = useState(false);
  const [diffModalOpen,setDiffModalOpen] = useState(false);
  const [roleTab,setRoleTab] = useState("personas");
  const [checkpoints,setCheckpoints] = useState([]);
  const [newCpLabel,setNewCpLabel] = useState("");
  const [judgeScore,setJudgeScore] = useState(null);
  const [watchdogActive,setWatchdogActive] = useState(false);
  const [uncommittedDiff,setUncommittedDiff] = useState("");
  const [isBusy,setIsBusy] = useState(false);
  const [savingPoint,setSavingPoint] = useState(false);
  const feedRef = useRef(null);
  const activeMsgRef = useRef(null);
  const {sessions,setSessions,activeSession,activeId,setActiveId,newSession,deleteSession,
    clearSession,loading,historyError,retry} = useDialogs(setNotice,activeMsgRef);
  const {leadAccount,coderAccount,leadReasoning,setLeadReasoning,coderReasoning,setCoderReasoning,leadModelsList,coderModelsList,modelsLoading,modelsError,leadCli,setLeadCli,leadModel,setLeadModel,
    coderCli,setCoderCli,coderModel,setCoderModel,savingConfig,budget,setBudget,usageLoading,
    showUsageEmail,setShowUsageEmail,usageData,usageError,ensembleMode,setEnsembleMode,poolState,setPoolState,
    rolesConfig,setRolesConfig,savedRoles,restoreSettings,refreshSettings,fetchUsage,fetchModels,handleSaveConfig} = useSettings(setNotice,engineToTool,modelsOpen||usageOpen||rolesOpen||setupOpen);

  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  },[activeSession?.messages]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(()=>setNotice(""),6500);
    return () => clearTimeout(timeout);
  },[notice]);
  useEffect(() => {
    const escape = e => { if (e.key==="Escape") setSidebarOpen(false); };
    window.addEventListener("keydown",escape);
    api("status").then(data=>{setStatus(data);setWatchdogActive(data.watchdogActive);}).catch(error=>setNotice(error.message));
    refreshCheckpoints();
    return () => window.removeEventListener("keydown",escape);
  },[]);

  useEffect(() => {
    if (!watchdogActive) return;
    let cancelled = false, timer, last;
    const poll = async () => {
      try {
        const {active,result} = await api("watchdog");
        if (cancelled) return;
        setWatchdogActive(active);
        if (result?.finishedAt && result.finishedAt !== last) {
          last = result.finishedAt;
          setNotice(result.passed ? "Тесты прошли" : "Тесты не прошли. " + result.output.slice(-350));
        }
      } catch (error) {
        if (!cancelled) {setWatchdogActive(false); setNotice(error.message);}
      }
      if (!cancelled) timer = setTimeout(poll, 2500);
    };
    poll();
    return () => {cancelled=true; clearTimeout(timer);};
  },[watchdogActive]);

  const expand = detail => window.dispatchEvent(new CustomEvent("km-open-expansion",{detail}));
  const draft = detail => window.dispatchEvent(new CustomEvent("km-draft",{detail}));
  const openUsage = async () => {try {await refreshSettings();setUsageOpen(true);fetchUsage();} catch(e){setNotice(e.message);}};
  const openModels = async () => {try {await refreshSettings();setModelsOpen(true);fetchModels();} catch(e){setNotice(e.message);}};
  const openRoles = async () => {try {await refreshSettings();setRolesOpen(true);}catch(e){setNotice(e.message);}};
  async function refreshCheckpoints() {
    try {
      const {checkpoints} = await api("checkpoints");
      setCheckpoints(checkpoints);
      return checkpoints;
    } catch (error) {setNotice(error.message);return [];}
  }
  async function toggleWatchdog() {
    try {
      const {active} = await api("watchdog",{enabled:!watchdogActive});
      setWatchdogActive(active);
      setNotice(active ? "Автозапуск тестов включён" : "Автозапуск тестов выключен");
    } catch (error) {setNotice(error.message);}
  }
  async function handleCreateCheckpoint(label) {
    if (savingPoint) return;
    setSavingPoint(true);
    try {
      const {snapshot} = await api("checkpoint",{label:label?.trim()});
      setNewCpLabel("");
      await refreshCheckpoints();
      setNotice("Снимок сохранён · #" + snapshot.id);
    } catch (error) {setNotice(error.message);}
    finally {setSavingPoint(false);}
  }
  async function handleRollback(id) {
    if (savingPoint) return;
    if (!id) { setNotice("Сначала создай снимок"); return; }
    if (!window.confirm("Восстановить файлы из снимка #" + id + "? Текущее состояние сохранится в отдельном снимке.")) return;
    setSavingPoint(true);
    try {
      const result = await api("undo/" + encodeURIComponent(id),{});
      setDurerOpen(false);
      setUncommittedDiff("");
      setNotice("Файлы восстановлены. Предыдущее состояние в снимке #" + result.backupId);
    } catch (error) {setNotice(error.message);}
    finally {await refreshCheckpoints(); setSavingPoint(false);}
  }
  async function openDiff() {
    try {
      const result = await api("diff");
      setUncommittedDiff(result.diff || (status.branch ? "Нет изменений" : "Нет изменений для сравнения. Без Git сначала создай снимок."));
      setDiffModalOpen(true);
    } catch (error) {setNotice(error.message);}
  }
  async function handleRunAudit() {
    setNotice("Проверяю интерфейс…");
    try {
      const {result} = await api("audit",{});
      setNotice(result.passed ? "Аудит завершён без ошибок" : result.errors.join(" · ").slice(0,600));
    } catch (error) {setNotice(error.message);}
  }
  async function handleAbort() {
    try {const result=await api("abort",{sessionId:activeMsgRef.current||activeSession?.id});if(!result.aborted)setNotice("No active shared task.");}
    catch (error) {setNotice(error.message);}
  }
  async function handleSendMessage({content,target}) {
    if (target === "deepwork") {expand({name:"deepwork",goal:content});return;}
    if (activeMsgRef.current || !content.trim()) return;
    if(activeSession?.busy) {setNotice('This session is running in another MAX window.');return;}
    const sid = activeSession?.id;if(!sid){setNotice("Нет открытого диалога. Создайте новый.");return;}
    const id = crypto.randomUUID();
    activeMsgRef.current = sid;
    setIsBusy(true);
    const mutate = update => setSessions(list => list.map(s => s.id !== sid ? s : update(s)));
    const replace = message => mutate(s => ({...s,messages:s.messages.map(m=>m.id===id?message:m)}));
    mutate(s => ({...s,
      title:!s.messages.length ? content.slice(0,65) : s.title,
      updatedAt:"Только что",
      messages:[...s.messages,{id:crypto.randomUUID(),role:"user",content},
        {id,role:"assistant",agent:target,agentLabel:"KillerMax",content:"Задача выполняется…",isStreaming:true}],
    }));
    try {
      const data = await api("task",{sessionId:sid,prompt:content,mode:target,lang:window.__KM_RESPONSE_LANG__ || "ru"});
      if (!data.message?.content) throw new Error("Сервер не вернул ответ.");
      replace(data.message);
      if (data.title) mutate(s => ({...s,title:data.title}));
    } catch (error) {
      setNotice(error.message);
      replace({id,role:"assistant",agentLabel:"KillerMax",content:error.message});
    } finally {
      try {const {session}=await api('sessions/'+encodeURIComponent(sid)); mutate(s=>({...s,...sessionView(session)}));}catch{}
      activeMsgRef.current=null;setIsBusy(false);
    }
  }
  function handleSlashCommand(raw) {
    const cmd = raw.split(/\s/)[0].toLowerCase();
    const arg = raw.slice(cmd.length).trim();
    switch (cmd) {
      case "/coder": case "/lead": case "/team": case "/ensemble":
        if (arg) handleSendMessage({content:arg,target:cmd.slice(1)});
        else setTargetMode(cmd.slice(1));
        break;
      case "/models":openModels();break;
      case "/usage":openUsage();break;
      case "/roles":openRoles();break;
      case "/setup":case "/connect":case "/settings":openSetup();break;
      case "/durer":refreshCheckpoints();setDurerOpen(true);break;
      case "/checkpoint":handleCreateCheckpoint(arg);break;
      case "/undo":refreshCheckpoints().then(list => handleRollback(arg || list[0]?.id));break;
      case "/diff":openDiff();break;
      case "/court":case "/judge":expand("court");break;
      case "/audit":handleRunAudit();break;
      case "/stop":handleAbort();break;
      case "/clear":clearSession();break;
      case "/help":setHelpOpen(true);break;
      case "/studio":window.dispatchEvent(new CustomEvent("km-open-studio"));break;
      case "/teamcheck":openTeamCheck();break;
      case "/visual":window.dispatchEvent(new CustomEvent("km-open-visual"));break;
      case "/plugins":case "/skills":expand("skills");break;
      case "/deepwork":expand({name:"deepwork",goal:arg});break;
      case "/docs":
        if (!arg) draft("/docs ");
        else if (window.confirm("Открыть поиск документации на MDN по запросу «" + arg + "»?"))
          window.open("https://developer.mozilla.org/ru/search?q=" + encodeURIComponent(arg),"_blank","noopener,noreferrer");
        break;
      default:setNotice("Неизвестная команда " + cmd);draft(raw);
    }
    return true;
  }
  return (
    <div className={sidebarOpen ? "km-app km-open" : "km-app"} style={{display:"flex",width:"100vw",height:"100dvh",overflow:"hidden",position:"relative"}}>
      <CoreStyles />
      <VisualConstructor isBusy={isBusy} setNotice={setNotice} onScene={setScene} />
      {setupOpen && <SetupPanel ModalShell={ModalShell} close={()=>setSetupOpen(false)} onSaved={refreshSettings} onOpenRoles={openRoles} onOpenModels={openModels} onOpenUsage={openUsage} onOpenVisual={()=>window.dispatchEvent(new CustomEvent("km-open-visual"))} onOpenStudio={()=>window.dispatchEvent(new CustomEvent("km-open-studio"))} onOpenDiagnostics={openTeamCheck}/>}
      {teamOpen && <TeamPanel ModalShell={ModalShell} close={()=>setTeamOpen(false)} settings={teamSettings} setSettings={setTeamSettings}/>}
      {scene && <LiveArt scene={scene} placement="corner"/>}
      <ToolsPanel ModalShell={ModalShell} isBusy={isBusy||activeSession?.busy} sessionId={activeSession?.id} setJudgeScore={setJudgeScore} setNotice={setNotice}/>
      {notice && <button className="km-notice" role="status" onClick={()=>setNotice("")}>{notice}　×</button>}
      <button className="km-menu-toggle" aria-label="Диалоги" aria-expanded={sidebarOpen} onClick={()=>setSidebarOpen(!sidebarOpen)}>☰</button>
      {sidebarOpen && <button aria-label="Закрыть список диалогов" className="km-shade" onClick={()=>setSidebarOpen(false)}/>}
      <Sidebar workspacePath={status.workspace || "…"} branch={status.branch} sessions={sessions} activeSessionId={activeId}
        onSelectSession={id=>{setActiveId(id);setSidebarOpen(false);}}
        onNewSession={()=>{newSession();setSidebarOpen(false);}}
        onDeleteSession={deleteSession} onOpenSettings={openSetup} onCloseSidebar={()=>setSidebarOpen(false)}/>
      <main style={{flex:1,display:"flex",flexDirection:"column",height:"100%",position:"relative",zIndex:2,minWidth:0}}>
        {scene && <LiveArt scene={scene} placement="wall"/>}
        <Header onOpenSettings={openSetup} onHelp={()=>setHelpOpen(true)} onTeamCheck={openTeamCheck} title={activeSession?.title} messageCount={activeSession?.messages?.length} onOpenUsage={openUsage} onSnapshots={()=>handleSlashCommand("/durer")}/>
        {!serverOnline&&<div role="status" className="km-server-reconnect">Локальный сервер MAX недоступен. Ожидаем восстановления; диалоги и настройки не сбрасываются.</div>}
        <div ref={feedRef} className="km-feed" style={{flex:1,overflowY:"auto",display:"flex",flexDirection:"column",position:"relative"}}>
          {loading ? <div className="km-loading">{historyError ? <button className="pill ghost" onClick={retry}>Повторить загрузку</button> : "Загрузка истории…"}</div> :
           !activeSession?.messages?.length ? <WelcomeView scene={scene} leadCli={leadCli} coderCli={coderCli} onOpenSettings={openSetup} onSelectPrompt={text=>text.startsWith("/")?handleSlashCommand(text):draft(text)}/> :
           <div style={{padding:"20px 0",display:"flex",flexDirection:"column",gap:"6px"}}>
             {activeSession.messages.map(msg=><MessageItem key={msg.id} message={msg}/>)}
           </div>}
        </div>
        {activeSession?.busy && !isBusy && <div role="status" className="km-loading">Сессия выполняется в другом окне MAX <button type="button" className="pill ghost" onClick={handleAbort}>Стоп</button></div>}
        {!loading && <Composer target={targetMode} setTarget={setTargetMode}
          activePool={rolesConfig.slice(0,poolState.count)} leadCli={leadCli} coderCli={coderCli}
          judgeScore={judgeScore} checkpoints={checkpoints} watchdogActive={watchdogActive}
          onOpenModels={openModels} onOpenUsage={openUsage} onOpenRoles={openRoles}
          onOpenDurer={()=>handleSlashCommand("/durer")} onOpenDiffModal={openDiff}
          onRunJudge={()=>expand("court")} onRunAudit={handleRunAudit} onRollback={handleRollback}
          onToggleWatchdog={toggleWatchdog} onSendMessage={handleSendMessage} onSlashCommand={handleSlashCommand}
          onAbort={handleAbort} onDocsSearch={q=>handleSlashCommand("/docs "+q)} isBusy={isBusy}/>}
      </main>


      <ModalShell isOpen={helpOpen} onClose={()=>setHelpOpen(false)} title="Как пользоваться KillerMaxCLI" icon={<BookOpen size={18}/>} width="760px">
        <p className="km-context-help">Введи задачу в поле чата, выбери режим запуска и нажми «Отправить». Для настроек и локальных проверок не нужно посылать сообщение модели.</p>
        <div className="km-help-grid">
          {[
            ["/setup","Подключить оба CLI","Пошагово проверьте установку, вход и модель каждой роли."],
            ["/models","Модели двух CLI","Выбрать движок и модель для архитектора Lead и исполнителя Coder."],
            ["/roles","Роли и ансамбль","Настроить инструкции ролей и состав параллельной команды."],
            ["/teamcheck","Проверить два CLI","Локальный тест передачи плана и подсчёт входных токенов. Без запросов к моделям."],
            ["/durer","Снимки файлов","Сохранить состояние проекта и при необходимости восстановить его."],
            ["/judge","Проверка кода","Найти типовые дефекты в изменениях, не запрашивая модель."],
            ["/deepwork","Глубокая работа","Цикл выполнения задачи с ограничением времени и бюджета."],
            ["/usage","Лимиты и баланс","Посмотреть доступные данные аккаунтов и задать бюджет ансамбля."],
            ["/skills","Расширения","Добавить инструкции проекта и управлять доступными плагинами."],
            ["/visual","Оформление","Цвета, фон, звук, шрифты, персонажи."],
            ["/studio","Мастерская сцен","Создать собственную 2D/3D-сцену из слоёв, объектов и спрайтов."]
          ].map(([command,name,desc])=><button type="button" className="km-help-card" key={command} onClick={()=>{setHelpOpen(false);handleSlashCommand(command);}}><strong>{name}</strong><span>{desc}</span><code>{command}</code></button>)}
        </div>
      </ModalShell>
      {/* MODAL 1: MODEL SELECTION (/models) */}
      <ModalShell
        isOpen={modelsOpen}
        onClose={() => {restoreSettings(); setModelsOpen(false);}}
        icon={<Sparkles size={18} color="var(--s-dev)" />}
        title="Выбор моделей и движков (/models)"
        headerActions={<button type="button" className="pill ghost" onClick={fetchModels} disabled={modelsLoading}><RefreshCw size={13}/>{modelsLoading?"Обновляю…":"Обновить каталог"}</button>}
        footer={
          <button
            onClick={async () => {if (await handleSaveConfig("models")) setModelsOpen(false);}}
            disabled={savingConfig || !savedRoles}
            className="pill solid"
          >
            {savingConfig ? "Сохранение..." : "Применить"}
          </button>
        }
      >
        <p className="km-context-help">Архитектор планирует работу, разработчик выполняет её. Выбери модель в каждом списке и нажми «Применить». Каталог показывает обнаруженные модели; цена и доступность генерации отдельно не проверяются.</p>
        {modelsLoading&&<p role="status">Получаю каталог CLI…</p>}
        {modelsError&&<p role="alert">{modelsError}</p>}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <span className="state-badge" style={{ "--c": "var(--s-dev)", font: "700 0.96rem/1 var(--display)" }}>
              Lead — архитектор
            </span>
            {leadCli ? <span className="tag-pill">{leadCli}</span> : null}
          </div>
          <div style={{ borderBottom: "1px solid var(--line)" }}>
          <ReasoningSlider id="lead-model-reasoning" account={leadAccount} tool={leadCli} model={leadModel} meta={leadModelsList.find(m=>m.id===leadModel)?.reasoning} value={leadReasoning} disabled={modelsLoading||savingConfig} onChange={setLeadReasoning}/>
            {leadModelsList.map((m) => {
              const active = leadModel === m.id || leadModel === m.label || leadModel === m.name;
              return (
                <button type="button" className="km-model-row" aria-pressed={active} disabled={m.availability==="missing"}
                  key={(m.engine||"")+":"+m.id}
                  onClick={() => {
                    if(leadModel!==m.id)setLeadReasoning("default");
                    setLeadModel(m.id);
                    if (m.engine) setLeadCli(m.engine);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "12px 10px",
                    borderTop: "1px solid var(--line)",
                    cursor: "pointer",
                    background: active ? "rgba(125, 180, 255, 0.08)" : "transparent",
                  }}
                >
                  <div>
                    <div style={{ font: "700 0.94rem/1.2 var(--display)", color: "var(--bone)" }}>{m.label || m.name || m.id}</div>
                    {m.note ? <div style={{ fontSize: "0.82rem", color: "var(--smoke)", marginTop: "2px" }}>{m.note}</div> : null}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    {m.engine ? <span className="tag-pill">{m.engine}</span> : null}
                    {m.availability==="missing"?<span className="km-model-state kt-warn">Нет в каталоге</span>:m.availability==="listed"?<span className="km-model-state kt-ok">В каталоге</span>:m.availability==="unknown"?<span className="km-model-state">Не проверено</span>:null}
                    {active && <Check size={16} color="var(--s-dev)" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
            <span className="state-badge" style={{ "--c": "var(--blood)", font: "700 0.96rem/1 var(--display)" }}>
              Coder — разработчик
            </span>
            {coderCli ? <span className="tag-pill">{coderCli}</span> : null}
          </div>
          <div style={{ borderBottom: "1px solid var(--line)" }}>
          <ReasoningSlider id="coder-model-reasoning" account={coderAccount} tool={coderCli} model={coderModel} meta={coderModelsList.find(m=>m.id===coderModel)?.reasoning} value={coderReasoning} disabled={modelsLoading||savingConfig} onChange={setCoderReasoning}/>
            {coderModelsList.map((m) => {
              const active = coderModel === m.id || coderModel === m.label || coderModel === m.name;
              return (
                <button type="button" className="km-model-row" aria-pressed={active} disabled={m.availability==="missing"}
                  key={(m.engine||"")+":"+m.id}
                  onClick={() => {
                    if(coderModel!==m.id)setCoderReasoning("default");
                    setCoderModel(m.id);
                    if (m.engine) setCoderCli(m.engine);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "12px 10px",
                    borderTop: "1px solid var(--line)",
                    cursor: "pointer",
                    background: active ? "rgba(225, 18, 49, 0.1)" : "transparent",
                  }}
                >
                  <div>
                    <div style={{ font: "700 0.94rem/1.2 var(--display)", color: "var(--bone)" }}>{m.label || m.name || m.id}</div>
                    {m.note ? <div style={{ fontSize: "0.82rem", color: "var(--smoke)", marginTop: "2px" }}>{m.note}</div> : null}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    {m.engine ? <span className="tag-pill">{m.engine}</span> : null}
                    {m.availability==="missing"?<span className="km-model-state kt-warn">Нет в каталоге</span>:m.availability==="listed"?<span className="km-model-state kt-ok">В каталоге</span>:m.availability==="unknown"?<span className="km-model-state">Не проверено</span>:null}
                    {active && <Check size={16} color="var(--blood)" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

      </ModalShell>
      {/* MODAL 2: QUOTAS, LIMITS, AND API BALANCE (/usage) */}
      <ModalShell
        isOpen={usageOpen}
        width="850px"
        onClose={() => {restoreSettings(); setUsageOpen(false);}}
        icon={<Activity size={18} color="var(--s-beta)" />}
        title="Квоты, лимиты и баланс API (/usage)"
        headerActions={
          <button
            type="button"
            onClick={fetchUsage} disabled={usageLoading}
            className="pill ghost"
            style={{ padding: "5px 12px", fontSize: "0.76rem" }}
          >
            <RefreshCw size={12} style={{ animation: usageLoading ? "kmSpin 0.8s linear infinite" : "none" }} />
            <span>{usageLoading ? "Обновление..." : "Обновить"}</span>
          </button>
        }
        footer={
          <button
            onClick={async () => {if (await handleSaveConfig("budget")) setUsageOpen(false);}}
            disabled={savingConfig || !savedRoles}
            className="pill solid"
          >
            Сохранить бюджет
          </button>
        }
      >
        <UsageDashboard data={usageData} loading={usageLoading} error={usageError} showEmail={showUsageEmail} onToggleEmail={()=>setShowUsageEmail(v=>!v)} maskEmail={maskEmail}/>

        <div style={{ paddingTop: "14px", borderTop: "1px solid var(--line)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
            <span style={{ font: "600 0.85rem/1 var(--display)", color: "var(--smoke)" }}>
              Бюджет ансамбля
            </span>
            <span style={{ font: "700 0.9rem/1 var(--mono)", color: "var(--s-beta)" }}>${budget}</span>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            {["0.01", "0.025", "0.05", "0.1", "0.5"].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setBudget(val)}
                className={budget === val ? "pill solid" : "pill ghost"}
                style={{ flex: 1, padding: "9px 0" }}
              >
                ${val}
              </button>
            ))}
          </div>
          <p style={{color:"var(--smoke)",fontSize:".84rem",lineHeight:1.55}}>Если CLI не сообщает стоимость, применяется оценка. Фактические расходы могут быть выше.</p>
        </div>
      </ModalShell>

      {/* MODAL 3: ROLES AND ENSEMBLE (/roles) */}
      <ModalShell
        isOpen={rolesOpen}
        onClose={() => { restoreSettings(savedRoles); setRolesOpen(false); }}
        icon={<SlidersVertical size={18} color="var(--blood)" />}
        title="Настройка ролей и ансамбля CLI (/roles)"
        width="760px"
        headerActions={
          <div style={{ display: "flex", gap: "6px", marginLeft: "8px" }}>
            <button
              type="button"
              onClick={() => setRoleTab("ensemble")}
              className={roleTab === "ensemble" ? "pill solid" : "pill ghost"}
              style={{ padding: "5px 14px", fontSize: "0.78rem" }}
            >
              Пул ансамбля (2–5 CLI)
            </button>
            <button
              type="button"
              onClick={() => setRoleTab("personas")}
              className={roleTab === "personas" ? "pill solid" : "pill ghost"}
              style={{ padding: "5px 14px", fontSize: "0.78rem" }}
            >
              Роли и промпты ({rolesConfig.length})
            </button>
          </div>
        }
        footer={
          <button
            onClick={async () => { if (await handleSaveConfig("roles")) setRolesOpen(false); }}
            disabled={savingConfig || !savedRoles}
            className="pill solid"
          >
            Сохранить конфигурацию пула
          </button>
        }
      >
        <p className="km-context-help">{roleTab==="ensemble"?"Ансамбль запускает несколько CLI параллельно. Здесь задаётся состав, число участников и лимиты.": "Роли определяют, кто планирует и кто реализует задачу. Промпт — постоянное правило поведения агента, а не текущая задача."}</p>
        {(() => {
          const DEFAULT_MODEL_BY_CLI = DEFAULT_CLI_MODELS;
          const updatePoolState = (patch) => setPoolState(prev => ({...prev, ...patch}));

          const setPoolExactCount = (num) => {
  if (rolesConfig.length < num) {
    const extra = [
      { id: "reviewer", title: "Code Reviewer", cli: "Claude Code", model: "claude-sonnet-4-6", prompt: "Проверяй код на баги и регрессии." },
      { id: "security", title: "Security Auditor", cli: "Codex", model: "codex-o4-mini", prompt: "Ищи уязвимости и ошибки безопасности." },
      { id: "qa", title: "QA & Tests", cli: "Kimi Work CLI", model: "kimi-k2.5-thinking", prompt: "Проверяй покрытие тестами." },
    ];
    const next = [...rolesConfig];
    for (const role of extra) {
      if (next.length >= num) break;
      if (!next.some(r => r.id === role.id)) next.push({...role, isCustom:true});
    }
    setRolesConfig(next);
  }
  updatePoolState({ count: num });
};

          /* Custom glass-styled dropdown instead of the native select control */
          const renderGlassSelect = (menuKey, currentVal, items, onSelect, accent = false, align = "right") => {
            const isOpen = poolState.openMenu === menuKey;
            const currentObj = items.find((i) => i.value === currentVal) || { label: currentVal };

            return (
              <div style={{ position: "relative", display: "inline-flex" }}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updatePoolState({ openMenu: isOpen ? null : menuKey });
                  }}
                  className="pill ghost"
                  style={{
                    padding: "6px 13px",
                    fontSize: "0.8rem",
                    color: "var(--bone)",
                    background: accent || isOpen ? "rgba(225, 18, 49, 0.12)" : "rgba(255, 255, 255, 0.045)",
                    borderColor: accent || isOpen ? "var(--line-strong)" : "var(--line)",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <span>{currentObj.label}</span>
                  <ChevronDown
                    size={13}
                    style={{
                      color: accent ? "var(--blood)" : "var(--smoke)",
                      transform: isOpen ? "rotate(180deg)" : "none",
                      transition: "transform 0.18s var(--ease)",
                    }}
                  />
                </button>

                {isOpen && (
                  <div
                    className="glass"
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: "absolute",
                      top: "calc(100% + 6px)",
                      [align]: 0,
                      minWidth: "205px",
                      background: "rgba(18, 5, 12, 0.97)",
                      border: "1px solid var(--line-strong)",
                      borderRadius: "14px",
                      padding: "5px",
                      boxShadow: "0 16px 40px rgba(0, 0, 0, 0.85), 0 0 20px rgba(225, 18, 49, 0.15)",
                      animation: "kmModalIn 0.14s var(--ease) both",
                      zIndex: 90,
                      display: "flex",
                      flexDirection: "column",
                      gap: "2px",
                    }}
                  >
                    {items.map((item) => {
                      const active = item.value === currentVal;
                      return (
                        <div
                          key={item.value}
                          onClick={() => {
                            onSelect(item.value);
                            updatePoolState({ openMenu: null });
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "10px",
                            padding: "8px 11px",
                            borderRadius: "9px",
                            cursor: "pointer",
                            font: active ? "700 0.82rem/1.1 var(--display)" : "500 0.82rem/1.1 var(--display)",
                            color: active ? "var(--bone)" : "var(--smoke)",
                            background: active ? "rgba(225, 18, 49, 0.18)" : "transparent",
                            transition: "background-color 0.15s, color 0.15s",
                          }}
                          onMouseEnter={(e) => {
                            if (!active) {
                              e.currentTarget.style.background = "rgba(255, 255, 255, 0.06)";
                              e.currentTarget.style.color = "var(--bone)";
                            }
                          }}
                          onMouseLeave={(e) => {
                            if (!active) {
                              e.currentTarget.style.background = "transparent";
                              e.currentTarget.style.color = "var(--smoke)";
                            }
                          }}
                        >
                          <span>{item.label}</span>
                          {active && <Check size={13} color="var(--blood)" />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          };

          const cliOptions = CLI_ENGINES.map((eng) => ({ value: eng, label: eng }));
          const roleOptions = rolesConfig.map((r) => ({
            value: r.id,
            label: `${r.title}${r.isCustom ? " · Кастомная" : ""}`,
          }));

          const poolSize = poolState.count || 3;
          const isExperimental = poolSize >= 4;
          const activeSlots = rolesConfig.slice(0, poolSize);
          const canDeleteRole = rolesConfig.length > 2;

          const handleCliChange = (roleId, nextCli) => {
            const autoModel = DEFAULT_MODEL_BY_CLI[nextCli] || "default-model";
            setRolesConfig((prev) =>
              prev.map((r) => (r.id === roleId ? { ...r, cli: nextCli, tool:engineToTool(nextCli), model: autoModel, reasoningEffort:null } : r))
            );
            if (roleId === "lead") {
              setLeadCli(nextCli);
              setLeadModel(autoModel);
            } else if (roleId === "coder") {
              setCoderCli(nextCli);
              setCoderModel(autoModel);
            }
          };

          const handleSwapSlotRole = (slotIdx, selectedRoleId) => {
            const targetIdx = rolesConfig.findIndex((r) => r.id === selectedRoleId);
            if (targetIdx === -1 || targetIdx === slotIdx) return;
            const copy = [...rolesConfig];
            const temp = copy[slotIdx];
            copy[slotIdx] = copy[targetIdx];
            copy[targetIdx] = temp;
            setRolesConfig(copy);
          };

          const handleAddCustomRole = () => {
            const title = (poolState.newTitle || "").trim();
            if (!title) return;
            const cli = poolState.newCli || "Antigravity";
            const model = DEFAULT_MODEL_BY_CLI[cli] || "gemini-3.8-flash-high";
            const prompt =
              (poolState.newPrompt || "").trim() ||
              `Ты выполняешь роль «${title}». Действуй строго в рамках архитектуры проекта и проверяй инварианты.`;

            const newRole = {
              id: `custom-${Date.now()}`,
              title,
              cli,
              model,
              prompt,
              isCustom: true,
            };

            setRolesConfig((prev) => [...prev, newRole]);
            updatePoolState({ adding: false, newTitle: "", newPrompt: "", openMenu: null });
          };

          const handleDeleteRole = (roleId) => {
            if (rolesConfig.length <= 2) return;
            const next = rolesConfig.filter((r) => r.id !== roleId);
            setRolesConfig(next);
            if (poolSize > next.length) {
              updatePoolState({ count: Math.max(2, next.length) });
            }
          };

          return (
            <div
              onClick={() => poolState.openMenu && updatePoolState({ openMenu: null })}
              style={{ display: "flex", flexDirection: "column", gap: "20px" }}
            >
              {roleTab === "ensemble" ? (
                <>
                  {/* 1. Ensemble collaboration mode */}
                  <div>
                    <div style={{ font: "600 0.8rem/1 var(--display)", color: "var(--smoke)", marginBottom: "8px" }}>
                      Режим координации ансамбля
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                      <div
                        onClick={() => setEnsembleMode("parallel")}
                        style={{
                          padding: "12px 16px",
                          borderRadius: "14px",
                          cursor: "pointer",
                          border: `1px solid ${ensembleMode === "parallel" ? "var(--line-strong)" : "var(--line)"}`,
                          background:
                            ensembleMode === "parallel" ? "rgba(225, 18, 49, 0.12)" : "rgba(255, 255, 255, 0.025)",
                          transition: "all 0.2s var(--ease)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <span style={{ font: "700 0.94rem/1 var(--display)", color: "var(--bone)" }}>
                            Parallel · Параллельный
                          </span>
                          {ensembleMode === "parallel" && <Check size={15} color="var(--blood)" />}
                        </div>
                        <div style={{ fontSize: "0.8rem", color: "var(--smoke)", marginTop: "5px", lineHeight: 1.35 }}>
                          Одновременное выполнение подзадач участниками пула с мультиплексированием вывода.
                        </div>
                      </div>

                      <div
                        onClick={() => setEnsembleMode("consensus")}
                        style={{
                          padding: "12px 16px",
                          borderRadius: "14px",
                          cursor: "pointer",
                          border: `1px solid ${ensembleMode === "consensus" ? "var(--line-strong)" : "var(--line)"}`,
                          background:
                            ensembleMode === "consensus" ? "rgba(225, 18, 49, 0.12)" : "rgba(255, 255, 255, 0.025)",
                          transition: "all 0.2s var(--ease)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <span style={{ font: "700 0.94rem/1 var(--display)", color: "var(--bone)" }}>
                            Consensus · Консилиум
                          </span>
                          {ensembleMode === "consensus" && <Check size={15} color="var(--blood)" />}
                        </div>
                        <div style={{ fontSize: "0.8rem", color: "var(--smoke)", marginTop: "5px", lineHeight: 1.35 }}>
                          Участники отвечают независимо. Первый агент объединяет ответы и отмечает разногласия.
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 2. Choose the number of active CLI engines */}
                  <div style={{ paddingTop: "14px", borderTop: "1px solid var(--line)" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px" }}>
                      <div
                        style={{
                          padding: "12px 14px",
                          borderRadius: "14px",
                          border: "1px solid var(--line)",
                          background: "rgba(255, 255, 255, 0.02)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                          <span className="state-badge" style={{ "--c": "var(--s-done)", fontSize: "0.8rem" }}>
                            Обычный пул (Standard)
                          </span>
                          <span style={{ fontSize: "0.74rem", color: "var(--smoke)" }}>Базовый</span>
                        </div>
                        <div style={{ display: "flex", gap: "8px" }}>
                          {[2, 3].map((num) => {
                            const active = poolSize === num;
                            return (
                              <button
                                key={num}
                                type="button"
                                onClick={() => setPoolExactCount(num)}
                                className={active ? "pill solid" : "pill ghost"}
                                style={{ flex: 1, padding: "9px 0" }}
                              >
                                {num} CLI
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div
                        style={{
                          padding: "12px 14px",
                          borderRadius: "14px",
                          border: `1px solid ${isExperimental ? "rgba(230, 179, 74, 0.5)" : "var(--line)"}`,
                          background: isExperimental ? "rgba(230, 179, 74, 0.07)" : "rgba(255, 255, 255, 0.02)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                          <span className="state-badge" style={{ "--c": "var(--s-beta)", fontSize: "0.8rem" }}>
                            Экспериментальный (Experimental)
                          </span>
                          <span
                            style={{
                              font: "700 0.68rem/1 var(--mono)",
                              color: "var(--s-beta)",
                              padding: "2px 6px",
                              borderRadius: "999px",
                              border: "1px solid rgba(230, 179, 74, 0.4)",
                            }}
                          >
                            HIGH LOAD
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: "8px" }}>
                          {[4, 5].map((num) => {
                            const active = poolSize === num;
                            return (
                              <button
                                key={num}
                                type="button"
                                onClick={() => setPoolExactCount(num)}
                                className={active ? "pill solid" : "pill ghost"}
                                style={{
                                  flex: 1,
                                  padding: "9px 0",
                                  borderColor: active ? "transparent" : "rgba(230, 179, 74, 0.35)",
                                }}
                              >
                                <span>{num} CLI ⚡</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {isExperimental && (
                      <div
                        style={{
                          marginTop: "10px",
                          padding: "9px 14px",
                          borderRadius: "12px",
                          background: "rgba(230, 179, 74, 0.08)",
                          border: "1px solid rgba(230, 179, 74, 0.35)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          fontSize: "0.82rem",
                          color: "var(--bone)",
                        }}
                      >
                        <span className="state-badge" style={{ "--c": "var(--s-beta)" }}>
                          Активен экспериментальный пул на {poolSize} CLI — глубокий консилиум и кросс-арбитраж
                        </span>
                        <span style={{ font: "600 0.74rem/1 var(--mono)", color: "var(--s-beta)" }}>EXP MODE</span>
                      </div>
                    )}
                  </div>

                  {/* 3. Active ensemble slots */}
                  <div style={{ paddingTop: "10px", borderTop: "1px solid var(--line)" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "8px",
                      }}
                    >
                      <span style={{ font: "600 0.8rem/1 var(--display)", color: "var(--smoke)" }}>
                        Активные слоты пула ({activeSlots.length} из {rolesConfig.length} доступных ролей)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRoleTab("personas");
                          updatePoolState({ adding: true });
                        }}
                        className="pill ghost"
                        style={{ padding: "4px 11px", fontSize: "0.75rem" }}
                      >
                        <Plus size={12} />
                        <span>Новая роль</span>
                      </button>
                    </div>

                    <div style={{ borderBottom: "1px solid var(--line)" }}>
                      {activeSlots.map((slot, idx) => {
                        const modelLabel = slot.model || DEFAULT_MODEL_BY_CLI[slot.cli] || "auto";
                        return (
                          <div
                            key={slot.id}
                            style={{
                              display: "grid",
                              gridTemplateColumns: "86px 1fr auto",
                              alignItems: "center",
                              gap: "12px",
                              padding: "11px 6px",
                              borderTop: "1px solid var(--line)",
                            }}
                          >
                            <span
                              className="tag-pill"
                              style={{
                                justifyContent: "center",
                                borderColor: idx >= 3 ? "rgba(230, 179, 74, 0.45)" : "var(--line)",
                                color: idx >= 3 ? "var(--s-beta)" : "var(--bone)",
                              }}
                            >
                              Слот 0{idx + 1}
                            </span>

                            <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                              {renderGlassSelect(
                                `slot-role-${idx}`,
                                slot.id,
                                roleOptions,
                                (val) => handleSwapSlotRole(idx, val),
                                false,
                                "left"
                              )}

                              {slot.isCustom && (
                                <span
                                  style={{
                                    font: "600 0.7rem/1 var(--display)",
                                    color: "var(--s-beta)",
                                    padding: "3px 8px",
                                    borderRadius: "999px",
                                    border: "1px solid rgba(230, 179, 74, 0.4)",
                                    background: "rgba(230, 179, 74, 0.08)",
                                    flexShrink: 0,
                                  }}
                                >
                                  Кастомная
                                </span>
                              )}
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <span
                                style={{
                                  font: "400 0.74rem/1 var(--mono)",
                                  color: "var(--smoke)",
                                  padding: "4px 8px",
                                  borderRadius: "6px",
                                  background: "rgba(255,255,255,0.03)",
                                }}
                                title="Привязанная модель по умолчанию"
                              >
                                {modelLabel}
                              </span>

                              {renderGlassSelect(
                                `slot-cli-${idx}`,
                                slot.cli,
                                cliOptions,
                                (val) => handleCliChange(slot.id, val),
                                true,
                                "right"
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* TAB 2: ROLE AND SYSTEM PROMPT MANAGEMENT */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      paddingBottom: "12px",
                      borderBottom: "1px solid var(--line)",
                    }}
                  >
                    <div>
                      <div style={{ font: "700 0.96rem/1.2 var(--display)", color: "var(--bone)" }}>
                        Библиотека ролей и системных промптов
                      </div>
                      <div style={{ fontSize: "0.8rem", color: "var(--smoke)", marginTop: "2px" }}>
                        Создавайте собственные роли, привязывайте CLI-инструменты и настраивайте инструкции.
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => updatePoolState({ adding: !poolState.adding })}
                      className={poolState.adding ? "pill ghost" : "pill solid"}
                      style={{ padding: "8px 16px", fontSize: "0.82rem", flexShrink: 0 }}
                    >
                      <Plus size={14} style={{ transform: poolState.adding ? "rotate(45deg)" : "none" }} />
                      <span>{poolState.adding ? "Отмена" : "Создать кастомную роль"}</span>
                    </button>
                  </div>

                  {poolState.adding && (
                    <div
                      style={{
                        padding: "16px",
                        borderRadius: "16px",
                        background: "rgba(225, 18, 49, 0.07)",
                        border: "1px solid var(--line-strong)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "12px",
                        animation: "kmStepIn 0.2s var(--ease) both",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span className="state-badge" style={{ "--c": "var(--blood)", font: "700 0.9rem/1 var(--display)" }}>
                          Новая пользовательская роль
                        </span>
                        <span style={{ font: "400 0.75rem/1 var(--mono)", color: "var(--smoke)" }}>
                          Модель: {DEFAULT_MODEL_BY_CLI[poolState.newCli || "Antigravity"]}
                        </span>
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "10px", alignItems: "center" }}>
                        <input
                          type="text"
                          value={poolState.newTitle || ""}
                          onChange={(e) => updatePoolState({ newTitle: e.target.value })}
                          placeholder="Название роли (например: Performance Optimizer, DB Architect)..."
                          style={{
                            padding: "9px 14px",
                            borderRadius: "999px",
                            background: "rgba(14, 4, 8, 0.8)",
                            border: "1px solid var(--line)",
                            color: "var(--bone)",
                            font: "500 0.86rem/1 var(--text)",
                            outline: "none",
                          }}
                        />

                        {renderGlassSelect(
                          "new-role-cli",
                          poolState.newCli || "Antigravity",
                          cliOptions,
                          (val) => updatePoolState({ newCli: val }),
                          true,
                          "right"
                        )}
                      </div>

                      <textarea
                        value={poolState.newPrompt || ""}
                        onChange={(e) => updatePoolState({ newPrompt: e.target.value })}
                        rows={2}
                        placeholder="Системный промпт роли (инструкции, ограничения, формат ответа)..."
                        style={{
                          width: "100%",
                          padding: "10px 12px",
                          borderRadius: "12px",
                          background: "rgba(14, 4, 8, 0.8)",
                          border: "1px solid var(--line)",
                          color: "var(--chrome)",
                          font: "400 0.82rem/1.45 var(--mono)",
                          resize: "none",
                          outline: "none",
                        }}
                      />

                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          onClick={handleAddCustomRole}
                          disabled={!(poolState.newTitle || "").trim()}
                          className="pill solid"
                          style={{
                            padding: "8px 18px",
                            opacity: (poolState.newTitle || "").trim() ? 1 : 0.4,
                          }}
                        >
                          <Check size={14} />
                          <span>Добавить роль в пул</span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                    {rolesConfig.map((r, idx) => {
                      const boundModel = r.model || DEFAULT_MODEL_BY_CLI[r.cli] || "auto";
                      const isInActivePool = idx < poolSize;

                      return (
                        <div
                          key={r.id}
                          style={{
                            paddingTop: idx === 0 ? "4px" : "14px",
                            borderTop: idx === 0 ? "none" : "1px solid var(--line)",
                            display: "flex",
                            flexDirection: "column",
                            gap: "8px",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                              <span style={{ font: "700 0.96rem/1 var(--display)", color: "var(--bone)" }}>
                                {r.title}
                              </span>

                              {r.isCustom && (
                                <span
                                  style={{
                                    font: "600 0.7rem/1 var(--display)",
                                    color: "var(--s-beta)",
                                    padding: "3px 9px",
                                    borderRadius: "999px",
                                    border: "1px solid rgba(230, 179, 74, 0.45)",
                                    background: "rgba(230, 179, 74, 0.1)",
                                  }}
                                >
                                  Кастомная
                                </span>
                              )}

                              {isInActivePool && (
                                <span className="tag-pill" style={{ fontSize: "0.7rem", padding: "2px 8px" }}>
                                  В пуле · Слот 0{idx + 1}
                                </span>
                              )}
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <span style={{ font: "400 0.74rem/1 var(--mono)", color: "var(--smoke)" }}>
                                {boundModel}
                              </span>

                              {renderGlassSelect(
                                `role-cli-${r.id}`,
                                r.cli,
                                cliOptions,
                                (val) => handleCliChange(r.id, val),
                                false,
                                "right"
                              )}

                              {r.isCustom && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRole(r.id)}
                                  disabled={!canDeleteRole}
                                  className="pill ghost"
                                  style={{
                                    width: "30px",
                                    height: "30px",
                                    padding: 0,
                                    opacity: canDeleteRole ? 1 : 0.35,
                                    cursor: canDeleteRole ? "pointer" : "not-allowed",
                                  }}
                                  title={
                                    canDeleteRole
                                      ? "Удалить роль"
                                      : "Нельзя удалить: минимальный состав пула — 2 участника"
                                  }
                                >
                                  <Trash2 size={13} color="var(--blood)" />
                                </button>
                              )}
                            </div>
                          </div>

                          <textarea
                            value={r.prompt}
                            onChange={(e) =>
                              setRolesConfig((prev) =>
                                prev.map((x) => (x.id === r.id ? { ...x, prompt: e.target.value } : x))
                              )
                            }
                            rows={2}
                            style={{
                              width: "100%",
                              padding: "10px 12px",
                              borderRadius: "12px",
                              background: "rgba(14, 4, 8, 0.7)",
                              border: "1px solid var(--line)",
                              color: "var(--chrome)",
                              font: "400 0.82rem/1.45 var(--mono)",
                              resize: "none",
                              outline: "none",
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          );
        })()}
      </ModalShell>

      {/* MODAL 4: CHECKPOINT ARCHIVE (/durer, /checkpoints) */}
      <ModalShell
        isOpen={durerOpen}
        onClose={() => setDurerOpen(false)}
        icon={<GitBranch size={18} color="var(--s-dev)" />}
        title="Снимки проекта"
      >
        <div
          style={{
            display: "flex",
            gap: "10px",
            paddingBottom: "16px",
            borderBottom: "1px solid var(--line)",
          }}
        >
          <input
            type="text" maxLength={200} aria-label="Название снимка"
            onKeyDown={event => { if (event.key === "Enter") handleCreateCheckpoint(newCpLabel); }}
            value={newCpLabel}
            onChange={(e) => setNewCpLabel(e.target.value)}
            placeholder="Например, перед рефакторингом"
            style={{
              flex: 1,
              padding: "10px 16px",
              borderRadius: "999px",
              background: "rgba(14, 4, 8, 0.7)",
              border: "1px solid var(--line)",
              color: "var(--bone)",
              font: "400 0.88rem/1 var(--text)",
              outline: "none",
            }}
          />
          <button
            type="button"
            disabled={savingPoint} onClick={() => handleCreateCheckpoint(newCpLabel)}
            className="pill solid"
            style={{ padding: "10px 18px" }}
          >
            <Plus size={15} />
            <span>Создать точку</span>
          </button>
        </div>

        {checkpoints.length === 0 ? (
          <div style={{ padding: "28px 0", textAlign: "center", color: "var(--smoke)" }}>
            Создай первый снимок перед правками. Файлы, которые Git игнорирует, в него не попадут.
          </div>
        ) : (
          <div style={{ borderBottom: "1px solid var(--line)" }}>
            {checkpoints.map((cp) => (
              <div
                key={cp.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "14px 8px",
                  borderTop: "1px solid var(--line)",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span className="state-badge" style={{ "--c": "var(--s-dev)" }}>
                      {cp.label}
                    </span>
                    <span style={{ font: "400 0.76rem/1 var(--mono)", color: "var(--smoke)" }}>
                      #{cp.id}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--smoke)", marginTop: "4px" }}>
                    {new Date(cp.timestamp).toLocaleString("ru-RU")} · файлов изменено {cp.filesChanged}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    handleRollback(cp.id);
                  }}
                  className="pill ghost"
                  style={{ borderColor: "var(--line-strong)", color: "var(--bone)" }}
                >
                  <RotateCcw size={13} color="var(--blood)" />
                  <span>Откатить сюда</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </ModalShell>

      {/* MODAL 5: REVIEW CHANGES (GIT DIFF) */}
      <ModalShell
        isOpen={diffModalOpen}
        onClose={() => setDiffModalOpen(false)}
        icon={<FileDiff size={18} color="var(--blood)" />}
        title="Нескоммиченные изменения (Git Diff)"
        width="680px"
      >
        <div
          style={{
            padding: "14px",
            borderRadius: "14px",
            background: "rgba(14, 4, 8, 0.75)",
            border: "1px solid var(--line)",
            font: "400 0.82rem/1.55 var(--mono)",
            color: "var(--chrome)",
            whiteSpace: "pre-wrap",
          }}
        >
          {uncommittedDiff
            ? renderFormattedDetail(uncommittedDiff)
            : "Рабочее дерево чистое. Нескоммиченных изменений нет."}
        </div>
      </ModalShell>
    </div>
  );
}