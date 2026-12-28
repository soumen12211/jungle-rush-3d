
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const $ = id => document.getElementById(id);

const ui = {
  loading: $('loading'),
  bar: $('progress-bar'),
  hud: $('hud'),
  menu: $('menu'),
  start: $('start-button'),
  distance: $('distance'),
  coins: $('coins'),
  speed: $('speed'),
  score: $('score'),
  error: $('error'),
  errorText: $('error-text')
};

let scene, camera, renderer, clock;
let player, mixer, playerModel;
let running = false;
let gameOver = false;
let soundOn = true;
let audioContext = null;

let lane = 0;
let targetX = 0;
let velocityY = 0;
let jumping = false;
let sliding = false;
let slideTimer = 0;

let distance = 0;
let coins = 0;
let score = 0;
let gameSpeed = 19;
let spawnTimer = 0;
let animationId = 0;

const laneWidth = 3;
const playerZ = 3;
const obstacles = [];
const coinItems = [];
const scenery = [];
const effects = [];

const materials = {};

const loader = new GLTFLoader();

function material(color, roughness = 0.85) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0
  });
}

function showError(message) {
  if (ui.error) {
    ui.error.style.display = 'flex';
    ui.errorText.textContent = message;
  }
}

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  document.body.appendChild(renderer.domElement);
}

function createLights() {
  scene.add(new THREE.HemisphereLight(0xc9f5d1, 0x263d20, 2.1));

  const sun = new THREE.DirectionalLight(0xfff2cf, 3.2);
  sun.position.set(-12, 22, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -25;
  sun.shadow.camera.right = 25;
  sun.shadow.camera.top = 30;
  sun.shadow.camera.bottom = -30;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x72baff, 0.8);
  fill.position.set(12, 8, -15);
  scene.add(fill);
}

function createWorld() {
  scene.background = new THREE.Color(0x83c9df);
  scene.fog = new THREE.Fog(0x83c9df, 35, 145);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 220),
    material(0x315d27)
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.12, -65);
  ground.receiveShadow = true;
  scene.add(ground);

  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 220),
    material(0x4c5149)
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, -0.04, -65);
  road.receiveShadow = true;
  scene.add(road);

  for (let i = -1; i <= 1; i++) {
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(0.055, 220),
      material(0xe2d8a5)
    );
    line.rotation.x = -Math.PI / 2;
    line.position.set(i * laneWidth, 0.015, -65);
    scene.add(line);
  }

  createJungle();
  createDecorations();
}

function createTree(x, z, scale = 1) {
  const group = new THREE.Group();

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.38, 3.5, 7),
    material(0x654326)
  );
  trunk.position.y = 1.75;
  trunk.castShadow = true;
  group.add(trunk);

  const colors = [0x176b32, 0x23863b, 0x2e9844];

  for (let i = 0; i < 4; i++) {
    const crown = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.5 - i * 0.12, 1),
      material(colors[i % colors.length])
    );
    crown.position.set(
      (Math.random() - 0.5) * 0.5,
      3.2 + i * 0.55,
      (Math.random() - 0.5) * 0.5
    );
    crown.scale.set(1.1, 0.85, 1);
    crown.castShadow = true;
    group.add(crown);
  }

  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  scene.add(group);
  scenery.push(group);
}

function createJungle() {
  for (let z = 15; z > -190; z -= 9) {
    createTree(-9 - Math.random() * 5, z, 0.8 + Math.random() * 0.8);
    createTree(9 + Math.random() * 5, z - 4, 0.8 + Math.random() * 0.8);
  }
}

function createDecorations() {
  const rockMat = material(0x777c68);

  for (let i = 0; i < 28; i++) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.6 + Math.random() * 0.8, 1),
      rockMat
    );

    rock.position.set(
      (Math.random() > 0.5 ? 1 : -1) * (6 + Math.random() * 5),
      0.35,
      -Math.random() * 180
    );

    rock.scale.y = 0.65;
    rock.castShadow = true;
    scene.add(rock);
    scenery.push(rock);
  }
}

