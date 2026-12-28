
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const $ = id => document.getElementById(id);

const ui = {
  loading: $('loading'),
  hud: $('hud'),
  menu: $('menu'),
  distance: $('distance'),
  coins: $('coins'),
  speed: $('speed'),
  score: $('score'),
  start: $('start-button')
};

const CONFIG = {
  lanes: [-2.6, 0, 2.6],
  playerZ: 5,
  baseSpeed: 20,
  maxSpeed: 38,
  acceleration: 0.22,
  sceneryRecycle: 250
};

let scene, camera, renderer, clock;
let player, playerModel;

let mixer = null;
let actions = {};
let activeAction = null;
let baseScale = new THREE.Vector3(1, 1, 1);
let characterLoaded = false;

let running = false;
let gameOver = false;

let lane = 1;
let targetX = 0;

let speed = CONFIG.baseSpeed;
let distance = 0;
let coins = 0;
let score = 0;

let jumping = false;
let sliding = false;
let velocityY = 0;
let slideTimer = 0;
let shield = 0;

let spawnTimer = 0;
let animationId = 0;

const scenery = [];
const obstacles = [];
const coinObjects = [];
const powerups = [];

const MAT = {};

/* =====================================
   SOUND SYSTEM - WEB AUDIO
===================================== */

let audioContext = null;
let soundEnabled = true;
let ambienceNodes = [];
let ambienceTimer = null;

function initAudio() {
  const AudioContextClass =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextClass) return false;

  if (!audioContext) {
    audioContext = new AudioContextClass();
  }

  if (audioContext.state === 'suspended') {
    audioContext.resume().catch(() => {});
  }

  return true;
}

function playTone(
  frequency,
  duration = 0.15,
  type = 'sine',
  volume = 0.12,
  endFrequency = null
) {
  if (!soundEnabled || !audioContext) return;

  const now = audioContext.currentTime;

  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);

  if (endFrequency) {
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(1, endFrequency),
      now + duration
    );
  }

  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(
    0.001,
    now + duration
  );

  oscillator.connect(gain);
  gain.connect(audioContext.destination);

  oscillator.start(now);
  oscillator.stop(now + duration);
}

function playSound(name) {
  if (!soundEnabled || !audioContext) return;

  switch (name) {
    case 'coin':
      playTone(650, 0.12, 'sine', 0.12, 1100);
      setTimeout(() => {
        playTone(1100, 0.13, 'sine', 0.09, 1450);
      }, 65);
      break;

    case 'jump':
      playTone(180, 0.22, 'sawtooth', 0.055, 520);
      break;

    case 'slide':
      playTone(420, 0.24, 'triangle', 0.06, 100);
      break;

    case 'crash':
      playTone(100, 0.45, 'sawtooth', 0.16, 35);
      playTone(65, 0.35, 'square', 0.07, 30);
      break;

    case 'powerup':
      playTone(350, 0.18, 'sine', 0.1, 750);
      setTimeout(() => {
        playTone(750, 0.2, 'sine', 0.1, 1100);
      }, 100);
      break;
  }
}

function startJungleAmbience() {
  if (!soundEnabled || !initAudio()) return;
  if (ambienceTimer) return;

  const now = audioContext.currentTime;

  // Soft jungle-style ambient drone
  const drone = audioContext.createOscillator();
  const droneGain = audioContext.createGain();
  const lowpass = audioContext.createBiquadFilter();

  drone.type = 'sine';
  drone.frequency.value = 58;

  lowpass.type = 'lowpass';
  lowpass.frequency.value = 180;

  droneGain.gain.value = 0.025;

  drone.connect(lowpass);
  lowpass.connect(droneGain);
  droneGain.connect(audioContext.destination);

  drone.start(now);
  ambienceNodes.push(drone);

  // Gentle second ambient tone
  const tone = audioContext.createOscillator();
  const toneGain = audioContext.createGain();

  tone.type = 'triangle';
  tone.frequency.value = 110;
  toneGain.gain.value = 0.012;

  tone.connect(toneGain);
  toneGain.connect(audioContext.destination);

  tone.start(now);
  ambienceNodes.push(tone);

  // Original soft melodic notes
  const notes = [196, 220, 261.63, 220, 174.61, 196];
  let noteIndex = 0;

  ambienceTimer = setInterval(() => {
    if (!soundEnabled || !audioContext) return;

    playTone(
      notes[noteIndex % notes.length],
      0.7,
      'sine',
      0.025
    );

    noteIndex++;
  }, 1250);
}

function stopJungleAmbience() {
  if (ambienceTimer) {
    clearInterval(ambienceTimer);
    ambienceTimer = null;
  }

  ambienceNodes.forEach(node => {
    try {
      node.stop();
    } catch (error) {}
  });

  ambienceNodes = [];
}

function createSoundButton() {
  const button = document.createElement('button');

  button.id = 'sound-toggle';
  button.textContent = '🔊 SOUND ON';

  Object.assign(button.style, {
    position: 'fixed',
    top: '14px',
    right: '14px',
    zIndex: '10000',
    padding: '10px 15px',
    border: '2px solid rgba(255,255,255,0.6)',
    borderRadius: '25px',
    background: 'rgba(10,35,20,0.85)',
    color: '#fff',
    fontSize: '12px',
    fontWeight: 'bold',
    letterSpacing: '0.5px',
    cursor: 'pointer',
    touchAction: 'manipulation'
  });

  button.addEventListener('click', () => {
    soundEnabled = !soundEnabled;

    if (soundEnabled) {
      initAudio();
      startJungleAmbience();
      button.textContent = '🔊 SOUND ON';
    } else {
      stopJungleAmbience();
      button.textContent = '🔇 SOUND OFF';
    }
  });

  document.body.appendChild(button);
}

