import React, { useState } from 'react';
import { 
  Sparkles, Cpu, ChevronDown, ChevronRight, Terminal, 
  Copy, Check
} from 'lucide-react';

export default function MessageTurn({ message }) {
  const isUser = message.role === 'user';
  const [thoughtsOpen, setThoughtsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (isUser) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          padding: '10px 24px',
          width: '100%',
        }}
      >
        <div
          style={{
            maxWidth: '780px',
            background: 'linear-gradient(135deg, rgba(76, 29, 149, 0.45), rgba(18, 10, 34, 0.75))',
            border: '1px solid var(--line-strong)',
            borderRadius: '12px 12px 2px 12px',
            padding: '14px 18px',
            color: 'var(--ink)',
            fontFamily: 'var(--font-body)',
            fontSize: '0.98rem',
            lineHeight: 1.55,
            boxShadow: '0 8px 24px -10px rgba(0, 0, 0, 0.8), 0 0 16px rgba(124, 58, 237, 0.25)',
          }}
        >
          {message.content}
        </div>
      </div>
    );
  }

  // Assistant Turn
  const isLead = message.agent === 'lead' || !message.agent;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        padding: '10px 24px',
        width: '100%',
        maxWidth: '920px',
        margin: '0 auto',
      }}
    >
      <div
        style={{
          width: '100%',
          background: 'rgba(18, 10, 34, 0.65)',
          border: '1px solid var(--line)',
          borderRadius: '12px',
          padding: '18px 22px',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          boxShadow: '0 12px 34px -12px rgba(0, 0, 0, 0.9)',
        }}
      >
        {/* Author Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--line)',
            paddingBottom: '12px',
            marginBottom: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                background: isLead ? 'rgba(124, 58, 237, 0.2)' : 'rgba(255, 0, 60, 0.2)',
                border: `1px solid ${isLead ? 'rgba(139, 92, 246, 0.4)' : 'rgba(255, 0, 60, 0.4)'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isLead ? <Sparkles size={14} color="var(--violet-soft)" /> : <Cpu size={14} color="var(--crimson)" />}
            </div>
            <div>
              <span
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 800,
                  fontSize: '0.94rem',
                  letterSpacing: '0.04em',
                  color: 'var(--ink)',
                }}
              >
                {isLead ? 'LEAD ARCHITECT' : 'DEEPSEEK CODER'}
              </span>
              <span
                style={{
                  marginLeft: '8px',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.74rem',
                  color: 'var(--ink-faint)',
                }}
              >
                {isLead ? 'Gemini 3.8 Flash (High)' : 'DeepSeek V4.1 Flash'}
              </span>
            </div>
          </div>

          <button
            onClick={handleCopy}
            className="btn-ghost"
            style={{ padding: '4px 8px', fontSize: '0.72rem' }}
            title="Скопировать ответ"
          >
            {copied ? <Check size={12} color="var(--gold)" /> : <Copy size={12} />}
            <span>{copied ? 'Скопировано' : 'Копировать'}</span>
          </button>
        </div>

        {/* Optional Foldable Reasoning / Thoughts */}
        {message.thoughts && (
          <div
            style={{
              marginBottom: '14px',
              border: '1px solid var(--line)',
              borderRadius: '6px',
              background: 'rgba(6, 3, 11, 0.6)',
              overflow: 'hidden',
            }}
          >
            <button
              onClick={() => setThoughtsOpen(!thoughtsOpen)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                background: 'transparent',
                border: 'none',
                color: 'var(--ink-dim)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.76rem',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {thoughtsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span style={{ fontWeight: 700, letterSpacing: '0.04em' }}>[ РАЗМЫШЛЕНИЯ МОДЕЛИ ]</span>
                {message.thoughtDuration && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--ink-faint)' }}>
                    ({message.thoughtDuration})
                  </span>
                )}
              </div>
              <span style={{ fontSize: '0.68rem', color: 'var(--ink-faint)' }}>
                {thoughtsOpen ? 'СВЕРНУТЬ' : 'РАЗВЕРНУТЬ'}
              </span>
            </button>
            {thoughtsOpen && (
              <div
                style={{
                  padding: '10px 14px',
                  borderTop: '1px solid var(--line)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.76rem',
                  lineHeight: 1.5,
                  color: 'var(--ink-dim)',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {message.thoughts}
              </div>
            )}
          </div>
        )}

        {/* Optional Tool Calls */}
        {message.tools && message.tools.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '14px' }}>
            {message.tools.map((tool, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '6px 10px',
                  borderRadius: '6px',
                  background: 'rgba(124, 58, 237, 0.08)',
                  border: '1px solid var(--line)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.74rem',
                }}
              >
                <Terminal size={12} color="var(--violet-soft)" />
                <span style={{ color: 'var(--ink)', fontWeight: 700 }}>{tool.name}</span>
                <span style={{ color: 'var(--ink-faint)' }}>({tool.target || ''})</span>
                <span style={{ marginLeft: 'auto', color: 'var(--gold)', fontSize: '0.68rem' }}>
                  ✓ READY
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Main Content Body */}
        <div
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '0.98rem',
            lineHeight: 1.6,
            color: 'var(--ink)',
            whiteSpace: 'pre-wrap',
          }}
        >
          {message.content}
        </div>
      </div>
    </div>
  );
}