function createFallbackCharacter() {
  const group = new THREE.Group();

  const skin = material(0xf1b78d);
  const jacket = material(0x164f36);
  const dark = material(0x20252b);
  const shoe = material(0x15191d);
  const hair = material(0x29201c);

  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.36, 0.65, 5, 10),
    jacket
  );
  body.position.y = 1.25;
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 18, 14),
    skin
  );
  head.position.y = 2.05;
  head.castShadow = true;
  group.add(head);

  const hairMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.33, 16, 12),
    hair
  );
  hairMesh.scale.set(1, 0.55, 1);
  hairMesh.position.set(0, 2.28, -0.02);
  group.add(hairMesh);

  const legs = [];

  for (const x of [-0.19, 0.19]) {
    const leg = new THREE.Group();
    leg.position.set(x, 0.85, 0);

    const limb = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.13, 0.55, 4, 8),
      dark
    );
    limb.position.y = -0.28;
    limb.castShadow = true;
    leg.add(limb);

    const foot = new THREE.Mesh(
      new THREE.BoxGeometry(0.23, 0.14, 0.4),
      shoe
    );
    foot.position.set(0, -0.61, 0.1);
    leg.add(foot);

    group.add(leg);
    legs.push(leg);
  }

  const arms = [];

  for (const x of [-0.48, 0.48]) {
    const arm = new THREE.Group();
    arm.position.set(x, 1.55, 0);

    const limb = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.12, 0.48, 4, 8),
      jacket
    );
    limb.position.y = -0.25;
    limb.castShadow = true;
    arm.add(limb);
    group.add(arm);
    arms.push(arm);
  }

  group.userData.legs = legs;
  group.userData.arms = arms;

  return group;
}

function loadCharacter() {
  player = new THREE.Group();
  scene.add(player);
  player.position.set(0, 0, playerZ);

  const fallback = createFallbackCharacter();
  player.add(fallback);
  playerModel = fallback;
  playerModel.userData.baseScaleY = playerModel.scale.y;

  loader.load(
    './assets/models/runner.glb',
    gltf => {
      if (!player) return;

      player.remove(fallback);

      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      box.getSize(size);

      const scale = 2.6 / Math.max(size.y, 0.01);
      model.scale.setScalar(scale);

      const scaledBox = new THREE.Box3().setFromObject(model);
      model.position.y -= scaledBox.min.y;

      model.traverse(child => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      player.add(model);
      playerModel = model;
      playerModel.userData.baseScaleY = model.scale.y;

      mixer = new THREE.AnimationMixer(model);

      const runClip = gltf.animations.find(a =>
        /run/i.test(a.name)
      );

      const idleClip = gltf.animations.find(a =>
        /idle/i.test(a.name)
      );

      const clip = runClip || idleClip || gltf.animations[0];

      if (clip) {
        const action = mixer.clipAction(clip);
        action.play();
      }
    },
    undefined,
    () => {
      console.warn('Character model could not be loaded. Using fallback.');
    }
  );
}

function createPlayer() {
  loadCharacter();
}

function createObstacle(type, laneIndex, z) {
  const group = new THREE.Group();

  let mesh;

  if (type === 'rock') {
    mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.75, 1),
      material(0x77796c)
    );
    mesh.scale.set(1.2, 0.8, 0.9);
    mesh.position.y = 0.55;
  } else if (type === 'barrier') {
    mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 0.8, 0.35),
      material(0xc65b27)
    );
    mesh.position.y = 0.45;
  } else {
    mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 2.5, 0.7),
      material(0x60462d)
    );
    mesh.position.y = 1.25;
  }

  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  group.position.set(laneIndex * laneWidth, 0, z);
  scene.add(group);

  obstacles.push({
    mesh: group,
    type,
    lane: laneIndex,
    passed: false
  });
}

function createCoin(laneIndex, z) {
  const group = new THREE.Group();

  const coin = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.09, 10, 18),
    new THREE.MeshStandardMaterial({
      color: 0xffd43b,
      metalness: 0.8,
      roughness: 0.2,
      emissive: 0x6b3c00
    })
  );

  coin.rotation.y = Math.PI / 2;
  coin.castShadow = true;
  group.add(coin);

  group.position.set(laneIndex * laneWidth, 1.15, z);
  scene.add(group);

  coinItems.push(group);
}

function spawnObjects() {
  const laneIndex = Math.floor(Math.random() * 3) - 1;
  const types = ['rock', 'barrier', 'wall'];
  const type = types[Math.floor(Math.random() * types.length)];

  createObstacle(type, laneIndex, -105);

  if (Math.random() > 0.25) {
    const coinLane = Math.floor(Math.random() * 3) - 1;

    for (let i = 0; i < 5; i++) {
      createCoin(coinLane, -85 - i * 2.5);
    }
  }
}

