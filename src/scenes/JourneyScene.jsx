import React from 'react';
import { Arrow } from '../components/Icons.jsx';
import { experiences } from '../data/portfolio.js';

export default function JourneyScene({ selectedExperience, setSelectedExperience, respond }) {
  const experience = experiences[selectedExperience];
  return (
    <section className="scene journey-scene" aria-labelledby="journey-title">
      <div className="scene-panel journey-panel">
        <p className="eyebrow">
          <span className="chapter-marker">02</span>The person behind the projects
        </p>
        <h2 id="journey-title">
          Built on experience.
          <br />
          <span>Driven by curiosity.</span>
        </h2>
        <p className="journey-intro">
          Different teams. New perspectives. A few chapters that shaped how I think and build.
        </p>
        <div className="career-tabs" aria-label="Career chapters">
          {experiences.map((item, index) => (
            <button
              key={item.id}
              aria-pressed={selectedExperience === index}
              className={selectedExperience === index ? 'selected' : ''}
              onClick={() => setSelectedExperience(index)}
            >
              <span className="career-dot" aria-hidden="true" />
              <span>{item.shortName}</span>
            </button>
          ))}
        </div>
        <article className="career-detail" key={experience.id}>
          <div className="career-meta">
            <span>{experience.period}</span>
            <span>Chapter 0{selectedExperience + 1}</span>
          </div>
          <p className="career-company">
            <span aria-hidden="true">{['ZS', 'E', 'K'][selectedExperience]}</span>
            {experience.company}
          </p>
          <h3>{experience.role}</h3>
          <p>{experience.summary}</p>
          {experience.awards && <p className="career-awards">{experience.awards.join(' · ')}</p>}
          <div className="tag-list">
            {experience.tags.slice(0, 4).map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        </article>
        <button
          className="text-link lesson-link"
          onClick={() => respond('think', experience.lesson)}
        >
          What did you learn? <Arrow />
        </button>
      </div>
      <div className="journey-highlights" aria-label="Impact at ZS Associates">
        <div>
          <span className="highlight-context">At ZS Associates</span>
          <strong>
            ≈90%<span>↗</span>
          </strong>
          <p>API performance improvement</p>
        </div>
        <div>
          <span className="highlight-context">At ZS Associates</span>
          <strong>
            97%<span>↘</span>
          </strong>
          <p>Lower concurrent API load</p>
        </div>
      </div>
    </section>
  );
}
