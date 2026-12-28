
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const $=id=>document.getElementById(id);
const ui={
 loading:$('loading'),bar:$('progress-bar'),hud:$('hud'),
 menu:$('menu'),error:$('error'),errorText:$('error-text'),
 distance:$('distance'),coins:$('coin-count'),
 best:$('best-score'),menuCoins:$('menu-coins'),
 subtitle:$('menu-subtitle'),play:$('play-button'),
 pause:$('pause-button'),toast:$('toast')
};

const LANE=[-2.7,0,2.7];
const CONFIG={
 playerZ:5,baseSpeed:17,maxSpeed:29,
 spawnZ:-95,maxDpr:1.5,
 modelUrl:'/assets/models/runner.glb'
};

let scene,camera,renderer,clock,world,player;
let mixer,runAction;
let obstacles=[],coins=[],powerups=[];
let mode='loading',lane=1;
let playerY=0,velocityY=0,slideTime=0;
let distance=0,coinCount=0,speed=17,spawnTime=1;
let shield=0;

const M={};
const rand=(a,b)=>a+Math.random()*(b-a);

function material(color,roughness=1,metalness=0){
 return new THREE.MeshStandardMaterial({color,roughness,metalness});
}

function mesh(geometry,mat,parent,x=0,y=0,z=0){
 const m=new THREE.Mesh(geometry,mat);
 m.position.set(x,y,z);
 m.castShadow=true;
 m.receiveShadow=true;
 parent.add(m);
 return m;
}

function tree(x,z,s=1){
 const g=new THREE.Group();
 mesh(new THREE.CylinderGeometry(.25*s,.43*s,3.6*s,9),
 M.bark,g,0,1.8*s,0);
 for(let i=0;i<4;i++){
  const c=mesh(new THREE.IcosahedronGeometry(1.1*s,2),
  i%2?M.leaf2:M.leaf,g,
  rand(-.4,.4)*s,3.2*s+i*.25*s,rand(-.3,.3)*s);
  c.scale.set(1.1,.9,1);
 }
 for(let i=0;i<2;i++){
  const v=mesh(new THREE.CylinderGeometry(.025,.035,2.8*s,6),
  M.vine,g,(i?1:-1)*.65*s,2.2*s,.3*s);
  v.rotation.z=i?-.25:.25;
 }
 g.position.set(x,0,z);
 world.add(g);
}

function createWorld(){
 world=new THREE.Group();
 scene.add(world);

 M.ground=material(0x314b2d);
 M.road=material(0x786044);
 M.bark=material(0x493222);
 M.leaf=material(0x174c2b);
 M.leaf2=material(0x286b37);
 M.vine=material(0x315e2b);
 M.rock=material(0x65695a);
 M.wood=material(0x68452c);
 M.gold=new THREE.MeshStandardMaterial({
  color:0xffd34a,metalness:.7,roughness:.22,
  emissive:0x553000
 });
 M.water=new THREE.MeshPhysicalMaterial({
  color:0x278d9b,roughness:.18,
  metalness:.1,transparent:true,opacity:.85
 });
 M.red=material(0x963d29);
 M.white=material(0xd9d1b4);

 const ground=mesh(new THREE.PlaneGeometry(250,260),
 M.ground,world,0,-.35,-75);
 ground.rotation.x=-Math.PI/2;

 const road=mesh(new THREE.PlaneGeometry(9.2,220),
 M.road,world,0,-.18,-75);
 road.rotation.x=-Math.PI/2;

 for(const x of [-1.5,1.5]){
  const line=mesh(new THREE.PlaneGeometry(.04,220),
  M.white,world,x,-.15,-75);
  line.rotation.x=-Math.PI/2;
 }

 for(const side of [-1,1]){
  const river=mesh(new THREE.PlaneGeometry(5,220),
  M.water,world,side*8,-.22,-75);
  river.rotation.x=-Math.PI/2;
 }

 for(let z=-160;z<30;z+=10){
  tree(-9-rand(0,3),z,rand(.9,1.6));
  tree(9+rand(0,3),z-4,rand(.9,1.6));
 }

 for(let i=0;i<100;i++){
  const side=Math.random()<.5?-1:1;
  const bush=mesh(new THREE.IcosahedronGeometry(rand(.4,.8),1),
  Math.random()<.5?M.leaf:M.leaf2,world,
  side*rand(5,9),.3,-rand(0,175));
  bush.scale.set(1.4,.7,1.1);
 }
}

