# Portfolio guide

The tour renders `public/assets/avatar/sourav.glb`, revision `folded-arms-v10`. [The asset manifest](../src/data/avatar.js) records the SHA-256 verified during the build. Hello still uses its original portrait.

## Model

The figure has 168,900 indexed triangles across 27 skinned meshes. The 52-joint rig and hands derive from the supplied Avaturn model. The bust references informed the head profile, beard, swept locks, crossed arms and silver watch. The lower hand is tucked beneath the opposite upper arm, as in the supplied views. The eight body views guided the curved T-shirt hem, relaxed black trousers and white low-top trainers. The left foot sits forward and both toes turn outward. The shoes have layered panels, laces, toe perforations and raised tread.

The portrait, cotton, trouser and forearm textures are embedded in the GLB. The portrait retains some of the reference lighting. The eye sockets have a local fill adjustment and small catchlights. Both ears use a warm skin material to keep details visible in shadow. Depth between views is estimated. The eyes are painted, so the pointer turns the neck and head together. A local expression morph sets a slight closed-mouth smile. Eyelids use surrounding portrait colors and blink over half a second at varying intervals and remain open when reduced motion is enabled. The watch moves with the right forearm.

## Rendering and gestures

Three.js loads the guide and `human-motion.json` on entering the tour. The five clips use local Quaternius torso tracks with custom arm and wrist animation. The resting pose matches the reference. The hand button triggers a wave. The watch arm lifts and turns its palm toward the visitor while the other hand relaxes beside the hip. Both arms fold again before the clip ends. Project choices trigger an open-palm gesture. Work and Contact frame the folded arms. Journey shows the full outfit from slightly above. The static fallback uses the same chapter framing.

The orthographic studio uses local HDR lighting, soft shadows, ambient occlusion, restrained bloom and a final ACES Filmic composite. The renderer targets at least 1.5 times the CSS resolution up to a budget of six million pixels. The original screenshots, photographs and private authoring files are excluded from the build. See [local authoring](avatar-authoring.md) for reproduction steps.

## Diagnostics and performance

Ordinary visits expose no diagnostic global or GPU timer queries. Open `/work?diagnostics=1` for `window.__portfolioAvatar`; add `&benchmark=1` to the query string for optional timing. Benchmark-only `effects=direct|none|ao|bloom|all` isolates rendering costs while preserving the production material/lighting setup. Historical staged-rendering and photo-comparison switches have been removed.

Run `npm run measure` after `npm run build` to measure the complete production profile locally. Results include browser/GPU identity, frame rate and timing support in `test-results/performance.json`. Measurements vary with device, power settings, viewport and other workloads; the verification suite does not promise 60 FPS on every device.

## Ownership and sources

The personal likeness, supplied model and reference views have no asserted open-source license. The Quaternius clips and Poly Haven environment are CC0. [Source notices](../public/licenses/) and local authoring records describe the individual assets.
