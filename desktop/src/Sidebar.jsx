import React from 'react';
import { Plus, Trash2, Settings, FolderGit2 } from 'lucide-react';

export default function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onOpenSettings,
  workspacePath = '.',
}) {
  return (
    <aside
      style={{
        width: '280px',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderRight: '1px solid var(--line)',
        background: 'rgba(6, 3, 11, 0.78)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        zIndex: 10,
        position: 'relative',
        userSelect: 'none',
        fontFamily: 'var(--font-body)',
      }}
    >
      {/* 1. Brand Header with Real Geass Sigil */}
      <div
        style={{
          padding: '18px 18px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <div
          className="animate-sigil-pulse"
          style={{
            position: 'relative',
            width: '34px',
            height: '34px',
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <svg viewBox="0 0 48 48" width="34" height="34" role="img" aria-label="Geass sigil">
            <defs>
              <radialGradient id="sigilGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ff003c" stopOpacity="0.95" />
                <stop offset="70%" stopColor="#7c3aed" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#7c3aed" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="24" cy="24" r="22" fill="url(#sigilGlow)" />
            <path
              d="M24 8 L30 20 L42 24 L30 28 L24 40 L18 28 L6 24 L18 20 Z"
              fill="none"
              stroke="#ff003c"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <circle cx="24" cy="24" r="4.5" fill="#ff003c" />
            <circle cx="24" cy="24" r="2" fill="#06030b" />
          </svg>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 900,
              fontSize: '1.05rem',
              letterSpacing: '0.12em',
              color: 'var(--ink)',
              lineHeight: 1.1,
            }}
          >
            KILLERZERO
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontWeight: 600,
                fontSize: '0.72rem',
                color: 'var(--crimson)',
                letterSpacing: '0.08em',
              }}
            >
              KillerMaxCLI
            </span>
            <span style={{ fontSize: '0.68rem', color: 'var(--ink-faint)' }}>•</span>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.68rem',
                color: 'var(--violet-soft)',
                letterSpacing: '0.06em',
              }}
            >
              EXTERM
            </span>
          </div>
        </div>
      </div>

      {/* 2. New Chat Action Button */}
      <div style={{ padding: '14px 16px 8px' }}>
        <button
          onClick={onNewSession}
          className="btn-primary"
          style={{
            width: '100%',
            padding: '10px 14px',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
          }}
        >
          <Plus size={16} strokeWidth={2.5} />
          <span>Новый диалог</span>
        </button>
      </div>

      {/* 3. Sessions List */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '8px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
        }}
      >
        <div
          style={{
            padding: '6px 8px',
            fontSize: '0.7rem',
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.12em',
            color: 'var(--ink-faint)',
          }}
        >
          [ СЕАНСЫ СВЯЗИ ]
        </div>

        {sessions.length === 0 ? (
          <div
            style={{
              padding: '24px 12px',
              textAlign: 'center',
              fontSize: '0.8rem',
              color: 'var(--ink-faint)',
              fontFamily: 'var(--font-mono)',
            }}
          >
            Архив диалогов пуст
          </div>
        ) : (
          sessions.map((session) => {
            const isActive = session.id === activeSessionId;
            return (
              <div
                key={session.id}
                onClick={() => onSelectSession(session.id)}
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  border: isActive ? '1px solid var(--line-strong)' : '1px solid transparent',
                  background: isActive ? 'rgba(124, 58, 237, 0.18)' : 'transparent',
                  color: isActive ? 'var(--ink)' : 'var(--ink-dim)',
                  transition: 'all 0.18s var(--ease)',
                }}
                onMouseEnter={(e) => {
                  if (!isActive) e.currentTarget.style.background = 'rgba(124, 58, 237, 0.08)';
                }}
                onMouseLeave={(e) => {
                  if (!isActive) e.currentTarget.style.background = 'transparent';
                }}
              >
                {/* Active Crimson Sigil Dot */}
                <span
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    background: isActive ? 'var(--crimson)' : 'var(--line)',
                    flexShrink: 0,
                    boxShadow: isActive ? '0 0 8px var(--crimson)' : 'none',
                  }}
                />

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: '0.88rem',
                      fontWeight: isActive ? 700 : 500,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {session.title || 'Новый сеанс'}
                  </div>
                  {session.updatedAt && (
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.68rem',
                        color: 'var(--ink-faint)',
                        marginTop: '2px',
                      }}
                    >
                      {session.updatedAt}
                    </div>
                  )}
                </div>

                {/* Delete button */}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteSession(session.id);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--ink-faint)',
                    padding: '4px',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.color = 'var(--crimson)';
                    e.currentTarget.style.background = 'rgba(255, 0, 60, 0.15)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.color = 'var(--ink-faint)';
                    e.currentTarget.style.background = 'transparent';
                  }}
                  title="Удалить сеанс"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* 4. Active Workspace Card */}
      <div
        style={{
          margin: '0 12px 10px',
          padding: '10px 12px',
          borderRadius: '8px',
          background: 'rgba(18, 10, 34, 0.65)',
          border: '1px solid var(--line)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--ink-dim)' }}>
          <FolderGit2 size={14} color="var(--violet-soft)" />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', fontWeight: 700, color: 'var(--ink)' }}>
            WORKSPACE
          </span>
        </div>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.72rem',
            color: 'var(--ink-dim)',
            marginTop: '4px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={workspacePath}
        >
          {workspacePath}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
          <span
            style={{
              padding: '2px 6px',
              fontSize: '0.66rem',
              fontFamily: 'var(--font-mono)',
              border: '1px solid var(--line)',
              borderRadius: '4px',
              color: 'var(--ink-dim)',
            }}
          >
            branch: main
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.66rem', color: 'var(--crimson)' }}>
            ● active
          </span>
        </div>
      </div>

      {/* 5. Bottom System Status & User Bar */}
      <div
        style={{
          padding: '12px 16px',
          borderTop: '1px solid var(--line)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="status-pill" style={{ padding: '3px 8px', fontSize: '0.66rem' }}>
            <span className="status-dot animate-dot-blink" style={{ width: '6px', height: '6px' }} />
            <span>GEASS ONLINE</span>
          </span>
        </div>

        <button
          onClick={onOpenSettings}
          className="btn-ghost"
          style={{
            padding: '5px 8px',
            fontSize: '0.72rem',
          }}
          title="Настройки KillerMax Exterm"
        >
          <Settings size={13} />
          <span>ОПЦИИ</span>
        </button>
      </div>
    </aside>
  );
}