/* =====================================
   MATERIALS
===================================== */

function material(color, roughness = 0.8, metalness = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness
  });
}

function setupMaterials() {
  MAT.ground = material(0x294b22);
  MAT.road = material(0x454039);
  MAT.trunk = material(0x54321d);
  MAT.leaf = material(0x174d20);
  MAT.leaf2 = material(0x38802b);
  MAT.rock = material(0x77796f);
  MAT.red = material(0xd52b20);
  MAT.blue = material(0x1786db);
  MAT.gold = material(0xffc928, 0.2, 0.8);
  MAT.white = material(0xe5d9b4);
}

function mesh(geometry, mat, parent, x, y, z) {
  const object = new THREE.Mesh(geometry, mat);

  object.position.set(x, y, z);
  object.castShadow = true;
  object.receiveShadow = true;

  parent.add(object);
  return object;
}

/* =====================================
   JUNGLE WORLD
===================================== */

function createTree(x, z, scale = 1) {
  const group = new THREE.Group();

  mesh(
    new THREE.CylinderGeometry(0.25, 0.42, 4.2, 8),
    MAT.trunk,
    group,
    0, 2.1, 0
  );

  for (let i = 0; i < 3; i++) {
    mesh(
      new THREE.ConeGeometry(2 - i * 0.28, 3, 9),
      i % 2 ? MAT.leaf : MAT.leaf2,
      group,
      0,
      3.5 + i * 1.2,
      0
    );
  }

  group.position.set(x, 0, z);
  group.scale.setScalar(scale);

  scene.add(group);
  scenery.push(group);
}

function createBush(x, z) {
  const group = new THREE.Group();

  for (let i = 0; i < 5; i++) {
    mesh(
      new THREE.IcosahedronGeometry(
        0.35 + Math.random() * 0.35,
        1
      ),
      i % 2 ? MAT.leaf : MAT.leaf2,
      group,
      (Math.random() - 0.5) * 1.1,
      0.4 + Math.random() * 0.25,
      (Math.random() - 0.5) * 0.8
    );
  }

  group.position.set(x, 0, z);

  scene.add(group);
  scenery.push(group);
}

function createWorld() {
  const ground = mesh(
    new THREE.PlaneGeometry(260, 2000),
    MAT.ground,
    scene,
    0, -0.35, -900
  );

  ground.rotation.x = -Math.PI / 2;

  const road = mesh(
    new THREE.PlaneGeometry(9.5, 2000),
    MAT.road,
    scene,
    0, -0.17, -900
  );

  road.rotation.x = -Math.PI / 2;

  for (const x of [-1.3, 1.3]) {
    const line = mesh(
      new THREE.PlaneGeometry(0.045, 2000),
      MAT.white,
      scene,
      x, -0.14, -900
    );

    line.rotation.x = -Math.PI / 2;
  }

  for (let z = -220; z < 40; z += 10) {
    createTree(
      -7 - Math.random() * 5,
      z,
      0.8 + Math.random() * 0.5
    );

    createTree(
      7 + Math.random() * 5,
      z,
      0.8 + Math.random() * 0.5
    );

    if (Math.random() > 0.3) {
      createBush(-5 - Math.random() * 4, z - 4);
      createBush(5 + Math.random() * 4, z - 4);
    }
  }
}

/* =====================================
   FALLBACK CHARACTER
===================================== */

function createFallbackCharacter() {
  playerModel = new THREE.Group();

  playerModel.userData.isFallback = true;
  playerModel.userData.legs = [];
  playerModel.userData.arms = [];

  const shirt = material(0x176bd1);
  const skin = material(0xd89b70);
  const pants = material(0x202a37);
  const shoes = material(0xeeeeee);

  mesh(
    new THREE.CapsuleGeometry(0.4, 0.75, 5, 12),
    shirt,
    playerModel,
    0, 1.35, 0
  );

  mesh(
    new THREE.SphereGeometry(0.34, 20, 16),
    skin,
    playerModel,
    0, 2.2, 0
  );

  mesh(
    new THREE.SphereGeometry(0.35, 16, 12),
    pants,
    playerModel,
    0, 2.4, -0.04
  );

  for (const side of [-1, 1]) {
    const leg = mesh(
      new THREE.CapsuleGeometry(0.14, 0.55, 4, 8),
      pants,
      playerModel,
      side * 0.2,
      0.5,
      0
    );

    mesh(
      new THREE.BoxGeometry(0.3, 0.16, 0.48),
      shoes,
      playerModel,
      side * 0.2,
      0.12,
      0.12
    );

    playerModel.userData.legs.push(leg);

    const arm = mesh(
      new THREE.CapsuleGeometry(0.11, 0.58, 4, 8),
      shirt,
      playerModel,
      side * 0.48,
      1.4,
      0
    );

    playerModel.userData.arms.push(arm);
  }

  player.add(playerModel);
  baseScale.copy(playerModel.scale);
}

/* =====================================
   CHARACTER ANIMATIONS
===================================== */

function findClip(clips, names) {
  return clips.find(clip => {
    const clipName = clip.name.toLowerCase();

    return names.some(name =>
      clipName.includes(name)
    );
  });
}

function playAnimation(type) {
  if (!mixer || !characterLoaded) return;

  let next = actions[type];

  if (!next) {
    next = actions.run || actions.idle;
  }

  if (!next || next === activeAction) return;

  next.reset();
  next.enabled = true;
  next.setEffectiveWeight(1);
  next.setEffectiveTimeScale(1);
  next.fadeIn(0.18);
  next.play();

  if (activeAction) {
    activeAction.fadeOut(0.18);
  }

  activeAction = next;
}

