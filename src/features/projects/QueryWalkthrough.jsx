import React, { useId, useState } from 'react';

const sampleUsers = [
  ['1', 'Mira'],
  ['2', 'Leo'],
  ['3', 'Noor'],
];

const sampleProjects = [
  ['1', 'Map notes', 'active'],
  ['1', 'Reading list', 'paused'],
  ['2', 'Photo journal', 'active'],
];

const querySteps = [
  {
    label: 'FROM',
    sql: 'FROM users',
    description: 'Start with the three people in our sample users table.',
    columns: ['users.id', 'users.name'],
    rows: sampleUsers,
  },
  {
    label: 'JOIN',
    sql: 'FROM users\nJOIN projects ON users.id = projects.user_id',
    description:
      'Match each person to their projects. Mira has two matches. Noor has none, so an inner join leaves Noor out.',
    columns: ['users.name', 'projects.title', 'projects.status'],
    rows: [
      ['Mira', 'Map notes', 'active'],
      ['Mira', 'Reading list', 'paused'],
      ['Leo', 'Photo journal', 'active'],
    ],
  },
  {
    label: 'WHERE',
    sql: "FROM users\nJOIN projects ON users.id = projects.user_id\nWHERE projects.status = 'active'",
    description: 'Keep the active projects. The paused reading list drops out.',
    columns: ['users.name', 'projects.title', 'projects.status'],
    rows: [
      ['Mira', 'Map notes', 'active'],
      ['Leo', 'Photo journal', 'active'],
    ],
  },
  {
    label: 'SELECT',
    sql: "SELECT users.name, projects.title\nFROM users\nJOIN projects ON users.id = projects.user_id\nWHERE projects.status = 'active'",
    description: 'Choose the two columns we want to see: a person and their active project.',
    columns: ['name', 'title'],
    rows: [
      ['Mira', 'Map notes'],
      ['Leo', 'Photo journal'],
    ],
  },
];

function SampleTable({ caption, columns, rows }) {
  return (
    <div className="query-table-wrap">
      <table className="query-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function QueryWalkthrough() {
  const [stepIndex, setStepIndex] = useState(0);
  const step = querySteps[stepIndex];
  const resultId = useId();

  return (
    <section className="query-walkthrough" aria-label="SQL example walkthrough">
      <p className="detail-kicker">A small example</p>
      <h3>Follow the rows.</h3>
      <p className="detail-description">
        Choose a step to see how this sample query takes shape. This illustration uses fictional
        people and projects.
      </p>
      <div className="query-steps" role="group" aria-label="Choose a query step">
        {querySteps.map((item, index) => (
          <button
            key={item.label}
            type="button"
            className={`button ${stepIndex === index ? 'button-primary' : 'button-outline'}`}
            aria-pressed={stepIndex === index}
            aria-controls={resultId}
            onClick={() => setStepIndex(index)}
          >
            <span aria-hidden="true">{String(index + 1).padStart(2, '0')} </span>
            {item.label}
          </button>
        ))}
      </div>
      <div id={resultId}>
        <p className="detail-description" role="status" aria-live="polite" aria-atomic="true">
          <strong>{step.label}.</strong> {step.description}
        </p>
        <pre
          className="query-sql"
          tabIndex={0}
          aria-label={`SQL illustration at the ${step.label} step`}
        >
          <code>{step.sql}</code>
        </pre>
        <SampleTable
          caption={`After ${step.label}: ${step.rows.length} sample rows`}
          columns={step.columns}
          rows={step.rows}
        />
      </div>
      <details className="sample-data">
        <summary>See the sample data</summary>
        <SampleTable caption="users" columns={['id', 'name']} rows={sampleUsers} />
        <SampleTable
          caption="projects"
          columns={['user_id', 'title', 'status']}
          rows={sampleProjects}
        />
      </details>
    </section>
  );
}
