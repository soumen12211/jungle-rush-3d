
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const $ = id => document.getElementById(id);

const ui = {
  loading: $('loading'),
  bar: $('progress-bar'),
  hud: $('hud'),
  menu: $('menu'),
  error: $('error'),
  errorText: $('error-text'),
  distance: $('distance'),
  coins: $('coins'),
  speed: $('speed'),
  score: $('score'),
  start: $('start-button'),
  restart: $('restart-button')
};

const CONFIG = {
  lanes: [-2.5, 0, 2.5],
  playerZ: 5,
  baseSpeed: 19,
  maxSpeed: 34,
  acceleration: 0.18,
  spawnDistance: 38,
  sceneryLength: 260,
  modelUrl: './assets/models/runner.glb'
};

let scene, camera, renderer, clock;
let player, playerModel;
let running = false;
let gameOver = false;
let speed = CONFIG.baseSpeed;
let distance = 0;
let coins = 0;
let score = 0;
let lane = 1;
let targetX = 0;
let velocityY = 0;
let jumping = false;
let sliding = false;
let slideTimer = 0;
let shield = 0;
let spawnTimer = 0;
let scenery = [];
let obstacles = [];
let coinObjects = [];
let powerups = [];
let mixers = [];
let animationId = 0;

const gravity = 29;
const jumpPower = 11.5;

const materials = {};

function createMaterials() {
  materials.ground = new THREE.MeshStandardMaterial({
    color: 0x284d24,
    roughness: 1
  });

  materials.road = new THREE.MeshStandardMaterial({
    color: 0x423d34,
    roughness: 0.95
  });

  materials.lane = new THREE.MeshStandardMaterial({
    color: 0xe6d5a5
  });

  materials.trunk = new THREE.MeshStandardMaterial({
    color: 0x56351e,
    roughness: 1
  });

  materials.leaf = new THREE.MeshStandardMaterial({
    color: 0x174d20,
    roughness: 1
  });

  materials.leaf2 = new THREE.MeshStandardMaterial({
    color: 0x32772a,
    roughness: 1
  });

  materials.rock = new THREE.MeshStandardMaterial({
    color: 0x77776b,
    roughness: 1
  });

  materials.coin = new THREE.MeshStandardMaterial({
    color: 0xffc400,
    metalness: 0.75,
    roughness: 0.22
  });

  materials.red = new THREE.MeshStandardMaterial({
    color: 0xd52b20
  });

  materials.blue = new THREE.MeshStandardMaterial({
    color: 0x1689db
  });
}

function addMesh(geometry, material, parent, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createTree(x, z, scale = 1) {
  const group = new THREE.Group();

  const trunk = addMesh(
    new THREE.CylinderGeometry(0.22, 0.38, 3.5, 7),
    materials.trunk,
    group, 0, 1.75, 0
  );

  trunk.castShadow = true;

  for (let i = 0; i < 3; i++) {
    const crown = addMesh(
      new THREE.ConeGeometry(
        1.6 - i * 0.2,
        2.5,
        7
      ),
      i % 2 ? materials.leaf : materials.leaf2,
      group,
      0,
      3.1 + i * 1.05,
      0
    );
    crown.castShadow = true;
  }

  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  scene.add(group);
  scenery.push(group);
}

function createBush(x, z) {
  const bush = new THREE.Group();

  for (let i = 0; i < 4; i++) {
    addMesh(
      new THREE.IcosahedronGeometry(
        0.45 + Math.random() * 0.25,
        1
      ),
      i % 2 ? materials.leaf : materials.leaf2,
      bush,
      (Math.random() - 0.5) * 0.9,
      0.35 + Math.random() * 0.3,
      (Math.random() - 0.5) * 0.8
    );
  }

  bush.position.set(x, 0, z);
  scene.add(bush);
  scenery.push(bush);
}

function createWorld() {
  addMesh(
    new THREE.PlaneGeometry(250, 2000),
    materials.ground,
    scene,
    0, -0.35, -900
  ).rotation.x = -Math.PI / 2;

  const road = addMesh(
    new THREE.PlaneGeometry(9.2, 2000),
    materials.road,
    scene,
    0, -0.18, -900
  );
  road.rotation.x = -Math.PI / 2;

  for (const x of [-1.25, 1.25]) {
    const line = addMesh(
      new THREE.PlaneGeometry(0.045, 2000),
      materials.lane,
      scene,
      x, -0.15, -900
    );
    line.rotation.x = -Math.PI / 2;
  }

  for (let z = -210; z < 35; z += 12) {
    createTree(-7 - Math.random() * 5, z, 0.8 + Math.random());
    createTree(7 + Math.random() * 5, z, 0.8 + Math.random());

    if (Math.random() > 0.35) {
      createBush(-5 - Math.random() * 4, z - 5);
      createBush(5 + Math.random() * 4, z - 5);
    }
  }
}

function createFallbackPlayer() {
  playerModel = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x176bd1,
    roughness: 0.7
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd99b70,
    roughness: 0.8
  });

  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x202b3a,
    roughness: 0.8
  });

  const body = addMesh(
    new THREE.CapsuleGeometry(0.42, 0.8, 5, 10),
    bodyMat,
    playerModel,
    0, 1.35, 0
  );

  const head = addMesh(
    new THREE.SphereGeometry(0.34, 16, 12),
    skinMat,
    playerModel,
    0, 2.25, 0
  );

  const hair = addMesh(
    new THREE.SphereGeometry(0.35, 12, 8),
    darkMat,
    playerModel,
    0, 2.43, -0.02
  );

  const arms = [];
  const legs = [];

  for (const side of [-1, 1]) {
    const arm = addMesh(
      new THREE.CapsuleGeometry(0.12, 0.58, 4, 8),
      bodyMat,
      playerModel,
      side * 0.48, 1.4, 0
    );
    arm.rotation.z = side * -0.25;
    arms.push(arm);

    const leg = addMesh(
      new THREE.CapsuleGeometry(0.15, 0.55, 4, 8),
      darkMat,
      playerModel,
      side * 0.2, 0.48, 0
    );
    legs.push(leg);
  }

  playerModel.userData.arms = arms;
  playerModel.userData.legs = legs;

  player.add(playerModel);
}

