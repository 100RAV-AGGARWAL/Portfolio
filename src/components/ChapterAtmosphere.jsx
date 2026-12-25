import React from 'react';
import { Spark } from './Icons.jsx';

const notes = {
  1: ['Made with curiosity', 'Ideas → useful things', 'A little code. A lot of care.'],
  2: ['Always learning', 'People, products & progress', 'Every chapter adds something.'],
  4: ['Good things ahead', 'Say hello!', 'The next idea starts with a conversation.'],
};

export default function ChapterAtmosphere({ chapter }) {
  const note = notes[chapter];
  if (!note) return null;
  return (
    <div className={`chapter-atmosphere atmosphere-${chapter}`} aria-hidden="true">
      <div className="portrait-backdrop" />
      <div className="portrait-orbit" />
      <div className="portrait-sticker">
        <Spark />
        <span>{note[0]}</span>
      </div>
      <div className="portrait-note">
        <span className="note-dot" />
        {note[1]}
      </div>
      <div className="portrait-caption">
        <span>✳</span>
        {note[2]}
      </div>
    </div>
  );
}
