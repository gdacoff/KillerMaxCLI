import React, { useState, useEffect } from "react";
import { X, Users, Sparkles, Cpu, SlidersVertical, Layers } from "lucide-react";

export default function RoleModal({
  isOpen,
  onClose,
}) {
  const [activeTab, setActiveTab] = useState("roles");
  const [leadPrompt, setLeadPrompt] = useState("You are Lead Architect. Formulate strict specs.");
  const [coderPrompt, setCoderPrompt] = useState("You are Autonomous Coder. Implement clean working code.");
  const [ensembleEnabled, setEnsembleEnabled] = useState(false);
  const [ensembleMode, setEnsembleMode] = useState("parallel");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    fetch("/api/roles", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (Array.isArray(data.roles)) {
          const lead = data.roles.find((r) => r.name === "lead");
          const coder = data.roles.find((r) => r.name === "coder");
          if (lead?.prompt) setLeadPrompt(lead.prompt);
          if (coder?.prompt) setCoderPrompt(coder.prompt);
        }
        if (data.ensemble) {
          setEnsembleEnabled(Boolean(data.ensemble.enabled));
          if (data.ensemble.mode) setEnsembleMode(data.ensemble.mode);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead: { prompt: leadPrompt },
          coder: { prompt: coderPrompt },
          ensemble: { enabled: ensembleEnabled, mode: ensembleMode },
        }),
      });
    } catch {}
    setIsSaving(false);
    onClose();
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 110,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(14, 4, 8, 0.8)",
        backdropFilter: "blur(16px)",
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        style={{
          width: "90%",
          maxWidth: "760px",
          maxHeight: "88vh",
          overflowY: "auto",
          borderRadius: "20px",
          border: "1px solid var(--line-strong)",
          background: "#12050c",
          padding: "24px 28px",
          display: "flex",
          flexDirection: "column",
          gap: "18px",
        }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Управление ролями и ансамблем"
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--line)", paddingBottom: "14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <SlidersVertical size={18} color="var(--blood)" />
            <h2 style={{ margin: 0, font: "700 1.25rem/1 var(--display)", color: "var(--bone)" }}>
              Управление ролями и ансамблем (/roles, /setup)
            </h2>
          </div>
          <button onClick={onClose} className="pill ghost" style={{ width: "32px", height: "32px", padding: 0 }} aria-label="Закрыть">
            <X size={15} />
          </button>
        </div>

        <div style={{ display: "flex", gap: "8px", borderBottom: "1px solid var(--line)", paddingBottom: "8px" }}>
          <button
            onClick={() => setActiveTab("roles")}
            className="pill ghost"
            style={{
              padding: "6px 14px",
              color: activeTab === "roles" ? "var(--bone)" : "var(--smoke)",
              borderColor: activeTab === "roles" ? "var(--blood)" : "transparent",
              background: activeTab === "roles" ? "rgba(225, 18, 49, 0.12)" : "transparent",
              transition: "all 160ms ease-out",
            }}
          >
            <Users size={14} />
            <span>Системные промпты</span>
          </button>
          <button
            onClick={() => setActiveTab("ensemble")}
            className="pill ghost"
            style={{
              padding: "6px 14px",
              color: activeTab === "ensemble" ? "var(--bone)" : "var(--smoke)",
              borderColor: activeTab === "ensemble" ? "var(--blood)" : "transparent",
              background: activeTab === "ensemble" ? "rgba(225, 18, 49, 0.12)" : "transparent",
              transition: "all 160ms ease-out",
            }}
          >
            <Layers size={14} />
            <span>Мульти-CLI Ансамбль</span>
          </button>
        </div>

        {activeTab === "roles" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div>
              <div style={{ font: "700 0.84rem/1 var(--display)", color: "var(--s-dev)", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                <Sparkles size={14} />
                <span>Lead Architect System Prompt</span>
              </div>
              <textarea
                value={leadPrompt}
                onChange={(e) => setLeadPrompt(e.target.value)}
                rows={4}
                aria-label="Lead Architect System Prompt"
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: "10px",
                  background: "rgba(0, 0, 0, 0.4)",
                  border: "1px solid var(--line)",
                  color: "var(--bone)",
                  fontFamily: "var(--mono)",
                  fontSize: "0.82rem",
                  resize: "vertical",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div>
              <div style={{ font: "700 0.84rem/1 var(--display)", color: "var(--blood)", marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                <Cpu size={14} />
                <span>Autonomous Coder System Prompt</span>
              </div>
              <textarea
                value={coderPrompt}
                onChange={(e) => setCoderPrompt(e.target.value)}
                rows={4}
                aria-label="Autonomous Coder System Prompt"
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: "10px",
                  background: "rgba(0, 0, 0, 0.4)",
                  border: "1px solid var(--line)",
                  color: "var(--bone)",
                  fontFamily: "var(--mono)",
                  fontSize: "0.82rem",
                  resize: "vertical",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderRadius: "12px", background: "rgba(255, 255, 255, 0.02)", border: "1px solid var(--line)", gap: "16px" }}>
              <div>
                <div style={{ font: "700 0.92rem/1.2 var(--display)", color: "var(--bone)" }}>
                  Параллельный ансамбль моделей
                </div>
                <div style={{ fontSize: "0.78rem", color: "var(--smoke)", marginTop: "2px" }}>
                  Запуск нескольких CLI-движков одновременно с автоматическим арбитражем
                </div>
              </div>
              <button
                onClick={() => setEnsembleEnabled(!ensembleEnabled)}
                className="pill ghost"
                aria-pressed={ensembleEnabled}
                style={{
                  padding: "6px 14px",
                  color: ensembleEnabled ? "var(--s-done)" : "var(--smoke)",
                  borderColor: ensembleEnabled ? "var(--s-done)" : "var(--line)",
                  transition: "all 160ms ease-out",
                }}
              >
                <span>{ensembleEnabled ? "Включён" : "Отключён"}</span>
              </button>
            </div>

            <div style={{ display: "flex", gap: "10px" }}>
              {["parallel", "consensus"].map((m) => (
                <button
                  key={m}
                  onClick={() => setEnsembleMode(m)}
                  className="pill ghost"
                  aria-pressed={ensembleMode === m}
                  style={{
                    flex: 1,
                    padding: "10px 14px",
                    justifyContent: "center",
                    color: ensembleMode === m ? "var(--bone)" : "var(--smoke)",
                    borderColor: ensembleMode === m ? "var(--blood)" : "var(--line)",
                    background: ensembleMode === m ? "rgba(225, 18, 49, 0.12)" : "transparent",
                    transition: "all 160ms ease-out",
                  }}
                >
                  <span style={{ textTransform: "capitalize", fontWeight: 700 }}>Режим: {m}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", borderTop: "1px solid var(--line)", paddingTop: "14px" }}>
          <button onClick={handleSave} disabled={isSaving} className="pill solid" style={{ padding: "9px 22px" }}>
            <span>{isSaving ? "Сохранение..." : "Сохранить настройки"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
