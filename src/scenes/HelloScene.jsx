import React from 'react';
import { Arrow } from '../components/Icons.jsx';
import { profile } from '../data/portfolio.js';

export default function HelloScene({ goTo }) {
  return (
    <section className="scene hello-scene" aria-labelledby="hello-title">
      <div className="hello-portrait-frame">
        <img
          className="hero-portrait"
          src="/assets/opening-hoodie.png"
          alt="Sourav wearing a black hoodie over a cream T-shirt"
          fetchPriority="high"
        />
      </div>
      <div className="hello-copy">
        <p className="eyebrow">
          <span className="live-dot" />
          {profile.role}
        </p>
        <h1 id="hello-title">
          <span>Hi.</span>
          <span>I'm</span>
          <span className="name-flip" aria-label="Sourav.">
            <span className="name-cube" aria-hidden="true">
              <span className="name-face name-face-front" />
              <span className="name-face name-face-green" />
              <span className="name-face name-face-back" />
            </span>
            <span className="name-text" aria-hidden="true">
              Sourav.
            </span>
          </span>
        </h1>
        <div className="hero-actions">
          <button className="button button-primary" onClick={() => goTo(1)}>
            Explore my work <Arrow />
          </button>
        </div>
      </div>
    </section>
  );
}
