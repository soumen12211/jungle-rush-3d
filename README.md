# JUNGLE RUSH 3D — Realistic 3D starter project

A clean Three.js + Vite game project designed for browser testing and Android packaging with Capacitor.

## Included in this build
- Third-person 3-lane endless-runner core
- Automatic forward movement, lane switching, jump, slide
- Obstacles, collectible coins and a simple power-up pickup
- Touch/swipe and keyboard controls
- Jungle scene assembled from procedural meshes
- GLTFLoader character pipeline with animated GLB support
- Adaptive pixel ratio, fog, shadow settings and cleanup of spawned objects
- Browser menu, pause, restart and best-distance record

## Character model note
The project currently attempts to load the Three.js example `Soldier.glb` from `https://threejs.org/examples/models/gltf/Soldier.glb`. The source demo identifies the character as a Mixamo model. Check the applicable Mixamo/Adobe terms before shipping or redistributing it. For a commercial release, replace `CONFIG.modelUrl` in `src/main.js` with a character model you own or have licensed, and make sure its GLB includes a Run animation. The game falls back to a simple locally generated character if the model cannot load.

## Run in a browser
Requires Node.js and npm.

```bash
npm install
npm run dev
```

Open the local Vite URL shown in the terminal. For a production web build:

```bash
npm run build
npm run preview
```

## Build an Android project
Install Android Studio and the Android SDK. Then run:

```bash
npm install
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

In Android Studio, build/run the `android` project. For later web changes, run `npm run build` and `npx cap sync android` again.

## Add your own 3D assets
- Put optimized `.glb` models under `public/assets/models/`.
- Set `CONFIG.modelUrl` in `src/main.js` to `/assets/models/your-runner.glb`.
- Ensure the model is rigged and has a looping Run clip. Add Jump/Slide clips and map them in `loadRunner()` for dedicated action blending.
- Use compressed textures (KTX2), Draco/Meshopt geometry compression where appropriate, and keep mobile texture sizes sensible.

## Important scope note
This is a playable foundation, not a finished AAA game. The environment is procedural art and the default runner is a sample character pipeline. A production-quality jungle needs individually licensed environment assets, custom materials, authored animations, sound, QA, device profiling and iterative tuning on the target Android phone.
