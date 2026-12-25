import React from 'react';

export default function Conversation({ chapter, dialogue, respond }) {
  return (
    <aside
      className={`dialogue dialogue-${chapter} ${dialogue ? 'has-response' : ''}`}
      aria-label="Portfolio conversation"
    >
      {dialogue && (
        <p aria-live="polite" aria-atomic="true">
          {dialogue}
        </p>
      )}
      <button
        className="avatar-greeting"
        aria-label="Say hello"
        onClick={() => respond('wave', 'Hey there! Good to have you here.')}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          aria-hidden="true"
        >
          <path d="m8 13-3-4a1.5 1.5 0 0 1 2.4-1.8l3 4-4-7a1.4 1.4 0 0 1 2.5-1.3l4 7-2-7a1.4 1.4 0 0 1 2.7-.7l2 7-.6-5a1.4 1.4 0 0 1 2.8-.3l.7 8 1-2a1.5 1.5 0 0 1 2.6 1.5l-3 6c-1.5 3-5.5 4-8 1L6 14a1.5 1.5 0 0 1 2-2Z" />
        </svg>
      </button>
    </aside>
  );
}
