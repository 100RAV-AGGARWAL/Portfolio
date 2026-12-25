# Technology ball chapter

Open `/stack` to view the interactive collection. Its 37 labels come from the supplied June 23, 2026 resume, including tools named in experience and project descriptions. Flutter and React Native are additionally supported by the existing portfolio history. The latest supplied resume is available through the site's resume link at `/assets/resume/sourav-aggarwal-resume-2026-06-23.pdf`. Edit labels, categories and selection descriptions in `src/data/technologies.js`.

The reference in `3d-portfolio-main/` informed the central attraction, pointer collider and floating sphere composition. The implementation uses this portfolio's cream, sage and lime materials, local canvas-drawn technology marks, and existing Three.js dependency. No reference assets or page layout were copied.

`physics.js` owns a fixed-step 3D sphere simulation with positional separation, mass-weighted collision impulses, damping and bounded movement. A central spring gathers the collection. Pointer movement repels nearby spheres, clicking applies an outward impulse and native scrolling adds momentum. No pointer handler cancels vertical scrolling.

`renderer.js` owns lighting, reflections, shadows, geometry, textures and WebGL cleanup. HTML buttons track the sphere positions for keyboard selection and display shaded labels when WebGL is unavailable or lost. Category filters narrow the collection. Selection details appear only after choosing a technology; the page has no instruction bar or scatter/gather controls.

The simulation loads when its scene enters the transition, updates only while active, and disposes on leaving. Updates run at 60 Hz with capped catch-up work. The avatar stops rendering when the stack is fully in view. Reduced motion shows a settled collection, and Pause freezes it. Filters and keyboard selection remain available in both modes.

Use `/stack?diagnostics=1` for `window.__portfolioStack.snapshot()`, which reports 3D positions, radii, collisions, burst count and mean distance from the center. Ordinary visits expose no diagnostic global. Browser checks exercise center gathering, cursor impulses, collisions, boundaries, pause, keyboard selection and reduced motion on desktop and small phones. These checks establish behavior rather than guaranteeing a frame rate on every device.
