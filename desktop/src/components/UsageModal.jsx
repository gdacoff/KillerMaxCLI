import React, { useState, useEffect } from "react";
import { X, Activity, RefreshCw, Zap, ShieldCheck, DollarSign, Mail } from "lucide-react";

export default function UsageModal({
  isOpen,
  onClose,
  budget = "0.025",
  setBudget,
}) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [userBudget, setUserBudget] = useState(budget);

  const fetchUsage = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/usage");
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch {}
    setIsLoading(false);
  };

  useEffect(() => {
    if (isOpen) {
      setUserBudget(budget);
      fetchUsage();
    }
  }, [isOpen, budget]);

  if (!isOpen) return null;

  const handleSaveBudget = () => {
    if (setBudget) setBudget(userBudget);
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
          maxWidth: "700px",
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
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--line)", paddingBottom: "14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Activity size={18} color="var(--blood)" />
            <h2 style={{ margin: 0, font: "700 1.25rem/1 var(--display)", color: "var(--bone)" }}>
              Лимиты и квоты CLI-аккаунтов (/usage)
            </h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button onClick={fetchUsage} disabled={isLoading} className="pill ghost" style={{ padding: "6px 12px" }}>
              <RefreshCw size={13} style={{ animation: isLoading ? "spin 1s linear infinite" : "none" }} />
              <span style={{ fontSize: "0.76rem" }}>{isLoading ? "Запрос..." : "Обновить"}</span>
            </button>
            <button onClick={onClose} className="pill ghost" style={{ width: "32px", height: "32px", padding: 0 }}>
              <X size={15} />
            </button>
          </div>
        </div>

        {data?.accountEmail && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", color: "var(--smoke)" }}>
            <Mail size={13} color="var(--s-dev)" />
            <span>Аккаунт CLI: <b>{data.accountEmail}</b></span>
          </div>
        )}

        {/* DeepSeek API Balance */}
        {data?.deepseek && (
          <div
            style={{
              padding: "16px 20px",
              borderRadius: "14px",
              border: "1px solid rgba(225, 18, 49, 0.4)",
              background: "linear-gradient(135deg, rgba(58, 11, 25, 0.4), rgba(18, 5, 12, 0.7))",
            }}
          >
            <div style={{ font: "600 0.74rem/1 var(--display)", color: "var(--smoke)", marginBottom: "4px" }}>
              DEEPSEEK API БАЛАНС (АВТОНОМНЫЙ РАЗРАБОТЧИК)
            </div>
            <div style={{ font: "800 1.6rem/1.1 var(--mono)", color: "var(--bone)" }}>
              ${data.deepseek.balance} {data.deepseek.currency} <span style={{ fontSize: "0.95rem", color: "var(--blood)" }}>({data.deepseek.cents} центов / баксов)</span>
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--smoke)", marginTop: "4px" }}>
              Ориентировочно: ~{data.deepseek.rounds} автономных раундов кодинга (при среднем расходе ~0.05-0.1¢)
            </div>
            {Array.isArray(data.deepseekSources) && data.deepseekSources.length > 0 && (
              <div style={{ fontSize: "0.72rem", color: "var(--smoke)", opacity: 0.8, marginTop: "6px" }}>
                Источники ключа: {data.deepseekSources.join(" · ")}
              </div>
            )}
          </div>
        )}

        {/* Antigravity Quotas */}
        {data?.antigravity && (
          <div style={{ padding: "16px 20px", borderRadius: "14px", border: "1px solid var(--line)", background: "rgba(255, 255, 255, 0.02)" }}>
            <div style={{ font: "700 0.86rem/1 var(--display)", color: "var(--s-dev)", marginBottom: "12px", display: "flex", alignItems: "center", gap: "6px" }}>
              <Zap size={14} />
              <span>Google Antigravity Quotas</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", marginBottom: "4px", color: "var(--smoke)" }}>
                  <span>Gemini Недельная квота:</span>
                  <span style={{ color: "var(--bone)", fontWeight: 600 }}>{data.antigravity.gemini?.weekly ?? "N/A"}%</span>
                </div>
                <div style={{ height: "6px", borderRadius: "999px", background: "rgba(255, 255, 255, 0.08)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${data.antigravity.gemini?.weekly ?? 0}%`, background: "var(--s-dev)", borderRadius: "999px" }} />
                </div>
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", marginBottom: "4px", color: "var(--smoke)" }}>
                  <span>Gemini 5-часовое окно:</span>
                  <span style={{ color: "var(--bone)", fontWeight: 600 }}>{data.antigravity.gemini?.fiveHour ?? "N/A"}%</span>
                </div>
                <div style={{ height: "6px", borderRadius: "999px", background: "rgba(255, 255, 255, 0.08)", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${data.antigravity.gemini?.fiveHour ?? 0}%`, background: "var(--s-done)", borderRadius: "999px" }} />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", paddingTop: "6px", borderTop: "1px solid var(--line)", color: "var(--smoke)" }}>
                <span>Claude / GPT статус:</span>
                <span style={{ color: "var(--s-beta)", fontWeight: 600 }}>
                  {data.antigravity.claudeGpt?.fiveHourReset ? `Сброс квоты через: ${data.antigravity.claudeGpt.fiveHourReset}` : "В резерве (100% доступен)"}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* OpenCode Activity */}
        {data?.opencode && (
          <div style={{ padding: "14px 18px", borderRadius: "12px", border: "1px solid var(--line)", background: "rgba(255, 255, 255, 0.02)", fontSize: "0.8rem", color: "var(--smoke)" }}>
            <div style={{ fontWeight: 600, color: "var(--bone)", marginBottom: "4px" }}>Статистика OpenCode CLI:</div>
            <div>{data.opencode.activity || data.opencode.sessions}</div>
            <div style={{ color: "var(--s-done)", marginTop: "2px" }}>{data.opencode.reliability}</div>
          </div>
        )}

        {/* Budget Guard Setting */}
        <div style={{ padding: "14px 18px", borderRadius: "12px", border: "1px solid var(--line)", background: "rgba(255, 255, 255, 0.02)" }}>
          <div style={{ font: "700 0.86rem/1 var(--display)", color: "var(--s-beta)", marginBottom: "8px" }}>
            Потолок бюджета пользователя (Budget Guard)
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <input
              type="range"
              min="0.01"
              max="0.50"
              step="0.005"
              value={userBudget}
              onChange={(e) => setUserBudget(e.target.value)}
              style={{ flex: 1, accentColor: "var(--blood)" }}
            />
            <span style={{ font: "700 1rem/1 var(--mono)", color: "var(--bone)", minWidth: "64px" }}>
              ${userBudget}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", borderTop: "1px solid var(--line)", paddingTop: "14px" }}>
          <button onClick={handleSaveBudget} className="pill solid" style={{ padding: "9px 22px" }}>
            <span>Сохранить бюджет</span>
          </button>
        </div>
      </div>
    </div>
  );
}
