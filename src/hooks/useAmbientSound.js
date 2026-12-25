import { useEffect, useRef, useState } from 'react';

export function useAmbientSound() {
  const [enabled, setEnabled] = useState(false);
  const audio = useRef(null);
  const toggling = useRef(false);
  const toggle = async () => {
    if (toggling.current) return;
    toggling.current = true;
    try {
      if (audio.current) {
        const previous = audio.current;
        audio.current = null;
        setEnabled(false);
        await previous.close();
        return;
      }
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const context = new AudioContext();
      audio.current = context;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(0.018, context.currentTime + 1.5);
      gain.connect(context.destination);
      for (const [index, frequency] of [130.81, 196, 261.63].entries()) {
        const oscillator = context.createOscillator();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        oscillator.detune.value = index === 1 ? -3 : 2;
        oscillator.connect(gain);
        oscillator.start();
      }
      await context.resume();
      if (audio.current === context) setEnabled(true);
    } catch {
      const failed = audio.current;
      audio.current = null;
      await failed?.close().catch(() => {});
      setEnabled(false);
    } finally {
      toggling.current = false;
    }
  };
  useEffect(
    () => () => {
      const context = audio.current;
      audio.current = null;
      context?.close().catch(() => {});
    },
    [],
  );
  useEffect(() => {
    const change = () => {
      if (!audio.current) return;
      const transition = document.hidden ? audio.current.suspend() : audio.current.resume();
      transition.catch(() => {});
    };
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  return { enabled, toggle };
}