async function loadPlayer() {
  createFallbackPlayer();

  const loader = new GLTFLoader();

  try {
    const gltf = await loader.loadAsync(CONFIG.modelUrl);

    player.remove(playerModel);
    playerModel = gltf.scene;

    playerModel.scale.setScalar(1);
    playerModel.position.set(0, 0, 0);

    player.add(playerModel);

    if (gltf.animations.length) {
      const mixer = new THREE.AnimationMixer(playerModel);
      const action = mixer.clipAction(gltf.animations[0]);
      action.play();
      mixers.push(mixer);
    }
  } catch (error) {
    console.log('Using built-in runner model:', error.message);
  }
}

function createObstacle(type, laneIndex) {
  const group = new THREE.Group();

  if (type === 'rock') {
    addMesh(
      new THREE.DodecahedronGeometry(0.85, 1),
      materials.rock,
      group, 0, 0.8, 0
    );
  } else if (type === 'barrier') {
    addMesh(
      new THREE.BoxGeometry(1.8, 1.1, 0.6),
      materials.red,
      group, 0, 0.55, 0
    );

    addMesh(
      new THREE.BoxGeometry(1.9, 0.14, 0.7),
      materials.lane,
      group, 0, 0.65, 0
    );
  } else {
    addMesh(
      new THREE.BoxGeometry(1.9, 2.5, 0.5),
      materials.blue,
      group, 0, 1.25, 0
    );
  }

  group.position.set(
    CONFIG.lanes[laneIndex],
    0,
    -95
  );

  scene.add(group);

  obstacles.push({
    mesh: group,
    type,
    lane: laneIndex,
    passed: false
  });
}

function createCoin(laneIndex, z = -95) {
  const coin = addMesh(
    new THREE.TorusGeometry(0.38, 0.13, 10, 20),
    materials.coin,
    scene,
    CONFIG.lanes[laneIndex],
    1.25,
    z
  );

  coin.rotation.y = Math.PI / 2;
  coinObjects.push(coin);
}

function createPowerup(laneIndex) {
  const mesh = addMesh(
    new THREE.OctahedronGeometry(0.55, 1),
    materials.blue,
    scene,
    CONFIG.lanes[laneIndex],
    1.35,
    -95
  );

  powerups.push(mesh);
}

function spawnObjects() {
  const selectedLane = Math.floor(Math.random() * 3);
  const chance = Math.random();

  if (chance < 0.38) {
    createObstacle('rock', selectedLane);
  } else if (chance < 0.7) {
    createObstacle('barrier', selectedLane);
  } else if (chance < 0.9) {
    createObstacle('wall', selectedLane);
  } else {
    createPowerup(selectedLane);
  }

  if (Math.random() > 0.25) {
    const coinLane = Math.floor(Math.random() * 3);

    for (let i = 0; i < 5; i++) {
      createCoin(coinLane, -100 - i * 2.5);
    }
  }
}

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
  velocityY = jumpPower;
}

function slide() {
  if (!running || gameOver || jumping || sliding) return;

  sliding = true;
  slideTimer = 0.8;

  if (playerModel) {
    playerModel.scale.y = 0.55;
  }
}

