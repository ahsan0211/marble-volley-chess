import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { SoftwareRenderer } from './software-renderer.js';
import { createMatch, step, landing, clamp, MOVEMENT } from './physics.js';
import { preparePlayer, animatePlayer, CourtEffects } from './presentation.js';
import { InputState, bindKeyboard } from './input.js';
import { receiveCue } from './feel.js';
import { cameraBlend } from './render-policy.js';
import { createFrameClock } from './frame-clock.js';
function newMatch(mode){return createMatch(mode,crypto.getRandomValues(new Uint32Array(1))[0]);}
const $=id=>document.getElementById(id), canvas=$('game');
let renderer;
try{const context=canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'});if(!context)throw Error('Compatibility rendering');renderer=new THREE.WebGLRenderer({canvas,context,antialias:true,alpha:false,powerPreference:'high-performance'});}catch(e){canvas.remove();const replacement=document.createElement('canvas');replacement.id='game';replacement.tabIndex=0;replacement.setAttribute('aria-label','3D volleyball court');replacement.setAttribute('aria-describedby','controls');document.body.prepend(replacement);renderer=new SoftwareRenderer({canvas:replacement});}
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
const scene=new THREE.Scene();scene.background=new THREE.Color('#eaf3f5');scene.fog=new THREE.Fog('#eaf3f5',40,100);
const camera=new THREE.PerspectiveCamera(40,1,.1,200);
const skyCanvas=document.createElement('canvas');skyCanvas.width=skyCanvas.height=256;const skyCtx=skyCanvas.getContext('2d'),skyGradient=skyCtx.createLinearGradient(0,0,90,256);skyGradient.addColorStop(0,'#d9eaf1');skyGradient.addColorStop(.55,'#edf4f1');skyGradient.addColorStop(1,'#f3f1df');skyCtx.fillStyle=skyGradient;skyCtx.fillRect(0,0,256,256);const skyTexture=new THREE.CanvasTexture(skyCanvas);skyTexture.colorSpace=THREE.SRGBColorSpace;scene.background=skyTexture;
scene.add(new THREE.HemisphereLight('#f7fcff','#afc7b5',2.2));
const sun=new THREE.DirectionalLight('#fff0d3',2.8);sun.position.set(-12,25,12);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-21,right:21,top:23,bottom:-23,near:1,far:65});sun.shadow.bias=-.0003;sun.shadow.normalBias=.025;sun.shadow.radius=3;scene.add(sun);
let state=newMatch('demo'), mode='solo', started=false, paused=false, ready=false, lastSerial=-1, models=[], ballModel, ring, trail=[], peer=null, conn=null, role=null, localSeat=0, playerCount=2, remoteInput={}, lastInput={}, netTick=0, lastNet=0, onlineReady=false, soundOn=false, audioContext, toastTimer, roomTimer, lastStamp=performance.now(), accumulator=0, drawDirty=true;
const humanSlots=()=>[0,2,...(playerCount>=3?[1]:[]),...(playerCount>=4?[3]:[])];
const playerNumber=slot=>({0:1,2:2,1:3,3:4})[slot];
const controls=new InputState();
const labelEls=Array.from({length:4},(_,i)=>{const el=document.createElement('div');el.className='player-label '+(i<2?'mint':'coral');$('playerLabels').append(el);return el;});
const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=64;
const shadowCtx=shadowCanvas.getContext('2d'),gradient=shadowCtx.createRadialGradient(32,32,2,32,32,32);
gradient.addColorStop(0,'rgba(22,55,63,0.32)');gradient.addColorStop(.5,'rgba(22,55,63,0.16)');gradient.addColorStop(1,'rgba(22,55,63,0)');shadowCtx.fillStyle=gradient;shadowCtx.fillRect(0,0,64,64);
const shadowTexture=new THREE.CanvasTexture(shadowCanvas);
function contactShadow(radius){const m=new THREE.Mesh(new THREE.PlaneGeometry(radius*2,radius*2),new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.y=.06;m.userData.softShadow=radius;scene.add(m);return m;}
const playerShadows=Array.from({length:4},()=>contactShadow(.98));
const ballShadow=contactShadow(.65);
const target=new THREE.Mesh(new THREE.RingGeometry(.42,.49,40),new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.9,side:THREE.DoubleSide,depthWrite:false}));target.rotation.x=-Math.PI/2;scene.add(target);
// The white ring shows the eventual landing. This larger team-coloured ring
// shows where a human can actually meet the descending ball at hand height.
const receiveRing=new THREE.Mesh(new THREE.RingGeometry(.81,.92,40),new THREE.MeshBasicMaterial({color:'#16a58c',transparent:true,opacity:.85,side:THREE.DoubleSide,depthWrite:false}));receiveRing.rotation.x=-Math.PI/2;scene.add(receiveRing);
const timingRing=new THREE.Mesh(new THREE.RingGeometry(.97,1.02,40),receiveRing.material.clone());timingRing.rotation.x=-Math.PI/2;scene.add(timingRing);
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const hitStyles={clean:{label:'CLEAN SPIKE!',colour:'#ffd966',sound:880},combo:{label:'SET + SPIKE!',colour:'#edffb5',sound:740},save:{label:'GREAT SAVE!',colour:'#d8eee6',sound:300},set:{label:'PARTNER SET',colour:'#d8eee6',sound:520},roll:{label:'SOFT TOUCH',colour:'#fff3cc',sound:560},spike:{label:'POWER SPIKE',colour:'#fff3cc',sound:620}};
const cloudMat=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:1});
const clouds=[];for(let i=0;i<22;i++){let g=new THREE.Group();let a=i*2.399;let r=21+(i%4)*6;g.position.set(Math.cos(a)*r,-2-(i%5)*1.8,Math.sin(a)*r);let base=1.4+(i%3)*.8;for(let j=0;j<5;j++){let m=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),cloudMat);m.position.set((j-2)*base*.63,Math.sin(j*2)*.4,Math.cos(j*2)*base*.3);m.scale.set(base,base*.55,base*.8);g.add(m);}g.userData.skipCPU=true;g.userData.cloud=true;scene.add(g);clouds.push(g);}
const trails=new THREE.Group();scene.add(trails);for(let i=0;i<9;i++){let m=new THREE.Mesh(new THREE.SphereGeometry(.16,8,6),new THREE.MeshBasicMaterial({color:'#f3d46c',transparent:true,opacity:0,depthWrite:false}));trails.add(m);}
const effects=new CourtEffects(scene);
const sparks=[];function burst(team){for(let i=0;i<24;i++){const m=new THREE.Mesh(new THREE.BoxGeometry(.12,.12,.12),new THREE.MeshBasicMaterial({color:i%3===0?'#ffdd73':team===0?'#23c7a6':'#ff8c78',transparent:true}));m.position.set(state.ball.x,.4,state.ball.z);scene.add(m);sparks.push({m,v:new THREE.Vector3((Math.random()-.5)*7,Math.random()*5+2,(Math.random()-.5)*7),life:1.6});}}
function toast(t){$('toast').textContent=t;$('toast').style.opacity='1';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.opacity='0',3500);}
function tone(freq=440,dur=.12,delay=0){if(!soundOn)return;try{audioContext??=new (window.AudioContext||window.webkitAudioContext)();audioContext.resume();const o=audioContext.createOscillator(),g=audioContext.createGain(),at=audioContext.currentTime+delay;o.connect(g);g.connect(audioContext.destination);o.frequency.value=freq;o.type='sine';g.gain.setValueAtTime(.08,at);g.gain.exponentialRampToValueAtTime(.001,at+dur);o.start(at);o.stop(at+dur);}catch{}}
function resize(){drawDirty=true;renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();updateCamera(true);}
function updateCamera(immediate=false,dt=1/60){const mobile=innerWidth<650;let cp,look;if(!started){cp=mobile?new THREE.Vector3(19,26,36):new THREE.Vector3(23,25,36);look=mobile?new THREE.Vector3(0,9.3,0):new THREE.Vector3(-9,1,0);camera.fov=mobile?46:39;}else{cp=mobile?new THREE.Vector3(0,28,34):new THREE.Vector3(1.5,24,29);look=mobile?new THREE.Vector3(0,0,0):new THREE.Vector3(0,0,0);camera.fov=mobile?56:42;}camera.position.lerp(cp,immediate?1:cameraBlend(dt));const moving=camera.position.distanceToSquared(cp)>.0001;if(!moving)camera.position.copy(cp);camera.lookAt(look);camera.updateProjectionMatrix();camera.updateMatrixWorld();return moving;}
new GLTFLoader().load(renderer instanceof SoftwareRenderer?'./assets/sky-volley-lite.glb':'./assets/sky-volley.glb',gltf=>{
 const source=gltf.scene;const court=source.getObjectByName('COURT');scene.add(court);effects.setNet(source.getObjectByName('NET'));
 for(let i=0;i<4;i++){
   const m=source.getObjectByName(['PLAYER_MINT','PLAYER_MINT_ALT','PLAYER_CORAL','PLAYER_CORAL_ALT'][i]).clone(true);m.scale.setScalar(i%2?.96:1);scene.add(m);models.push(m);
   const ring=new THREE.Mesh(new THREE.RingGeometry(.62,.7,40),new THREE.MeshBasicMaterial({color:i<2?'#00b79a':'#f17e68',side:THREE.DoubleSide,transparent:true,opacity:i%2?.35:.9}));ring.rotation.x=-Math.PI/2;ring.position.y=.04;scene.add(ring);m.userData.marker=ring;preparePlayer(m,i);
 }
 ballModel=source.getObjectByName('BALL');scene.add(ballModel);
 scene.traverse(o=>{if(o.isMesh&&o.material?.isMeshStandardMaterial){o.castShadow=true;o.receiveShadow=true;}});
 ready=true;$('loading').hidden=true;$('play').disabled=false;resize();
 const invite=new URLSearchParams(location.search).get('room');if(invite&&/^[A-Z0-9]{6}$/i.test(invite)){$('roomInput').value=invite.toUpperCase();selectMode('online');$('onlineDialog').showModal();}
},undefined,e=>{$('loading').innerHTML='<b>The court could not load.</b><small>Refresh to retry. Please keep the assets folder with the game.</small>';console.error(e);});
function renderControls(m){$('controls').innerHTML=m==='local'?'<span>MAC &amp; WINDOWS</span><span><kbd>W A S D</kbd> P1 MOVE</span><span><kbd>SPACE</kbd> P1 JUMP</span><span><kbd>↑ ← ↓ →</kbd> P2 MOVE</span><span><kbd>ENTER</kbd> P2 JUMP</span>':'<span>MAC &amp; WINDOWS</span><span><kbd>W A S D</kbd> OR <kbd>↑ ← ↓ →</kbd> MOVE</span><span><kbd>SPACE</kbd> JUMP / SPIKE</span><span class="assist">MOVE UNDER THE BALL TO HIT IT</span>';}
$('touchLob').textContent='SET';$('touchLob').setAttribute('aria-label','Set to partner, or lob on the third touch');
const guide=document.querySelectorAll('.control-guide p');
guide[0].innerHTML='<b>Mint / online:</b> WASD move & aim · Space jump · Q set · E dive.<br><b>Local Coral:</b> Arrows move & aim · Enter jump · / set · Right Shift dive.';
guide[1].textContent='Move into the coloured receive ring; it lights gold when you are in position. Bumps are automatic. Jump to attack: steer left or right to aim, toward the net for a short soft shot, or away for a deep spike. Meet a high ball squarely near the top of your jump for a faster clean spike. Set on touch one or two to let your partner finish; on touch three, Set sends a high ball over the net. Dive follows your movement, or goes toward the net from rest. Release Jump or Dive before pressing again. First to seven wins; at 6–6, the next point wins.';
renderControls(mode);
function selectMode(m){mode=m;renderControls(m);document.querySelectorAll('[data-mode]').forEach(b=>{b.classList.toggle('selected',b.dataset.mode===m);b.setAttribute('aria-pressed',String(b.dataset.mode===m));});$('modeDescription').textContent={solo:'You + an AI teammate against two AI opponents.',local:'Challenge a friend on one keyboard. One AI teammate each.',online:'Challenge a friend on separate devices. Invite them with a room code.'}[m];$('play').firstElementChild.textContent=m==='online'?'INVITE A FRIEND':m==='local'?'PLAY WITH A FRIEND':'PLAY WITH AI';}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>selectMode(b.dataset.mode));
function start(m,guest=false){resetControls(true);remoteInput={};lastInput={};mode=m;started=true;paused=false;accumulator=0;state=newMatch(m);if(m==='online')state.humanSlots=humanSlots();lastSerial=-1;effects.reset();trail=[];document.body.classList.add('playing');$('hud').hidden=false;$('touch').hidden=!((matchMedia('(pointer:coarse)').matches||innerWidth<650)&&m!=='local');$('matchMode').textContent=m==='online'?'ONLINE 2 v 2':m==='local'?'LOCAL 2 v 2':'VS AI';renderControls(m);for(const d of document.querySelectorAll('dialog'))d.close();$('game').focus({preventScroll:true});if(m==='local'&&matchMedia('(pointer:coarse)').matches)toast('Local 2-player mode needs a keyboard. Use Online on separate phones.');if(m==='online')toast('You are '+(localSeat<2?'MINT':'CORAL')+' · player '+playerNumber(localSeat));tone(620);}
$('play').onclick=()=>mode==='online'?$('onlineDialog').showModal():start(mode);
function openPause(over=false,remote=false){drawDirty=true;resetControls();remoteInput={};paused=true;$('pauseTitle').textContent=over?state.event:'Time out.';const h=state.highlights,team=localSeat<2?0:1,highlights=h?` Longest rally: ${h.bestRally} hits. ${mode==='local'?'Both teams':'Your team'}: ${mode==='local'?h.clean[0]+h.clean[1]:h.clean[team]} clean spikes · ${mode==='local'?h.combos[0]+h.combos[1]:h.combos[team]} team plays.`:'';$('pauseText').textContent=over?`Mint ${state.score[0]} — ${state.score[1]} Coral.${highlights} One more round?`:'The court will be here when you’re ready.';$('resume').hidden=over;$('restart').hidden=role==='guest';$('restart').textContent=over?'PLAY AGAIN ↗':'New match';$('pauseDialog').showModal();if(!remote&&role==='host')send({type:'pause',value:true});if(!remote&&role==='guest'&&!over)send({type:'pauseRequest'});}
$('pause').onclick=()=>openPause();$('resume').onclick=()=>{if(state.phase==='over'||mode==='online'&&!onlineReady)return;resetControls();remoteInput={};if(role==='guest'){$('pauseText').textContent='Resuming with your friend…';send({type:'resume'});return;}paused=false;$('pauseDialog').close();send({type:'resume'});};$('restart').onclick=()=>{start(mode);if(role==='host')send({type:'start'});};
function cleanupNet(){clearTimeout(roomTimer);$('host').disabled=$('join').disabled=false;$('roomBox').hidden=true;const oldConn=conn,oldPeer=peer;conn=null;peer=null;oldConn?.close();oldPeer?.destroy();role=null;localSeat=0;onlineReady=false;remoteInput={};lastInput={};$('networkLabel').textContent='SKY VOLLEY';}
function leave(){resetControls();cleanupNet();started=false;paused=false;state=newMatch('demo');effects.reset();trail=[];document.body.classList.remove('playing');$('hud').hidden=true;$('touch').hidden=true;$('pauseDialog').close();$('roomBox').hidden=true;}
$('leave').onclick=leave;
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{$(b.dataset.close).close();if(!onlineReady)cleanupNet();});
$('onlineDialog').addEventListener('cancel',()=>{if(!onlineReady)cleanupNet();});$('pauseDialog').addEventListener('cancel',e=>{e.preventDefault();if(!$('resume').hidden)$('resume').click();});
$('sound').onclick=()=>{soundOn=!soundOn;$('sound').textContent=soundOn?'♪':'♫';$('sound').setAttribute('aria-label',soundOn?'Turn sound off':'Turn sound on');toast(soundOn?'Sound on':'Sound off');tone();};
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('Use your browser’s fullscreen option.');}};
function activeControls(){return started&&!paused&&!document.querySelector('dialog[open]');}
let joyPointer=null;const actionPointers=new Map(),joy=$('joystick');
function resetControls(newMatch=false){controls.reset(newMatch);joyPointer=null;actionPointers.clear();$('stick').style.transform='';document.querySelectorAll('.touch-actions button').forEach(b=>b.classList.remove('held'));if(role==='guest')send({type:'input',value:controls.sample()});}
bindKeyboard(window,document,controls,{active:activeControls,pause:()=>openPause(),reset:()=>resetControls()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&started&&!paused)openPause();});
function joyMove(e){const r=joy.getBoundingClientRect();controls.move((e.clientX-r.left-r.width/2)/36,(e.clientY-r.top-r.height/2)/36);$('stick').style.transform=`translate(${controls.touch.x*29}px,${controls.touch.z*29}px)`;}
joy.onpointerdown=e=>{if(!activeControls()||joyPointer!==null)return;e.preventDefault();joyPointer=e.pointerId;joy.setPointerCapture(e.pointerId);joyMove(e);};
joy.onpointermove=e=>{if(e.pointerId===joyPointer)joyMove(e);};
joy.onpointerup=joy.onpointercancel=joy.onlostpointercapture=e=>{if(e.pointerId!==joyPointer)return;joyPointer=null;controls.move(0,0);$('stick').style.transform='';};
for(const [id,key] of [['touchJump','jump'],['touchLob','lob'],['touchDive','dive']]){
 const button=$(id);
 button.onpointerdown=e=>{if(!activeControls()||actionPointers.has(key))return;e.preventDefault();actionPointers.set(key,e.pointerId);button.setPointerCapture(e.pointerId);controls.action(key,true);button.classList.add('held');tone(400,.04);};
 button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>{if(actionPointers.get(key)!==e.pointerId)return;actionPointers.delete(key);controls.action(key,false);button.classList.remove('held');};
}
function input(p2=false){return controls.sample(p2,mode!=='local');}
function validSeq(v){return Number.isSafeInteger(v)&&v>=0&&v<1e9?v:0;}
function send(data){if(conn?.open)try{conn.send(data);}catch{}}
function netStatus(t){$('netStatus').textContent=t;}
let peerLibrary;
function loadPeerLibrary() {
 if(window.peerjs?.Peer)return Promise.resolve();
 if(!peerLibrary){
  peerLibrary=new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   script.src=new URL('./vendor/peerjs.min.js',import.meta.url).href;
   script.onload=()=>{if(window.peerjs?.Peer)resolve();else reject(new Error('Multiplayer library did not initialise.'));};
   script.onerror=()=>{script.remove();reject(new Error('Multiplayer library could not load. Try again.'));};
   document.head.append(script);
  }).catch(error=>{peerLibrary=undefined;throw error;});
 }
 return peerLibrary;
}
function configurePeer(id){const p=new window.peerjs.Peer(id,{debug:0});p.on('error',e=>{netStatus(e.type==='peer-unavailable'?'Room not found. Check the code and ask your friend to keep their room open.':`Connection failed (${e.type}). Retry, or try a different network.`);clearTimeout(roomTimer);$('host').disabled=$('join').disabled=false;});p.on('disconnected',()=>{if(!onlineReady)netStatus('Signalling disconnected. Create or join a room again.');});return p;}
function attach(c,host){conn=c;localSeat=host?0:2;const connection=c;
 c.on('open',()=>{
  if(conn!==connection)return;
  $('host').disabled=$('join').disabled=false;
  clearTimeout(roomTimer);onlineReady=true;lastNet=performance.now();
  $('networkLabel').textContent='FRIEND CONNECTED';
  netStatus('Connected. Taking the court…');
  if(host){start('online');send({type:'start'});}
 });
 c.on('data',d=>{if(conn!==connection||!d||typeof d!=='object')return;lastNet=performance.now();
  if(host&&d.type==='input'){let v=d.value||{},seat=d.seat??2;if(!humanSlots().includes(seat)||seat===0)return;remoteInput[seat]={x:clamp(Number(v.x)||0,-1,1),z:clamp(Number(v.z)||0,-1,1),jump:!!v.jump,lob:!!v.lob,dive:!!v.dive,jumpSeq:validSeq(v.jumpSeq),lobSeq:validSeq(v.lobSeq),diveSeq:validSeq(v.diveSeq),epoch:validSeq(v.epoch)};lastInput[seat]=performance.now();}
  if(!host&&d.type==='start')start('online',true);
  if(!host&&d.type==='state'&&d.value?.players?.length===4&&d.value?.score?.length===2&&Number.isFinite(d.value.ball?.x)&&d.value.players.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z))){state=d.value;}
  if(host&&d.type==='pauseRequest'&&!paused&&state.phase!=='over')openPause();if(!host&&d.type==='pause'&&!paused)openPause(false,true);
  if(d.type==='resume'){resetControls();remoteInput={};paused=false;$('pauseDialog').close();if(host)send({type:'resume'});}
 });c.on('close',()=>{if(conn!==connection)return;onlineReady=false;netStatus('A player disconnected. Create or join another room.');if(started){resetControls();paused=true;$('pauseTitle').textContent='Connection ended.';$('pauseText').textContent='A player left the room. Return to the lobby to reconnect.';$('resume').hidden=true;$('restart').hidden=true;$('pauseDialog').showModal();}});c.on('error',()=>netStatus('Connection failed. Try again on a different network.'));
}
$('host').onclick=async()=>{cleanupNet();role='host';const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',a=crypto.getRandomValues(new Uint8Array(6));const code=Array.from(a,n=>chars[n%chars.length]).join('');$('host').disabled=true;netStatus('Creating your room…');$('join').disabled=true;try{await loadPeerLibrary();if(!$('onlineDialog').open){$('host').disabled=$('join').disabled=false;return;}peer=configurePeer('sky-volley-public-v1-'+code);peer.on('open',()=>{$('roomCode').textContent=code;$('roomBox').hidden=false;$('host').disabled=false;netStatus('Waiting for your friend. Keep this window open.');});peer.on('connection',c=>{if(conn){c.on('open',()=>c.close());return;}attach(c,true);});roomTimer=setTimeout(()=>{if(!peer?.open){netStatus('Room service is taking too long. Retry or use local 2-player mode.');$('host').disabled=$('join').disabled=false;}},16000);}catch(e){netStatus(e.message);$('host').disabled=$('join').disabled=false;}};
$('join').onclick=async()=>{const code=$('roomInput').value.trim().toUpperCase();if(!/^[A-Z0-9]{6}$/.test(code)){netStatus('Enter the six-character room code.');return;}cleanupNet();role='guest';$('join').disabled=true;netStatus('Connecting to your friend…');$('host').disabled=true;try{await loadPeerLibrary();if(!$('onlineDialog').open){$('host').disabled=$('join').disabled=false;return;}peer=configurePeer(undefined);peer.on('open',()=>{attach(peer.connect('sky-volley-public-v1-'+code,{reliable:true,serialization:'json'}),false);});roomTimer=setTimeout(()=>{if(!onlineReady){netStatus('Could not connect. Check the code, keep the host open, or try a different network.');$('host').disabled=$('join').disabled=false;}},18000);}catch(e){netStatus(e.message);$('host').disabled=$('join').disabled=false;}};
$('copy').onclick=async()=>{const url=new URL(location.href);url.searchParams.set('room',$('roomCode').textContent);try{await navigator.clipboard.writeText(url.href);toast('Invite link copied');}catch{toast('Share this room code: '+$('roomCode').textContent);}};
let endNotified=false;function animate(now){const rawDt=Math.max(0,(now-lastStamp)/1000),dt=Math.min(rawDt,.15);lastStamp=now;if(!ready)return;const cameraMoving=updateCamera(false,rawDt);
 if(!paused){if(role==='guest'&&onlineReady){netTick+=dt;if(netTick>.033){send({type:'input',value:input()});netTick=0;}}else{accumulator+=dt;while(accumulator>=1/120){step(state,1/120,started?(mode==='online'?{0:input(),1:remoteInput[1]||{},2:remoteInput[2]||{},3:remoteInput[3]||{}}:{0:input(),2:mode==='local'?input(true):{}}):{});accumulator-=1/120;}if(!started&&state.phase==='over'){state=newMatch('demo');effects.reset();trail=[];}}}
 if(role==='host'&&onlineReady){netTick+=dt;if(netTick>.05){send({type:'state',value:state});netTick=0;}for(const slot of humanSlots())if(slot!==0&&now-(lastInput[slot]||0)>1000)remoteInput[slot]={};}
 if(paused&&!drawDirty&&!cameraMoving)return;drawDirty=false;
 const localIndex=mode==='online'?localSeat:0,cues=mode==='local'?[receiveCue(state,0),receiveCue(state,2)]:[receiveCue(state,localIndex)],cue=cues[0]||cues[1],cueIndex=mode==='local'&&!cues[0]&&cues[1]?2:localIndex;
 for(let i=0;i<4;i++){let p=state.players[i],m=models[i];animatePlayer(m,p,state,paused?0:Math.min(dt,.05),i);m.userData.marker.position.set(p.x,.071,p.z);
 const shadow=playerShadows[i];shadow.position.set(m.position.x,.06,m.position.z);shadow.scale.setScalar(1+p.y*.16);shadow.material.opacity=1-p.y*.23;
 const controlled=mode==='online'?humanSlots().includes(i):i===0||(i===2&&mode==='local');m.userData.marker.material.opacity=controlled?.9:.22;
 const screen=new THREE.Vector3(m.position.x,m.position.y+3.38,m.position.z).project(camera),label=labelEls[i];label.hidden=!started;label.style.transform=`translate(-50%,-100%) translate(${(screen.x*.5+.5)*innerWidth}px,${(-screen.y*.5+.5)*innerHeight}px)`;
 const call=!controlled&&state.phase==='rally'&&state.t<p.callUntil?p.call:'';
 label.textContent=!controlled?(call||'AI'):mode==='local'?(i===0?'P1 · MINT':'P2 · CORAL'):(i===localSeat?'YOU':'PLAYER '+playerNumber(i));if(started&&cue?.ready&&i===cueIndex)label.textContent+=' · READY';label.classList.toggle('human',controlled);
 }
 const b=state.ball,bp=effects.update(state,ballModel,paused?0:dt,camera);ballShadow.position.set(bp.x,.061,bp.z);ballShadow.scale.setScalar(1+bp.y*.055);ballShadow.material.opacity=Math.max(.12,.85-bp.y*.065);const l=landing(b);target.position.set(l.x,.076,l.z);target.visible=state.phase==='rally';target.material.opacity=cue?.3:.65;
 receiveRing.visible=timingRing.visible=!!cue&&started;
 if(cue){const colour=cue.ready?'#ffd966':cue.urgent?'#ed7965':cueIndex===0?'#16a58c':'#ed7965';receiveRing.position.set(cue.x,.082,cue.z);timingRing.position.copy(receiveRing.position);receiveRing.material.color.set(colour);timingRing.material.color.set(colour);timingRing.scale.setScalar(reducedMotion.matches?1:1+Math.min(1.4,cue.t)*.65);timingRing.material.opacity=cue.ready?.8:.5;}
 if(!paused)trail.unshift(bp.clone());if(trail.length>27)trail.pop();trails.children.forEach((m,i)=>{if(trail[i*3])m.position.copy(trail[i*3]);const clean=state.contact?.clean,attack=state.shotKind==='spike';m.scale.setScalar((1-i/11)*(clean?1.65:attack?1.3:1));m.material.color.set(clean?'#16d9b2':attack?'#ffd966':state.shotKind==='set'?'#b1f6dc':'#fff3cc');m.material.opacity=state.phase==='rally'?(1-i/9)*(clean?.8:attack?.6:.3):0;});
 if(!paused)clouds.forEach((c,i)=>c.position.y+=Math.sin(now*.0002+i)*.0007);
 for(let i=paused?-1:sparks.length-1;i>=0;i--){const p=sparks[i];p.life-=dt;p.v.y-=8*dt;p.m.position.addScaledVector(p.v,dt);p.m.rotation.x+=dt*3;p.m.material.opacity=Math.max(0,p.life);if(p.life<0){scene.remove(p.m);p.m.geometry.dispose();p.m.material.dispose();sparks.splice(i,1);}}
 const mine=state.players[localIndex],receiver=state.players[cueIndex],prefix=mode==='local'?(cueIndex===0?'P1 · ':'P2 · '):'';
 $('diveStatus').textContent=cue?prefix+(cue.ready?(cue.partner?'SET COMING · JUMP!':'IN POSITION · JUMP / SET'):cue.urgent&&receiver.diveCooldown<=0?'DIVE FOR IT!':'MOVE TO THE COLOURED RING'):mine.diveCooldown>0?'DIVE · '+mine.diveCooldown.toFixed(1)+'s':'DIVE READY';
 $('touchDive').classList.toggle('cooldown',mine.diveCooldown>0);$('touchJump').style.boxShadow=cue?.ready?'0 0 0 4px #ffd966':'';$('diveStatus').style.background=cue?.ready?'#fff3cc':'';
 $('score0').textContent=state.score[0];$('score1').textContent=state.score[1];$('rally').textContent=state.rally;$('rallyPace').hidden=state.phase!=='rally'||(state.ball.gravity||13)<=13*MOVEMENT.ball**2+.1;$('matchPoint').textContent=state.score[0]===6&&state.score[1]===6?'DECIDING POINT':Math.max(...state.score)===6?'MATCH POINT':'EVERY POINT COUNTS';
 const hit=state.contact,age=hit?state.t-hit.t:99,style=state.phase==='rally'&&age<.9?hitStyles[hit?.feedback]:null;
 $('callout').textContent=style?.label||state.event;$('callout').style.background=style?.colour||'';
 $('callout').style.transform=style&&!reducedMotion.matches?`translateX(-50%) scale(${1+Math.max(0,1-age/.22)*.12})`:'';
 if(state.serial!==lastSerial){lastSerial=state.serial;if(state.phase==='point'||state.phase==='over'){burst(state.server);tone(660,.16);tone(880,.2,.09);}else{tone(hit?.kind==='net'?115:hit?.kind==='tape'?230:hitStyles[hit?.feedback]?.sound||420,.08);if(hit?.clean||hit?.feedback==='combo')tone(1100,.16,.055);}}
 if(started&&state.phase==='over'&&!endNotified){endNotified=true;openPause(true);}if(state.phase!=='over')endNotified=false;
 renderer.render(scene,camera);
}
const frameClock=createFrameClock(animate,{compatibility:renderer instanceof SoftwareRenderer});
addEventListener('resize',resize);resize();frameClock.start();
window.skyVolley={getState:()=>JSON.parse(JSON.stringify(state)),getFrameStats:()=>frameClock.stats(),getStatus:()=>({ready,started,paused,mode,role,localSeat,playerCount,onlineReady,models:models.length,renderer:renderer instanceof SoftwareRenderer?'compatibility':'webgl',transport:'webrtc',input:input(),input2:input(true)})};
