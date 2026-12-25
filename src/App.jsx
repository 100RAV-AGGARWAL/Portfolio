import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import SiteHeader from './components/SiteHeader.jsx';
import ExperienceFooter from './components/ExperienceFooter.jsx';
import Conversation from './components/Conversation.jsx';
import ChapterAtmosphere from './components/ChapterAtmosphere.jsx';
import HelloScene from './scenes/HelloScene.jsx';
import WorkScene from './scenes/WorkScene.jsx';
import JourneyScene from './scenes/JourneyScene.jsx';
import ContactScene from './scenes/ContactScene.jsx';
import TechStackScene from './scenes/TechStackScene.jsx';
import { useAmbientSound } from './hooks/useAmbientSound.js';
import { useChapterScroll } from './hooks/useChapterScroll.js';
import { useReducedMotion } from './hooks/useReducedMotion.js';
import { projects } from './data/portfolio.js';
import { chapters } from './data/chapters.js';
import ProjectDetail from './features/projects/ProjectDetail.jsx';
import AvatarBoundary from './features/avatar/AvatarBoundary.jsx';

const AvatarStage = lazy(() => import('./features/avatar/AvatarStage.jsx'));

export default function App() {
  const systemReducedMotion = useReducedMotion();
  const [motionPaused, setMotionPaused] = useState(false);
  const reducedMotion = systemReducedMotion || motionPaused;
  const { chapter, progress, contentProgress, contentChapter, goTo } =
    useChapterScroll(reducedMotion);
  const isStack = chapters[chapter].id === 'stack';
  const avatarOpacity =
    Math.min(1, Math.max(0, (progress - 0.45) / 0.55)) * Math.min(1, Math.abs(progress - 3) * 2);
  const avatarVisible = avatarOpacity > 0.02;
  const [tourStarted, setTourStarted] = useState(avatarVisible);
  const [selectedProject, setSelectedProject] = useState(0);
  const [selectedExperience, setSelectedExperience] = useState(0);
  const [dialogue, setDialogue] = useState(null);
  const [gesture, setGesture] = useState({ name: 'nod', id: 0 });
  const gestureId = useRef(0);
  const [detail, setDetail] = useState(null);
  const [avatarReady, setAvatarReady] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const sound = useAmbientSound();

  const respond = useCallback((name, text) => {
    setGesture({ name, id: ++gestureId.current });
    if (text) setDialogue(text);
  }, []);
  useEffect(() => {
    setDialogue(null);
    setGesture({
      name: chapter === 2 ? 'think' : 'nod',
      id: ++gestureId.current,
    });
    if (avatarVisible) setTourStarted(true);
    document.title = `${chapters[chapter].label} — Sourav / In Person`;
  }, [chapter, avatarVisible]);

  const scrollSelection = Math.min(2, Math.floor(contentProgress * 3));
  useEffect(() => {
    if (contentChapter !== chapter) return;
    if (chapter === 1) setSelectedProject(scrollSelection);
    if (chapter === 2) setSelectedExperience(scrollSelection);
  }, [chapter, contentChapter, scrollSelection]);

  const chooseProject = (index) => {
    setSelectedProject(index);
    respond('present');
  };
  const chooseExperience = (index) => {
    setSelectedExperience(index);
    respond('present');
  };
  const openDetail = (mode) => {
    respond(mode === 'story' ? 'think' : 'present');
    setDetail(mode);
  };
  const closeDetail = () => {
    setDetail(null);
    respond('nod');
    setDialogue(null);
  };

  return (
    <>
      <a
        className="skip-link"
        href="/work"
        onClick={(event) => {
          event.preventDefault();
          goTo(1);
          requestAnimationFrame(() =>
            document.getElementById('main-stage')?.focus({ preventScroll: true }),
          );
        }}
      >
        Skip to projects
      </a>
      <div
        className={`experience chapter-${chapter} ${isStack ? 'chapter-stack' : ''} ${reducedMotion ? 'reduced-motion' : ''}`}
        data-chapter={chapter}
        data-progress={progress.toFixed(4)}
        data-avatar-ready={avatarReady}
        style={{
          '--intro-light': Math.max(0, 1 - progress),
          '--dialogue-height': dialogue ? undefined : '0px',
        }}
      >
        <div className="studio-background" aria-hidden="true" />
        <SiteHeader chapter={chapter} onNavigate={goTo} />
        <main
          id="main-stage"
          tabIndex={-1}
          className="main-stage"
          aria-label="Sourav's interactive portfolio"
        >
          <ChapterAtmosphere chapter={chapter} />
          <div
            className={`avatar-layer ${avatarVisible ? 'visible' : ''}`}
            aria-hidden={!avatarVisible}
            style={{ opacity: avatarOpacity }}
          >
            {(tourStarted || avatarVisible) && (
              <AvatarBoundary onError={() => setAvatarError(true)}>
                <Suspense fallback={null}>
                  <AvatarStage
                    chapter={chapter}
                    progress={progress}
                    active={avatarVisible}
                    gesture={gesture}
                    reducedMotion={systemReducedMotion}
                    paused={motionPaused}
                    onReady={() => setAvatarReady(true)}
                    onError={() => setAvatarError(true)}
                  />
                </Suspense>
              </AvatarBoundary>
            )}
            {avatarError && (
              <img
                className="avatar-fallback"
                src="/assets/guide-fallback.png"
                alt="Sourav in a cream T-shirt and silver watch, with his arms folded"
              />
            )}
            {!avatarReady && !avatarError && avatarVisible && (
              <div className="avatar-loading" role="status">
                <span className="loading-dot" />
                Joining you in a moment…
              </div>
            )}
          </div>
          {chapters.map(({ id }, index) => {
            const offset = index - progress;
            const visible = Math.abs(offset) < 1;
            if (!visible) return null;
            const active = index === chapter;
            return (
              <div
                className={`scene-holder chapter-${index}`}
                key={id}
                data-scene={id}
                aria-hidden={!active}
                inert={!active}
                style={{
                  opacity: reducedMotion ? (active ? 1 : 0) : Math.pow(1 - Math.abs(offset), 1.8),
                  transform: reducedMotion
                    ? 'none'
                    : `perspective(1600px) translate3d(0, ${offset * 100}svh, ${-Math.abs(offset) * 90}px) rotateX(${-offset * 4}deg)`,
                }}
              >
                {index === 0 && <HelloScene goTo={goTo} />}
                {index === 1 && (
                  <WorkScene
                    selectedProject={selectedProject}
                    setSelectedProject={chooseProject}
                    openDetail={openDetail}
                  />
                )}
                {index === 2 && (
                  <JourneyScene
                    selectedExperience={selectedExperience}
                    setSelectedExperience={chooseExperience}
                    respond={respond}
                  />
                )}
                {index === 3 && (
                  <TechStackScene
                    reducedMotion={systemReducedMotion}
                    paused={motionPaused}
                    active={active}
                  />
                )}
                {index === 4 && <ContactScene respond={respond} goTo={goTo} />}
              </div>
            );
          })}
        </main>
        {avatarVisible && !isStack && Math.abs(progress - chapter) < 0.1 && (
          <Conversation chapter={chapter} dialogue={dialogue} respond={respond} />
        )}
        {chapter > 0 && (
          <nav className="chapter-links" aria-label="Explore the chapters">
            {chapters.slice(1).map((item, index) => (
              <a
                key={item.id}
                href={`/${item.id}`}
                aria-current={chapter === index + 1 ? 'location' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  goTo(index + 1);
                }}
              >
                <span>0{index + 1}</span>
                {['Work', 'Journey', 'Toolkit', 'Say hello'][index]}
              </a>
            ))}
          </nav>
        )}
        <ExperienceFooter
          motionPaused={motionPaused}
          onToggleMotion={() => setMotionPaused((paused) => !paused)}
          sound={sound}
        />
      </div>
      <div className="scroll-track">
        {chapters.map(({ id, hold }) => (
          <div
            id={id}
            key={id}
            className="scroll-chapter"
            style={{ height: `${(1 + hold) * 100}svh` }}
            aria-hidden="true"
          />
        ))}
      </div>
      <ProjectDetail
        project={detail ? projects[selectedProject] : null}
        mode={detail}
        onClose={closeDetail}
      />
    </>
  );
}
