import React, { useEffect, useId, useRef } from 'react';
import { Arrow } from '../../components/Icons.jsx';
import QueryWalkthrough from './QueryWalkthrough.jsx';
import LifecycleWalkthrough from './LifecycleWalkthrough.jsx';

export default function ProjectDetail({ project, mode = 'story', onClose }) {
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  const isOpen = Boolean(project);

  useEffect(() => {
    if (!isOpen) return undefined;

    const dialog = dialogRef.current;
    const previouslyFocused = document.activeElement;
    const alreadyLocked = document.body.classList.contains('detail-open');

    document.body.classList.add('detail-open');
    if (!dialog.open) dialog.showModal();
    closeButtonRef.current?.focus({ preventScroll: true });

    return () => {
      if (dialog.open) dialog.close();
      if (!alreadyLocked) document.body.classList.remove('detail-open');
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  if (!project) return null;

  return (
    <dialog
      ref={dialogRef}
      className="project-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-topline">
        <p className="detail-kicker">
          {mode === 'story' ? 'Behind the build' : 'Explore the project'}
        </p>
        <button
          ref={closeButtonRef}
          type="button"
          className="icon-button"
          aria-label="Close detail"
          onClick={onClose}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="m6 6 12 12M18 6 6 18"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <p className="detail-kicker">{project.eyebrow}</p>
      <h2 id={titleId} className="detail-title">
        {project.title}
      </h2>
      <p id={descriptionId} className="detail-description">
        {project.shortDescription}
      </p>
      <ul className="tag-list" aria-label="Project technologies and focus">
        {project.tags.map((tag) => (
          <li key={tag}>{tag}</li>
        ))}
      </ul>

      {mode === 'story' ? (
        <div className="detail-story">
          <section>
            <h3>The question</h3>
            <p>{project.story.problem}</p>
          </section>
          <section>
            <h3>The approach</h3>
            <p>{project.story.approach}</p>
          </section>
          <section>
            <h3>The takeaway</h3>
            <p>{project.story.lesson}</p>
          </section>
        </div>
      ) : project.id === 'query-visualizer' ? (
        <QueryWalkthrough key={project.id} />
      ) : project.workflow ? (
        <LifecycleWalkthrough key={project.id} steps={project.workflow} />
      ) : null}

      <figure className="detail-image">
        <img
          src={project.screenshot}
          alt={project.screenshotAlt || `${project.title} application interface`}
          loading="lazy"
        />
        <figcaption>{project.screenshotCaption || `A look inside ${project.title}.`}</figcaption>
      </figure>

      <div className="dialog-actions">
        {project.demo && (
          <a
            className="button button-primary"
            href={project.demo}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open live project <Arrow />
          </a>
        )}
        {project.github && (
          <a
            className="button button-outline"
            href={project.github}
            target="_blank"
            rel="noopener noreferrer"
          >
            View source on GitHub <Arrow />
          </a>
        )}
      </div>
    </dialog>
  );
}
