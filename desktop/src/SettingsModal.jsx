import React, { useState } from 'react';
import { X, Sliders } from 'lucide-react';

export default function SettingsModal({ isOpen, onClose }) {
  const [leadModel, setLeadModel] = useState('Gemini 3.8 Flash (High)');
  const [coderModel, setCoderModel] = useState('DeepSeek V4.1 Flash');
  const [budget, setBudget] = useState('0.025');
  const [autoHeal, setAutoHeal] = useState(true);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(6, 3, 11, 0.85)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        fontFamily: 'var(--font-body)',
      }}
      onClick={onClose}
    >
      <div
        className="glass"
        style={{
          width: '560px',
          maxWidth: '92vw',
          borderRadius: '12px',
          background: 'rgba(18, 10, 34, 0.95)',
          border: '1px solid var(--line-strong)',
          boxShadow: '0 24px 60px -16px rgba(0, 0, 0, 0.95), 0 0 30px rgba(124, 58, 237, 0.3)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--line)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Sliders size={18} color="var(--crimson)" />
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 800,
                fontSize: '1.05rem',
                letterSpacing: '0.04em',
                color: 'var(--ink)',
              }}
            >
              ПАРАМЕТРЫ // GEASS COMMAND
            </span>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--ink-faint)',
              cursor: 'pointer',
              padding: '4px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Lead Model */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.76rem',
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                color: 'var(--violet-soft)',
                letterSpacing: '0.06em',
                marginBottom: '8px',
              }}
            >
              [LEAD ORCHESTRATOR] — Gemini 3.8 Flash (High) // Zero Quota Burn
            </label>
            <select
              value={leadModel}
              onChange={(e) => setLeadModel(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '6px',
                background: 'rgba(6, 3, 11, 0.85)',
                border: '1px solid var(--line)',
                color: 'var(--ink)',
                fontFamily: 'var(--font-body)',
                fontSize: '0.92rem',
                outline: 'none',
              }}
            >
              <option value="Gemini 3.8 Flash (High)">Gemini 3.8 Flash (High) — Основная рабочая лошадка</option>
              <option value="Gemini 3.8 Flash">Gemini 3.8 Flash (Standard)</option>
              <option value="Claude 3.7 Sonnet">Claude 3.7 Sonnet (/boost резерв)</option>
            </select>
          </div>

          {/* Coder Model */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.76rem',
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                color: 'var(--crimson)',
                letterSpacing: '0.06em',
                marginBottom: '8px',
              }}
            >
              [AUTONOMOUS CODER] — DeepSeek V4.1 Flash // One-Shot Engine
            </label>
            <select
              value={coderModel}
              onChange={(e) => setCoderModel(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '6px',
                background: 'rgba(6, 3, 11, 0.85)',
                border: '1px solid var(--line)',
                color: 'var(--ink)',
                fontFamily: 'var(--font-body)',
                fontSize: '0.92rem',
                outline: 'none',
              }}
            >
              <option value="DeepSeek V4.1 Flash">DeepSeek V4.1 Flash (Быстрый, точный, 0.03¢ за задачу)</option>
              <option value="DeepSeek V4.1 Pro">DeepSeek V4.1 Pro (Глубокие алгоритмы, по прямому указанию)</option>
            </select>
          </div>

          {/* Budget Limit */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.76rem',
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                color: 'var(--gold)',
                letterSpacing: '0.06em',
                marginBottom: '8px',
              }}
            >
              [BUDGET GUARD LIMIT] — Защитный отсекатель сессии
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              {['0.01', '0.025', '0.05', '0.10', '0.50'].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setBudget(val)}
                  style={{
                    flex: 1,
                    padding: '8px 0',
                    borderRadius: '6px',
                    border: budget === val ? '1px solid var(--crimson)' : '1px solid var(--line)',
                    background: budget === val ? 'rgba(255, 0, 60, 0.22)' : 'rgba(124, 58, 237, 0.08)',
                    color: budget === val ? 'var(--ink)' : 'var(--ink-dim)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  ${val}
                </button>
              ))}
            </div>
          </div>

          {/* Auto-Heal Watchdog toggle */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 14px',
              borderRadius: '6px',
              background: 'rgba(124, 58, 237, 0.08)',
              border: '1px solid var(--line)',
            }}
          >
            <div>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--ink)' }}>
                Фоновый авто-хилер тестов (/watch)
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--ink-faint)', marginTop: '2px' }}>
                Автоматически прогоняет unit-тесты при сохранении и исправляет регрессии
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoHeal}
              onChange={(e) => setAutoHeal(e.target.checked)}
              style={{ width: '18px', height: '18px', accentColor: 'var(--crimson)', cursor: 'pointer' }}
            />
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '16px 24px',
            borderTop: '1px solid var(--line)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '10px',
          }}
        >
          <button onClick={onClose} className="btn-primary" style={{ padding: '8px 24px' }}>
            ПРИМЕНИТЬ
          </button>
        </div>
      </div>
    </div>
  );
}