function fallbackCharacter(){
 const g=new THREE.Group();
 const skin=material(0xb77c56);
 const shirt=material(0x344c43);
 const pants=material(0x263b35);

 mesh(new THREE.CapsuleGeometry(.34,.68,5,10),
 shirt,g,0,1.25,0);
 mesh(new THREE.SphereGeometry(.27,16,12),
 skin,g,0,2.05,0);

 const legs=[];
 const arms=[];
 for(const x of [-.16,.16])
  legs.push(mesh(new THREE.CapsuleGeometry(.105,.55,4,8),
  pants,g,x,.48,0));
 for(const x of [-.43,.43])
  arms.push(mesh(new THREE.CapsuleGeometry(.09,.48,4,8),
  skin,g,x,1.35,0));

 g.userData={legs,arms};
 return g;
}

async function loadCharacter(){
 try{
  const loader=new GLTFLoader();
  const gltf=await loader.loadAsync(CONFIG.modelUrl);
  player=new THREE.Group();
  const model=gltf.scene;
  model.scale.setScalar(1);
  model.rotation.y=Math.PI;
  model.traverse(o=>{
   if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}
  });

  const bounds=new THREE.Box3().setFromObject(model);
  const h=bounds.max.y-bounds.min.y;
  model.position.y-=bounds.min.y;
  model.scale.multiplyScalar(2/Math.max(h,.01));
  player.add(model);

  mixer=new THREE.AnimationMixer(model);
  const run=gltf.animations.find(a=>/run|walk/i.test(a.name));
  if(run){
   runAction=mixer.clipAction(run);
   runAction.play();
  }
 }catch(e){
  console.warn('Runner GLB unavailable:',e);
  player=fallbackCharacter();
 }
 player.position.set(0,0,CONFIG.playerZ);
 scene.add(player);
}

function spawnObstacle(){
 const l=Math.floor(Math.random()*3);
 const r=Math.random();
 const g=new THREE.Group();
 let type='rock';

 if(r<.45){
  type='log';
  const log=mesh(new THREE.CylinderGeometry(.48,.48,2.7,12),
  M.wood,g,0,.48,0);
  log.rotation.z=Math.PI/2;
 }else if(r<.75){
  type='rock';
  const rock=mesh(new THREE.DodecahedronGeometry(.8,1),
  M.rock,g,0,.7,0);
  rock.scale.set(1.1,.9,1);
 }else{
  type='gate';
  mesh(new THREE.BoxGeometry(2.1,1,.65),
  M.red,g,0,.5,0);
  mesh(new THREE.BoxGeometry(2.2,.14,.7),
  M.white,g,0,1.05,0);
 }
 g.position.set(LANE[l],0,CONFIG.spawnZ);
 g.userData={type,lane:l};
 world.add(g);
 obstacles.push(g);
}

function spawnCoins(){
 const l=Math.floor(Math.random()*3);
 for(let i=0;i<6;i++){
  const c=mesh(new THREE.TorusGeometry(.32,.1,9,18),
  M.gold,world,LANE[l],1.35,CONFIG.spawnZ-i*2);
  c.rotation.y=Math.PI/2;
  c.userData={lane:l};
  coins.push(c);
 }
}

function spawnPowerup(){
 const l=Math.floor(Math.random()*3);
 const p=mesh(new THREE.OctahedronGeometry(.48,2),
 new THREE.MeshStandardMaterial({
  color:0x50ddec,emissive:0x075b73,
  metalness:.3,roughness:.2
 }),world,LANE[l],1.5,CONFIG.spawnZ-10);
 p.userData={lane:l};
 powerups.push(p);
}

function jump(){
 if(mode!=='playing'||playerY>0||slideTime>0)return;
 velocityY=10.2;
}

function slide(){
 if(mode!=='playing'||slideTime>0)return;
 slideTime=.8;
}

function move(dir){
 if(mode!=='playing')return;
 lane=THREE.MathUtils.clamp(lane+dir,0,2);
}

function toast(message){
 ui.toast.textContent=message;
 ui.toast.classList.add('show');
 setTimeout(()=>ui.toast.classList.remove('show'),1000);
}

