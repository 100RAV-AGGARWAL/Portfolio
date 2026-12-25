import React from 'react';
import { Arrow } from '../components/Icons.jsx';
import { projects } from '../data/portfolio.js';

export default function WorkScene({ selectedProject, setSelectedProject, openDetail }) {
  const project = projects[selectedProject];
  return (
    <section className="scene work-scene" aria-labelledby="work-title">
      <div className="scene-panel project-panel">
        <div className="section-topline">
          <p className="eyebrow">
            <span className="chapter-marker">01</span>A few things I've made
          </p>
          <span className="collection-count">Selected work / 03</span>
        </div>
        <p className="work-intro">
          Built to be useful.<span> Made to be explored.</span>
        </p>
        <div className="project-tabs" aria-label="Select a project">
          {projects.map((item, index) => (
            <button
              key={item.id}
              className={index === selectedProject ? 'selected' : ''}
              aria-pressed={index === selectedProject}
              onClick={() => setSelectedProject(index)}
            >
              <span>0{index + 1}</span>
              {item.navTitle || item.title}
            </button>
          ))}
        </div>
        <article className={`projection project-${project.id}`} key={project.id}>
          <div className="project-heading">
            <p className="project-name">{project.title}</p>
            <span className="project-index" aria-hidden="true">
              {project.demo ? 'Live project ↗' : 'Project spotlight ✳'}
            </span>
          </div>
          <h2 id="work-title">{project.headline.join(' ')}</h2>
          <div className="project-preview">
            <div className="preview-toolbar" aria-hidden="true">
              <i />
              <i />
              <i />
              <span>{project.title}</span>
              <Arrow />
            </div>
            <img
              src={project.screenshot}
              alt={project.screenshotAlt || `${project.title} application interface`}
            />
            <span className="cover-caption" aria-hidden="true">
              {project.eyebrow}
              <Arrow />
            </span>
          </div>
          <p className="project-description">{project.shortDescription}</p>
          <div className="project-skills" aria-label="Project focus">
            {project.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
          <div className="project-actions">
            <button className="button button-primary" onClick={() => openDetail('demo')}>
              See it work <Arrow />
            </button>
            <button className="text-link" onClick={() => openDetail('story')}>
              How I built it <Arrow direction="right" />
            </button>
          </div>
        </article>
        <div className="project-caption">
          <span>From a question to something you can use.</span>
          <span>0{selectedProject + 1} / 03</span>
        </div>
      </div>
    </section>
  );
}