function updatePlayer(dt) {
  player.position.x +=
    (targetX - player.position.x) *
    Math.min(1, dt * 12);

  if (jumping) {
    player.position.y += velocityY * dt;
    velocityY -= gravity * dt;

    if (player.position.y <= 0) {
      player.position.y = 0;
      jumping = false;
      velocityY = 0;
    }
  }

  if (sliding) {
    slideTimer -= dt;

    if (slideTimer <= 0) {
      sliding = false;
      playerModel.scale.y = 1;
    }
  }

  if (playerModel?.userData.legs && !jumping && !sliding) {
    const t = clock.elapsedTime * 13;

    playerModel.userData.legs[0].rotation.x = Math.sin(t) * 0.8;
    playerModel.userData.legs[1].rotation.x = Math.sin(t + Math.PI) * 0.8;

    playerModel.userData.arms[0].rotation.x = Math.sin(t + Math.PI) * 0.6;
    playerModel.userData.arms[1].rotation.x = Math.sin(t) * 0.6;
  }

  camera.position.x +=
    (player.position.x * 0.25 - camera.position.x) *
    Math.min(1, dt * 4);
}

function updateScenery(movement) {
  for (const item of scenery) {
    item.position.z += movement;

    if (item.position.z > 35) {
      item.position.z -= 250;
    }
  }
}

function updateObstacles(movement) {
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
    coin.rotation.z += 5 * clock.getDelta();

    if (
      Math.abs(coin.position.z - CONFIG.playerZ) < 1.2 &&
      Math.abs(coin.position.x - player.position.x) < 1.2
    ) {
      coins++;
      score += 10;
      updateHUD();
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
    item.rotation.y += 3 * clock.getDelta();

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

function removeObject(object) {
  scene.remove(object);

  object.traverse?.(child => {
    if (child.geometry) child.geometry.dispose();
  });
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

  if (ui.menu) ui.menu.style.display = 'flex';

  const title = ui.menu?.querySelector('h1');
  if (title) title.textContent = 'GAME OVER';

  const button = ui.start || ui.restart;
  if (button) button.textContent = 'PLAY AGAIN';
}

function resetGame() {
  for (const item of obstacles) removeObject(item.mesh);
  for (const item of coinObjects) removeObject(item);
  for (const item of powerups) removeObject(item);

  obstacles = [];
  coinObjects = [];
  powerups = [];

  lane = 1;
  targetX = 0;
  player.position.set(0, 0, CONFIG.playerZ);

  speed = CONFIG.baseSpeed;
  distance = 0;
  coins = 0;
  score = 0;
  shield = 0;
  jumping = false;
  sliding = false;
  gameOver = false;

  if (ui.menu) ui.menu.style.display = 'none';
  if (ui.hud) ui.hud.style.display = 'block';

  updateHUD();
  running = true;
}

function animate() {
  animationId = requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.04);

  for (const mixer of mixers) mixer.update(dt);

  if (running && !gameOver) {
    speed = Math.min(
      CONFIG.maxSpeed,
      speed + CONFIG.acceleration * dt
    );

    const movement = speed * dt;

    distance += movement;
    score += Math.floor(movement);

    if (shield > 0) shield -= dt;

    updatePlayer(dt);
    updateScenery(movement);
    updateObstacles(movement);

    spawnTimer += dt;

    if (spawnTimer > 1.5) {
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
  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 1.7)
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

  createMaterials();

  scene.add(new THREE.HemisphereLight(0xc6e8ff, 0x28351a, 2));

  const sun = new THREE.DirectionalLight(0xffe5bd, 2.6);
  sun.position.set(-30, 60, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -35;
  sun.shadow.camera.right = 35;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -40;
  scene.add(sun);

  player = new THREE.Group();
  player.position.set(0, 0, CONFIG.playerZ);
  scene.add(player);

  createWorld();

  clock = new THREE.Clock();

  loadPlayer();

  window.addEventListener('resize', onResize);

  setupControls();

  if (ui.loading) ui.loading.style.display = 'none';
  if (ui.menu) ui.menu.style.display = 'flex';
  if (ui.hud) ui.hud.style.display = 'none';

  animate();
}

function setupControls() {
  window.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'a') moveLeft();
    if (event.key === 'ArrowRight' || event.key === 'd') moveRight();
    if (event.key === 'ArrowUp' || event.key === 'w' || event.key === ' ') jump();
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

  if (ui.start) {
    ui.start.addEventListener('click', resetGame);
  }

  if (ui.restart) {
    ui.restart.addEventListener('click', resetGame);
  }
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
}

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(animationId);
});

init();
extContent =
  mode==='over' ? 'Run over! Try again.' :
  mode==='paused' ? 'Game paused.' :
  'Run wild. Survive the jungle.';

 ui.best.textContent =
  (localStorage.getItem('jungleBest')||0)+' m';

 ui.menuCoins.textContent = coinCount;
}