function moveLeft() {
  if (!running) return;
  lane = Math.max(-1, lane - 1);
  targetX = lane * laneWidth;
}

function moveRight() {
  if (!running) return;
  lane = Math.min(1, lane + 1);
  targetX = lane * laneWidth;
}

function jump() {
  if (!running || jumping || sliding) return;

  jumping = true;
  velocityY = 9.5;
  playSound(520, 0.09);
}

function slide() {
  if (!running || jumping || sliding) return;

  sliding = true;
  slideTimer = 0.8;
  playSound(220, 0.08);
}

function handleKey(e) {
  if (e.key === 'ArrowLeft' || e.key === 'a') moveLeft();
  if (e.key === 'ArrowRight' || e.key === 'd') moveRight();
  if (e.key === 'ArrowUp' || e.key === ' ') jump();
  if (e.key === 'ArrowDown' || e.key === 's') slide();
}

let touchStartX = 0;
let touchStartY = 0;

function setupControls() {
  window.addEventListener('keydown', handleKey);

  renderer.domElement.addEventListener('touchstart', e => {
    const t = e.changedTouches[0];
    touchStartX = t.clientX;
    touchStartY = t.clientY;
  }, { passive: true });

  renderer.domElement.addEventListener('touchend', e => {
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;

    if (Math.max(Math.abs(dx), Math.abs(dy)) < 25) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      dx > 0 ? moveRight() : moveLeft();
    } else {
      dy < 0 ? jump() : slide();
    }
  }, { passive: true });

  window.addEventListener('resize', onResize);
}

function onResize() {
  if (!camera || !renderer) return;

  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
}

function setupCamera() {
  camera = new THREE.PerspectiveCamera(
    62,
    window.innerWidth / window.innerHeight,
    0.1,
    250
  );

  camera.position.set(0, 5.3, 10.5);
  camera.lookAt(0, 1.3, -7);
}

function setupAudio() {
  const button = document.createElement('button');
  button.id = 'sound-toggle';
  button.textContent = '🔊 SOUND ON';

  Object.assign(button.style, {
    position: 'fixed',
    zIndex: '30',
    right: '12px',
    bottom: '55px',
    padding: '11px 14px',
    borderRadius: '12px',
    border: '1px solid #8cff62',
    background: '#082416dd',
    color: 'white',
    fontWeight: 'bold'
  });

  document.body.appendChild(button);

  button.addEventListener('click', () => {
    soundOn = !soundOn;
    button.textContent = soundOn ? '🔊 SOUND ON' : '🔇 SOUND OFF';
  });
}

function playSound(frequency = 400, duration = 0.1) {
  if (!soundOn) return;

  try {
    audioContext ||= new (
      window.AudioContext || window.webkitAudioContext
    )();

    if (audioContext.state === 'suspended') {
      audioContext.resume();
    }

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();

    oscillator.frequency.value = frequency;
    oscillator.type = 'sine';

    gain.gain.setValueAtTime(0.08, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      audioContext.currentTime + duration
    );

    oscillator.connect(gain);
    gain.connect(audioContext.destination);

    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
  } catch (e) {
    console.warn('Audio unavailable', e);
  }
}

function updatePlayer(dt) {
  player.position.x += (targetX - player.position.x) *
    Math.min(1, dt * 12);

  if (jumping) {
    velocityY -= 24 * dt;
    player.position.y += velocityY * dt;

    if (player.position.y <= 0) {
      player.position.y = 0;
      velocityY = 0;
      jumping = false;
    }
  }

  if (sliding) {
    slideTimer -= dt;

    if (slideTimer <= 0) {
      sliding = false;
    }
  }

  if (playerModel && playerModel.userData.legs) {
    const swing = Math.sin(clock.elapsedTime * 13) * 0.7;

    playerModel.userData.legs[0].rotation.x = swing;
    playerModel.userData.legs[1].rotation.x = -swing;
    playerModel.userData.arms[0].rotation.x = -swing;
    playerModel.userData.arms[1].rotation.x = swing;
  }

  if (playerModel && playerModel !== player) {
    playerModel.rotation.x = sliding ? -0.55 : 0;
    playerModel.scale.y = sliding
      ? playerModel.userData.baseScaleY * 0.65
      : playerModel.userData.baseScaleY;
  }

  if (mixer) mixer.update(dt);
}

