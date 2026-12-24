import React from 'react';
import { Sparkles, Cpu, Activity } from 'lucide-react';

export default function TopNav({
  title = '✦ СЕАНС СВЯЗИ // ROYAL COMMAND',
  messageCount = 0,
  leadModel = 'Gemini 3.8 Flash (High)',
  coderModel = 'DeepSeek V4.1 Flash',
  budget = '$0.025',
}) {
  return (
    <header
      style={{
        height: '56px',
        borderBottom: '1px solid var(--line)',
        background: 'rgba(6, 3, 11, 0.65)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 24px',
        zIndex: 5,
        userSelect: 'none',
        fontFamily: 'var(--font-body)',
      }}
    >
      {/* Left: Chat Title & Status */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <span
          style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: 'var(--crimson)',
            boxShadow: '0 0 10px var(--crimson)',
          }}
        />
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-display)',
            fontSize: '1.05rem',
            fontWeight: 800,
            letterSpacing: '0.02em',
            color: 'var(--ink)',
          }}
        >
          {title}
        </h1>
        {messageCount > 0 && (
          <span
            style={{
              padding: '2px 8px',
              borderRadius: '999px',
              background: 'rgba(124, 58, 237, 0.15)',
              border: '1px solid var(--line)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.68rem',
              color: 'var(--violet-soft)',
            }}
          >
            {messageCount} msg
          </span>
        )}
      </div>

      {/* Right: Agent Team Status & Badges */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {/* Lead Badge */}
        <div
          className="btn-ghost"
          style={{
            padding: '4px 10px',
            fontSize: '0.74rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
          title="Lead Orchestrator Model"
        >
          <Sparkles size={13} color="var(--violet-soft)" />
          <span style={{ color: 'var(--ink-faint)' }}>LEAD:</span>
          <span style={{ color: 'var(--ink)', fontWeight: 700 }}>{leadModel}</span>
        </div>

        {/* Coder Badge */}
        <div
          className="btn-ghost"
          style={{
            padding: '4px 10px',
            fontSize: '0.74rem',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
          title="Autonomous Coding Engine"
        >
          <Cpu size={13} color="var(--crimson)" />
          <span style={{ color: 'var(--ink-faint)' }}>CODER:</span>
          <span style={{ color: 'var(--ink)', fontWeight: 700 }}>{coderModel}</span>
        </div>

        {/* Budget Pill */}
        <div
          style={{
            padding: '4px 10px',
            borderRadius: '6px',
            background: 'rgba(255, 0, 60, 0.12)',
            border: '1px solid var(--line-strong)',
            color: 'var(--crimson)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.74rem',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
          }}
          title="Dynamic User Budget Limit"
        >
          <Activity size={12} />
          <span>BUDGET: {budget}</span>
        </div>
      </div>
    </header>
  );
}
