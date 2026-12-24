import React from "react";
import { X, Layers, RotateCcw, FolderGit2, FileDiff } from "lucide-react";

export default function DurerModal({
  isOpen,
  onClose,
  checkpoints = [],
  onRollback,
  onCreateCheckpoint,
  onViewDiff,
}) {
  if (!isOpen) return null;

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
        role="dialog"
        aria-modal="true"
        aria-label="Архив сессий и точек отката Albrecht Dürer"
        style={{
          width: "90%",
          maxWidth: "720px",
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
            <Layers size={18} color="var(--blood)" />
            <h2 style={{ margin: 0, font: "700 1.25rem/1 var(--display)", color: "var(--bone)" }}>
              Архив сессий и точек отката Albrecht Dürer (/durer)
            </h2>
          </div>
          <button onClick={onClose} aria-label="Закрыть" className="pill ghost" style={{ width: "32px", height: "32px", padding: 0 }}>
            <X size={15} />
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderRadius: "12px", background: "rgba(255, 255, 255, 0.02)", border: "1px solid var(--line)" }}>
          <div>
            <div style={{ font: "600 0.88rem/1.2 var(--display)", color: "var(--bone)" }}>
              Git Sandbox & Time-Travel
            </div>
            <div style={{ fontSize: "0.78rem", color: "var(--smoke)", marginTop: "2px" }}>
              Создавайте моментальные снимки рабочего дерева перед опасным рефакторингом
            </div>
          </div>
          <button
            onClick={onCreateCheckpoint}
            className="pill solid"
            style={{ padding: "8px 14px", fontSize: "0.82rem" }}
          >
            <FolderGit2 size={14} />
            <span>Новый снимок</span>
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <div style={{ font: "700 0.84rem/1 var(--display)", color: "var(--smoke)" }}>
            Сохранённые контрольные точки ({checkpoints.length}):
          </div>

          {checkpoints.length === 0 ? (
            <div style={{ padding: "36px 0", textAlign: "center", color: "var(--smoke)", fontSize: "0.88rem" }}>
              Точки отката ещё не созданы. Нажмите «Новый снимок» перед началом работы.
            </div>
          ) : (
            checkpoints.map((cp, idx) => (
              <div
                key={cp.id || idx}
                style={{
                  padding: "14px 18px",
                  borderRadius: "12px",
                  border: "1px solid var(--line)",
                  background: "rgba(255, 255, 255, 0.02)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <div style={{ width: "32px", height: "32px", borderRadius: "50%", background: "rgba(225, 18, 49, 0.15)", border: "1px solid var(--line-strong)", display: "grid", placeItems: "center", flexShrink: 0 }}>
                    <span style={{ font: "700 0.74rem/1 var(--mono)", color: "var(--blood)" }}>
                      #{checkpoints.length - idx}
                    </span>
                  </div>
                  <div>
                    <div style={{ font: "700 0.92rem/1.2 var(--display)", color: "var(--bone)" }}>
                      {cp.label || `Контрольная точка #${checkpoints.length - idx}`}
                    </div>
                    <div style={{ fontSize: "0.76rem", color: "var(--smoke)", marginTop: "3px", fontFamily: "var(--mono)" }}>
                      ID: {cp.id} {cp.timestamp ? `· ${new Date(cp.timestamp).toLocaleTimeString()}` : ""}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  {onViewDiff && (
                    <button
                      onClick={() => onViewDiff(cp.id)}
                      className="pill ghost"
                      style={{ padding: "7px 12px", fontSize: "0.8rem" }}
                      title="Показать diff относительно текущего состояния"
                    >
                      <FileDiff size={13} />
                      <span>Diff</span>
                    </button>
                  )}
                  <button
                    onClick={() => { if (onRollback) onRollback(cp.id); onClose(); }}
                    className="pill ghost"
                    style={{ borderColor: "rgba(225, 18, 49, 0.5)", color: "var(--blood)", padding: "7px 12px", fontSize: "0.8rem" }}
                    title="Откатить рабочую директорию к этому состоянию"
                  >
                    <RotateCcw size={13} />
                    <span>Откатить сюда</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
