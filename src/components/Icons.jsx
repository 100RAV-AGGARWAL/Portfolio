import React from 'react';
export function Arrow({ direction = 'diagonal', ...props }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d={
          direction === 'down'
            ? 'M12 4v16m-6-6 6 6 6-6'
            : direction === 'right'
              ? 'M4 12h16m-6-6 6 6-6 6'
              : 'M6 18 18 6M6 6h12v12'
        }
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function SoundIcon({ enabled }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="m11 5-5 4H3v6h3l5 4V5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {enabled ? (
        <path
          d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      ) : (
        <path d="m16 9 5 6m0-6-5 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function Spark({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <path d="M40 3v74M3 40h74M14 14l52 52M14 66l52-52" stroke="currentColor" strokeWidth="2" />
      <circle cx="40" cy="40" r="15" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
