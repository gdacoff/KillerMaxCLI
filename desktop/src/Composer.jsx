import React, { useState, useRef, useEffect } from 'react';
import { ArrowUp, Paperclip, Users, Sparkles, Cpu } from 'lucide-react';

export default function Composer({ onSendMessage, disabled = false }) {
  const [text, setText] = useState('');
  const [targetRole, setTargetRole] = useState('team');
  const textareaRef = useRef(null);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
    }
  }, [text]);

  const handleSubmit = (e) => {
    if (e) e.preventDefault();
    if (!text.trim() || disabled) return;
    onSendMessage({ content: text.trim(), target: targetRole });
    setText('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const ROLES = [
    { id: 'team', label: 'TEAM', icon: <Users size={12} /> },
    { id: 'lead', label: 'LEAD', icon: <Sparkles size={12} color="var(--violet-soft)" /> },
    { id: 'coder', label: 'CODER', icon: <Cpu size={12} color="var(--crimson)" /> },
  ];

  return (
    <div
      style={{
        padding: '16px 24px 24px',
        width: '100%',
        maxWidth: '920px',
        margin: '0 auto',
        zIndex: 10,
        position: 'relative',
        fontFamily: 'var(--font-body)',
      }}
    >
      <div
        className="glass"
        style={{
          borderRadius: '12px',
          background: 'rgba(18, 10, 34, 0.75)',
          border: '1px solid var(--line-strong)',
          padding: '12px 16px 10px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          boxShadow: '0 16px 40px -12px rgba(0, 0, 0, 0.95), 0 0 24px rgba(124, 58, 237, 0.25)',
        }}
      >
        {/* Text Area */}
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Поставить боевую задачу для команды KillerMax Exterm... (Enter для отправки)"
          disabled={disabled}
          rows={1}
          style={{
            width: '100%',
            background: 'transparent',
            border: 'none',
            outline: 'none',
            color: 'var(--ink)',
            fontFamily: 'var(--font-body)',
            fontSize: '1rem',
            lineHeight: 1.5,
            resize: 'none',
            maxHeight: '180px',
            overflowY: 'auto',
          }}
        />

        {/* Action Controls Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: '6px',
            borderTop: '1px solid rgba(124, 58, 237, 0.18)',
          }}
        >
          {/* Target Role Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.68rem',
                color: 'var(--ink-faint)',
                letterSpacing: '0.06em',
                marginRight: '2px',
              }}
            >
              TARGET:
            </span>
            {ROLES.map((role) => {
              const active = targetRole === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => setTargetRole(role.id)}
                  style={{
                    padding: '3px 9px',
                    borderRadius: '4px',
                    border: active ? '1px solid var(--crimson)' : '1px solid var(--line)',
                    background: active ? 'rgba(255, 0, 60, 0.18)' : 'transparent',
                    color: active ? 'var(--ink)' : 'var(--ink-dim)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.72rem',
                    fontWeight: active ? 700 : 500,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {role.icon}
                  <span>{role.label}</span>
                </button>
              );
            })}
          </div>

          {/* Right Controls: Attachment + Send Button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="btn-ghost"
              style={{
                width: '32px',
                height: '32px',
                padding: 0,
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              title="Прикрепить файл или снимок"
            >
              <Paperclip size={14} />
            </button>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={!text.trim() || disabled}
              className="btn-primary"
              style={{
                width: '34px',
                height: '34px',
                padding: 0,
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: text.trim() ? 1 : 0.4,
                cursor: text.trim() ? 'pointer' : 'default',
              }}
              title="Отдать команду (Enter)"
            >
              <ArrowUp size={16} strokeWidth={2.8} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