function updateCharacter(dt){
 velocityY-=25*dt;
 playerY=Math.max(0,playerY+velocityY*dt);
 if(playerY===0)velocityY=0;

 if(slideTime>0)slideTime=Math.max(0,slideTime-dt);

 player.position.x=THREE.MathUtils.damp(
  player.position.x,LANE[lane],13,dt);
 player.position.y=playerY;

 if(mixer){
  mixer.update(dt);
 }else{
  const u=player.userData;
  if(u.legs&&playerY===0&&slideTime===0){
   const t=performance.now()*.012;
   u.legs[0].rotation.x=Math.sin(t)*.8;
   u.legs[1].rotation.x=-Math.sin(t)*.8;
   u.arms[0].rotation.x=-Math.sin(t)*.6;
   u.arms[1].rotation.x=Math.sin(t)*.6;
  }
 }
}

function hitObstacle(o){
 if(o.userData.lane!==lane)return false;
 if(Math.abs(o.position.z-CONFIG.playerZ)>1)return false;

 if(o.userData.type==='log'&&slideTime>0)return false;
 if(o.userData.type==='gate'&&playerY>1.1)return false;
 if(o.userData.type==='rock'&&playerY>1.1)return false;

 if(shield>0){
  shield=0;
  toast('SHIELD SAVED YOU!');
  return false;
 }
 return true;
}

function updateObjects(dt){
 const movement=speed*dt;

 for(let i=obstacles.length-1;i>=0;i--){
  const o=obstacles[i];
  o.position.z+=movement;
  if(hitObstacle(o)){endGame();return;}
  if(o.position.z>18){
   world.remove(o);
   obstacles.splice(i,1);
  }
 }

 for(let i=coins.length-1;i>=0;i--){
  const c=coins[i];
  c.position.z+=movement;
  c.rotation.z+=dt*3;
  if(c.userData.lane===lane&&
  Math.abs(c.position.z-CONFIG.playerZ)<1.2){
   coinCount++;
   ui.coins.textContent=coinCount;
   world.remove(c);
   coins.splice(i,1);
  }else if(c.position.z>18){
   world.remove(c);
   coins.splice(i,1);
  }
 }

 for(let i=powerups.length-1;i>=0;i--){
  const p=powerups[i];
  p.position.z+=movement;
  p.rotation.y+=dt*2;
  if(p.userData.lane===lane&&
  Math.abs(p.position.z-CONFIG.playerZ)<1.2){
   shield=1;
   toast('SHIELD ACTIVATED!');
   world.remove(p);
   powerups.splice(i,1);
  }else if(p.position.z>18){
   world.remove(p);
   powerups.splice(i,1);
  }
 }
}

function updateGame(dt){
 distance+=speed*dt*.72;
 speed=Math.min(CONFIG.maxSpeed,17+distance*.002);
 spawnTime-=dt;

 if(spawnTime<=0){
  const r=Math.random();
  if(r<.6)spawnObstacle();
  else if(r<.9)spawnCoins();
  else spawnPowerup();
  spawnTime=Math.max(.65,1.2-distance*.0004);
 }

 updateCharacter(dt);
 updateObjects(dt);
 ui.distance.textContent=Math.floor(distance)+' m';
}

function setMode(next){
 mode=next;
 ui.hud.classList.toggle('hidden',!['playing','paused'].includes(mode));
 ui.menu.classList.toggle('hidden',!['menu','paused','over'].includes(mode));
 ui.play.textContent=mode==='paused'?'RESUME':
 mode==='over'?'RUN AGAIN':'START RUN';
 ui.subtitle.textContent=mode==='over'?
 'Run over! Try again.':
 mode==='paused'?'Game paused.':
 'Run wild. Survive the jungle.';
 ui.best.textContent=(localStorage.getItem('jungleBest')||0)+' m';
 ui.menuCoins.textContent=coinCount;
}

function resetRun(){
 obstacles.forEach(o=>world.remove(o));
 coins.forEach(o=>world.remove(o));
 powerups.forEach(o=>world.remove(o));
 obstacles=[];coins=[];powerups=[];
 lane=1;playerY=0;velocityY=0;
 slideTime=0;distance=0;coinCount=0;
 speed=17;spawnTime=1;shield=0;
 player.position.set(0,0,CONFIG.playerZ);
 ui.distance.textContent='0 m';
 ui.coins.textContent='0';
 clock.getDelta();
 setMode('playing');
}

function endGame(){
 const best=Math.max(
 Number(localStorage.getItem('jungleBest')||0),
 Math.floor(distance));
 localStorage.setItem('jungleBest',best);
 setMode('over');
}