function updateCharacterAnimation() {
  if (!characterLoaded) return;

  if (jumping) {
    playAnimation('jump');
  } else if (sliding) {
    playAnimation('slide');
  } else if (running && !gameOver) {
    playAnimation('run');
  } else {
    playAnimation('idle');
  }
}

async function loadCharacter() {
  createFallbackCharacter();

  try {
    const loader = new GLTFLoader();

    const gltf = await loader.loadAsync(
      './assets/models/runner.glb'
    );

    const newModel = gltf.scene;

    newModel.position.set(0, 0, 0);
    newModel.scale.setScalar(1);

    newModel.traverse(child => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    player.remove(playerModel);

    playerModel = newModel;
    player.add(playerModel);

    baseScale.copy(playerModel.scale);

    actions = {};
    mixer = null;
    activeAction = null;

    if (gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(playerModel);

      const clips = gltf.animations;

      const runClip = findClip(clips, [
        'run',
        'running',
        'jog'
      ]);

      const jumpClip = findClip(clips, [
        'jump'
      ]);

      const idleClip = findClip(clips, [
        'idle',
        'stand'
      ]);

      const slideClip = findClip(clips, [
        'slide',
        'crouch'
      ]);

      if (runClip) {
        actions.run = mixer.clipAction(runClip);
      }

      if (jumpClip) {
        actions.jump = mixer.clipAction(jumpClip);
      }

      if (idleClip) {
        actions.idle = mixer.clipAction(idleClip);
      }

      if (slideClip) {
        actions.slide = mixer.clipAction(slideClip);
      }

      console.log(
        'Available animations:',
        clips.map(clip => clip.name)
      );
    }

    characterLoaded = true;
    updateCharacterAnimation();

    console.log('3D character loaded');

  } catch (error) {
    console.error('GLB loading error:', error);
    characterLoaded = false;
  }
}

/* =====================================
   OBSTACLES
===================================== */

function createObstacle(type, laneIndex) {
  const group = new THREE.Group();

  if (type === 'rock') {
    mesh(
      new THREE.DodecahedronGeometry(0.85, 1),
      MAT.rock,
      group,
      0, 0.8, 0
    );
  } else if (type === 'barrier') {
    mesh(
      new THREE.BoxGeometry(1.9, 1.1, 0.55),
      MAT.red,
      group,
      0, 0.55, 0
    );
  } else {
    mesh(
      new THREE.BoxGeometry(1.9, 2.5, 0.5),
      MAT.blue,
      group,
      0, 1.25, 0
    );
  }

  group.position.set(
    CONFIG.lanes[laneIndex],
    0,
    -100
  );

  scene.add(group);

  obstacles.push({
    mesh: group,
    type
  });
}

function createCoin(laneIndex, z) {
  const coin = mesh(
    new THREE.TorusGeometry(0.36, 0.12, 12, 24),
    MAT.gold,
    scene,
    CONFIG.lanes[laneIndex],
    1.25,
    z
  );

  coin.rotation.y = Math.PI / 2;
  coinObjects.push(coin);
}

function createPowerup(laneIndex) {
  const item = mesh(
    new THREE.OctahedronGeometry(0.55, 1),
    MAT.blue,
    scene,
    CONFIG.lanes[laneIndex],
    1.4,
    -100
  );

  powerups.push(item);
}

function spawnObjects() {
  const selectedLane = Math.floor(Math.random() * 3);
  const random = Math.random();

  if (random < 0.38) {
    createObstacle('rock', selectedLane);
  } else if (random < 0.7) {
    createObstacle('barrier', selectedLane);
  } else if (random < 0.9) {
    createObstacle('wall', selectedLane);
  } else {
    createPowerup(selectedLane);
  }

  if (Math.random() > 0.2) {
    const coinLane = Math.floor(Math.random() * 3);

    for (let i = 0; i < 5; i++) {
      createCoin(coinLane, -105 - i * 2.5);
    }
  }
}

function removeObject(object) {
  scene.remove(object);

  object.traverse?.(child => {
    child.geometry?.dispose();
  });

  if (object.geometry) {
    object.geometry.dispose();
  }
}

/* =====================================
   PLAYER CONTROLS
===================================== */

function moveLeft() {
  if (!running || gameOver) return;

  lane = Math.max(0, lane - 1);
  targetX = CONFIG.lanes[lane];
}

function moveRight() {
  if (!running || gameOver) return;

  lane = Math.min(2, lane + 1);
  targetX = CONFIG.lanes[lane];
}

function jump() {
  if (!running || gameOver || jumping || sliding) return;

  jumping = true;
  velocityY = 11.5;

  playSound('jump');
  updateCharacterAnimation();
}

function slide() {
  if (!running || gameOver || jumping || sliding) return;

  sliding = true;
  slideTimer = 0.85;

  playSound('slide');

  if (!actions.slide && playerModel) {
    playerModel.scale.y = baseScale.y * 0.58;
  }

  updateCharacterAnimation();
}

function updatePlayer(dt) {
  player.position.x +=
    (targetX - player.position.x) *
    Math.min(1, dt * 12);

  if (jumping) {
    player.position.y += velocityY * dt;
    velocityY -= 29 * dt;

    if (player.position.y <= 0) {
      player.position.y = 0;
      velocityY = 0;
      jumping = false;

      updateCharacterAnimation();
    }
  }

  if (sliding) {
    slideTimer -= dt;

    if (slideTimer <= 0) {
      sliding = false;
      playerModel.scale.copy(baseScale);

      updateCharacterAnimation();
    }
  }

  if (
    playerModel.userData.isFallback &&
    playerModel.userData.legs &&
    !jumping &&
    !sliding &&
    running
  ) {
    const t = clock.elapsedTime * 13;

    playerModel.userData.legs[0].rotation.x =
      Math.sin(t) * 0.85;

    playerModel.userData.legs[1].rotation.x =
      Math.sin(t + Math.PI) * 0.85;

    playerModel.userData.arms[0].rotation.x =
      Math.sin(t + Math.PI) * 0.7;

    playerModel.userData.arms[1].rotation.x =
      Math.sin(t) * 0.7;
  }

  camera.position.x +=
    (player.position.x * 0.25 - camera.position.x) *
    Math.min(1, dt * 4);
}

/* =====================================
   WORLD UPDATE
===================================== */

function updateScenery(movement) {
  for (const item of scenery) {
    item.position.z += movement;

    if (item.position.z > 35) {
      item.position.z -= CONFIG.sceneryRecycle;
    }
  }
}

function updateObstacles(movement, dt) {
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const item = obstacles[i];

    item.mesh.position.z += movement;

    const close =
      Math.abs(item.mesh.position.z - CONFIG.playerZ) < 1.15 &&
      Math.abs(item.mesh.position.x - player.position.x) < 1.15;

    if (close) {
      const safeJump = jumping && item.type !== 'wall';
      const safeSlide = sliding && item.type === 'wall';

      if (!safeJump && !safeSlide) {
        if (shield > 0) {
          shield = 0;
          removeObject(item.mesh);
          obstacles.splice(i, 1);
          continue;
        }

        playSound('crash');
        endGame();
        return;
      }
    }

    if (item.mesh.position.z > 20) {
      removeObject(item.mesh);
      obstacles.splice(i, 1);
    }
  }

  for (let i = coinObjects.length - 1; i >= 0; i--) {
    const coin = coinObjects[i];

    coin.position.z += movement;
    coin.rotation.z += 5 * dt;

    if (
      Math.abs(coin.position.z - CONFIG.playerZ) < 1.2 &&
      Math.abs(coin.position.x - player.position.x) < 1.2
    ) {
      coins++;
      score += 10;

      playSound('coin');

      removeObject(coin);
      coinObjects.splice(i, 1);
      continue;
    }

    if (coin.position.z > 20) {
      removeObject(coin);
      coinObjects.splice(i, 1);
    }
  }

  for (let i = powerups.length - 1; i >= 0; i--) {
    const item = powerups[i];

    item.position.z += movement;
    item.rotation.y += 3 * dt;

    if (
      Math.abs(item.position.z - CONFIG.playerZ) < 1.2 &&
      Math.abs(item.position.x - player.position.x) < 1.2
    ) {
      shield = 8;

      playSound('powerup');

      removeObject(item);
      powerups.splice(i, 1);
      continue;
    }

    if (item.position.z > 20) {
      removeObject(item);
      powerups.splice(i, 1);
    }
  }
}

