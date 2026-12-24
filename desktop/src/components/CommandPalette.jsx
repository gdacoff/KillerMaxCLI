import React, { useEffect, useMemo, useRef } from "react";
import { Terminal, ShieldCheck, Sparkles, Layers, RotateCcw, FileDiff, Trash2, Cpu, Users, SlidersVertical, BookOpen, Activity } from "lucide-react";

export const DEFAULT_COMMANDS = [
  { name: "/team", args: "<task>", desc: "Запуск команды: Lead планирует -> Coder реализует", icon: Users, target: "team" },
  { name: "/lead", args: "<message>", desc: "Прямой диалог с Lead Architect (архитектура, $0.00)", icon: Sparkles, target: "lead" },
  { name: "/coder", args: "<message>", desc: "Прямой запуск Autonomous Coder (генерация кода)", icon: Cpu, target: "coder" },
  { name: "/judge", args: "", desc: "Суд качества: проверка git diff и оценка 0-100", icon: ShieldCheck, isAction: true, actionId: "judge" },
  { name: "/audit", args: "", desc: "Camoufox скрытый визуальный аудит интерфейса", icon: Sparkles, isAction: true, actionId: "audit" },
  { name: "/models", args: "", desc: "Интерактивный выбор моделей Lead и Coder", icon: Cpu, isAction: true, actionId: "models" },
  { name: "/usage", args: "", desc: "Квоты, токены и live баланс DeepSeek API", icon: Activity, isAction: true, actionId: "usage" },
  { name: "/roles", args: "", desc: "Настройка ролей, системных промптов и ансамбля", icon: SlidersVertical, isAction: true, actionId: "roles" },
  { name: "/durer", args: "", desc: "Архив сессий и визуальное дерево контрольных точек", icon: Layers, isAction: true, actionId: "durer" },
  { name: "/checkpoint", args: "[label]", desc: "Создать контрольную точку отката (снапшот Git)", icon: Layers, isAction: true, actionId: "checkpoint" },
  { name: "/undo", args: "[id]", desc: "Откатить рабочую директорию к последней точке", icon: RotateCcw, isAction: true, actionId: "undo" },
  { name: "/diff", args: "", desc: "Просмотр нескоммиченных изменений файлов", icon: FileDiff, isAction: true, actionId: "diff" },
  { name: "/clear", args: "", desc: "Очистить историю сообщений текущего диалога", icon: Trash2, isAction: true, actionId: "clear" },
  { name: "/docs", args: "<query>", desc: "Поиск и чтение live документации через Camoufox", icon: BookOpen, target: "lead" },
];

export default function CommandPalette({
  isOpen,
  onClose,
  filterText = "",
  onSelectCommand,
  commands = DEFAULT_COMMANDS,
}) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const query = useMemo(() => {
    const raw = typeof filterText === "string" ? filterText : "";
    return raw.startsWith("/") ? raw.slice(1).toLowerCase().trim() : raw.toLowerCase().trim();
  }, [filterText]);

  const filtered = useMemo(() => {
    if (!query) return commands;
    return commands.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        (c.desc || "").toLowerCase().includes(query) ||
        (c.args || "").toLowerCase().includes(query)
    );
  }, [commands, query]);

  if (!isOpen) return null;

  return (
    <div
      ref={containerRef}
      role="listbox"
      aria-label="Палитра команд"
      className="glass-panel"
      style={{
        position: "absolute",
        bottom: "calc(100% + 12px)",
        left: "20px",
        right: "20px",
        maxHeight: "320px",
        overflowY: "auto",
        borderRadius: "16px",
        border: "1px solid var(--line-strong)",
        background: "rgba(18, 5, 12, 0.95)",
        backdropFilter: "blur(24px)",
        boxShadow: "0 -16px 40px rgba(0, 0, 0, 0.8), 0 0 24px rgba(225, 18, 49, 0.25)",
        padding: "8px",
        zIndex: 100,
        animation: "fadeIn 0.18s cubic-bezier(0.16, 1, 0.3, 1)",
      }}
    >
      <div
        style={{
          padding: "6px 12px 8px",
          font: "600 0.72rem/1 var(--display)",
          color: "var(--smoke)",
          borderBottom: "1px solid var(--line)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span>Команды KillerMax CLI ({filtered.length})</span>
        <span style={{ fontSize: "0.68rem", opacity: 0.8 }}>ESC для закрытия</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "2px", paddingTop: "4px" }}>
        {filtered.length === 0 ? (
          <div style={{ padding: "16px", textAlign: "center", color: "var(--smoke)", fontSize: "0.84rem" }}>
            Команда не найдена
          </div>
        ) : (
          filtered.map((cmd) => {
            const Icon = cmd.icon || Terminal;
            return (
              <button
                key={cmd.name}
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => onSelectCommand(cmd)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "9px 12px",
                  minHeight: "44px",
                  width: "100%",
                  border: "none",
                  background: "transparent",
                  borderRadius: "8px",
                  cursor: "pointer",
                  textAlign: "left",
                  transition: "background 150ms ease-out, transform 150ms ease-out",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "rgba(225, 18, 49, 0.18)";
                  e.currentTarget.style.transform = "translateX(4px)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "transparent";
                  e.currentTarget.style.transform = "none";
                }}
                onFocus={(e) => {
                  e.currentTarget.style.background = "rgba(225, 18, 49, 0.18)";
                  e.currentTarget.style.transform = "translateX(4px)";
                }}
                onBlur={(e) => {
                  e.currentTarget.style.background = "transparent";
                  e.currentTarget.style.transform = "none";
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                  <Icon size={14} color="var(--blood)" style={{ flexShrink: 0 }} aria-hidden="true" />
                  <span style={{ font: "700 0.88rem/1 var(--mono)", color: "var(--bone)", flexShrink: 0 }}>
                    {cmd.name}
                  </span>
                  {cmd.args && (
                    <span style={{ font: "500 0.74rem/1 var(--mono)", color: "var(--smoke)", opacity: 0.8 }}>
                      {cmd.args}
                    </span>
                  )}
                </div>
                <span
                  style={{
                    font: "400 0.78rem/1 var(--text)",
                    color: "var(--smoke)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {cmd.desc}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