function cameraUpdate(dt){
 camera.position.x=THREE.MathUtils.damp(
 camera.position.x,player.position.x*.2,3,dt);
 camera.position.y=THREE.MathUtils.damp(
 camera.position.y,5.3+playerY*.15,3,dt);
 camera.lookAt(player.position.x*.15,1.2+playerY*.2,-5);
}

function animate(){
 requestAnimationFrame(animate);
 const dt=Math.min(clock.getDelta(),.04);
 if(mode==='playing')updateGame(dt);
 if(player)cameraUpdate(dt);
 renderer.render(scene,camera);
}

function resize(){
 camera.aspect=innerWidth/innerHeight;
 camera.updateProjectionMatrix();
 renderer.setSize(innerWidth,innerHeight);
 renderer.setPixelRatio(Math.min(devicePixelRatio,CONFIG.maxDpr));
}

function controls(){
 document.querySelectorAll('[data-action]').forEach(b=>{
  b.addEventListener('pointerdown',e=>{
   e.preventDefault();
   const a=b.dataset.action;
   if(a==='left')move(-1);
   if(a==='right')move(1);
   if(a==='jump')jump();
   if(a==='slide')slide();
  });
 });

 ui.play.onclick=()=>{
  if(mode==='paused'){clock.getDelta();setMode('playing');}
  else resetRun();
 };

 ui.pause.onclick=()=>{
  if(mode==='playing')setMode('paused');
  else if(mode==='paused'){clock.getDelta();setMode('playing');}
 };

 let sx=0,sy=0;
 renderer.domElement.addEventListener('pointerdown',e=>{
  sx=e.clientX;sy=e.clientY;
 });
 renderer.domElement.addEventListener('pointerup',e=>{
  if(mode!=='playing')return;
  const dx=e.clientX-sx,dy=e.clientY-sy;
  if(Math.max(Math.abs(dx),Math.abs(dy))<25)return;
  if(Math.abs(dx)>Math.abs(dy))move(dx>0?1:-1);
  else if(dy<0)jump();
  else slide();
 });

 window.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft')move(-1);
  if(e.key==='ArrowRight')move(1);
  if(e.key==='ArrowUp'||e.key===' ')jump();
  if(e.key==='ArrowDown')slide();
  if(e.key==='Escape'&&mode==='playing')setMode('paused');
 });
 window.addEventListener('resize',resize);
}

async function init(){
 try{
  scene=new THREE.Scene();
  scene.background=new THREE.Color(0x8ba9a0);
  scene.fog=new THREE.FogExp2(0x8ba9a0,.009);

  camera=new THREE.PerspectiveCamera(
  63,innerWidth/innerHeight,.1,240);
  camera.position.set(0,5.3,12.5);

  renderer=new THREE.WebGLRenderer({
   antialias:true,powerPreference:'high-performance'
  });
  renderer.setSize(innerWidth,innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio,CONFIG.maxDpr));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;
  $('game-root').appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xd9e9df,0x263a20,1.7));
  const sun=new THREE.DirectionalLight(0xffe5bd,3);
  sun.position.set(-16,27,10);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.camera.left=-18;
  sun.shadow.camera.right=18;
  sun.shadow.camera.top=24;
  sun.shadow.camera.bottom=-24;
  scene.add(sun);

  createWorld();
  clock=new THREE.Clock();
  await loadCharacter();

  ui.loading.classList.add('hidden');
  setMode('menu');
  controls();
  animate();
 }catch(e){
  console.error(e);
  ui.loading.classList.add('hidden');
  ui.error.classList.remove('hidden');
  ui.errorText.textContent='3D startup failed: '+e.message;
 }
}