/* =====================================
   HUD
===================================== */

function updateHUD() {
  if (ui.distance) {
    ui.distance.textContent = Math.floor(distance);
  }

  if (ui.coins) {
    ui.coins.textContent = coins;
  }

  if (ui.speed) {
    ui.speed.textContent = Math.floor(speed);
  }

  if (ui.score) {
    ui.score.textContent = Math.floor(score);
  }
}

/* =====================================
   GAME STATE
===================================== */

function endGame() {
  running = false;
  gameOver = true;

  updateCharacterAnimation();

  if (ui.menu) {
    ui.menu.style.display = 'flex';

    const title = ui.menu.querySelector('h1');

    if (title) {
      title.textContent = 'GAME OVER';
    }
  }

  if (ui.start) {
    ui.start.textContent = 'PLAY AGAIN';
  }

  if (ui.hud) {
    ui.hud.style.display = 'none';
  }
}

function resetGame() {
  initAudio();

  if (soundEnabled) {
    startJungleAmbience();
  }

  for (const item of obstacles) {
    removeObject(item.mesh);
  }

  for (const item of coinObjects) {
    removeObject(item);
  }

  for (const item of powerups) {
    removeObject(item);
  }

  obstacles.length = 0;
  coinObjects.length = 0;
  powerups.length = 0;

  lane = 1;
  targetX = 0;

  player.position.set(0, 0, CONFIG.playerZ);

  playerModel.scale.copy(baseScale);

  speed = CONFIG.baseSpeed;
  distance = 0;
  coins = 0;
  score = 0;
  shield = 0;
  spawnTimer = 0;

  jumping = false;
  sliding = false;
  velocityY = 0;
  slideTimer = 0;

  gameOver = false;
  running = true;

  if (ui.menu) {
    ui.menu.style.display = 'none';

    const title = ui.men0.58;
  }

  updateCharacterAnimation();
}

function updatePlayer(dt) {
  player.position.x +=
    (targetX - player.position.x) *
    Math.min(1, dt * 12);

  if (jumping) {
    player.position.y += velocityY * dt;
    velocityY -= 29 * dt;

    if (player.position.y <= 0) {
      player.position.y = 0;
      velocityY = 0;
      jumping = false;

      updateCharacterAnimation();
    }
  }

  if (sliding) {
    slideTimer -= dt;

    if (slideTimer <= 0) {
      sliding = false;
      playerModel.scale.copy(baseScale);

      updateCharacterAnimation();
    }
  }

  if (
    playerModel.userData.isFallback &&
    playerModel.userData.legs &&
    !jumping &&
    !sliding &&
    running
  ) {
    const t = clock.elapsedTime * 13;

    playerModel.userData.legs[0].rotation.x =
      Math.sin(t) * 0.85;

    playerModel.userData.legs[1].rotation.x =
      Math.sin(t + Math.PI) * 0.85;

    playerModel.userData.arms[0].rotation.x =
      Math.sin(t + Math.PI) * 0.7;

    playerModel.userData.arms[1].rotation.x =
      Math.sin(t) * 0.7;
  }

  camera.position.x +=
    (player.position.x * 0.25 - camera.position.x) *
    Math.min(1, dt * 4);
}