function updateObjects(dt) {
  const movement = gameSpeed * dt;

  for (let i = obstacles.length - 1; i >= 0; i--) {
    const item = obstacles[i];
    item.mesh.position.z += movement;

    if (!item.passed && item.mesh.position.z > playerZ - 0.7) {
      item.passed = true;

      const sameLane = Math.abs(player.position.x -
        item.lane * laneWidth) < 1.2;

      if (sameLane) {
        const safeJump = jumping && player.position.y > 0.75;
        const safeSlide = sliding && item.type === 'barrier';

        if (!safeJump && !safeSlide) {
          endGame();
        }
      }
    }

    if (item.mesh.position.z > 15) {
      scene.remove(item.mesh);
      obstacles.splice(i, 1);
    }
  }

  for (let i = coinItems.length - 1; i >= 0; i--) {
    const coin = coinItems[i];

    coin.position.z += movement;
    coin.rotation.y += dt * 4;
    coin.position.y = 1.15 + Math.sin(clock.elapsedTime * 4 + i) * 0.12;

    const close = Math.abs(coin.position.z - playerZ) < 1.1;
    const sameLane = Math.abs(coin.position.x - player.position.x) < 1.1;

    if (close && sameLane) {
      coins++;
      score += 10;
      playSound(850, 0.08);
      scene.remove(coin);
      coinItems.splice(i, 1);
      continue;
    }

    if (coin.position.z > 15) {
      scene.remove(coin);
      coinItems.splice(i, 1);
    }
  }

  for (const obj of scenery) {
    obj.position.z += movement;

    if (obj.position.z > 25) {
      obj.position.z -= 220;
    }
  }
}

function updateUI() {
  if (ui.distance) ui.distance.textContent = Math.floor(distance);
  if (ui.coins) ui.coins.textContent = coins;
  if (ui.speed) ui.speed.textContent = Math.floor(gameSpeed);
  if (ui.score) ui.score.textContent = score + Math.floor(distance);
}

function endGame() {
  if (!running) return;

  running = false;
  gameOver = true;

  playSound(110, 0.3);

  ui.menu.style.display = 'flex';
  ui.hud.style.display = 'none';

  const panel = ui.menu.querySelector('.menu-panel');

  if (panel) {
    panel.querySelector('h1').textContent = 'GAME OVER';
    panel.querySelector('.subtitle').textContent =
      'YOUR SCORE: ' + (score + Math.floor(distance));

    ui.start.textContent = 'PLAY AGAIN';
  }
}

function clearObjects() {
  for (const item of obstacles) scene.remove(item.mesh);
  for (const item of coinItems) scene.remove(item);

  obstacles.length = 0;
  coinItems.length = 0;
}

function resetGame() {
  distance = 0;
  coins = 0;
  score = 0;
  gameSpeed = 19;
  lane = 0;
  targetX = 0;
  jumping = false;
  sliding = false;
  velocityY = 0;
  spawnTimer = 0;

  player.position.set(0, 0, playerZ);
  clearObjects();

  updateUI();
}

function startGame() {
  resetGame();

  running = true;
  gameOver = false;

  ui.menu.style.display = 'none';
  ui.hud.style.display = 'block';
  ui.error.style.display = 'none';

  if (audioContext && audioContext.state === 'suspended') {
    audioContext.resume();
  }
}

function animate() {
  animationId = requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.04);

  if (running) {
    distance += gameSpeed * dt * 0.35;
    gameSpeed = Math.min(38, 19 + distance * 0.012);

    spawnTimer -= dt;

    if (spawnTimer <= 0) {
      spawnObjects();
      spawnTimer = Math.max(0.85, 1.5 - distance * 0.0008);
    }

    updatePlayer(dt);
    updateObjects(dt);
    updateUI();
  }

  renderer.render(scene, camera);
}

function init() {
  try {
    scene = new THREE.Scene();
    clock = new THREE.Clock();

    setupRenderer();
    setupCamera();
    createLights();
    createWorld();
    createPlayer();
    setupControls();
    setupAudio();

    ui.start.addEventListener('click', startGame);

    ui.loading.style.display = 'none';
    ui.menu.style.display = 'flex';
    ui.hud.style.display = 'none';

    animate();
  } catch (error) {
    console.error(error);
    showError(error.message || 'Game could not start.');
  }
}

init();