init();
=0){const r=Math.random();if(r<.72)addObstacle();else if(r<.94)addCoinTrail();else addPowerup();if(Math.random()<.48)addCoinTrail();state.spawn=Math.max(.62,1.18-state.distance*.00045);}
 state.vy-=25*dt;state.y=Math.max(0,state.y+state.vy*dt);if(state.y===0)state.vy=0;if(state.slide>0)state.slide=Math.max(0,state.slide-dt);
 state.player.position.x=THREE.MathUtils.damp(state.player.position.x,CONFIG.lanes[state.lane],13,dt);state.player.position.y=state.y;
 if(state.playerMixer)state.playerMixer.update(dt);else animateFallback(dt);
 for(const o of state.objects){o.position.z+=state.speed*dt;if(o.userData.type==='coin')o.rotation.z+=dt*3.5;else if(o.userData.type==='shield'){o.rotation.y+=dt*2;o.position.y=1.5+Math.sin(performance.now()*.003+o.position.z)*.12;}if(hitTest(o)){endRun();return;}}
 cleanupObjects();ui.distance.textContent=`${Math.floor(state.distance)} m`;
}
function animateFallback(dt){const u=state.player.userData;if(!u)return;const t=performance.now()*.012;if(state.y===0&&state.slide===0){u.legs[0].rotation.x=Math.sin(t)*.8;u.legs[1].rotation.x=-Math.sin(t)*.8;u.arms[0].rotation.x=-Math.sin(t)*.65;u.arms[1].rotation.x=Math.sin(t)*.65;}u.torso.scale.y=state.slide>0?.55:1;u.torso.position.y=state.slide>0?.78:1.25;}
function endRun(){const best=Math.max(Number(localStorage.getItem('jungleBest')||0),Math.floor(state.distance));localStorage.setItem('jungleBest',String(best));setMode('over');}
function updateCamera(dt){const targetX=state.player.position.x*.22;camera.position.x=THREE.MathUtils.damp(camera.position.x,targetX,3.2,dt);camera.position.y=THREE.MathUtils.damp(camera.position.y,5.3+state.y*.15,3,dt);camera.lookAt(state.player.position.x*.14,1.2+state.y*.2,-5.5);}
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.04);if(state.mode==='playing')updateGame(dt);if(state.player)updateCamera(dt);state.frame++;renderer.render(scene,camera);}
function resize(){if(!camera||!renderer)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,CONFIG.maxDpr));}
function bindControls(){document.querySelectorAll('[data-action]').forEach(b=>b.addEventListener('pointerdown',e=>{e.preventDefault();const a=b.dataset.action;if(a==='left')move(-1);if(a==='right')move(1);if(a==='jump')jump();if(a==='slide')slide();}));ui.play.addEventListener('click',()=>{if(state.mode==='paused')setMode('playing');else resetRun();});ui.pause.addEventListener('click',()=>{if(state.mode==='playing')setMode('paused');else if(state.mode==='paused')setMode('playing');});let sx=0,sy=0;renderer.domElement.addEventListener('pointerdown',e=>{sx=e.clientX;sy=e.clientY;});renderer.domElement.addEventListener('pointerup',e=>{if(state.mode!=='playing')return;const dx=e.clientX-sx,dy=e.clientY-sy;if(Math.max(Math.abs(dx),Math.abs(dy))<24)return;if(Math.abs(dx)>Math.abs(dy))move(dx>0?1:-1);else if(dy<0)jump();else slide();});window.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='a')move(-1);if(e.key==='ArrowRight'||e.key==='d')move(1);if(e.key==='ArrowUp'||e.key==='w'||e.key===' ')jump();if(e.key==='ArrowDown'||e.key==='s')slide();if(e.key==='Escape'&&state.mode==='playing')setMode('paused');});window.addEventListener('resize',resize);}
async function init(){try{scene=new THREE.Scene();scene.background=new THREE.Color(0x8ba9a0);scene.fog=new THREE.FogExp2(0x8ba9a0,.009);camera=new THREE.PerspectiveCamera(63,innerWidth/innerHeight,.1,240);camera.position.set(0,5.3,12.5);renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,CONFIG.maxDpr));renderer.setSize(innerWidth,innerHeight);renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;renderer.domElement.id='game-canvas';$('game-root').appendChild(renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xd9e9df,0x263a20,1.7));const sun=new THREE.DirectionalLight(0xffe5bd,3.1);sun.position.set(-16,27,10);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-18;sun.shadow.camera.right=18;sun.shadow.camera.top=24;sun.shadow.camera.bottom=-24;sun.shadow.bias=-.0002;scene.add(sun);
 createWorld();clock=new THREE.Clock();await loadRunner();ui.progress.style.width='100%';ui.loading.classList.add('hidden');ui.hud.classList.add('hidden');setMode('menu');bindControls();animate();}catch(err){console.error(err);ui.loading.classList.add('hidden');ui.error.classList.remove('hidden');ui.errorText.textContent=`3D startup failed: ${err.message}. Please check WebGL support and reload.`;}}
init();