/* WORLD UPDATE */

function updateScenery(movement) {
  for (const item of scenery) {
    item.position.z += movement;

    if (item.position.z > 35) {
      item.position.z -= CONFIG.sceneryRecycle;
    }
  }
}

function updateObstacles(movement, dt) {
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const item = obstacles[i];

    item.mesh.position.z += movement;

    const close =
      Math.abs(item.mesh.position.z - CONFIG.playerZ) < 1.15 &&
      Math.abs(item.mesh.position.x - player.position.x) < 1.15;

    if (close) {
      const safeJump = jumping && item.type !== 'wall';
      const safeSlide = sliding && item.type === 'wall';

      if (!safeJump && !safeSlide) {
        if (shield > 0) {
          shield = 0;
          removeObject(item.mesh);
          obstacles.splice(i, 1);
          continue;
        }

        endGame();
        return;
      }
    }

    if (item.mesh.position.z > 20) {
      removeObject(item.mesh);
      obstacles.splice(i, 1);
    }
  }

  for (let i = coinObjects.length - 1; i >= 0; i--) {
    const coin = coinObjects[i];

    coin.position.z += movement;
    coin.rotation.z += 5 * dt;

    if (
      Math.abs(coin.position.z - CONFIG.playerZ) < 1.2 &&
      Math.abs(coin.position.x - player.position.x) < 1.2
    ) {
      coins++;
      score += 10;

      removeObject(coin);
      coinObjects.splice(i, 1);
      continue;
    }

    if (coin.position.z > 20) {
      removeObject(coin);
      coinObjects.splice(i, 1);
    }
  }

  for (let i = powerups.length - 1; i >= 0; i--) {
    const item = powerups[i];

    item.position.z += movement;
    item.rotation.y += 3 * dt;

    if (
      Math.abs(item.position.z - CONFIG.playerZ) < 1.2 &&
      Math.abs(item.position.x - player.position.x) < 1.2
    ) {
      shield = 8;

      removeObject(item);
      powerups.splice(i, 1);
      continue;
    }

    if (item.position.z > 20) {
      removeObject(item);
      powerups.splice(i, 1);
    }
  }
}

/* HUD */

function updateHUD() {
  if (ui.distance) {
    ui.distance.textContent = Math.floor(distance);
  }

  if (ui.coins) {
    ui.coins.textContent = coins;
  }

  if (ui.speed) {
    ui.speed.textContent = Math.floor(speed);
  }

  if (ui.score) {
    ui.score.textContent = Math.floor(score);
  }
}

/* GAME STATE */

function endGame() {
  running = false;
  gameOver = true;

  updateCharacterAnimation();

  if (ui.menu) {
    ui.menu.style.display = 'flex';

    const title = ui.menu.querySelector('h1');

    if (title) {
      title.textContent = 'GAME OVER';
    }
  }

  if (ui.start) {
    ui.start.textContent = 'PLAY AGAIN';
  }

  if (ui.hud) {
    ui.hud.style.display = 'none';
  }
}

function resetGame() {
  for (const item of obstacles) {
    removeObject(item.mesh);
  }

  for (const item of coinObjects) {
    removeObject(item);
  }

  for (const item of powerups) {
    removeObject(item);
  }

  obstacles.length = 0;
  coinObjects.length = 0;
  powerups.length = 0;

  lane = 1;
  targetX = 0;

  player.position.set(0, 0, CONFIG.playerZ);

  playerModel.scale.copy(baseScale);

  speed = CONFIG.baseSpeed;
  distance = 0;
  coins = 0;
  score = 0;
  shield = 0;
  spawnTimer = 0;

  jumping = false;
  sliding = false;
  velocityY = 0;
  slideTimer = 0;

  gameOver = false;
  running = true;

  if (ui.menu) {
    ui.menu.style.display = 'none';
  }

  if (ui.hud) {
    ui.hud.style.display = 'block';
  }

  updateCharacterAnimation();
  updateHUD();
}

/* INPUT EVENTS */

function setupControls() {
  window.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'a') {
      moveLeft();
    }

    if (event.key === 'ArrowRight' || event.key === 'd') {
      moveRight();
    }

    if (
      event.key === 'ArrowUp' ||
      event.key === 'w' ||
      event.key === ' '
    ) {
      event.preventDefault();
      jump();
    }

    if (event.key === 'ArrowDown' || event.key === 's') {
      slide();
    }
  });

  let startX = 0;
  let startY = 0;

  renderer.domElement.addEventListener('touchstart', event => {
    const touch = event.changedTouches[0];

    startX = touch.clientX;
    startY = touch.clientY;
  }, { passive: true });

  renderer.domElement.addEventListener('touchend', event => {
    const touch = event.changedTouches[0];

    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;

    if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      dx > 0 ? moveRight() : moveLeft();
    } else {
      dy < 0 ? jump() : slide();
    }
  }, { passive: true });

  ui.start?.addEventListener('click', resetGame);
}

/* RESIZE */

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;

  camera.updateProjectionMatrix();

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio || 1, 1.7)
  );
}

/* GAME LOOP */

function animate() {
  animationId = requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.04);

  if (mixer) {
    mixer.update(dt);
  }

  if (running && !gameOver) {
    speed = Math.min(
      CONFIG.maxSpeed,
      speed + CONFIG.acceleration * dt
    );

    const movement = speed * dt;

    distance += movement;
    score += movement;

    if (shield > 0) {
      shield = Math.max(0, shield - dt);
    }

    updatePlayer(dt);
    updateScenery(movement);
    updateObstacles(movement, dt);

    spawnTimer += dt;

    if (spawnTimer >= 1.5) {
      spawnTimer = 0;
      spawnObjects();
    }

    updateHUD();
  }

  renderer.render(scene, camera);
}

