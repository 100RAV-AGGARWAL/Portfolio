import React, { useEffect, useRef, useState } from 'react';
import { Arrow } from './Icons.jsx';
import { chapters } from '../data/chapters.js';

export default function SiteHeader({ chapter, onNavigate }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleRef = useRef(null);
  useEffect(() => {
    setMenuOpen(false);
  }, [chapter]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onOutside = (event) => {
      if (!event.target.closest('.chapter-menu, .chapters-toggle')) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
    };
  }, [menuOpen]);
  const navigate = (index) => {
    setMenuOpen(false);
    onNavigate(index);
  };
  return (
    <header className="site-header">
      <a
        className="brand"
        href="/"
        onClick={(event) => {
          event.preventDefault();
          navigate(0);
        }}
      >
        <strong>Sourav</strong>
        <span className="brand-divider">/</span>
        <span>In Person</span>
      </a>
      <nav className="header-nav" aria-label="Main navigation">
        <button
          ref={toggleRef}
          className="chapters-toggle"
          aria-expanded={menuOpen}
          aria-controls="chapter-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          Chapters
          <span className="menu-lines" aria-hidden="true">
            <i />
            <i />
          </span>
        </button>
        <span className="nav-divider" aria-hidden="true" />
        <button className="contact-link" onClick={() => navigate(chapters.length - 1)}>
          Let's talk <Arrow />
        </button>
      </nav>
      {menuOpen && (
        <div className="chapter-menu" id="chapter-menu">
          {chapters.map((item, index) => (
            <button
              key={item.id}
              aria-current={chapter === index ? 'step' : undefined}
              onClick={() => navigate(index)}
            >
              <span>0{index + 1}</span>
              {item.label}
              <Arrow />
            </button>
          ))}
        </div>
      )}
    </header>
  );
}
