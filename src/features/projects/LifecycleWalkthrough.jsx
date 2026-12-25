import React, { useId, useState } from 'react';

export default function LifecycleWalkthrough({ steps }) {
  const [selected, setSelected] = useState(0);
  const resultId = useId();
  const step = steps[selected];
  return (
    <section className="query-walkthrough" aria-label="HarvAI lifecycle overview">
      <p className="detail-kicker">The product workflow</p>
      <h3>Follow one document.</h3>
      <p>
        Explore the lifecycle described in the pitch deck, from its first draft to a trusted final
        record.
      </p>
      <div className="query-steps" role="group" aria-label="Choose a lifecycle stage">
        {steps.map((item, index) => (
          <button
            key={item.label}
            type="button"
            aria-pressed={selected === index}
            aria-controls={resultId}
            onClick={() => setSelected(index)}
          >
            <span aria-hidden="true">{index + 1} / </span>
            {item.label}
          </button>
        ))}
      </div>
      <div
        id={resultId}
        className="lifecycle-detail"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <h3>{step.title}</h3>
        <p>{step.description}</p>
      </div>
    </section>
  );
}