/* INITIALIZATION */

function init() {
  scene = new THREE.Scene();

  scene.background = new THREE.Color(0x91b9c7);
  scene.fog = new THREE.Fog(0x91b9c7, 35, 180);

  camera = new THREE.PerspectiveCamera(
    65,
    window.innerWidth / window.innerHeight,
    0.1,
    300
  );

  camera.position.set(0, 5.3, 12.5);
  camera.lookAt(0, 1.5, -12);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio || 1, 1.7)
  );

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  document.body.prepend(renderer.domElement);

  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.inset = '0';
  renderer.domElement.style.zIndex = '0';

  setupMaterials();

  scene.add(
    new THREE.HemisphereLight(
      0xc6e8ff,
      0x28351a,
      2
    )
  );

  const sun = new THREE.DirectionalLight(
    0xffe5bd,
    2.6
  );

  sun.position.set(-30, 60, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);

  scene.add(sun);

  player = new THREE.Group();

  player.position.set(
    0,
    0,
    CONFIG.playerZ
  );

  scene.add(player);

  createWorld();

  clock = new THREE.Clock();

  setupControls();
  loadCharacter();

  window.addEventListener('resize', onResize);

  if (ui.loading) {
    ui.loading.style.display = 'none';
  }

  if (ui.hud) {
    ui.hud.style.display = 'none';
  }

  if (ui.menu) {
    ui.menu.style.display = 'flex';
  }

  animate();
}

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(animationId);
});

init();

        coinLane,
        -105 - i * 2.5
      );
    }
  }
}

function removeObject(object) {
  scene.remove(object);

  object.traverse?.(child => {
    child.geometry?.dispose();
  });
}

/* PLAYER CONTROLS */

function moveLeft() {
  if (!running || gameOver) return;

  lane = Math.max(0, lane - 1);

  targetX = CONFIG.lanes[lane];
}

function moveRight() {
  if (!running || gameOver) return;

  lane = Math.min(2, lane + 1);

  targetX = CONFIG.lanes[lane];
}

function jump() {
  if (!running || gameOver || jumping || sliding) {
    return;
  }

  jumping = true;
  velocityY = 11.5;

  updateCharacterAnimation();
}

function slide() {
  if (!running || gameOver || jumping || sliding) {
    return;
  }

  sliding = true;
  slideTimer = 0.85;

  if (!characterActions.slide) {
    playerModel.scale.y =
      characterBaseScale.y * 0.58;
  }

  updateCharacterAnimation();
}

function updatePlayer(dt) {
  player.position.x +=
    (targetX - player.position.x) *
    Math.min(1, dt * 12);

  if (jumping) {
    player.position.y += velocityY * dt;

    velocityY -= 29 * dt;

    if (player.position.y <= 0) {
      player.position.y = 0;
      velocityY = 0;
      jumping = false;

      updateCharacterAnimation();
    }
  }

  if (sliding) {
    slideTimer -= dt;

    if (slideTimer <= 0) {
      sliding = false;

      playerModel.scale.copy(characterBaseScale);

      updateCharacterAnimation();
    }
  }

  const t = clock.elapsedTime * 13;

  if (
    playerModel.userData.isFallback &&
    playerModel.userData.legs &&
    !jumping &&
    !sliding
  ) {
    playerModel.userData.legs[0].rotation.x =
      Math.sin(t) * 0.85;

    playerModel.userData.legs[1].rotation.x =
      Math.sin(t + Math.PI) * 0.85;

    playerModel.userData.arms[0].rotation.x =
      Math.sin(t + Math.PI) * 0.7;

    playerModel.userData.arms[1].rotation.x =
      Math.sin(t) * 0.7;
  }

  camera.position.x +=
    (
      player.position.x * 0.25 -
      camera.position.x
    ) * Math.min(1, dt * 4);
}

/* WORLD MOVEMENT */

function updateScenery(movement) {
  for (const item of scenery) {
    item.position.z += movement;

    if (item.position.z > 35) {
      item.position.z -= CONFIG.sceneryRecycle;
    }
  }
}

function updateObstacles(movement, dt) {
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const item = obstacles[i];

    item.mesh.position.z += movement;

    const close =
      Math.abs(
        item.mesh.position.z - CONFIG.playerZ
      ) < 1.15 &&
      Math.abs(
        item.mesh.position.x - player.position.x
      ) < 1.15;

    if (close) {
      const safeJump =
        jumping && item.type !== 'wall';

      const safeSlide =
        sliding && item.type === 'wall';

      if (!safeJump && !safeSlide) {
        if (shield > 0) {
          shield = 0;

          removeObject(item.mesh);
          obstacles.splice(i, 1);

          continue;
        }

        endGame();
        return;
      }
    }

    if (item.mesh.position.z > 20) {
      removeObject(item.mesh);
      obstacles.splice(i, 1);
    }
  }

  for (let i = coinObjects.length - 1; i >= 0; i--) {
    const coin = coinObjects[i];

    coin.position.z += movement;
    coin.rotation.z += 5 * dt;

    if (
      Math.abs(
        coin.position.z - CONFIG.playerZ
      ) < 1.2 &&
      Math.abs(
        coin.position.x - player.position.x
      ) < 1.2
    ) {
      coins++;
      score += 10;

      removeObject(coin);
      coinObjects.splice(i, 1);

      continue;
    }

    if (coin.position.z > 20) {
      removeObject(coin);
      coinObjects.splice(i, 1);
    }
  }

  for (let i = powerups.length - 1; i >= 0; i--) {
    const item = powerups[i];

    item.position.z += movement;
    item.rotation.y += 3 * dt;

    if (
      Math.abs(
        item.position.z - CONFIG.playerZ
      ) < 1.2 &&
      Math.abs(
        item.position.x - player.position.x
      ) < 1.2
    ) {
      shield = 8;

      removeObject(item);
      powerups.splice(i, 1);

      continue;
    }

    if (item.position.z > 20) {
      removeObject(item);
      powerups.splice(i, 1);
    }
  }
}