function resetRun() {
 obstacles.forEach(o=>world.remove(o));
 coins.forEach(o=>world.remove(o));
 powerups.forEach(o=>world.remove(o));

 obstacles=[];
 coins=[];
 powerups=[];

 lane=1;
 playerY=0;
 velocityY=0;
 slideTime=0;
 distance=0;
 coinCount=0;
 speed=CONFIG.baseSpeed;
 spawnTime=1;
 shield=0;

 player.position.set(0,0,CONFIG.playerZ);

 ui.distance.textContent='0 m';
 ui.coins.textContent='0';

 clock.getDelta();
 setMode('playing');
}

function endGame() {
 const best = Math.max(
  Number(localStorage.getItem('jungleBest')||0),
  Math.floor(distance)
 );

 localStorage.setItem('jungleBest',String(best));
 setMode('over');
}

function updateCamera(dt) {
 camera.position.x = THREE.MathUtils.damp(
  camera.position.x,player.position.x*.2,3,dt
 );

 camera.position.y = THREE.MathUtils.damp(
  camera.position.y,5.3+playerY*.15,3,dt
 );

 camera.lookAt(
  player.position.x*.15,1.2+playerY*.2,-5
 );
}

function animate() {
 requestAnimationFrame(animate);

 const dt = Math.min(clock.getDelta(),.04);

 if(mode==='playing') updateGame(dt);
 if(player) updateCamera(dt);

 renderer.render(scene,camera);
}

function resize() {
 if(!camera || !renderer) return;

 camera.aspect = innerWidth/innerHeight;
 camera.updateProjectionMatrix();

 renderer.setSize(innerWidth,innerHeight);
 renderer.setPixelRatio(
  Math.min(devicePixelRatio,CONFIG.maxDpr)
 );
}

function controls() {
 document.querySelectorAll('[data-action]').forEach(b=>{
  b.addEventListener('pointerdown',e=>{
   e.preventDefault();

   const a=b.dataset.action;

   if(a==='left') move(-1);
   if(a==='right') move(1);
   if(a==='jump') jump();
   if(a==='slide') slide();
  });
 });

 ui.play.onclick=()=>{
  if(mode==='paused') {
   clock.getDelta();
   setMode('playing');
  } else {
   resetRun();
  }
 };

 ui.pause.onclick=()=>{
  if(mode==='playing') setMode('paused');
  else if(mode==='paused') {
   clock.getDelta();
   setMode('playing');
  }
 };

 let sx=0,sy=0;

 renderer.domElement.addEventListener('pointerdown',e=>{
  sx=e.clientX;
  sy=e.clientY;
 });

 renderer.domElement.addEventListener('pointerup',e=>{
  if(mode!=='playing') return;

  const dx=e.clientX-sx;
  const dy=e.clientY-sy;

  if(Math.max(Math.abs(dx),Math.abs(dy))<25) return;

  if(Math.abs(dx)>Math.abs(dy)) {
   move(dx>0?1:-1);
  } else if(dy<0) {
   jump();
  } else {
   slide();
  }
 });

 window.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft' || e.key==='a') move(-1);
  if(e.key==='ArrowRight' || e.key==='d') move(1);
  if(e.key==='ArrowUp' || e.key==='w' || e.key===' ') jump();
  if(e.key==='ArrowDown' || e.key==='s') slide();

  if(e.key==='Escape' && mode==='playing') {
   setMode('paused');
  }
 });

 window.addEventListener('resize',resize);
}

async function init() {
 try {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8ba9a0);
  scene.fog = new THREE.FogExp2(0x8ba9a0,.009);

  camera = new THREE.PerspectiveCamera(
   63,innerWidth/innerHeight,.1,240
  );

  camera.position.set(0,5.3,12.5);

  renderer = new THREE.WebGLRenderer({
   antialias:true,
   powerPreference:'high-performance'
  });

  renderer.setSize(innerWidth,innerHeight);
  renderer.setPixelRatio(
   Math.min(devicePixelRatio,CONFIG.maxDpr)
  );

  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;

  $('game-root').appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(
   0xd9e9df,0x263a20,1.7
  ));

  const sun = new THREE.DirectionalLight(0xffe5bd,3);
  sun.position.set(-16,27,10);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.camera.left=-18;
  sun.shadow.camera.right=18;
  sun.shadow.camera.top=24;
  sun.shadow.camera.bottom=-24;

  scene.add(sun);

  createMaterials();
  createWorld();

  clock = new THREE.Clock();

  await loadCharacter();

  ui.loading.classList.add('hidden');

  setMode('menu');
  controls();
  animate();

 } catch(e) {
  console.error(e);

  ui.loading.classList.add('hidden');
  ui.error.classList.remove('hidden');

  ui.errorText.textContent =
   '3D startup failed: '+e.message;
 }
}

init();
