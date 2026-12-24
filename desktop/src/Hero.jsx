import React from 'react';
import { Sparkles, Code2, Scale, Search } from 'lucide-react';

export default function Hero({ onSelectPrompt }) {
  const PROMPTS = [
    {
      idx: '01',
      icon: <Sparkles size={16} color="var(--violet-soft)" />,
      label: 'System Architecture & Contracts',
      desc: 'Проектирование чистой архитектуры и строгих API-схем без расхода платных токенов',
      text: 'Спроектируй архитектуру и API контракты для новой подсистемы. Сделай упор на type-safety и отсутствие узких мест.',
    },
    {
      idx: '02',
      icon: <Code2 size={16} color="var(--crimson)" />,
      label: 'Autonomous Coding Engine',
      desc: 'One-Shot кодинг от DeepSeek: чистый, компилируемый production-код с обработкой ошибок',
      text: 'Реализуй модуль с чистой архитектурой. Проверь краевые случаи, обработку ошибок и напиши юнит-тесты.',
    },
    {
      idx: '03',
      icon: <Scale size={16} color="var(--gold)" />,
      label: 'Auto-Merge Court (/judge)',
      desc: 'Кросс-модельное ревью качества кода, автоматическое устранение дефектов и верификация',
      text: '/judge Проведи аудит качества кода, найди потенциальные регрессии и доведи score до 100%.',
    },
    {
      idx: '04',
      icon: <Search size={16} color="var(--crimson)" />,
      label: 'Camoufox Visual Audit (/audit)',
      desc: 'Визуальный сквозной E2E аудит интерфейса, DOM-переполнений и ошибок консоли',
      text: '/audit Проведи визуальный аудит интерфейса через stealth-браузер, найди ошибки рендеринга.',
    },
  ];

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'flex-start',
        padding: '40px 60px',
        maxWidth: '1100px',
        margin: '0 auto',
        width: '100%',
        zIndex: 2,
        userSelect: 'none',
        fontFamily: 'var(--font-body)',
      }}
    >
      {/* Editorial Header */}
      <div style={{ marginBottom: '28px', maxWidth: '720px' }}>
        <p className="eyebrow">
          <span className="eyebrow-line" aria-hidden="true" />
          [ ROYAL BRITANNIA // CLASSIFIED DOSSIER 00 ]
        </p>

        <h1
          style={{
            margin: '0 0 12px',
            display: 'flex',
            flexDirection: 'column',
            lineHeight: 0.92,
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 900,
              fontSize: 'clamp(2.8rem, 6vw, 5.2rem)',
              letterSpacing: '-0.03em',
              background: 'linear-gradient(180deg, #ffffff 0%, #f3ecff 40%, #d8b4fe 100%)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
              filter: 'drop-shadow(0 2px 6px rgba(76,29,149,.55)) drop-shadow(0 0 24px rgba(139,92,246,.25))',
            }}
          >
            KILLERZERO
          </span>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontWeight: 700,
              fontSize: 'clamp(1.1rem, 2.5vw, 1.6rem)',
              color: 'var(--crimson)',
              letterSpacing: '0.14em',
              marginTop: '6px',
              textShadow: '0 0 18px rgba(255,0,60,.55), 0 2px 4px rgba(0,0,0,.7)',
            }}
          >
            // KILLERMAX EXTERMEDITION
          </span>
        </h1>

        <blockquote
          style={{
            margin: '18px 0 0',
            paddingLeft: '16px',
            borderLeft: '2px solid var(--crimson)',
            fontFamily: 'var(--font-body)',
            fontStyle: 'italic',
            fontSize: '1.05rem',
            lineHeight: 1.55,
            color: 'var(--ink-dim)',
          }}
        >
          <p style={{ margin: 0 }}>“The only ones who should kill, are those who are prepared to be killed.”</p>
          <cite
            style={{
              display: 'block',
              marginTop: '4px',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.78rem',
              color: 'var(--violet-soft)',
              fontStyle: 'normal',
            }}
          >
            — Lelouch vi Britannia
          </cite>
        </blockquote>
      </div>

      {/* Quick Actions Cards */}
      <div
        style={{
          width: '100%',
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: '14px',
          marginTop: '8px',
        }}
      >
        {PROMPTS.map((item) => (
          <div
            key={item.idx}
            onClick={() => onSelectPrompt(item.text)}
            className="glass-card"
            style={{
              padding: '16px 18px',
              borderRadius: '8px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '14px',
            }}
          >
            <div
              style={{
                padding: '10px',
                borderRadius: '8px',
                background: 'rgba(124, 58, 237, 0.12)',
                border: '1px solid var(--line)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {item.icon}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '4px',
                }}
              >
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.74rem',
                    color: 'var(--crimson)',
                    fontWeight: 800,
                  }}
                >
                  [{item.idx}]
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 800,
                    fontSize: '0.96rem',
                    color: 'var(--ink)',
                  }}
                >
                  {item.label}
                </span>
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: '0.84rem',
                  color: 'var(--ink-dim)',
                  lineHeight: 1.4,
                }}
              >
                {item.desc}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