/* HUD */

function updateHUD() {
  if (ui.distance) {
    ui.distance.textContent = Math.floor(distance);
  }

  if (ui.coins) {
    ui.coins.textContent = coins;
  }

  if (ui.speed) {
    ui.speed.textContent = Math.floor(speed);
  }

  if (ui.score) {
    ui.score.textContent = score;
  }
}

/* GAME STATE */

function endGame() {
  running = false;
  gameOver = true;

  updateCharacterAnimation();

  if (ui.menu) {
    ui.menu.style.display = 'flex';

    const title = ui.menu.querySelector('h1');

    if (title) {
      title.textContent = 'GAME OVER';
    }

    if (ui.start) {
      ui.start.textContent = 'PLAY AGAIN';
    }
  }

  if (ui.hud) {
    ui.hud.style.display = 'none';
  }
}

function resetGame() {
  for (const item of obstacles) {
    removeObject(item.mesh);
  }

  for (const item of coinObjects) {
    removeObject(item);
  }

  for (const item of powerups) {
    removeObject(item);
  }

  obstacles.length = 0;
  coinObjects.length = 0;
  powerups.length = 0;

  lane = 1;
  targetX = 0;

  player.position.set(
    0,
    0,
    CONFIG.playerZ
  );

  playerModel.scale.copy(characterBaseScale);

  speed = CONFIG.baseSpeed;
  distance = 0;
  coins = 0;
  score = 0;
  shield = 0;
  spawnTimer = 0;

  jumping = false;
  sliding = false;
  velocityY = 0;
  slideTimer = 0;

  gameOver = false;
  running = true;

  if (ui.menu) {
    ui.menu.style.display = 'none';
  }

  if (ui.hud) {
    ui.hud.style.display = 'block';
  }

  updateCharacterAnimation();
  updateHUD();
}

/* INPUT */

function setupControls() {
  window.addEventListener('keydown', event => {
    if (
      event.key === 'ArrowLeft' ||
      event.key === 'a'
    ) {
      moveLeft();
    }

    if (
      event.key === 'ArrowRight' ||
      event.key === 'd'
    ) {
      moveRight();
    }

    if (
      event.key === 'ArrowUp' ||
      event.key === 'w' ||
      event.key === ' '
    ) {
      event.preventDefault();
      jump();
    }

    if (
      event.key === 'ArrowDown' ||
      event.key === 's'
    ) {
      slide();
    }
  });

  let startX = 0;
  let startY = 0;

  renderer.domElement.addEventListener(
    'touchstart',
    event => {
      const touch = event.changedTouches[0];

      startX = touch.clientX;
      startY = touch.clientY;
    },
    { passive: true }
  );

  renderer.domElement.addEventListener(
    'touchend',
    event => {
      const touch = event.changedTouches[0];

      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (
        Math.max(
          Math.abs(dx),
          Math.abs(dy)
        ) < 25
      ) {
        return;
      }

      if (Math.abs(dx) > Math.abs(dy)) {
        dx > 0 ? moveRight() : moveLeft();

      } else {
        dy < 0 ? jump() : slide();
      }
    },
    { passive: true }
  );

  ui.start?.addEventListener(
    'click',
    resetGame
  );
}

/* RESIZE */

function onResize() {
  camera.aspect =
    window.innerWidth / window.innerHeight;

  camera.updateProjectionMatrix();

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio || 1, 1.7)
  );
}

/* MAIN GAME LOOP */

function animate() {
  animationId = requestAnimationFrame(animate);

  const dt = Math.min(
    clock.getDelta(),
    0.04
  );

  for (const mixer of mixers) {
    mixer.update(dt);
  }

  if (running && !gameOver) {
    speed = Math.min(
      CONFIG.maxSpeed,
      speed + CONFIG.acceleration * dt
    );

    const movement = speed * dt;

    distance += movement;

    score += movement;

    if (shield > 0) {
      shield = Math.max(
        0,
        shield - dt
      );
    }

    updatePlayer(dt);
    updateScenery(movement);
    updateObstacles(movement, dt);

    spawnTimer += dt;

    if (spawnTimer >= 1.5) {
      spawnTimer = 0;
      spawnObjects();
    }

    updateHUD();
  }

  renderer.render(scene, camera);
}

/* INITIALIZE */

function init() {
  scene = new THREE.Scene();

  scene.background = new THREE.Color(0x91b9c7);

  scene.fog = new THREE.Fog(
    0x91b9c7,
    35,
    180
  );

  camera = new THREE.PerspectiveCamera(
    65,
    window.innerWidth / window.innerHeight,
    0.1,
    300
  );

  camera.position.set(0, 5.3, 12.5);

  camera.lookAt(0, 1.5, -12);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio || 1, 1.7)
  );

  renderer.shadowMap.enabled = true;

  renderer.shadowMap.type =
    THREE.PCFSoftShadowMap;

  renderer.outputColorSpace =
    THREE.SRGBColorSpace;

  renderer.toneMapping =
    THREE.ACESFilmicToneMapping;

  renderer.toneMappingExposure = 1.15;

  document.body.prepend(renderer.domElement);

  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.inset = '0';
  renderer.domElement.style.zIndex = '0';

  setupMaterials();

  scene.add(
    new THREE.HemisphereLight(
      0xc6e8ff,
      0x28351a,
      2
    )
  );

  const sun = new THREE.DirectionalLight(
    0xffe5bd,
    2.6
  );

  sun.position.set(-30, 60, 25);
  sun.castShadow = true;

  sun.shadow.mapSize.set(1024, 1024);

  scene.add(sun);

  player = new THREE.Group();

  player.position.set(
    0,
    0,
    CONFIG.playerZ
  );

  scene.add(player);

  createWorld();

  clock = new THREE.Clock();

  setupControls();

  loadCharacter();

  window.addEventListener(
    'resize',
    onResize
  );

  if (ui.loading) {
    ui.loading.style.display = 'none';
  }

  if (ui.hud) {
    ui.hud.style.display = 'none';
  }

  if (ui.menu) {
    ui.menu.style.display = 'flex';
  }

  animate();
}

