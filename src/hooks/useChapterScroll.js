import { useCallback, useEffect, useRef, useState } from 'react';
import { chapters } from '../data/chapters.js';

const ids = chapters.map((item) => item.id);
const chapterPath = (id) => (id === 'hello' ? '/' : `/${id}`);
const pathIndex = () => {
  const legacy = window.location.hash.slice(1);
  const id = ids.includes(legacy)
    ? legacy
    : window.location.pathname.split('/').filter(Boolean)[0] || 'hello';
  return Math.max(0, ids.indexOf(id));
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function useChapterScroll(reducedMotion) {
  const [position, setPosition] = useState(() => ({
    progress: pathIndex(),
    contentProgress: 0,
    contentChapter: pathIndex(),
  }));
  const frame = useRef(0);
  const pendingTarget = useRef(null);
  const motion = useRef(reducedMotion);
  motion.current = reducedMotion;

  useEffect(() => {
    let current = pathIndex();
    let target = current;
    let contentProgress = 0;
    let contentChapter = current;
    let previous = 0;
    const read = () => {
      const markers = ids.map((id) => document.getElementById(id));
      const y = window.scrollY;
      let index = markers.findLastIndex((marker) => marker && marker.offsetTop <= y + 1);
      index = Math.max(0, index);
      contentChapter = index;
      const marker = markers[index];
      const unit = marker.offsetHeight / (1 + chapters[index].hold);
      const local = Math.max(0, (y - marker.offsetTop) / unit);
      contentProgress = chapters[index].hold ? clamp(local / chapters[index].hold, 0, 1) : 0;
      target = Math.min(ids.length - 1, index + clamp(local - chapters[index].hold, 0, 1));
      if (
        pendingTarget.current !== null &&
        Math.abs(y - markers[pendingTarget.current].offsetTop) < 2
      )
        pendingTarget.current = null;
    };
    const animate = (now) => {
      const dt = previous ? Math.min(now - previous, 50) : 16;
      previous = now;
      current = motion.current ? target : current + (target - current) * (1 - Math.exp(-dt / 85));
      if (Math.abs(target - current) < 0.0005) current = target;
      setPosition({ progress: current, contentProgress, contentChapter });
      const index = Math.round(current);
      const path = chapterPath(ids[index]);
      if (
        pendingTarget.current === null &&
        (window.location.pathname !== path || window.location.hash)
      )
        window.history.replaceState(null, '', path + window.location.search);
      frame.current = current === target ? 0 : requestAnimationFrame(animate);
      if (!frame.current) previous = 0;
    };
    const schedule = () => {
      read();
      if (!frame.current) frame.current = requestAnimationFrame(animate);
    };
    const fromLocation = () => {
      const index = pathIndex();
      pendingTarget.current = null;
      document.getElementById(ids[index])?.scrollIntoView({ behavior: 'instant', block: 'start' });
      current = index;
      schedule();
    };
    const interrupt = () => {
      pendingTarget.current = null;
    };
    const onKey = (event) => {
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key))
        interrupt();
    };
    fromLocation();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', fromLocation);
    window.addEventListener('popstate', fromLocation);
    window.addEventListener('wheel', interrupt, { passive: true });
    window.addEventListener('touchstart', interrupt, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', fromLocation);
      window.removeEventListener('popstate', fromLocation);
      window.removeEventListener('wheel', interrupt);
      window.removeEventListener('touchstart', interrupt);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const goTo = useCallback((index) => {
    if (!ids[index]) return;
    pendingTarget.current = index;
    const path = chapterPath(ids[index]);
    if (window.location.pathname !== path || window.location.hash)
      window.history.pushState(null, '', path + window.location.search);
    document.getElementById(ids[index])?.scrollIntoView({
      behavior: motion.current ? 'instant' : 'smooth',
      block: 'start',
    });
  }, []);
  return { chapter: Math.round(position.progress), ...position, goTo };
}
