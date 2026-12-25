import React from 'react';
import { SoundIcon } from './Icons.jsx';

export default function ExperienceFooter({ motionPaused, onToggleMotion, sound }) {
  return (
    <footer className="experience-footer">
      <div className="playback-controls">
        <button
          className="motion-button"
          aria-label={motionPaused ? 'Resume ambient motion' : 'Pause ambient motion'}
          aria-pressed={motionPaused}
          onClick={onToggleMotion}
          title={motionPaused ? 'Resume motion' : 'Pause motion'}
        >
          <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path d={motionPaused ? 'm6 3 11 7-11 7Z' : 'M5 4h3v12H5zm7 0h3v12h-3z'} />
          </svg>
        </button>
        <button
          className="sound-button"
          onClick={sound.toggle}
          aria-label={sound.enabled ? 'Mute ambient sound' : 'Enable ambient sound'}
          aria-pressed={sound.enabled}
          title="Toggle ambient sound"
        >
          <SoundIcon enabled={sound.enabled} />
        </button>
      </div>
    </footer>
  );
}