window.addEventListener(
  'beforeunload',
  () => {
    cancelAnimationFrame(animationId);
  }
);

init();
rotation.y += 3 * dt;

    if (
      Math.abs(item.position.z - CONFIG.playerZ) < 1.2 &&
      Math.abs(item.position.x - player.position.x) < 1.2
    ) {
      shield = 8;
      removeObject(item);
      powerups.splice(i, 1);
      continue;
    }

    if (item.position.z > 20) {
      removeObject(item);
      powerups.splice(i, 1);
    }
  }
}

function updateHUD() {
  if (ui.distance) ui.distance.textContent = Math.floor(distance);
  if (ui.coins) ui.coins.textContent = coins;
  if (ui.speed) ui.speed.textContent = Math.floor(speed);
  if (ui.score) ui.score.textContent = score;
}

function endGame() {
  running = false;
  gameOver = true;

  if (ui.menu) {
    ui.menu.style.display = 'flex';

    const title = ui.menu.querySelector('h1');
    if (title) title.textContent = 'GAME OVER';

    const button = ui.start;
    if (button) button.textContent = 'PLAY AGAIN';
  }
}

function resetGame() {
  for (const item of obstacles) removeObject(item.mesh);
  for (const item of coinObjects) removeObject(item);
  for (const item of powerups) removeObject(item);

  obstacles.length = 0;
  coinObjects.length = 0;
  powerups.length = 0;

  lane = 1;
  targetX = 0;

  player.position.set(0, 0, CONFIG.playerZ);
  playerModel.scale.set(1, 1, 1);

  speed = CONFIG.baseSpeed;
  distance = 0;
  coins = 0;
  score = 0;
  shield = 0;
  spawnTimer = 0;

  jumping = false;
  sliding = false;
  velocityY = 0;
  slideTimer = 0;

  gameOver = false;
  running = true;

  if (ui.menu) ui.menu.style.display = 'none';
  if (ui.hud) ui.hud.style.display = 'block';

  updateHUD();
}

function setupControls() {
  window.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'a') moveLeft();
    if (event.key === 'ArrowRight' || event.key === 'd') moveRight();

    if (
      event.key === 'ArrowUp' ||
      event.key === 'w' ||
      event.key === ' '
    ) jump();

    if (event.key === 'ArrowDown' || event.key === 's') slide();
  });

  let startX = 0;
  let startY = 0;

  renderer.domElement.addEventListener('touchstart', event => {
    const touch = event.changedTouches[0];
    startX = touch.clientX;
    startY = touch.clientY;
  }, { passive: true });

  renderer.domElement.addEventListener('touchend', event => {
    const touch = event.changedTouches[0];

    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;

    if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      dx > 0 ? moveRight() : moveLeft();
    } else {
      dy < 0 ? jump() : slide();
    }
  }, { passive: true });

  ui.start?.addEventListener('click', resetGame);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
}

function animate() {
  animationId = requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.04);

  for (const mixer of mixers) {
    mixer.update(dt);
  }

  if (running && !gameOver) {
    speed = Math.min(
      CONFIG.maxSpeed,
      speed + CONFIG.acceleration * dt
    );

    const movement = speed * dt;

    distance += movement;
    score += Math.floor(movement);

    if (shield > 0) {
      shield = Math.max(0, shield - dt);
    }

    updatePlayer(dt);
    updateScenery(movement);
    updateObstacles(movement, dt);

    spawnTimer += dt;

    if (spawnTimer >= 1.5) {
      spawnTimer = 0;
      spawnObjects();
    }

    updateHUD();
  }

  renderer.render(scene, camera);
}

function init() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x91b9c7);
  scene.fog = new THREE.Fog(0x91b9c7, 35, 180);

  camera = new THREE.PerspectiveCamera(
    65,
    window.innerWidth / window.innerHeight,
    0.1,
    300
  );

  camera.position.set(0, 5.3, 12.5);
  camera.lookAt(0, 1.5, -12);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });

  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  document.body.prepend(renderer.domElement);

  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.inset = '0';
  renderer.domElement.style.zIndex = '0';

  setupMaterials();

  scene.add(
    new THREE.HemisphereLight(0xc6e8ff, 0x28351a, 2)
  );

  const sun = new THREE.DirectionalLight(0xffe5bd, 2.6);
  sun.position.set(-30, 60, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);

  scene.add(sun);

  player = new THREE.Group();
  player.position.set(0, 0, CONFIG.playerZ);
  scene.add(player);

  createWorld();

  clock = new THREE.Clock();

  setupControls();
  loadCharacter();

  window.addEventListener('resize', onResize);

  if (ui.loading) ui.loading.style.display = 'none';
  if (ui.hud) ui.hud.style.display = 'none';
  if (ui.menu) ui.menu.style.display = 'flex';

  animate();
}

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(animationId);
});

init();
