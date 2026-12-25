# Project structure

The application uses React and Three.js directly, with a small fixed-step sphere simulation for the technology balls, built with Vite. It is a static site with no backend, API key, analytics service or external runtime requests.

| Folder                   | Responsibility                                                        |
| ------------------------ | --------------------------------------------------------------------- |
| `src/App.jsx`            | Chapter state, selected content and interaction coordination          |
| `src/components/`        | Header, footer, conversation panel and shared icons                   |
| `src/scenes/`            | Hello, Work, Journey, Tech stack and Contact layouts                  |
| `src/hooks/`             | Scroll/history navigation, reduced motion and optional ambient audio  |
| `src/data/`              | Chapter labels, projects, experience and contact information          |
| `src/features/projects/` | Accessible project dialog and interactive walkthroughs                |
| `src/features/avatar/`   | Model loading, animation, materials, lighting and post-processing     |
| `src/features/stack/`    | Technology ball physics, pointer interaction and keyboard controls    |
| `src/styles/`            | Shared design, original Hello styling and local font declarations     |
| `public/assets/`         | Assets required by the deployed site                                  |
| `public/licenses/`       | Runtime licenses and asset provenance                                 |
| `scripts/`               | Build validation, browser-suite runner and performance measurement    |
| `tests/browser/`         | Production browser checks and portable browser launcher               |
| `private/`               | Ignored original photographs, source models and avatar authoring data |
| `test-results/`          | Ignored screenshots, verification report and performance measurements |

## Runtime

The five chapters use clean chapter paths and a scroll track. Scroll position continuously drives scene translation, depth, opacity and the avatar's horizontal framing. Work and Contact show a portrait. Journey pulls back to show the full figure. The WebGL and fallback views both use the CSS properties `--guide-top` and `--guide-height`. Each chapter has a reading interval; scrolling through Work and Journey also selects the next project or experience. Chapter links smoothly scroll to the destination. Inactive scenes are inert and hidden from assistive technology; reduced motion switches scenes without spatial transitions. Browser back/forward, direct chapter URLs and native scrolling share the same chapter state.

The Hello page retains the approved original portrait and styling. Three.js, the GLB and motion data load only after entering Work, Journey or Contact. Entering Hello or Tech stack retains the loaded avatar but stops drawing it. HDR lighting is requested when the avatar first renders.

Tech stack lazy-loads its Three.js renderer and sphere physics. Lit cream, sage and lime spheres collide in three dimensions and gather around a central attractor. A kinematic pointer repels them; clicks scatter them and scrolling adds momentum. Fixed 60 Hz updates have bounded catch-up work. Filtering or resizing rebuilds the world; leaving the scene disposes GPU resources and physics. Pause and reduced motion stop updates while keeping selection available. Accessible HTML buttons track the sphere positions and provide a shaded fallback without WebGL. See [technology notes](tech-stack.md).

Avatar updates read current React props through a ref. The renderer owns its animation frame, listeners, resize observer and abort controller, and releases GPU resources on teardown. Reduced motion uses still reactions; Pause freezes the current pose. The model includes its own textures. WebGL, model or motion failures show a still render of the guide. If the HDR file is unavailable the renderer generates room lighting locally.

Project dialogs use the native dialog element, restore focus and lock background scrolling. SQL walkthrough data is fictional; HarvAI content is based on the supplied pitch deck. The interactive copy does not imply a live AI service.

## Editing

Edit project copy, links and experience in `src/data/portfolio.js`, and technology labels/categories in `src/data/technologies.js`. Chapter labels and scroll intervals live in `src/data/chapters.js`. Keep Hello overrides scoped to `.chapter-0` in `src/styles/hello.css`. Shared display type is upright Manrope; project headlines fit on a single line using container-relative sizing.

Use `npm run verify` after changes. Build checks reject orphaned JavaScript modules, missing runtime assets, changes to the approved GLB and private files in the output. The browser suite verifies real navigation, project interactions, animation, responsive layouts and failure handling.
