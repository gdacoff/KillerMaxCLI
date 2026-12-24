import React, { useState, useEffect } from "react";
import { X, Sparkles, Cpu, Check } from "lucide-react";

export default function ModelPickerModal({
  isOpen,
  onClose,
  leadCli = "Antigravity",
  setLeadCli,
  coderCli = "DeepSeek Harness",
  setCoderCli,
}) {
  const [leadModels, setLeadModels] = useState([]);
  const [coderModels, setCoderModels] = useState([]);
  const [efforts, setEfforts] = useState([]);
  const [selectedLeadModel, setSelectedLeadModel] = useState("");
  const [selectedCoderModel, setSelectedCoderModel] = useState("");
  const [selectedEffort, setSelectedEffort] = useState("high");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIsLoading(true);
      fetch("/api/models")
        .then((r) => r.json())
        .then((data) => {
          if (Array.isArray(data.leadModels)) setLeadModels(data.leadModels);
          if (Array.isArray(data.coderModels)) setCoderModels(data.coderModels);
          if (Array.isArray(data.efforts)) setEfforts(data.efforts);
          if (data.currentLead?.model) setSelectedLeadModel(data.currentLead.model);
          if (data.currentCoder?.model) setSelectedCoderModel(data.currentCoder.model);
        })
        .catch(() => {})
        .finally(() => setIsLoading(false));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead: { model: selectedLeadModel },
          coder: { model: selectedCoderModel },
        }),
      });
      if (setLeadCli && selectedLeadModel) {
        setLeadCli(selectedLeadModel.includes("claude") ? "Claude Code" : "Antigravity");
      }
      if (setCoderCli && selectedCoderModel) {
        setCoderCli(selectedCoderModel.includes("opencode") ? "OpenCode" : "DeepSeek Harness");
      }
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
          gap: "20px",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--line)", paddingBottom: "14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Cpu size={18} color="var(--blood)" />
            <h2 style={{ margin: 0, font: "700 1.25rem/1 var(--display)", color: "var(--bone)" }}>
              Выбор моделей и движков из CLI (/models)
            </h2>
          </div>
          <button onClick={onClose} className="pill ghost" style={{ width: "32px", height: "32px", padding: 0 }}>
            <X size={15} />
          </button>
        </div>

        {isLoading ? (
          <div style={{ padding: "40px", textAlign: "center", color: "var(--smoke)", fontSize: "0.9rem" }}>
            Запрос доступных моделей из CLI...
          </div>
        ) : (
          <>
            {/* Lead Model Section */}
            <div>
              <div style={{ font: "700 0.86rem/1 var(--display)", color: "var(--s-dev)", marginBottom: "10px", display: "flex", alignItems: "center", gap: "6px" }}>
                <Sparkles size={14} />
                <span>Lead Architect Models (Antigravity & Claude Code)</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "8px" }}>
                {leadModels.map((m) => {
                  const active = selectedLeadModel === m.id;
                  return (
                    <div
                      key={m.id}
                      onClick={() => setSelectedLeadModel(m.id)}
                      style={{
                        padding: "12px 16px",
                        borderRadius: "12px",
                        border: active ? "1px solid var(--s-dev)" : "1px solid var(--line)",
                        background: active ? "rgba(125, 180, 255, 0.1)" : "rgba(255, 255, 255, 0.02)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <div>
                        <div style={{ font: "700 0.94rem/1.2 var(--display)", color: active ? "var(--bone)" : "var(--smoke)" }}>
                          {m.name || m.id}
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "var(--smoke)", fontFamily: "var(--mono)", marginTop: "2px" }}>
                          ID: {m.id}
                        </div>
                      </div>
                      {active && <Check size={16} color="var(--s-dev)" />}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Coder Model Section */}
            <div>
              <div style={{ font: "700 0.86rem/1 var(--display)", color: "var(--blood)", marginBottom: "10px", display: "flex", alignItems: "center", gap: "6px" }}>
                <Cpu size={14} />
                <span>Autonomous Coder Models (OpenCode & DeepSeek Harness)</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "8px" }}>
                {coderModels.map((m) => {
                  const active = selectedCoderModel === m.id;
                  return (
                    <div
                      key={m.id}
                      onClick={() => setSelectedCoderModel(m.id)}
                      style={{
                        padding: "12px 16px",
                        borderRadius: "12px",
                        border: active ? "1px solid var(--blood)" : "1px solid var(--line)",
                        background: active ? "rgba(225, 18, 49, 0.12)" : "rgba(255, 255, 255, 0.02)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "12px",
                      }}
                    >
                      <div>
                        <div style={{ font: "700 0.94rem/1.2 var(--display)", color: active ? "var(--bone)" : "var(--smoke)" }}>
                          {m.name || m.id}
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "var(--smoke)", fontFamily: "var(--mono)", marginTop: "2px" }}>
                          ID: {m.id}
                        </div>
                      </div>
                      {active && <Check size={16} color="var(--blood)" />}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Reasoning Effort Section */}
            {efforts.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--line)", paddingTop: "14px", flexWrap: "wrap", gap: "10px" }}>
                <span style={{ fontSize: "0.82rem", color: "var(--smoke)" }}>Reasoning effort budget:</span>
                <div style={{ display: "flex", gap: "6px" }}>
                  {efforts.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setSelectedEffort(e.id)}
                      className="pill ghost"
                      style={{
                        padding: "5px 12px",
                        fontSize: "0.78rem",
                        borderColor: selectedEffort === e.id ? "var(--blood)" : "var(--line)",
                        color: selectedEffort === e.id ? "var(--bone)" : "var(--smoke)",
                        background: selectedEffort === e.id ? "rgba(225, 18, 49, 0.15)" : "transparent",
                      }}
                      title={e.description}
                    >
                      {e.id}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", borderTop: "1px solid var(--line)", paddingTop: "14px" }}>
          <button onClick={handleSave} disabled={isSaving || isLoading} className="pill solid" style={{ padding: "9px 22px" }}>
            <span>{isSaving ? "Сохранение..." : "Применить конфигурацию"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
