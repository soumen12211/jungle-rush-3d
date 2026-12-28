import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const $ = (id) => document.getElementById(id);
const ui = { loading:$('loading'), loadingText:$('loading-text'), progress:$('progress-bar'), hud:$('hud'), menu:$('menu'), error:$('error'), errorText:$('error-text'), distance:$('distance'), coins:$('coin-count'), best:$('best-score'), menuCoins:$('menu-coins'), subtitle:$('menu-subtitle'), play:$('play-button'), pause:$('pause-button'), toast:$('toast') };
const CONFIG = { lanes:[-2.7,0,2.7], playerZ:5, baseSpeed:17, maxSpeed:29, spawnAhead:-92, fogFar:145, maxDpr:1.65, modelUrl:'https://threejs.org/examples/models/gltf/Soldier.glb' };
const state = { mode:'loading', lane:0, y:0, vy:0, slide:0, distance:0, coins:0, speed:CONFIG.baseSpeed, spawn:0, objects:[], decor:[], mixers:[], player:null, playerMixer:null, clips:{}, activeAction:null, lastToast:0, frame:0 };
let scene,camera,renderer,clock,worldRoot,playerRoot,roadTexture;
const mats={};

function mat(color,roughness=1,metalness=0){return new THREE.MeshStandardMaterial({color,roughness,metalness});}
function addMesh(geo,material,parent,x=0,y=0,z=0){const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function makeTree(x,z,s=1){const g=new THREE.Group();addMesh(new THREE.CylinderGeometry(.22*s,.42*s,3.4*s,9),mats.bark,g,0,1.7*s,0);for(let i=0;i<4;i++){const crown=addMesh(new THREE.IcosahedronGeometry((1.05-i*.09)*s,2),i%2?mats.leaf2:mats.leaf,g,(Math.random()-.5)*.65*s,(3.0+i*.38)*s,(Math.random()-.5)*.55*s);crown.scale.set(1.1,.9,1);}for(let i=0;i<2;i++){const vine=addMesh(new THREE.CylinderGeometry(.025*s,.035*s,2.8*s,6),mats.vine,g,(i?1:-1)*.65*s,2.2*s,.3*s);vine.rotation.z=(i?-.25:.25);}g.position.set(x,0,z);worldRoot.add(g);return g;}
function makeRock(x,z,s=1){const r=addMesh(new THREE.DodecahedronGeometry(s,1),mats.rock,worldRoot,x,s*.55,z);r.scale.set(1.2,.8,1);return r;}
function createWorld(){
 worldRoot=new THREE.Group();scene.add(worldRoot);
 mats.ground=mat(0x314e2d);mats.path=mat(0x786044);mats.bark=mat(0x493222);mats.leaf=mat(0x174c2b);mats.leaf2=mat(0x286b37);mats.vine=mat(0x315e2b);mats.rock=mat(0x5e6556);mats.wood=mat(0x68452c);mats.gold=new THREE.MeshStandardMaterial({color:0xffd34a,metalness:.72,roughness:.22,emissive:0x553000});mats.water=new THREE.MeshPhysicalMaterial({color:0x278d9b,roughness:.18,metalness:.12,transparent:true,opacity:.88});mats.warning=mat(0x9c3c25);mats.white=mat(0xd9d1b4);
 addMesh(new THREE.PlaneGeometry(260,260),mats.ground,worldRoot,0,-.32,-70).rotation.x=-Math.PI/2;
 const road=addMesh(new THREE.PlaneGeometry(9.2,220),mats.path,worldRoot,0,-.18,-72);road.rotation.x=-Math.PI/2;
 // rough road shoulders and lane seams
 for(const x of [-1.48,1.48]){const line=addMesh(new THREE.PlaneGeometry(.045,220),mats.white,worldRoot,x,-.165,-72);line.rotation.x=-Math.PI/2;}
 // shallow river strips outside the track
 for(const side of [-1,1]){const water=addMesh(new THREE.PlaneGeometry(5.2,220),mats.water,worldRoot,side*8,-.22,-72);water.rotation.x=-Math.PI/2;}
 for(let z=-160;z<28;z+=10){makeTree(-8.8-Math.random()*3,z,1.0+Math.random()*.75);makeTree(8.8+Math.random()*3,z-4,.9+Math.random()*.8);if(Math.random()>.25)makeRock(-5.8,z-3,.45+Math.random()*.65);if(Math.random()>.25)makeRock(5.8,z-7,.45+Math.random()*.65);}
 // fern-like undergrowth clusters
 for(let i=0;i<90;i++){const side=Math.random()<.5?-1:1;const x=side*(5.3+Math.random()*3.8),z=-Math.random()*175;const bush=addMesh(new THREE.IcosahedronGeometry(.5+Math.random()*.55,1),Math.random()>.5?mats.leaf:mats.leaf2,worldRoot,x,.28,z);bush.scale.set(1.4,.65,1.2);}
 // distant canopy silhouettes
 for(let i=0;i<28;i++){const side=i%2?-1:1;const c=addMesh(new THREE.SphereGeometry(5+Math.random()*4,10,8),mats.leaf,worldRoot,side*(17+Math.random()*9),7+Math.random()*5,-160+Math.random()*180);c.scale.y=.7;}
}
function makeFallbackRunner(){const group=new THREE.Group();const bodyMat=mat(0x344c43,.78),skin=mat(0xb77c56),cloth=mat(0x263b35);const torso=addMesh(new THREE.CapsuleGeometry(.34,.68,5,10),bodyMat,group,0,1.25,0);const head=addMesh(new THREE.SphereGeometry(.27,16,12),skin,group,0,2.05,0);const legs=[];for(const x of [-.16,.16])legs.push(addMesh(new THREE.CapsuleGeometry(.105,.55,4,8),cloth,group,x,.48,0));const arms=[];for(const x of [-.43,.43])arms.push(addMesh(new THREE.CapsuleGeometry(.09,.48,4,8),skin,group,x,1.35,0));group.userData={legs,arms,torso,head};return group;}
function chooseClip(clips,pattern){return clips.find(c=>pattern.test(c.name));}
async function loadRunner(){
 const loader=new GLTFLoader();
 try{
  const gltf=await loader.loadAsync(CONFIG.modelUrl,undefined,p=>{if(p.total)ui.progress.style.width=`${Math.min(95,p.loaded/p.total*100)}%`;});
  const model=gltf.scene;model.scale.setScalar(1.0);model.rotation.y=Math.PI;model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;if(o.material){o.material.roughness=Math.max(.45,o.material.roughness??.7);}}});
  const box=new THREE.Box3().setFromObject(model),height=box.max.y-box.min.y;model.position.y-=box.min.y;model.scale.multiplyScalar(2.0/Math.max(height,.01));
  playerRoot=new THREE.Group();playerRoot.add(model);state.playerMixer=new THREE.AnimationMixer(model);state.clips=gltf.animations;
  const run=chooseClip(gltf.animations,/run/i),idle=chooseClip(gltf.animations,/idle/i),walk=chooseClip(gltf.animations,/walk/i);
  const initial=run||walk||idle||gltf.animations[0];if(initial){state.activeAction=state.playerMixer.clipAction(initial);state.activeAction.play();}
  state.player=playerRoot;playerRoot.position.set(0,0,CONFIG.playerZ);scene.add(playerRoot);
  console.info('Loaded character animations:',gltf.animations.map(a=>a.name));
 }catch(err){console.warn('Remote character model failed; using local procedural fallback.',err);playerRoot=makeFallbackRunner();state.player=playerRoot;playerRoot.position.set(0,0,CONFIG.playerZ);scene.add(playerRoot);toast('Character asset unavailable — fallback model active');}
}
function addObstacle(){const lane=Math.floor(Math.random()*3),kind=Math.random();let root=new THREE.Group();root.userData={type:'obstacle',lane,kind:kind<.45?'log':kind<.78?'rock':'gate'};
 if(kind<.45){addMesh(new THREE.CylinderGeometry(.48,.48,2.7,12),mats.wood,root,0,.48,0).rotation.z=Math.PI/2;}
 else if(kind<.78){const r=addMesh(new THREE.DodecahedronGeometry(.82,1),mats.rock,root,0,.7,0);r.scale.set(1.1,.9,1);}
 else{addMesh(new THREE.BoxGeometry(2.1,1.05,.65),mats.warning,root,0,.52,0);addMesh(new THREE.BoxGeometry(2.25,.14,.72),mats.white,root,0,1.1,0);}
 root.position.set(CONFIG.lanes[lane],0,CONFIG.spawnAhead);worldRoot.add(root);state.objects.push(root);
}
function addCoinTrail(){const lane=Math.floor(Math.random()*3);for(let i=0;i<6;i++){const coin=addMesh(new THREE.TorusGeometry(.32,.105,9,18),mats.gold,worldRoot,CONFIG.lanes[lane],1.35,CONFIG.spawnAhead-i*2.15);coin.rotation.y=Math.PI/2;coin.userData={type:'coin',lane};state.objects.push(coin);}}
function addPowerup(){const lane=Math.floor(Math.random()*3),orb=addMesh(new THREE.OctahedronGeometry(.48,2),new THREE.MeshStandardMaterial({color:0x55d9e8,emissive:0x075b73,metalness:.3,roughness:.2}),worldRoot,CONFIG.lanes[lane],1.5,CONFIG.spawnAhead-12);orb.userData={type:'shield',lane};state.objects.push(orb);}
function cleanupObjects(){for(let i=state.objects.length-1;i>=0;i--){const o=state.objects[i];if(o.position.z>CONFIG.playerZ+12||o.userData.collected){worldRoot.remove(o);if(o.geometry!==undefined&&o.userData.type==='coin')o.geometry.dispose();state.objects.splice(i,1);}}}
function toast(message){ui.toast.textContent=message;ui.toast.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>ui.toast.classList.remove('show'),1000);}
function setMode(mode){state.mode=mode;ui.hud.classList.toggle('hidden',mode!=='playing'&&mode!=='paused');ui.menu.classList.toggle('hidden',mode!=='menu'&&mode!=='paused'&&mode!=='over');if(mode==='menu'||mode==='over'||mode==='paused'){ui.play.textContent=mode==='paused'?'RESUME':mode==='over'?'RUN AGAIN':'START RUN';ui.subtitle.textContent=mode==='over'?`Run over · ${Math.floor(state.distance)} m` : mode==='paused'?'Take a breath. The jungle can wait.':'Run wild. Survive the jungle.';ui.best.textContent=`${Math.max(Number(localStorage.getItem('jungleBest')||0),Math.floor(state.distance))} m`;ui.menuCoins.textContent=String(state.coins);}}
function resetRun(){for(const o of state.objects)worldRoot.remove(o);state.objects.length=0;state.lane=0;state.y=0;state.vy=0;state.slide=0;state.distance=0;state.coins=0;state.speed=CONFIG.baseSpeed;state.spawn=.8;state.player.position.set(0,0,CONFIG.playerZ);ui.distance.textContent='0 m';ui.coins.textContent='0';if(state.playerMixer&&state.activeAction){state.activeAction.reset().play();}setMode('playing');clock.getDelta();}
function move(dir){if(state.mode!=='playing')return;state.lane=THREE.MathUtils.clamp(state.lane+dir,-1,1);}
function jump(){if(state.mode!=='playing'||state.y>0.02||state.slide>0)return;state.vy=10.2;}
function slide(){if(state.mode!=='playing'||state.slide>0)return;state.slide=.78;}
function hitTest(o){if(o.userData.lane!==state.lane||Math.abs(o.position.z-CONFIG.playerZ)>1.05)return false;if(o.userData.type==='coin'){if(!o.userData.collected){state.coins++;ui.coins.textContent=String(state.coins);o.userData.collected=true;worldRoot.remove(o);}return false;}if(o.userData.type==='shield'){if(!o.userData.collected){toast('Power-up collected');o.userData.collected=true;worldRoot.remove(o);}return false;}if(o.userData.type==='obstacle'){if(o.userData.kind==='log'&&state.slide>0)return false;if(o.userData.kind==='gate'&&state.y>1.15)return false;if(o.userData.kind==='rock'&&state.y>1.15)return false;return true;}return false;}
function updateGame(dt){state.distance+=state.speed*dt*.72;state.speed=Math.min(CONFIG.maxSpeed,CONFIG.baseSpeed+state.distance*.0022);state.spawn-=dt;if(state.spawn<=0){const r=Math.random();if(r<.72)addObstacle();else if(r<.94)addCoinTrail();else addPowerup();if(Math.random()<.48)addCoinTrail();state.spawn=Math.max(.62,1.18-state.distance*.00045);}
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
