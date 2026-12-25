import React from 'react';
import { Arrow, Spark } from '../components/Icons.jsx';
import { contact } from '../data/portfolio.js';

export default function ContactScene({ respond, goTo }) {
  const [copied, setCopied] = React.useState(false);
  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(contact.email);
      setCopied(true);
      respond('nod', 'Email copied. I’m looking forward to hearing what you have in mind.');
    } catch {
      respond('nod', `You can reach me at ${contact.email}.`);
    }
  };
  return (
    <section className="scene contact-scene" aria-labelledby="contact-title">
      <div className="scene-panel contact-panel">
        <p className="eyebrow">
          <Spark />
          Good things start with a conversation
        </p>
        <h2 id="contact-title">
          A new idea?
          <br />
          <span>I'm all ears.</span>
        </h2>
        <p className="contact-description">
          Something to build. A story to share.
          <br />
          Or just a hello. I'd love to hear from you.
        </p>
        <div className="conversation-topics" aria-label="Conversation starters">
          <span>A project idea</span>
          <span>A new opportunity</span>
          <span>Just saying hi</span>
        </div>
        <a className="contact-email" href={`mailto:${contact.email}`}>
          {contact.email}
          <Arrow />
        </a>
        <div className="contact-actions">
          <a
            className="button button-primary"
            href={`mailto:${contact.email}`}
            onClick={() =>
              respond('wave', 'Thanks for stopping by. Let’s make something worth sharing.')
            }
          >
            Let's talk <Arrow />
          </a>
          <button className="text-link" onClick={copyEmail}>
            {copied ? 'Email copied ✓' : 'Copy email'}
            <span aria-hidden="true">{copied ? '✓' : '+'}</span>
          </button>
        </div>
        <div className="contact-links">
          <a href={contact.github} target="_blank" rel="noreferrer">
            GitHub <Arrow />
          </a>
          <a href={contact.linkedin} target="_blank" rel="noreferrer">
            LinkedIn <Arrow />
          </a>
          <a href={contact.resume} target="_blank" rel="noreferrer">
            Résumé <Arrow />
          </a>
        </div>
        <button className="replay-link" onClick={() => goTo(0)}>
          <Arrow direction="right" />
          Back to the beginning
        </button>
      </div>
    </section>
  );
}
