import React, { lazy, Suspense, useMemo, useState } from 'react';
import { technologies, technologyGroups } from '../data/technologies.js';

const TechnologyBalls = lazy(() => import('../features/stack/TechnologyBalls.jsx'));

export default function TechStackScene({ reducedMotion, paused, active }) {
  const [group, setGroup] = useState('All');
  const [selected, setSelected] = useState(null);
  const visible = useMemo(
    () => (group === 'All' ? technologies : technologies.filter((item) => item.group === group)),
    [group],
  );
  return (
    <section className="scene stack-scene" aria-labelledby="stack-title">
      <div className="stack-copy">
        <p className="eyebrow">
          <span className="chapter-marker">03</span>The tools behind the work
        </p>
        <h2 id="stack-title">
          My tech
          <br />
          <span>stack.</span>
        </h2>
        <p className="stack-intro">A toolkit for turning “what if” into “it works”.</p>
        <div className="stack-filters" role="group" aria-label="Filter technologies">
          {technologyGroups.map((label) => (
            <button
              key={label}
              aria-pressed={label === group}
              onClick={() => {
                setGroup(label);
                setSelected(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="stack-selection" aria-live="polite" aria-atomic="true">
          {selected ? (
            <>
              <span className="stack-selection-name">{selected.name}</span>
              <p>{selected.description}</p>
            </>
          ) : (
            <>
              <span className="stack-selection-name">A few of my building blocks.</span>
              <p>Pick a tool to see where it fits in my work.</p>
            </>
          )}
        </div>
        <p className="stack-footnote">
          <span>✳</span>Always room for something new.
        </p>
      </div>
      <div className="stack-playground">
        <div className="playground-caption">
          <span>{visible.length} tools, endless possibilities</span>
          <span aria-hidden="true">↗</span>
        </div>
        <Suspense
          fallback={
            <div className="stack-loading" role="status" aria-label="Loading technologies" />
          }
        >
          <TechnologyBalls
            items={visible}
            reducedMotion={reducedMotion}
            paused={paused}
            active={active}
            selected={selected}
            onSelect={setSelected}
          />
        </Suspense>
      </div>
    </section>
  );
}
