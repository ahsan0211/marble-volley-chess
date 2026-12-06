(function(){
document.getElementById('retryLoad').onclick=()=>location.reload();
if(!window.THREE){document.getElementById('loader').hidden=true; document.getElementById('nogl').hidden=false; document.getElementById('retryLoad').hidden=false; return;}
const E=Engine();
const $=id=>document.getElementById(id);
const V3=THREE.Vector3;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const VS='︎';
const GLYPH={K:'♚',Q:'♛',R:'♜',B:'♝',N:'♞',P:'♟'};
const PNAME={K:'king',Q:'queen',R:'rook',B:'bishop',N:'knight',P:'pawn'};
const BOTS=[{name:'Pip',lvl:'Easy'},{name:'Dame Rosalind',lvl:'Medium'},{name:'Grandmaster Gus',lvl:'Hard'}];
const CLOCKS={'none':null,'3+2':[180000,2000],'5+0':[300000,0],'10+0':[600000,0]};
const NEW_CLOCKS=['5+0','10+0'];
const newClock=clock=>NEW_CLOCKS.includes(clock)?clock:'10+0';
const COLOR={w:'White',b:'Black'};
const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CAMS=[{id:'player',label:'Player view'},{id:'low',label:'Low angle'},{id:'top',label:'Top down'},{id:'orbit',label:'Orbit'}];
const store={get(k){try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let settings=Object.assign({mode:'ai',level:1,side:'w',clock:'10+0',set:'classic',sound:true,cam:'player',battle:true,alive:true},store.get('kc3d-settings')||{});
if(!['ai','2p'].includes(settings.mode))settings.mode='ai';
settings.clock=newClock(settings.clock);
const saveSettings=()=>store.set('kc3d-settings',settings);

/* ================= Sound ================= */
const Snd={ctx:null,
  ensure(){if(!this.ctx){try{this.ctx=new (window.AudioContext||window.webkitAudioContext)()}catch(e){}} if(this.ctx&&this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});},
  knock(freq,vol,delay){const c=this.ctx; if(!c||!settings.sound)return; const t=c.currentTime+(delay||0);
    const len=Math.floor(c.sampleRate*.07), buf=c.createBuffer(1,len,c.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,5);
    const src=c.createBufferSource(); src.buffer=buf; const bp=c.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=freq*7; bp.Q.value=1.4;
    const g=c.createGain(); g.gain.value=vol; src.connect(bp).connect(g).connect(c.destination); src.start(t);
    const o=c.createOscillator(); o.type='sine'; o.frequency.setValueAtTime(freq*1.5,t); o.frequency.exponentialRampToValueAtTime(freq*.7,t+.09);
    const og=c.createGain(); og.gain.setValueAtTime(vol*.7,t); og.gain.exponentialRampToValueAtTime(.0008,t+.14); o.connect(og).connect(c.destination); o.start(t); o.stop(t+.15);},
  tone(f,start,dur,type,vol){const c=this.ctx; if(!c||!settings.sound)return; const t=c.currentTime+start; const o=c.createOscillator(), g=c.createGain();
    o.type=type||'triangle'; o.frequency.value=f; g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(vol||.18,t+.02); g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t+dur+.02);},
  whoosh(dur){const c=this.ctx; if(!c||!settings.sound)return; const t=c.currentTime, len=Math.floor(c.sampleRate*dur), buf=c.createBuffer(1,len,c.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.sin(Math.PI*i/len)*.5;
    const src=c.createBufferSource(); src.buffer=buf; const f=c.createBiquadFilter(); f.type='bandpass'; f.Q.value=.8;
    f.frequency.setValueAtTime(400,t); f.frequency.exponentialRampToValueAtTime(1600,t+dur*.6); const g=c.createGain(); g.gain.value=.12;
    src.connect(f).connect(g).connect(c.destination); src.start(t);},
  noise(dur,type,f0,f1,vol){const c=this.ctx; if(!c||!settings.sound)return; const t=c.currentTime, len=Math.floor(c.sampleRate*dur), buf=c.createBuffer(1,len,c.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.sin(Math.PI*i/len);
    const src=c.createBufferSource(); src.buffer=buf; const f=c.createBiquadFilter(); f.type=type; f.frequency.setValueAtTime(f0,t); f.frequency.exponentialRampToValueAtTime(f1,t+dur); const g=c.createGain(); g.gain.value=vol;
    src.connect(f).connect(g).connect(c.destination); src.start(t);},
  sweep(type,f0,f1,dur,vol,delay){const c=this.ctx; if(!c||!settings.sound)return; const t=c.currentTime+(delay||0), o=c.createOscillator(), g=c.createGain(); o.type=type;
    o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dur); g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(vol,t+.03); g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t+dur+.02);},
  neigh(vol){const c=this.ctx; if(!c||!settings.sound)return; const t=c.currentTime, v=vol||.09, o=c.createOscillator(); o.type='sawtooth';
    o.frequency.setValueAtTime(520,t); o.frequency.linearRampToValueAtTime(990,t+.18); o.frequency.linearRampToValueAtTime(780,t+.45); o.frequency.linearRampToValueAtTime(400,t+.8);
    const lfo=c.createOscillator(), lg=c.createGain(); lfo.frequency.value=13; lg.gain.value=75; lfo.connect(lg).connect(o.frequency);
    const f=c.createBiquadFilter(); f.type='bandpass'; f.frequency.value=1400; f.Q.value=1.6; const g=c.createGain();
    g.gain.setValueAtTime(.0001,t); g.gain.exponentialRampToValueAtTime(v,t+.05); g.gain.setValueAtTime(v,t+.55); g.gain.exponentialRampToValueAtTime(.0001,t+.85);
    o.connect(f).connect(g).connect(c.destination); o.start(t); lfo.start(t); o.stop(t+.9); lfo.stop(t+.9);},
  clop(n){for(let i=0;i<(n||3);i++)this.knock(330+Math.random()*70,.24,i*.085);},
  shing(){this.tone(2637,0,.55,'sine',.07); this.tone(3951,.01,.4,'sine',.05); this.noise(.18,'highpass',3000,6000,.25);},
  rumble(dur){this.noise(dur,'lowpass',160,90,.9);},
  boom(){this.knock(55,.95); this.sweep('sine',80,32,.6,.5);},
  zap(){this.sweep('square',2200,140,.24,.06); this.sweep('sine',1400,90,.3,.12); [784,988,1319].forEach((f,i)=>this.tone(f,.02+i*.03,.5,'triangle',.06));},
  charge(dur){this.sweep('sine',220,1100,dur,.07); this.sweep('triangle',330,1650,dur,.04);},
  stomp(){this.boom(); this.knock(90,.6,.02);},
  zapCheck(){this.sweep('sawtooth',1600,200,.3,.05); this.noise(.3,'bandpass',2000,600,.3);},
  pick(){this.knock(420,.12)}, land(){this.knock(165,.55)}, capture(){this.knock(120,.7); this.knock(230,.35,.07)},
  bounce(v){this.knock(200+Math.random()*80,Math.min(.35,.06*v))}, check(){this.tone(740,0,.25); this.tone(1110,.09,.35)},
  promo(){[523,659,784,1047,1319].forEach((f,i)=>this.tone(f,i*.08,.35,'triangle',.13))},
  win(){[523,659,784,1047,1319].forEach((f,i)=>this.tone(f,i*.11,.5,'triangle',.16))},
  lose(){[392,349,311,262].forEach((f,i)=>this.tone(f,i*.16,.45,'sine',.15))},
  draw(){this.tone(523,0,.4,'sine',.13); this.tone(523,.2,.5,'sine',.13)}, nope(){this.knock(90,.25)},
  lamp(){this.tone(1568,0,.9,'sine',.05); this.tone(2093,.02,.7,'sine',.03)}
};

/* ================= Coach ================= */
const QUIPS={
  start:['Pieces polished, lamp lit. White to play.','Fresh board, fresh chances. Good luck!','The clocks are set and the kettle is on.'],
  reset:['Everyone back to their squares, please.','Reset! The pieces know the drill.'],
  check:['Check! The king feels a draught.','Check. Somebody\'s royal nerves are jangling.','Check! Mind the crown.'],
  castle:['Castled. The king slips into the tower for a cuppa.','Castling! A quick change of address.','King and rook swap places. Very cosy.'],
  ep:['En passant! Somebody read the fine print.','En passant. The sneakiest pawn move in the book.'],
  promo:['A pawn becomes a {piece}! Proper rags to riches.','All the way across the board. Long live the new {piece}!'],
  capQ:['The queen is off the board! Gasps from the gallery.','Queen down! That one will sting.'],
  capR:['A rook topples. The castle walls are crumbling.','Rook captured. That is a big chunk of wood.'],
  capMinor:['A {piece} goes flying!','Off goes a {piece}. Into the box with you.','That {piece} never saw it coming.'],
  capP:['Pawn grab. Every bit counts.','A pawn goes tumbling.','Nibble nibble. One pawn fewer.'],
  think:['{bot} is counting squares…','{bot} strokes an imaginary beard…','{bot} is plotting something…'],
  quiet:['Solid move.','The plot thickens.','Building up nicely.','Hmm, bold.','Steady hands.','Interesting choice.'],
  undo:['Take-back granted. Pieces, back you come.','Rewound. Let\'s pretend that never happened.'],
  hint:['Psst: have a look at {san}.','If I were you, I\'d consider {san}.','The glowing ghost is my suggestion: {san}.'],
  win:['Checkmate! Take a bow.','Checkmate! The gallery is on its feet.'],
  lose:['Checkmate. {bot} does a little victory dance.','Checkmate. Shake hands and go again?'],
  mate2p:['Checkmate! {w} wins the game.'],
  draw:['A draw. Honours even.','Nobody wins, nobody cries. It\'s a draw.'],
  flag:['The flag has fallen! Out of time.'],
  illegal:['That square is out of reach for this piece.','Not quite. Try one of the glowing markers.'],
  pinned:['That piece can\'t move without exposing the king.'],
  notyours:['Hands off! That one isn\'t yours.','Nice try. You play the other colour.'],
  lamp:['Careful with the lamp!','Whee! Watch those shadows dance.','Please stop swatting the lamp.'],
  battle:{on:'Battle cam on. Every capture gets the close-up.',off:'Battle cam off. Watching from the stands.'},
  set:{classic:'Back to walnut and boxwood. Classic.',marble:'Marble and onyx. Very grand.',neon:'Neon night. The pieces are glowing.'},
  wait:['Hold on, the pieces are still moving.','One moment. Let the dust settle first.'],
  sleep:['The pieces are dozing off… make a move!','Shh. The pawns are napping.','Zzz. Even the knights are snoring.'],
  wake:['Everyone up! Back to battle stations.','Wakey wakey! The board is alive again.'],
  alive:{on:'The pieces are awake and watching you.',off:'Classic mode. The pieces are just wood again.'},
  threat:['The {a} is eyeing the {v}…','Look out! That {a} has the {v} in its sights.','The {v} is shaking. That {a} means business.'],
  badtype:['I couldn\'t find "{t}" among the legal moves. Try e4, Nf3 or O-O.']
};
let lastQuip='';
function say(kind,vars){let list=QUIPS[kind]; if(!list)return; if(!Array.isArray(list))list=[list[vars.k]];
  let t=list[Math.floor(Math.random()*list.length)];
  if(list.length>1&&t===lastQuip)t=list[(list.indexOf(t)+1)%list.length]; lastQuip=t;
  t=t.replace(/\{(\w+)\}/g,(_,k)=>vars&&vars[k]!=null?vars[k]:'');
  const p=$('quip'); p.textContent=t; p.classList.remove('swap'); void p.offsetWidth; p.classList.add('swap');
  const f=$('coachFace'); f.classList.remove('talk'); void f.offsetWidth; f.classList.add('talk');}

/* ================= AI worker ================= */
let worker=null, reqId=0; const pending=new Map();
try{
  const src=Engine.toString()+'\nconst E=Engine();onmessage=e=>{const d=e.data;postMessage({id:d.id,m:E.best(d.s,d.level)})};';
  worker=new Worker(URL.createObjectURL(new Blob([src],{type:'text/javascript'})));
  worker.onmessage=e=>{const p=pending.get(e.data.id); if(p){pending.delete(e.data.id); p.res(e.data.m);}};
  worker.onerror=()=>{worker=null; for(const [id,p] of pending){pending.delete(id); p.res(E.best(p.s,p.level));}};
}catch(e){worker=null;}
function ask(s,level){return new Promise(res=>{
  if(!worker){setTimeout(()=>res(E.best(s,level)),40); return;}
  const id=++reqId; pending.set(id,{res,s,level}); worker.postMessage({id,s,level});});}

/* ================= 3D world ================= */
let renderer;
try{ renderer=new THREE.WebGLRenderer({canvas:$('gl'),antialias:true,powerPreference:'high-performance'}); }
catch(e){ $('loader').hidden=true; $('nogl').hidden=false; $('retryLoad').hidden=false; return; }
const small=Math.min(innerWidth,innerHeight)<700;
renderer.setPixelRatio(Math.min(devicePixelRatio||1,small?1.75:2));
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputEncoding=THREE.sRGBEncoding; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.08;
const maxAniso=renderer.capabilities.getMaxAnisotropy();
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(38,innerWidth/innerHeight,.1,200);

/* ---- procedural textures ---- */
function cnv(w,h){const c=document.createElement('canvas'); c.width=w; c.height=h; return [c,c.getContext('2d')];}
function tex(c,rep){const t=new THREE.CanvasTexture(c); t.encoding=THREE.sRGBEncoding; t.anisotropy=maxAniso; if(rep){t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rep,rep);} return t;}
function rng(seed){let s=seed%2147483647; if(s<=0)s+=2147483646; return ()=>(s=s*16807%2147483647)/2147483647;}
function grain(ctx,x,y,w,h,base,dark,light,horiz,R){
  ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip(); ctx.fillStyle=base; ctx.fillRect(x,y,w,h);
  const span=horiz?h:w, len=horiz?w:h, n=Math.floor(span/2.4);
  for(let k=0;k<n;k++){const off=k*span/n+R()*2, amp=1+R()*3.5, fq=.008+R()*.03, ph=R()*6;
    ctx.strokeStyle=R()<.55?dark:light; ctx.globalAlpha=.06+R()*.2; ctx.lineWidth=.6+R()*1.8; ctx.beginPath();
    for(let s=0;s<=len;s+=6){const wv=Math.sin(s*fq+ph)*amp+Math.sin(s*fq*3.3+ph)*amp*.3;
      const px=horiz?x+s:x+off+wv, py=horiz?y+off+wv:y+s; s?ctx.lineTo(px,py):ctx.moveTo(px,py);}
    ctx.stroke();}
  ctx.globalAlpha=1; const sh=ctx.createLinearGradient(x,y,x+w,y+h); sh.addColorStop(0,'rgba(255,255,255,.06)'); sh.addColorStop(1,'rgba(0,0,0,.08)'); ctx.fillStyle=sh; ctx.fillRect(x,y,w,h);
  ctx.restore();}
function marble(ctx,x,y,w,h,base,vein,R,count){
  ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip(); ctx.fillStyle=base; ctx.fillRect(x,y,w,h);
  for(let k=0;k<14;k++){const g=ctx.createRadialGradient(x+R()*w,y+R()*h,0,x+R()*w,y+R()*h,w*(.3+R()*.5)); g.addColorStop(0,vein+'22'); g.addColorStop(1,vein+'00'); ctx.fillStyle=g; ctx.fillRect(x,y,w,h);}
  for(let k=0;k<count;k++){let px=x+R()*w, py=y+R()*h, a=R()*Math.PI*2; ctx.strokeStyle=vein; ctx.globalAlpha=.18+R()*.45; ctx.lineWidth=.5+R()*2.2; ctx.beginPath(); ctx.moveTo(px,py);
    for(let s=0;s<40;s++){a+=(R()-.5)*.7; px+=Math.cos(a)*w*.05; py+=Math.sin(a)*h*.05; ctx.lineTo(px,py);} ctx.stroke();}
  ctx.restore(); ctx.globalAlpha=1;}

const SETS={
  classic:{accent:'#dcaa48',bg:'#0b120f',fog:[22,58],spot:['#ffd6a0',1.9],hemi:['#ffe9c9','#1a2a24',.38],rim:['#8fb0ff',.28],neon:false,motes:'#ffcf8a',dust:'#a08a6a',lampOut:'#1f3b2e',lampIn:'#f6e3b8',
    sq:(ctx,f,r,x,y,s,light,R)=>light?grain(ctx,x,y,s,s,'#e6cb98','#a8783f','#fff1cf',(f+r)%4===0,R):grain(ctx,x,y,s,s,'#8a5430','#3f220d','#b98050',(f+r)%4===1,R),
    frame:(ctx,S,R)=>grain(ctx,0,0,S,S,'#55301a','#24110a','#7a4a2a',true,R), inlay:'#c99a42', label:'rgba(244,228,196,.78)', side:'#4a2a17',
    table:(ctx,S,R)=>{ctx.fillStyle='#1b4638'; ctx.fillRect(0,0,S,S); for(let i=0;i<9000;i++){ctx.fillStyle=R()<.5?'rgba(0,0,0,.13)':'rgba(255,255,255,.05)'; ctx.fillRect(R()*S,R()*S,1.5,1.5);}}},
  marble:{accent:'#d8b871',bg:'#0e1014',fog:[24,60],spot:['#f4f6ff',1.75],hemi:['#e8eeff','#16181d',.45],rim:['#ffd9a0',.32],neon:false,motes:'#ffffff',dust:'#9aa0a8',lampOut:'#15171a',lampIn:'#fff8ea',
    sq:(ctx,f,r,x,y,s,light,R)=>light?marble(ctx,x,y,s,s,'#ece7de','#8c867c',R,5):marble(ctx,x,y,s,s,'#24433a','#9fc4b0',R,5),
    frame:(ctx,S,R)=>marble(ctx,0,0,S,S,'#16191c','#5e6670',R,60), inlay:'#d8b871', label:'rgba(216,184,113,.85)', side:'#1a1d21',
    table:(ctx,S,R)=>{ctx.fillStyle='#24282e'; ctx.fillRect(0,0,S,S); for(let i=0;i<7000;i++){ctx.fillStyle=R()<.5?'rgba(0,0,0,.18)':'rgba(255,255,255,.04)'; ctx.fillRect(R()*S,R()*S,2,2);}}},
  neon:{accent:'#5ef2ff',bg:'#07040f',fog:[20,52],spot:['#c9a2ff',.95],hemi:['#6a3cff','#05030a',.3],rim:['#00e5ff',.85],neon:true,motes:'#6ff3ff',dust:'#5ef2ff',lampOut:'#120a26',lampIn:'#ff4fd8',
    sq:(ctx,f,r,x,y,s,light)=>{ctx.fillStyle=light?'#22164a':'#0d0820'; ctx.fillRect(x,y,s,s); ctx.strokeStyle=light?'rgba(94,242,255,.55)':'rgba(255,79,216,.45)'; ctx.lineWidth=2; ctx.strokeRect(x+5,y+5,s-10,s-10);},
    frame:(ctx,S)=>{ctx.fillStyle='#0a0618'; ctx.fillRect(0,0,S,S);}, inlay:'#ff4fd8', label:'rgba(94,242,255,.95)', side:'#0d0820',
    table:(ctx,S)=>{ctx.fillStyle='#06040d'; ctx.fillRect(0,0,S,S); ctx.strokeStyle='rgba(124,77,255,.55)'; ctx.lineWidth=2; for(let i=0;i<=S;i+=S/4){ctx.beginPath(); ctx.moveTo(i,0); ctx.lineTo(i,S); ctx.moveTo(0,i); ctx.lineTo(S,i); ctx.stroke();}}}
};

/* ---- static scene: table, board, lamp, lights ---- */
const hemi=new THREE.HemisphereLight('#fff','#000',.4); scene.add(hemi);
const rim=new THREE.DirectionalLight('#fff',.3); rim.position.set(-6,7,-9); scene.add(rim);
const neonA=new THREE.PointLight('#00e5ff',0,20), neonB=new THREE.PointLight('#ff4fd8',0,20); neonA.position.set(-7,3,2); neonB.position.set(7,3,-2); scene.add(neonA,neonB);

const table=new THREE.Mesh(new THREE.CylinderGeometry(24,24,.5,64),new THREE.MeshStandardMaterial({roughness:.95}));
table.position.y=-.42-.25; table.receiveShadow=true; scene.add(table);
const frameBox=new THREE.Mesh(new THREE.BoxGeometry(9.3,.42,9.3),new THREE.MeshStandardMaterial({roughness:.5}));
frameBox.position.y=-.21; frameBox.castShadow=true; frameBox.receiveShadow=true; scene.add(frameBox);
const frameTop=new THREE.Mesh(new THREE.PlaneGeometry(9.3,9.3).rotateX(-Math.PI/2),new THREE.MeshPhysicalMaterial({roughness:.35,clearcoat:.6,clearcoatRoughness:.3}));
frameTop.position.y=.001; frameTop.receiveShadow=true; scene.add(frameTop);
const boardTop=new THREE.Mesh(new THREE.PlaneGeometry(8,8).rotateX(-Math.PI/2),new THREE.MeshPhysicalMaterial({roughness:.3,clearcoat:.8,clearcoatRoughness:.15}));
boardTop.position.y=.003; boardTop.receiveShadow=true; scene.add(boardTop);

const lamp=new THREE.Group(); lamp.position.set(0,24,.6); scene.add(lamp);
const cord=new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,10.5,8),new THREE.MeshStandardMaterial({color:'#111',roughness:.6})); cord.position.y=-5.25; lamp.add(cord);
const shadeMat=new THREE.MeshStandardMaterial({roughness:.4,metalness:.5,side:THREE.DoubleSide});
const shade=new THREE.Mesh(new THREE.CylinderGeometry(.45,1.7,1.3,40,1,true),shadeMat); shade.position.y=-11.1; lamp.add(shade);
const shadeIn=new THREE.Mesh(new THREE.CylinderGeometry(.44,1.68,1.28,40,1,true),new THREE.MeshBasicMaterial({side:THREE.BackSide})); shadeIn.position.y=-11.1; lamp.add(shadeIn);
const shadeCap=new THREE.Mesh(new THREE.CylinderGeometry(.2,.46,.3,24),shadeMat); shadeCap.position.y=-10.33; lamp.add(shadeCap);
const bulb=new THREE.Mesh(new THREE.SphereGeometry(.32,24,16),new THREE.MeshBasicMaterial({color:'#fff6e0'})); bulb.position.y=-11.45; lamp.add(bulb);
const spot=new THREE.SpotLight('#fff',1.8,0,.62,.55,1); spot.position.y=-11.5; lamp.add(spot);
spot.target.position.set(0,0,0); scene.add(spot.target);
spot.castShadow=true; spot.shadow.mapSize.set(small?1024:2048,small?1024:2048); spot.shadow.bias=-.0004; spot.shadow.normalBias=.03; spot.shadow.camera.near=4; spot.shadow.camera.far=30;
const lampState={ax:0,az:0,vx:0,vz:0};

/* ---- environment for reflections ---- */
function buildEnv(set){const env=new THREE.Scene(); env.background=new THREE.Color(set.neon?'#05020c':'#0a0806');
  const panel=(w,h,col,k,x,y,z)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(col).multiplyScalar(k),side:THREE.DoubleSide})); m.position.set(x,y,z); m.lookAt(0,0,0); env.add(m);};
  panel(6,6,set.spot[0],3,0,10,0); panel(10,3,set.neon?'#00e5ff':'#ffffff',set.neon?2:.6,-9,3,4); panel(10,3,set.neon?'#ff4fd8':'#ffe2b0',set.neon?2:.5,9,2,-4);
  const pm=new THREE.PMREMGenerator(renderer); const t=pm.fromScene(env,.04).texture; pm.dispose(); return t;}

/* ---- piece geometry ---- */
const P2=(a)=>a.map(p=>new THREE.Vector2(p[0],p[1]));
function arc(cy,r,a0,a1,n){const o=[]; for(let i=0;i<=n;i++){const a=a0+(a1-a0)*i/n; o.push([Math.max(0,Math.cos(a)*r),cy+Math.sin(a)*r]);} return o;}
const BASE=[[0,0],[.36,0],[.375,.02],[.375,.07],[.335,.1],[.345,.13],[.3,.16],[.24,.19]];
const lathe=pts=>new THREE.LatheGeometry(P2(pts),48);
const GEO={};
(function buildGeos(){
  GEO.P=[{g:lathe(BASE.concat([[.2,.24],[.15,.34],[.12,.44],[.19,.47],[.19,.5],[.11,.52]],arc(.64,.14,-1.0,Math.PI/2,14)))}];
  const rook=[{g:lathe(BASE.concat([[.26,.22],[.24,.3],[.225,.62],[.27,.66],[.3,.7],[.3,.84],[.22,.84],[.22,.78],[0,.78]]))}];
  for(let k=0;k<4;k++){const a=k*Math.PI/2+Math.PI/4, b=new THREE.BoxGeometry(.15,.11,.09); b.rotateY(-a); b.translate(Math.cos(a)*.255,.895,Math.sin(a)*.255); rook.push({g:b});}
  GEO.R=rook;
  GEO.B=[{g:lathe(BASE.concat([[.22,.22],[.16,.34],[.12,.52],[.2,.56],[.2,.6],[.11,.62],[.14,.66],[.18,.74],[.185,.82],[.15,.9],[.1,.97],[.04,1.01],[0,1.02]]))},
    {g:new THREE.SphereGeometry(.055,16,12).translate(0,1.07,0)},
    {g:new THREE.BoxGeometry(.03,.07,.4).translate(0,.86,0).rotateZ(0),detail:true,rot:[.0,0,.55],pos:[0,0,0]}];
  const q=[{g:lathe(BASE.concat([[.24,.22],[.17,.36],[.13,.62],[.22,.66],[.22,.7],[.13,.73],[.15,.8],[.22,.96],[.27,1.02],[.2,1.03],[.14,1.06],[0,1.08]]))},{g:new THREE.SphereGeometry(.075,18,14).translate(0,1.15,0)}];
  for(let k=0;k<9;k++){const a=k/9*Math.PI*2; q.push({g:new THREE.SphereGeometry(.042,12,10).translate(Math.cos(a)*.25,1.045,Math.sin(a)*.25)});}
  GEO.Q=q;
  GEO.K=[{g:lathe(BASE.concat([[.25,.22],[.18,.36],[.14,.66],[.23,.7],[.23,.74],[.14,.77],[.16,.84],[.23,1.0],[.255,1.06],[.18,1.09],[0,1.13]]))},
    {g:new THREE.BoxGeometry(.075,.28,.075).translate(0,1.27,0)},{g:new THREE.BoxGeometry(.22,.075,.075).translate(0,1.3,0)}];
  const sh=new THREE.Shape(), V2=THREE.Vector2;
  sh.moveTo(-.2,.3); sh.lineTo(.18,.3);
  sh.splineThru([new V2(.16,.42),new V2(.12,.52),new V2(.22,.64),new V2(.34,.72),new V2(.41,.8),new V2(.37,.88),new V2(.22,.95),new V2(.12,1.02),new V2(.06,1.12)]);
  sh.lineTo(.015,1.16); sh.lineTo(-.04,1.06);
  sh.splineThru([new V2(-.16,1.0),new V2(-.24,.86),new V2(-.27,.66),new V2(-.24,.45),new V2(-.2,.3)]);
  const head=new THREE.ExtrudeGeometry(sh,{depth:.2,bevelEnabled:true,bevelThickness:.05,bevelSize:.04,bevelSegments:4,curveSegments:28}); head.translate(0,0,-.1);
  GEO.N=[{g:lathe(BASE.concat([[.25,.22],[.25,.27],[.28,.29],[.28,.33],[0,.33]]))},{g:head}];
  // bishop mitre slit: rotate after translate around its own centre
  const slit=new THREE.BoxGeometry(.035,.07,.42); slit.rotateX(0); slit.rotateZ(.6); slit.translate(.0,.86,0); GEO.B[2]={g:slit,detail:true};
})();

/* ---- set application ---- */
let SET=null, T={};
const accentColor=new THREE.Color();
function grainTex(base,dark,light,seed){const [c,x]=cnv(256,256); grain(x,0,0,256,256,base,dark,light,false,rng(seed)); return tex(c);}
function marbleTex(base,vein,seed){const [c,x]=cnv(256,256); marble(x,0,0,256,256,base,vein,rng(seed),18); return tex(c);}
function applySet(name,quiet){
  SET=SETS[name]||SETS.classic; settings.set=name; document.documentElement.dataset.board=name;
  document.querySelectorAll('[data-set]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.set===name));
  accentColor.set(SET.accent);
  scene.background=new THREE.Color(SET.bg); scene.fog=new THREE.Fog(SET.bg,SET.fog[0],SET.fog[1]);
  if(scene.environment)scene.environment.dispose(); scene.environment=buildEnv(SET);
  spot.color.set(SET.spot[0]); spot.intensity=SET.spot[1]; hemi.color.set(SET.hemi[0]); hemi.groundColor.set(SET.hemi[1]); hemi.intensity=SET.hemi[2];
  rim.color.set(SET.rim[0]); rim.intensity=SET.rim[1]; neonA.intensity=neonB.intensity=SET.neon?1.4:0;
  shadeMat.color.set(SET.lampOut); shadeIn.material.color.set(SET.lampIn); bulb.material.color.set(SET.neon?'#ffd0f4':'#fff6e0');
  // board
  const R=rng(7), S=1024, sqs=S/8; let [c,x]=cnv(S,S);
  for(let r=0;r<8;r++)for(let f=0;f<8;f++)SET.sq(x,f,r,f*sqs,r*sqs,sqs,(r+f)%2===0,rng(r*8+f+11));
  const old=[boardTop.material.map,boardTop.material.emissiveMap,frameTop.material.map,frameBox.material.map,table.material.map];
  const bt=tex(c); boardTop.material.map=bt;
  if(SET.neon){boardTop.material.emissiveMap=bt; boardTop.material.emissive.set('#ffffff'); boardTop.material.emissiveIntensity=.7;}
  else{boardTop.material.emissiveMap=null; boardTop.material.emissive.set('#000000');}
  boardTop.material.needsUpdate=true;
  // frame with coordinates
  [c,x]=cnv(S,S); SET.frame(x,S,R); const b=S*(.65/9.3), cell=(S-2*b)/8;
  x.strokeStyle=SET.inlay; x.lineWidth=7; x.strokeRect(b-12,b-12,S-2*b+24,S-2*b+24); x.lineWidth=2; x.strokeRect(b-24,b-24,S-2*b+48,S-2*b+48);
  if(SET.neon){x.shadowColor=SET.inlay; x.shadowBlur=18; x.strokeRect(b-12,b-12,S-2*b+24,S-2*b+24); x.shadowBlur=0;}
  x.fillStyle=SET.label; x.font='600 30px "IBM Plex Mono", ui-monospace, monospace'; x.textAlign='center'; x.textBaseline='middle';
  for(let i=0;i<8;i++){const ctr=b+cell*(i+.5);
    x.fillText('abcdefgh'[i],ctr,S-b/2+6); x.save(); x.translate(ctr,b/2-6); x.rotate(Math.PI); x.fillText('abcdefgh'[i],0,0); x.restore();
    x.fillText(String(8-i),b/2-6,ctr); x.save(); x.translate(S-b/2+6,ctr); x.rotate(Math.PI); x.fillText(String(8-i),0,0); x.restore();}
  frameTop.material.map=tex(c); frameTop.material.needsUpdate=true;
  [c,x]=cnv(256,256); SET.frame(x,256,R); frameBox.material.map=tex(c); frameBox.material.color.set('#ffffff'); frameBox.material.needsUpdate=true;
  [c,x]=cnv(512,512); SET.table(x,512,R); table.material.map=tex(c,9); table.material.needsUpdate=true;
  old.forEach(t=>t&&t.dispose&&t.dispose());
  // piece materials
  if(name==='classic'){T.wMap=grainTex('#f2e3c2','#cfb27e','#fff8e6',3); T.bMap=grainTex('#2c1d14','#0f0805','#523828',5);}
  else if(name==='marble'){T.wMap=marbleTex('#f1ede6','#9b968e',3); T.bMap=marbleTex('#121214','#6b6f78',5);}
  else {T.wMap=null; T.bMap=null;}
  T.detail=new THREE.MeshStandardMaterial(SET.neon?{color:'#ffffff',emissive:'#ffffff',emissiveIntensity:1.2}:{color:name==='marble'?'#c9a85a':'#120a06',roughness:.4,metalness:name==='marble'?.8:0});
  T.sclera=new THREE.MeshStandardMaterial(SET.neon?{color:'#ffffff',emissive:'#bff8ff',emissiveIntensity:.9}:{color:'#fbf7ee',roughness:.25});
  T.pupil=new THREE.MeshStandardMaterial({color:SET.neon?'#1a0630':'#120b08',roughness:.2});
  T.glint=new THREE.MeshBasicMaterial({color:'#ffffff'});
  T.brow=new THREE.MeshStandardMaterial({color:SET.neon?'#ff4fd8':name==='marble'?'#2a2a2e':'#24160e',roughness:.6,emissive:SET.neon?'#ff4fd8':'#000000',emissiveIntensity:SET.neon?.8:0});
  for(const g of meshes.values())dressPiece(g);
  for(const m of markerMats)m.color.set(SET.accent);
  if(hintObj)clearHint();
  motes.material.color.set(SET.motes);
  if(!quiet)say('set',{k:name});
}
function bodyMat(c){
  let m;
  if(SET.neon)m=new THREE.MeshPhysicalMaterial({color:c==='w'?'#7ff6ff':'#ff5ad8',emissive:c==='w'?'#08a9c4':'#b0127f',emissiveIntensity:.6,roughness:.08,metalness:.15,clearcoat:1,transparent:true,opacity:.86});
  else if(settings.set==='marble')m=new THREE.MeshPhysicalMaterial({map:c==='w'?T.wMap:T.bMap,roughness:.14,clearcoat:1,clearcoatRoughness:.06,emissive:accentColor.clone(),emissiveIntensity:0});
  else m=new THREE.MeshPhysicalMaterial({map:c==='w'?T.wMap:T.bMap,roughness:c==='w'?.4:.3,clearcoat:.7,clearcoatRoughness:.25,emissive:accentColor.clone(),emissiveIntensity:0});
  m.userData.baseEI=m.emissiveIntensity; return m;}

/* ---- pieces ---- */
const meshes=new Map();
const sqPos=i=>new V3((i&7)-3.5,0,(i>>3)-3.5);
const baseRotY=(t,c)=>t==='N'?(c==='w'?Math.PI/2-.95:-Math.PI/2-.95):(c==='w'?0:Math.PI);
function dressPiece(g){const ud=g.userData; if(ud.mat)ud.mat.dispose(); ud.mat=bodyMat(ud.c);
  for(const m of g.children){if(m.userData.rig)continue; m.material=m.userData.detail?T.detail:ud.mat;} paintFace(g);}
function setType(g,t){
  while(g.children.length)g.remove(g.children[0]);
  for(const part of GEO[t]){const m=new THREE.Mesh(part.g); m.userData.detail=!!part.detail; m.castShadow=true; m.receiveShadow=!SET.neon; g.add(m);}
  g.userData.t=t; buildFace(g,t); dressPiece(g);}
function makePiece(p){const g=new THREE.Group(); g.userData={id:p.id,c:p.c,t:null,sq:-1,grave:false,gpos:new V3(),anim:false,dragged:false,glow:0,wig:0,scale:1};
  setType(g,p.t); scene.add(g); meshes.set(p.id,g); return g;}
function gravePos(by,k){const col=Math.floor(k/8), row=k%8;
  return by==='w'?new V3(5.25+col*.62,-.42,3.3-row*.92):new V3(-5.25-col*.62,-.42,-3.3+row*.92);}

/* ---- markers ---- */
const markerMats=[]; const mkMat=(op)=>{const m=new THREE.MeshBasicMaterial({color:'#fff',transparent:true,opacity:op,depthWrite:false}); markerMats.push(m); return m;};
const dotGeo=new THREE.CircleGeometry(.16,32).rotateX(-Math.PI/2), ringGeo=new THREE.RingGeometry(.36,.46,48).rotateX(-Math.PI/2), sqGeo=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
const dotMat=mkMat(.85), ringMat=mkMat(.85), lastMat=mkMat(.26), selMat=mkMat(.42);
const hoverMat=new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.16,depthWrite:false});
const checkMat=new THREE.MeshBasicMaterial({color:'#ff4a30',transparent:true,opacity:.55,depthWrite:false,blending:THREE.AdditiveBlending});
const mk=(geo,mat,y)=>{const m=new THREE.Mesh(geo,mat); m.position.y=y||.006; m.visible=false; m.renderOrder=2; scene.add(m); return m;};
const dots=[...Array(28)].map(()=>mk(dotGeo,dotMat,.008)), rings=[...Array(16)].map(()=>mk(ringGeo,ringMat,.008));
const lastMarks=[mk(sqGeo,lastMat),mk(sqGeo,lastMat)], selMark=mk(sqGeo,selMat,.007), hoverMark=mk(sqGeo,hoverMat,.009);
const checkMark=mk(new THREE.CircleGeometry(.62,40).rotateX(-Math.PI/2),checkMat,.01);
const checkLight=new THREE.PointLight('#ff3b20',0,4); scene.add(checkLight);
const place=(m,i)=>{const p=sqPos(i); m.position.x=p.x; m.position.z=p.z; m.visible=true;};

/* ---- particles ---- */
function dotTexture(){const [c,x]=cnv(64,64); const g=x.createRadialGradient(32,32,0,32,32,32); g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(.35,'rgba(255,255,255,.55)'); g.addColorStop(1,'rgba(255,255,255,0)'); x.fillStyle=g; x.fillRect(0,0,64,64); return tex(c);}
const DOT=dotTexture();
const FXN=1400, fxPos=new Float32Array(FXN*3).fill(-999), fxCol=new Float32Array(FXN*3), fxVel=new Float32Array(FXN*3), fxBase=new Float32Array(FXN*3), fxLife=new Float32Array(FXN), fxMax=new Float32Array(FXN).fill(1), fxG=new Float32Array(FXN);
const fxGeo=new THREE.BufferGeometry(); fxGeo.setAttribute('position',new THREE.BufferAttribute(fxPos,3)); fxGeo.setAttribute('color',new THREE.BufferAttribute(fxCol,3));
const fxPts=new THREE.Points(fxGeo,new THREE.PointsMaterial({size:.13,map:DOT,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
fxPts.frustumCulled=false; scene.add(fxPts); let fxHead=0;
function spawn(p,col,vx,vy,vz,life,grav){const i=fxHead; fxHead=(fxHead+1)%FXN; fxPos.set([p.x,p.y,p.z],i*3); fxVel.set([vx,vy,vz],i*3); fxBase.set([col.r,col.g,col.b],i*3); fxLife[i]=0; fxMax[i]=life; fxG[i]=grav;}
function burst(p,colors,n,spd,up,life,grav){if(reduced)n=Math.ceil(n/4); const cs=colors.map(c=>new THREE.Color(c));
  for(let k=0;k<n;k++){const a=Math.random()*Math.PI*2, v=spd*(.3+Math.random()*.7); spawn(p,cs[k%cs.length],Math.cos(a)*v,up*(.4+Math.random()),Math.sin(a)*v,life*(.6+Math.random()*.6),grav);}}
function updateFx(dt){for(let i=0;i<FXN;i++){if(fxLife[i]>=fxMax[i]){fxPos[i*3+1]=-999; continue;}
  fxLife[i]+=dt; const j=i*3; fxVel[j+1]-=fxG[i]*dt; fxPos[j]+=fxVel[j]*dt; fxPos[j+1]+=fxVel[j+1]*dt; fxPos[j+2]+=fxVel[j+2]*dt;
  if(fxPos[j+1]<.01&&fxVel[j+1]<0){fxPos[j+1]=.01; fxVel[j+1]*=-.3; fxVel[j]*=.6; fxVel[j+2]*=.6;}
  const k=Math.max(0,1-fxLife[i]/fxMax[i]); fxCol[j]=fxBase[j]*k; fxCol[j+1]=fxBase[j+1]*k; fxCol[j+2]=fxBase[j+2]*k;}
  fxGeo.attributes.position.needsUpdate=true; fxGeo.attributes.color.needsUpdate=true;}
// dust motes in the lamp light
const MN=reduced?60:280, mBase=new Float32Array(MN*3), mPos=new Float32Array(MN*3);
for(let i=0;i<MN;i++){const a=Math.random()*Math.PI*2, r=Math.sqrt(Math.random())*5; mBase.set([Math.cos(a)*r,.4+Math.random()*10,Math.sin(a)*r],i*3);}
const mGeo=new THREE.BufferGeometry(); mGeo.setAttribute('position',new THREE.BufferAttribute(mPos,3));
const motes=new THREE.Points(mGeo,new THREE.PointsMaterial({size:.06,map:DOT,transparent:true,opacity:.55,depthWrite:false,blending:THREE.AdditiveBlending})); motes.frustumCulled=false; scene.add(motes);
function updateMotes(t){for(let i=0;i<MN;i++){const j=i*3; mPos[j]=mBase[j]+Math.sin(t*.15+i)*.35+lamp.rotation.z*-4; mPos[j+1]=(mBase[j+1]+t*.05*((i%3)+1))%10.5+.2; mPos[j+2]=mBase[j+2]+Math.cos(t*.12+i*1.3)*.35+lamp.rotation.x*4;}
  mGeo.attributes.position.needsUpdate=true;}
// confetti
const CN=reduced?40:240, conf=new THREE.InstancedMesh(new THREE.PlaneGeometry(.16,.09),new THREE.MeshStandardMaterial({side:THREE.DoubleSide,roughness:.5}),CN);
conf.frustumCulled=false; scene.add(conf); conf.visible=false;
const cP=[...Array(CN)].map(()=>({p:new V3(),v:new V3(),r:new THREE.Euler(),w:new V3()})); const dummy=new THREE.Object3D(); let confT=0;
function confetti(){const cols=[SET.accent,'#f4ecd8','#ec5a43','#8fd694','#6cd0f0','#ff4fd8'];
  cP.forEach((c,i)=>{c.p.set((Math.random()-.5)*10,7+Math.random()*6,(Math.random()-.5)*10); c.v.set((Math.random()-.5)*1.5,-1-Math.random()*1.5,(Math.random()-.5)*1.5);
    c.r.set(Math.random()*6,Math.random()*6,Math.random()*6); c.w.set(Math.random()*6,Math.random()*6,Math.random()*6); conf.setColorAt(i,new THREE.Color(cols[i%cols.length]));});
  conf.instanceColor.needsUpdate=true; conf.visible=true; confT=7;}
function updateConf(dt,t){if(!conf.visible)return; confT-=dt; if(confT<=0){conf.visible=false; return;}
  cP.forEach((c,i)=>{c.v.y=Math.max(c.v.y-dt*.6,-2.2); c.p.addScaledVector(c.v,dt); c.p.x+=Math.sin(t*2+i)*dt*.6; if(c.p.y<-.4){c.p.y=-.4; c.v.set(0,0,0);} else{c.r.x+=c.w.x*dt; c.r.y+=c.w.y*dt;}
    dummy.position.copy(c.p); dummy.rotation.copy(c.r); dummy.scale.setScalar(Math.min(1,confT)); dummy.updateMatrix(); conf.setMatrixAt(i,dummy.matrix);});
  conf.instanceMatrix.needsUpdate=true;}

/* ---- tweens & physics ---- */
let tweens=[], phys=[];
let gameT=performance.now()/1000, timeScale=1, slowT=0;
const now=()=>gameT;
function tween(dur,fn,done,delay){const tw={t0:now()+(delay||0),dur,fn,done}; tweens.push(tw); return tw;}
function updateTweens(){const n=now(), list=tweens; tweens=[];
  for(const tw of list){if(n<tw.t0){tweens.push(tw); continue;} const k=Math.min(1,(n-tw.t0)/tw.dur); tw.fn(k); if(k<1)tweens.push(tw); else if(tw.done)tw.done();}}
const ease={io:k=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2, out:k=>1-Math.pow(1-k,3),
  bounce:k=>{const n=7.5625,d=2.75; if(k<1/d)return n*k*k; if(k<2/d)return n*(k-=1.5/d)*k+.75; if(k<2.5/d)return n*(k-=2.25/d)*k+.9375; return n*(k-=2.625/d)*k+.984375;}};
let busy=0;
function cancelAll(){focusUntil=0; tweens=[]; phys=[]; busy=0; slowT=0; for(const g of meshes.values()){g.userData.anim=false; g.userData.dragged=false; g.userData.fear=false; g.userData.attacking=false; g.children.filter(c=>c.isLight).forEach(c=>g.remove(c));} promoFx.forEach(o=>scene.remove(o)); promoFx=[];}
let promoFx=[];
function flyTo(g,to,dur,h,delay,done){const ud=g.userData; ud.anim=true; const from=g.position.clone(), q0=g.quaternion.clone(), s0=g.scale.x;
  const q1=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,baseRotY(ud.t,ud.c),0)), s1=ud.grave?.8:1;
  tween(dur,k=>{const e=ease.io(k); g.position.lerpVectors(from,to,e); g.position.y+=Math.sin(Math.PI*e)*h; g.quaternion.copy(q0).slerp(q1,e); g.scale.setScalar(s0+(s1-s0)*e);},
    ()=>{ud.anim=false; done&&done();},delay);}
function knock(g,dir,o){o=o||{}; const ud=g.userData; ud.anim=true; ud.phys=true; ud.fear=false;
  const pw=o.power??2.6, up=o.up??3.4, side=o.side??0;
  const v=new V3(dir.x*pw-dir.z*side+(Math.random()-.5)*1.2,up+Math.random()*1.2,dir.z*pw+dir.x*side+(Math.random()-.5)*1.2);
  const w=new V3(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize().multiplyScalar((o.spin??10)*(.8+Math.random()*.5));
  phys.push({g,v,w,t:0});}
const qTmp=new THREE.Quaternion();
function updatePhys(dt){phys=phys.filter(b=>{b.t+=dt; const g=b.g, p=g.position; b.v.y-=14*dt; p.addScaledVector(b.v,dt);
  const wl=b.w.length(); if(wl>0){qTmp.setFromAxisAngle(b.w.clone().divideScalar(wl),wl*dt); g.quaternion.premultiply(qTmp);}
  const ground=(Math.abs(p.x)<4.65&&Math.abs(p.z)<4.65)?0:-.42;
  if(p.y<ground+.14&&b.v.y<0){p.y=ground+.14; if(b.v.y<-1.4)Snd.bounce(-b.v.y); b.v.y*=-.36; b.v.x*=.72; b.v.z*=.72; b.w.multiplyScalar(.6);}
  if(b.t>1.1){g.userData.phys=false; flyTo(g,g.userData.gpos,.7,1.1,0); return false;} return true;});}

/* ---- camera rig ---- */
const cam={theta:2.4,phi:.25,r:30,tx:0,ty:0,tz:.3,g:{theta:0,phi:.9,r:15,tx:0,ty:0,tz:.3},shake:0,auto:false,fitR:15};
let compactCamera=false;
const nearAngle=(cur,t)=>t+Math.PI*2*Math.round((cur-t)/(Math.PI*2));
function sideTheta(){const s=G?(G.mode!=='2p'?G.human:'w'):'w'; return s==='w'?0:Math.PI;}
function applyCam(id,keepTheta){settings.cam=id; const g=cam.g; cam.auto=id==='orbit';
  if(!keepTheta)g.theta=nearAngle(cam.theta,sideTheta());
  if(id==='player'){g.phi=.88; g.r=cam.fitR;} else if(id==='low'){g.phi=1.18; g.r=cam.fitR*(compactCamera?1.05:.78);} else if(id==='top'){g.phi=.03; g.r=cam.fitR*1.02;} else {g.phi=.98; g.r=cam.fitR*(compactCamera?1.38:1.05);}
  g.tx=0; g.tz=.3; $('camLabel').textContent=CAMS.find(c=>c.id===id).label;}
function updateCamera(dt){const g=cam.g; if(cam.auto)g.theta+=dt*.13; const k=1-Math.pow(.004,dt);
  for(const key of ['theta','phi','r','tx','ty','tz'])cam[key]+=(g[key]-cam[key])*k;
  const sp=Math.sin(cam.phi); camera.position.set(cam.tx+cam.r*sp*Math.sin(cam.theta),cam.ty+cam.r*Math.cos(cam.phi),cam.tz+cam.r*sp*Math.cos(cam.theta));
  if(cam.shake>.001){camera.position.x+=(Math.random()-.5)*cam.shake; camera.position.y+=(Math.random()-.5)*cam.shake; cam.shake*=Math.exp(-dt*9);}
  camera.lookAt(cam.tx,cam.ty,cam.tz);}

/* ---- layout ---- */
function layout(){const w=innerWidth,h=innerHeight; renderer.setSize(w,h,false); camera.aspect=w/h;
  const mobile=w<760, shortLandscape=w>=760&&w<=1000&&h<=520;
  const rail=$('rail').getBoundingClientRect(), top=$('players').getBoundingClientRect(); compactCamera=mobile||shortLandscape;
  let ox=0,oy=0,effW=w,effH=h,half=5.7;
  if(shortLandscape){
    const left=top.right+8, right=rail.left-8, usableTop=$('topBar').getBoundingClientRect().bottom+8, usableBot=h-8;
    effW=Math.max(120,right-left); effH=Math.max(120,usableBot-usableTop);
    ox=w/2-(left+right)/2; oy=h/2-(usableTop+usableBot)/2; half=5.3;
  }else if(mobile){const usableTop=top.bottom+8, usableBot=rail.top-8; effH=Math.max(100,usableBot-usableTop); oy=(h-usableBot)/2-usableTop/2; half=5.3;}
  else{ox=(w-rail.left)/2-8; effW=rail.left;}
  camera.setViewOffset(w,h,ox,oy,w,h); camera.updateProjectionMatrix();
  const tanV=Math.tan(THREE.MathUtils.degToRad(38)/2);
  // The lens still spans the full canvas: the HUD only leaves effW × effH visible.
  // Fit against that fraction of the full frustum, including the frame and outer pieces.
  const byWidth=half/(tanV*effW/h), byHeight=half/(tanV*effH/h);
  cam.fitR=Math.min(90,Math.max(12.5,byWidth,byHeight)*(compactCamera?1.12:1));
  applyCam(settings.cam,true);}

/* ================= Game state ================= */
let G=null, sel=null, targets=[], thinking=false, hoverSq=-1, hintObj=null, tickTimer=null;
const cur=()=>G.states[G.states.length-1];
const isAI=c=>G.mode==='ai'&&c!==G.human;
const botName=()=>BOTS[G.level].name;

function newGame(cfg,first=false){
  const prevToken=G?G.token:0;
  const human=cfg.mode==='ai'?(cfg.side==='r'?(Math.random()<.5?'w':'b'):cfg.side):'w';
  const ck=CLOCKS[cfg.clock];
  G={states:[E.initial()],hist:[],keys:[],over:null,mode:cfg.mode,level:+cfg.level,human,clockCfg:cfg.clock,
     clock:ck?{w:ck[0],b:ck[0],inc:ck[1],run:null,last:0}:null,token:prevToken+1};
  G.keys.push(E.key(cur()));
  cancelAll(); sel=null; targets=[]; thinking=false; clearHint(); $('overVeil').hidden=true;
  syncPieces(first?'drop':'arc');
  applyCam(settings.cam==='orbit'?'orbit':settings.cam);
  renderHUD(); renderMarks();
  say(first?'start':'reset');
  startTick();
  const wait=first?2.2:1.0; busy++; tween(wait,()=>{},()=>{busy=Math.max(0,busy-1); maybeAI();});
}

function syncPieces(mode){
  const s=cur(), want=new Map(), gc={w:0,b:0};
  s.b.forEach((p,i)=>{if(p)want.set(p.id,{p,sq:i});});
  for(const h of G.hist)if(h.cap){const by=E.other(h.cap.c); want.set(h.cap.id,{p:h.cap,sq:-1,gpos:gravePos(by,gc[by]++)});}
  for(const [id,g] of meshes)if(!want.has(id)){scene.remove(g); meshes.delete(id);}
  let n=0;
  for(const [id,w] of want){let g=meshes.get(id), fresh=false;
    if(!g){g=makePiece(w.p); fresh=true;}
    if(g.userData.t!==w.p.t)setType(g,w.p.t);
    const ud=g.userData; ud.sq=w.sq; ud.grave=w.sq<0; if(w.gpos)ud.gpos.copy(w.gpos);
    const target=ud.grave?ud.gpos.clone():sqPos(w.sq);
    if(mode==='instant'||(mode==='arc'&&fresh)){g.position.copy(target); g.rotation.set(0,baseRotY(ud.t,ud.c),0); g.scale.setScalar(ud.grave?.8:1);}
    else if(mode==='drop'){g.rotation.set(0,baseRotY(ud.t,ud.c),0); g.scale.setScalar(1); g.position.set(target.x,6+Math.random()*3,target.z); ud.anim=true;
      const d=.25+((w.sq>>3)+(w.sq&7)*.5)*.05+Math.random()*.15, y0=g.position.y;
      tween(.9,k=>{g.position.y=y0+(target.y-y0)*ease.bounce(k);},()=>{ud.anim=false; Snd.knock(170+Math.random()*60,.08);},d);}
    else if(g.position.distanceTo(target)>.05||Math.abs(g.scale.x-(ud.grave?.8:1))>.01){flyTo(g,target,.75,1.2+Math.random()*.6,(n++)*.02);}
  }
}

function findMove(from,to,promo){return E.legal(cur()).find(m=>m.from===from&&m.to===to&&(m.promo||null)===(promo||null));}
function applyMove(m){
  const s=cur(), all=E.legal(s), san=E.san(s,m,all), n=E.make(s,m);
  if(G.clock){const c=G.clock, t=performance.now(); if(c.run)c[c.run]-=t-c.last; c[s.turn]+=c.inc; c.run=n.turn; c.last=t;}
  G.states.push(n); G.hist.push({m,san,cap:m.cap||null}); G.keys.push(E.key(n));
  G.over=checkOver(); return n;
}
function checkOver(){
  const s=cur(), moves=E.legal(s);
  if(!moves.length)return E.inCheck(s,s.turn)?{type:'mate',winner:E.other(s.turn)}:{type:'stalemate'};
  if(s.half>=100)return {type:'fifty'};
  const k=G.keys[G.keys.length-1]; if(G.keys.filter(x=>x===k).length>=3)return {type:'repetition'};
  const left=s.b.filter(p=>p&&p.t!=='K');
  if(!left.length||(left.length===1&&(left[0].t==='B'||left[0].t==='N')))return {type:'material'};
  if(left.length===2&&left.every(p=>p.t==='B')&&left[0].c!==left[1].c){
    const sq=s.b.map((p,i)=>p&&p.t==='B'?((i>>3)+(i&7))%2:-1).filter(x=>x>=0); if(sq[0]===sq[1])return {type:'material'};}
  return null;
}

function doMove(m){
  const before=cur(), mover=meshes.get(before.b[m.from].id);
  const n=applyMove(m);
  sel=null; targets=[]; clearHint(); renderMarks(true); renderHUD();
  $('announce').textContent=`${COLOR[before.turn]}: ${G.hist[G.hist.length-1].san}`;
  const checked=E.inCheck(n,n.turn);
  if(G.over){} else if(checked)say('check');
  else if(m.promo)say('promo',{piece:PNAME[m.promo]}); else if(m.flag==='ep')say('ep'); else if(m.flag==='castle')say('castle');
  else if(m.cap){const t=m.cap.t; say(t==='Q'?'capQ':t==='R'?'capR':t==='P'?'capP':'capMinor',{piece:PNAME[t]});}
  else if(Math.random()<.2&&G.hist.length>2)say('quiet');
  busy++;
  animateMove(m,before,mover,()=>{
    busy=Math.max(0,busy-1); renderMarks();
    if(checked&&!G.over){Snd.check(); Snd.zapCheck(); cam.shake=.14; const ks=E.kingAt(n,n.turn), kp=sqPos(ks);
      n.b.forEach((p,i)=>{if(p&&p.c===before.turn&&threats(n,i).includes(ks)){lightning(sqPos(i),kp); const ag=pieceAt(i); if(ag)ag.userData.flex=now();}});}
    else if(!G.over){const vic=threats(n,m.to); if(vic.length){const ag=pieceAt(m.to); if(ag)ag.userData.flex=now();
      for(const v of vic){const vg=pieceAt(v); if(vg)vg.userData.nervous=now();}
      const big=vic.map(v=>n.b[v]).filter(p=>p.t==='Q'||p.t==='R').sort((a,b)=>E.VAL[b.t]-E.VAL[a.t])[0];
      if(big&&!m.cap&&Math.random()<.7)say('threat',{a:PNAME[n.b[m.to].t],v:PNAME[big.t]});}}
    if(G.over)finish();
    else{ if(G.mode==='2p'&&settings.cam!=='orbit'){cam.g.theta=nearAngle(cam.theta,n.turn==='w'?0:Math.PI);} maybeAI(); }
  });
}

/* ---- choreography helpers ---- */
const UP=new V3(0,1,0), qL=new THREE.Quaternion(), qY=new THREE.Quaternion(), tmpAxis=new V3();
const tw=(d,fn,delay)=>new Promise(r=>tween(d,fn||(()=>{}),r,delay));
function setPose(g,yaw,dir,lean){qY.setFromAxisAngle(UP,yaw); g.quaternion.copy(qY);
  if(lean&&dir){qL.setFromAxisAngle(tmpAxis.set(dir.z,0,-dir.x),lean); g.quaternion.premultiply(qL);}}
const faceYaw=(ud,dir)=>ud.t==='N'?Math.atan2(-dir.z,dir.x):baseRotY(ud.t,ud.c);
const angDiff=(a,b)=>{let d=(b-a)%(Math.PI*2); if(d>Math.PI)d-=Math.PI*2; if(d<-Math.PI)d+=Math.PI*2; return d;};
const turnTo=(g,y0,y1,d)=>{const df=angDiff(y0,y1); return tw(d,k=>setPose(g,y0+df*ease.io(k)));};
function hopTo(g,a,b,h,dur,yaw,dir,lean){a=a.clone(); return tw(dur,k=>{const e=ease.io(k); g.position.lerpVectors(a,b,e); g.position.y=a.y+(b.y-a.y)*e+Math.sin(Math.PI*e)*h; setPose(g,yaw,dir,Math.sin(Math.PI*e)*(lean||0));});}
const trail=(p,col,n,spread)=>{const c=new THREE.Color(col); for(let i=0;i<n;i++)spawn(new V3(p.x+(Math.random()-.5)*spread,p.y+Math.random()*spread,p.z+(Math.random()-.5)*spread),c,(Math.random()-.5)*.3,.2+Math.random()*.4,(Math.random()-.5)*.3,.45+Math.random()*.3,0);};
function battleCam(a,b){if(!settings.battle||reduced)return; const mid=a.clone().lerp(b,.5); cam.g.tx=mid.x; cam.g.tz=mid.z; cam.g.r=cam.fitR*.58; cam.g.phi=THREE.MathUtils.clamp(cam.phi,.8,1.05);}
function restoreCam(){if(!settings.battle||reduced||(G&&G.over))return; applyCam(settings.cam,true);}
function slowmo(d){if(!settings.battle||reduced)return; slowT=d;}
function bumpNear(p,r,amt){for(const g of meshes.values()){const ud=g.userData; if(ud.anim||ud.grave)continue; const d=Math.hypot(g.position.x-p.x,g.position.z-p.z); if(d<r){ud.bump=now()+d*.06; ud.bumpAmt=amt*(1-d/r);}}}
function shockwave(p,col,grow,dur){const m=new THREE.Mesh(new THREE.RingGeometry(.3,.44,56).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false}));
  m.position.set(p.x,.02,p.z); scene.add(m); promoFx.push(m);
  tween(dur,k=>{m.scale.setScalar(1+ease.out(k)*grow); m.material.opacity=.9*(1-k);},()=>{scene.remove(m); m.geometry.dispose();});}
function slashFx(p){const mk=(w,col,op)=>new THREE.Mesh(new THREE.PlaneGeometry(1.9,w),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:op,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
  const grp=new THREE.Group(), core=mk(.05,'#ffffff',1), glow=mk(.22,SET.accent,.7); grp.add(glow,core);
  grp.position.set(p.x,.6,p.z); grp.quaternion.copy(camera.quaternion); grp.rotateZ((Math.random()<.5?1:-1)*Math.PI/4); scene.add(grp); promoFx.push(grp);
  tween(.32,k=>{const s=Math.min(1,k*4); grp.scale.set(s,1-k*.6,1); core.material.opacity=1-k; glow.material.opacity=.7*(1-k);},()=>scene.remove(grp));}
function bolt(from,to,dur){const s=new THREE.Mesh(new THREE.SphereGeometry(.14,16,12),new THREE.MeshBasicMaterial({color:'#ffffff'}));
  const halo=new THREE.Mesh(new THREE.SphereGeometry(.3,16,12),new THREE.MeshBasicMaterial({color:SET.accent,transparent:true,opacity:.45,blending:THREE.AdditiveBlending,depthWrite:false}));
  const l=new THREE.PointLight(SET.accent,4,5); s.add(halo,l); scene.add(s); promoFx.push(s);
  return tw(dur,k=>{s.position.lerpVectors(from,to,k); s.position.y+=Math.sin(Math.PI*k)*.5; trail(s.position,SET.accent,3,.15);}).then(()=>scene.remove(s));}
function lightning(a,b){const pts=[]; const n=10; for(let i=0;i<=n;i++){const p=a.clone().lerp(b,i/n); if(i&&i<n){p.x+=(Math.random()-.5)*.35; p.z+=(Math.random()-.5)*.35;} p.y=.9+Math.sin(Math.PI*i/n)*.8+(i&&i<n?(Math.random()-.5)*.3:0); pts.push(p);}
  const m=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,false,'catmullrom',.1),60,.03,6),new THREE.MeshBasicMaterial({color:'#ff5a3c',transparent:true,opacity:1,blending:THREE.AdditiveBlending,depthWrite:false}));
  scene.add(m); promoFx.push(m); tween(.9,k=>{m.material.opacity=(Math.random()<.25?.2:1)*(1-k);},()=>{scene.remove(m); m.geometry.dispose();});}
function threats(s,i){const p=s.b[i]; if(!p)return []; return E.pseudo({...s,turn:p.c,ep:-1}).filter(x=>x.from===i&&x.cap).map(x=>x.to);}
function impact(capG,m,dir,o){crowdReact(capG,m); focusObj=capG; focusUntil=now()+1.4; knock(capG,dir,o); capG.userData.fear=false; Snd.capture(); cam.shake=Math.max(cam.shake,o.shake||.2);
  const cp=capG.position.clone(); cp.y=.45; burst(cp,[SET.accent,...(m.cap.c==='w'?['#fff1d0','#e8cf9e']:['#6b4a33','#3a2518'])],o.parts||46,3.2,3.4,.9,6);
  if(o.bump)bumpNear(cp,o.bump,.16); slowmo(o.slow||.25);
  if(m.cap.t==='Q'||m.cap.t==='R'||o.bump){lampState.vx+=.16*(Math.random()-.5); lampState.vz+=.16*(Math.random()-.5);}}

/* ---- ordinary moves: each piece travels in its own way ---- */
async function travel(g,start,end,dir){
  const ud=g.userData, by=baseRotY(ud.t,ud.c), dist=Math.hypot(end.x-start.x,end.z-start.z), sp=reduced?.6:1;
  if(dist>2.5&&ud.t!=='R')Snd.whoosh(.4);
  switch(ud.t){
    case 'P':{const n=Math.max(1,Math.round(dist)); let a=start.clone(); for(let i=1;i<=n;i++){const b=start.clone().lerp(end,i/n); b.y=0; await hopTo(g,a,b,.3,.24*sp,by,dir,.18); if(i<n)Snd.knock(260,.15); a=b;} break;}
    case 'N':{await tw(.22*sp,k=>{setPose(g,by,dir,-.45*Math.sin(Math.PI*k)); g.position.y=start.y+.12*k;});
      const s0=g.position.clone(), cr=Math.abs(end.x-start.x)>Math.abs(end.z-start.z)?new V3(end.x,1.9,start.z):new V3(start.x,1.9,end.z);
      await tw(.52*sp,k=>{const e=ease.io(k),u=1-e; g.position.set(u*u*s0.x+2*u*e*cr.x+e*e*end.x,u*u*s0.y+2*u*e*cr.y+e*e*end.y,u*u*s0.z+2*u*e*cr.z+e*e*end.z); setPose(g,by,dir,.4*Math.sin(Math.PI*e)-.15*u);});
      Snd.clop(3); break;}
    case 'B':{const d=(.42+dist*.04)*sp; await tw(d,k=>{const e=ease.io(k); g.position.lerpVectors(start,end,e); g.position.y=start.y*(1-e)+Math.sin(Math.PI*e)*.22; setPose(g,by+e*Math.PI*2,dir,.15*Math.sin(Math.PI*e)); if(k<.9)trail(g.position.clone().setY(g.position.y+.6),SET.accent,1,.3);}); break;}
    case 'R':{const back=start.clone().addScaledVector(dir,-.12); back.y=0; await tw(.16*sp,k=>{g.position.lerpVectors(start,back,ease.out(k)); setPose(g,by,dir,-.08*k);});
      Snd.rumble(.25+dist*.05); const d=(.3+dist*.06)*sp;
      await tw(d,k=>{const e=ease.io(k); g.position.lerpVectors(back,end,e); g.position.y=Math.abs(Math.sin(k*18))*.02; setPose(g,by,dir,.1*Math.sin(Math.PI*e)); if(Math.random()<.5)burst(g.position.clone().setY(.03),[SET.dust],1,.4,.2,.5,-.2);}); break;}
    case 'Q':{const d=(.5+dist*.04)*sp; await tw(d,k=>{const e=ease.io(k); g.position.lerpVectors(start,end,e); g.position.y=start.y*(1-e)+Math.sin(Math.PI*e)*.6; setPose(g,by+e*Math.PI,dir,.12*Math.sin(Math.PI*e)); if(k<.95)trail(g.position.clone().setY(g.position.y+.7),SET.accent,2,.4);}); break;}
    default:{const n=Math.max(1,Math.round(dist)); let a=start.clone(); for(let i=1;i<=n;i++){const b=start.clone().lerp(end,i/n); b.y=0; await hopTo(g,a,b,.13,.3*sp,by,dir,.1); Snd.knock(190,.25); a=b;}}
  }
}

/* ---- captures: each piece attacks in its own way ---- */
async function battle(g,capG,m,start,end){
  const ud=g.userData, by=baseRotY(ud.t,ud.c), vpos=capG.position.clone().setY(0);
  const vdir=vpos.clone().sub(start).setY(0); if(vdir.lengthSq()<1e-6)vdir.set(0,0,-1); vdir.normalize();
  const dist=Math.hypot(vpos.x-start.x,vpos.z-start.z), before=(d)=>vpos.clone().addScaledVector(vdir,-d);
  capG.userData.fear=true; ud.attacking=true; battleCam(start,vpos);
  const strike=o=>impact(capG,m,vdir,o);
  switch(ud.t){
    case 'P':{
      await tw(.3,k=>{setPose(g,by,vdir,-.38*ease.out(k)); g.position.y=start.y+.08*k;});
      const pre=before(.55); pre.y=0; await hopTo(g,g.position,pre,.32,.26,by,vdir,-.25); Snd.knock(260,.18);
      const hit=before(.2); await tw(.1,k=>{g.position.lerpVectors(pre,hit,k); setPose(g,by,vdir,.6*k);});
      strike({power:2.3,up:3,spin:9,shake:.16,slow:.25});
      await tw(.3,k=>{g.position.lerpVectors(hit,end,ease.out(k)); setPose(g,by,vdir,.6*(1-k));});
      await hopTo(g,end,end,.25,.24,by,vdir,0); break;}
    case 'N':{
      const fy=faceYaw(ud,vdir); await turnTo(g,by,fy,.2);
      Snd.neigh(); await tw(.5,k=>{const e=Math.sin(Math.PI*Math.min(1,k*1.25)); setPose(g,fy,vdir,-.8*e); g.position.y=start.y+.2*e;});
      const s0=g.position.clone(), cr=Math.abs(vpos.x-start.x)>Math.abs(vpos.z-start.z)?new V3(vpos.x,2.2,start.z):new V3(start.x,2.2,vpos.z); let hit=false;
      Snd.whoosh(.5);
      await tw(.56,k=>{const e=ease.io(k),u=1-e; g.position.set(u*u*s0.x+2*u*e*cr.x+e*e*end.x,u*u*s0.y+2*u*e*cr.y,u*u*s0.z+2*u*e*cr.z+e*e*end.z); setPose(g,fy,vdir,-.35*u+.55*Math.sin(Math.PI*e));
        if(!hit&&k>.8){hit=true; strike({power:4.2,up:4.6,spin:17,shake:.32,slow:.4,bump:1.7,parts:60}); Snd.clop(2);}});
      shockwave(end,SET.dust,1.6,.5); Snd.clop(3);
      Snd.neigh(.06); await tw(.5,k=>setPose(g,fy,vdir,-.65*Math.sin(Math.PI*k)));
      await turnTo(g,fy,by,.25); break;}
    case 'B':{
      Snd.whoosh(.45); const s0=g.position.clone();
      await tw(.48,k=>{g.position.y=s0.y+(.4-s0.y)*ease.out(k); setPose(g,by+ease.io(k)*Math.PI*4); trail(g.position.clone().setY(g.position.y+.7),SET.accent,2,.35);});
      const top=g.position.clone(), pre=before(.35); pre.y=.12;
      await tw(Math.max(.16,.06*dist),k=>{const e=ease.io(k); g.position.lerpVectors(top,pre,e); setPose(g,by,vdir,.35*e); trail(g.position.clone().setY(g.position.y+.6),SET.accent,1,.2);});
      slashFx(vpos); Snd.shing(); strike({power:2.4,up:3.3,spin:12,side:(Math.random()<.5?-2:2),shake:.18,slow:.38});
      await tw(.32,k=>{g.position.lerpVectors(pre,end,ease.out(k)); setPose(g,by,vdir,.35*(1-k));}); break;}
    case 'R':{
      Snd.rumble(1.1); const s0=g.position.clone(), back=start.clone().addScaledVector(vdir,-.24); back.y=0;
      await tw(.45,k=>{g.position.lerpVectors(s0,back,ease.out(k)); setPose(g,by,vdir,-.1*Math.sin(k*Math.PI*4)); cam.shake=Math.max(cam.shake,.04*k); if(Math.random()<.4)burst(g.position.clone().setY(.03),[SET.dust],1,.5,.2,.5,-.2);});
      const hitAt=before(.32); hitAt.y=0;
      await tw(Math.max(.2,.075*dist),k=>{g.position.lerpVectors(back,hitAt,k*k); g.position.y=Math.abs(Math.sin(k*22))*.03; setPose(g,by,vdir,.14*k*k); burst(g.position.clone().setY(.03),[SET.dust],2,.6,.3,.5,-.2);});
      Snd.boom(); shockwave(vpos,SET.accent,3.2,.6);
      strike({power:5.6,up:1.9,spin:7,shake:.48,slow:.3,bump:2.3,parts:70}); burst(vpos.clone().setY(.2),['#8a7a6a','#5a4a3a',SET.dust],40,2.6,2.2,1,7);
      await tw(.4,k=>{g.position.lerpVectors(hitAt,end,ease.out(k)); setPose(g,by,vdir,.14*(1-k));}); break;}
    case 'Q':{
      Snd.charge(.75); const ql=new THREE.PointLight(SET.accent,0,6); ql.position.y=1.1; g.add(ql); const s0=g.position.clone();
      await tw(.75,k=>{g.position.y=s0.y+(.55-s0.y)*ease.out(k); setPose(g,by+ease.io(k)*Math.PI*2); ql.intensity=k*3.5;
        const a=k*24; trail(new V3(g.position.x+Math.cos(a)*.55,g.position.y+.15+k*1.1,g.position.z+Math.sin(a)*.55),SET.accent,2,.05);});
      await bolt(g.position.clone().setY(g.position.y+1.15),vpos.clone().setY(.6),.3);
      Snd.zap(); shockwave(vpos,SET.accent,2.4,.55);
      strike({power:2,up:6.2,spin:19,shake:.3,slow:.45,parts:40}); burst(vpos.clone().setY(.6),[SET.accent,'#ffffff','#ffd6ff'],90,4,4,1.1,3);
      const top=g.position.clone();
      await tw(.6,k=>{const e=ease.io(k); g.position.lerpVectors(top,end,e); g.position.y=top.y*(1-e)+Math.sin(Math.PI*e)*.25; setPose(g,by+(1-e)*.0); ql.intensity=3.5*(1-k); trail(g.position.clone().setY(g.position.y+.7),SET.accent,1,.3);});
      g.remove(ql); await tw(.34,k=>g.scale.set(1,1-.13*Math.sin(Math.PI*k),1)); break;}
    default:{ // king
      const pre=before(.55); pre.y=0; const n=dist>1.2?2:1; let a=start.clone();
      for(let i=1;i<=n;i++){const b=a.clone().lerp(pre,1/(n-i+1)); await hopTo(g,a,b,.12,.34,by,vdir,.12); Snd.knock(190,.3); a=b;}
      const top=pre.clone(); top.y=1.0; await tw(.34,k=>{g.position.lerpVectors(pre,top,ease.out(k)); setPose(g,by,vdir,-.2*k);});
      const hit=before(.15); hit.y=0; await tw(.12,k=>{g.position.lerpVectors(top,hit,k*k); setPose(g,by,vdir,-.2+.3*k);});
      Snd.stomp(); shockwave(hit,SET.accent,3.6,.7); shockwave(hit,SET.dust,2.2,.5);
      strike({power:2.6,up:5.2,spin:11,shake:.42,slow:.35,bump:2.5}); burst(hit.clone().setY(.05),[SET.dust],30,2.4,.6,.8,-.2);
      await hopTo(g,hit,end,.12,.3,by,vdir,0);}
  }
  ud.attacking=false; ud.happyUntil=now()+1.6;
  tween(.5,()=>{},restoreCam);
}

async function animateMove(m,before,g,done){
  const ud=g.userData; ud.anim=true; ud.dragged=false; lastActive=performance.now()/1000; focusObj=g; focusUntil=Infinity;
  const start=g.position.clone(), end=sqPos(m.to);
  const dir=new V3(end.x-start.x,0,end.z-start.z); if(dir.lengthSq()<1e-6)dir.set(0,0,-1); dir.normalize();
  let capG=null;
  if(m.cap){capG=meshes.get(m.cap.id); const by=E.other(m.cap.c), k=G.hist.filter(x=>x.cap&&x.cap.c===m.cap.c).length-1;
    if(capG){capG.userData.gpos.copy(gravePos(by,k)); capG.userData.grave=true; capG.userData.sq=-1;}}
  if(m.flag==='castle'){const rf=m.to===62?63:m.to===58?56:m.to===6?7:0, rt=m.to===62?61:m.to===58?59:m.to===6?5:3;
    const rg=meshes.get(before.b[rf].id); rg.userData.sq=rt; const rs=rg.position.clone(), rd=sqPos(rt), rdir=rd.clone().sub(rs).setY(0).normalize();
    rg.userData.anim=true; tween(.5,k=>{const e=ease.io(k); rg.position.lerpVectors(rs,rd,e); rg.position.y=Math.abs(Math.sin(k*16))*.02; setPose(rg,baseRotY('R',rg.userData.c),rdir,.1*Math.sin(Math.PI*e));},()=>{rg.userData.anim=false; Snd.knock(140,.4);},.3);}
  if(capG)await battle(g,capG,m,start,end); else await travel(g,start,end,dir);
  g.position.copy(end); ud.sq=m.to;
  const q0=g.quaternion.clone(), q1=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,baseRotY(ud.t,ud.c),0));
  if(!m.cap)Snd.land(); cam.shake=Math.max(cam.shake,.05);
  burst(new V3(end.x,.05,end.z),[SET.dust],14,1.1,.4,.7,-.4);
  await tw(.22,k=>{const s=1-Math.sin(Math.PI*k)*.12; g.scale.set(1+(1-s)*.6,s,1+(1-s)*.6); g.quaternion.copy(q0).slerp(q1,ease.out(k));});
  g.scale.setScalar(1); g.quaternion.copy(q1);
  focusUntil=Math.max(focusUntil===Infinity?0:focusUntil,now()+.6);
  if(m.promo)promote(g,m,()=>{ud.anim=false; done();}); else{ud.anim=false; done();}
}

function promote(g,m,done){const ud=g.userData; ud.anim=true; const p0=g.position.clone(); Snd.promo();
  const col=new THREE.Mesh(new THREE.CylinderGeometry(.42,.42,7,32,1,true),new THREE.MeshBasicMaterial({color:SET.accent,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
  col.position.set(p0.x,3.5,p0.z); scene.add(col); promoFx.push(col);
  const pl=new THREE.PointLight(SET.accent,0,6); pl.position.set(p0.x,1.2,p0.z); scene.add(pl); promoFx.push(pl);
  let swapped=false; const by=baseRotY(m.promo,ud.c);
  tween(1.1,k=>{const e=ease.io(k); g.position.y=Math.sin(Math.PI*e)*1.3; g.rotation.set(0,by+e*Math.PI*4,0);
    col.material.opacity=Math.sin(Math.PI*k)*.45; pl.intensity=Math.sin(Math.PI*k)*3;
    if(!swapped&&k>.5){swapped=true; setType(g,m.promo); burst(new V3(p0.x,1.3,p0.z),[SET.accent,'#ffffff'],60,2.4,2,1,1.5);}},
  ()=>{scene.remove(col); scene.remove(pl); g.position.copy(p0); g.rotation.set(0,by,0); Snd.land(); done();});}

function finish(){
  const o=G.over; if(G.clock)G.clock.run=null;
  let title, sub, crest=GLYPH.K, mood='draw';
  if(o.type==='mate'||o.type==='time'){
    const w=o.winner; crest=w==='w'?'♔':GLYPH.K; title=o.type==='mate'?'Checkmate!':'Flag fall!';
    if(G.mode==='ai'){if(w===G.human){mood='win'; sub=o.type==='mate'?`You beat ${botName()} with ${COLOR[w]}. ${botName()} tips their hat.`:`${botName()} ran out of time. A win is a win!`;}
      else{mood='lose'; sub=o.type==='mate'?`${botName()} found the mate. Shake hands and go again?`:'Your clock ran out. Next time, a little quicker.';}}
    else{mood='win'; sub=`${COLOR[w]} wins${o.type==='time'?' on time':''}. Well played, both of you.`;}
    if(o.type==='mate'){const s=cur(), ki=E.kingAt(s,E.other(w)), kg=meshes.get(s.b[ki].id); if(kg)topple(kg,w);}
  } else {title='Draw';
    sub={stalemate:'Stalemate. The king has no legal move but isn\'t in check.',fifty:'Fifty moves without a capture or pawn move.',repetition:'The same position appeared three times.',material:'Neither side has enough material left to mate.'}[o.type]||'The game ended in a draw.';}
  if(o.type==='mate')say(G.mode==='2p'?'mate2p':mood==='win'?'win':'lose',{bot:botName(),w:COLOR[o.winner]});
  else if(o.type==='time')say('flag'); else say('draw');
  setTimeout(()=>{if(mood==='win'){Snd.win(); confetti();} else if(mood==='lose')Snd.lose(); else Snd.draw();},o.type==='mate'?900:100);
  setTimeout(()=>{$('overTitle').textContent=title; $('overSub').textContent=sub; $('overCrest').textContent=crest+VS; $('overRematch').hidden=G.mode==='2p'; $('overVeil').hidden=false; (G.mode==='2p'?$('overNew'):$('overRematch')).focus();},o.type==='mate'?2300:600);
  renderHUD(); renderMarks();
}
function topple(g,winner){const ud=g.userData; ud.anim=true; const q0=g.quaternion.clone(), dir=new V3(winner==='w'?0:0,0,winner==='w'?-1:1);
  const axis=new V3(dir.z,0,-dir.x).normalize(), qa=new THREE.Quaternion();
  cam.g.tx=g.position.x*.7; cam.g.tz=g.position.z*.7; cam.g.r=cam.fitR*.62; cam.g.phi=1.05; cam.auto=false;
  tween(1.4,k=>{qa.setFromAxisAngle(axis,ease.bounce(k)*1.42); g.quaternion.copy(q0).premultiply(qa); g.position.y=ease.bounce(k)*.12;},()=>{Snd.knock(140,.5); burst(g.position.clone().setY(.1),[SET.dust],24,1.6,.6,.9,-.3);},.5);}

function maybeAI(){
  if(!G||G.over||G.mode!=='ai'||busy)return; const s=cur(); if(s.turn===G.human)return;
  thinking=true; renderHUD();
  if(G.hist.length>1&&Math.random()<.25)say('think',{bot:botName()});
  const token=G.token, ply=G.hist.length, t0=performance.now();
  ask(s,G.level).then(res=>{const wait=Math.max(0,560-(performance.now()-t0));
    setTimeout(()=>{if(!G||G.token!==token||G.hist.length!==ply||G.over)return;
      thinking=false; const m=res&&findMove(res.from,res.to,res.promo); if(m)doMove(m); else renderHUD();},wait);});
}

/* ---- clock ---- */
function startTick(){clearInterval(tickTimer); tickTimer=setInterval(()=>{
  if(!G||!G.clock||G.over||!G.clock.run)return; const c=G.clock, t=performance.now(); c[c.run]-=t-c.last; c.last=t;
  if(c[c.run]<=0){c[c.run]=0; G.token++; thinking=false; G.over={type:'time',winner:E.other(c.run)}; finish();}
  renderClocks();},100);}
function fmt(ms){ms=Math.max(0,ms); if(ms<10000)return (ms/1000).toFixed(1); const s=Math.ceil(ms/1000); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}

/* ---- marks ---- */
let checkPulse=0;
function renderMarks(hideTargets){
  dots.forEach(d=>d.visible=false); rings.forEach(d=>d.visible=false); selMark.visible=false;
  if(!hideTargets&&sel!==null){place(selMark,sel); let di=0,ri=0; for(const m of targets){if(m.cap){if(ri<rings.length)place(rings[ri++],m.to);} else if(di<dots.length)place(dots[di++],m.to);}}
  const last=G.hist.length?G.hist[G.hist.length-1].m:null;
  lastMarks.forEach(m=>m.visible=false); if(last){place(lastMarks[0],last.from); place(lastMarks[1],last.to);}
  const s=cur(); if(E.inCheck(s,s.turn)){const k=E.kingAt(s,s.turn); place(checkMark,k); const p=sqPos(k); checkLight.position.set(p.x,1,p.z);} else {checkMark.visible=false; checkLight.intensity=0;}
}
function clearHint(){if(hintObj){hintObj.forEach(o=>scene.remove(o)); hintObj=null;}}
function showHint(m){clearHint(); const a=sqPos(m.from), b=sqPos(m.to); a.y=b.y=.12;
  const mid=a.clone().lerp(b,.5); mid.y=1.2+a.distanceTo(b)*.12;
  const tube=new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a,mid,b),48,.035,8),new THREE.MeshBasicMaterial({color:SET.accent,transparent:true,opacity:.85,depthWrite:false,blending:THREE.AdditiveBlending}));
  const p=cur().b[m.from], ghost=new THREE.Group(), gm=new THREE.MeshBasicMaterial({color:SET.accent,transparent:true,opacity:.28,depthWrite:false,blending:THREE.AdditiveBlending});
  for(const part of GEO[m.promo||p.t])ghost.add(new THREE.Mesh(part.g,gm)); ghost.position.copy(sqPos(m.to)); ghost.rotation.y=baseRotY(p.t,p.c);
  scene.add(tube,ghost); hintObj=[tube,ghost];}

/* ================= HUD ================= */
function material(color){return G.hist.filter(h=>h.cap&&h.cap.c!==color).reduce((a,h)=>a+E.VAL[h.cap.t],0);}
function playerHTML(color){
  const s=cur(), active=!G.over&&s.turn===color; let name, small='';
  if(G.mode==='ai'){if(color===G.human){name='You'; small=COLOR[color];} else {name=botName(); small=BOTS[G.level].lvl+' · '+COLOR[color];}}
  else name=COLOR[color];
  const caps=G.hist.filter(h=>h.cap&&h.cap.c!==color).map(h=>h.cap.t).sort((a,b)=>E.VAL[b]-E.VAL[a]);
  const diff=material(color)-material(E.other(color));
  const think=thinking&&isAI(color)&&active?'<span class="dots" aria-label="thinking"><i></i><i></i><i></i></span>':'';
  return {active,html:`<div class="avatar ${color}" aria-hidden="true">${GLYPH.K}${VS}</div>
    <div class="pinfo"><div class="pname">${escapeHtml(name)}${small?` <small>${escapeHtml(small)}</small>`:''} ${think}</div>
    <div class="tray">${caps.map(t=>`<span>${GLYPH[t]}${VS}</span>`).join('')}${diff>0?`<span class="adv">+${Math.round(diff/100)}</span>`:''}</div></div>
    ${G.clock?`<div class="clock" data-c="${color}">${fmt(G.clock[color])}</div>`:''}`};}
function renderHUD(){
  const bottom=G.mode==='2p'?'w':G.human, top=E.other(bottom);
  for(const [el,c] of [[$('pOpp'),top],[$('pYou'),bottom]]){const r=playerHTML(c); el.innerHTML=r.html; el.classList.toggle('active',r.active);}
  renderClocks();
  const s=cur(); let t;
  if(G.over)t=G.over.winner?`${COLOR[G.over.winner]} wins`:'Draw';
  else if(G.mode==='ai')t=s.turn===G.human?(E.inCheck(s,s.turn)?'Check! Your move':'Your move'):`${botName()} is thinking`;
  else t=`${COLOR[s.turn]} to move`+(E.inCheck(s,s.turn)?' · Check!':'');
  $('statusTxt').textContent=t;
  $('modeTxt').textContent=(G.mode==='ai'?`vs ${botName()}`:'Two players')+(G.clock?` · ${G.clockCfg}`:'');
  $('undoBtn').disabled=!G.hist.length;
  $('hintBtn').disabled=!!G.over||thinking||(G.mode==='ai'&&s.turn!==G.human);
  const h=G.hist, box=$('moves');
  if(!h.length)box.innerHTML='<div class="empty">No moves yet. White opens.</div>';
  else{let out=''; for(let i=0;i<h.length;i+=2)out+=`<div class="n">${i/2+1}.</div><div class="m${i===h.length-1?' cur':''}">${h[i].san}</div><div class="m${i+1===h.length-1?' cur':''}">${h[i+1]?h[i+1].san:''}</div>`;
    box.innerHTML=out; box.scrollTop=box.scrollHeight;}
  $('plyTxt').textContent=h.length?`move ${Math.ceil(h.length/2)}`:'';
}
function renderClocks(){if(!G.clock)return; document.querySelectorAll('.clock').forEach(el=>{const c=el.dataset.c; el.textContent=fmt(G.clock[c]); el.classList.toggle('low',G.clock[c]<20000&&G.clock.run===c);});}

/* ================= Interaction ================= */
const canvas=$('gl'), ray=new THREE.Raycaster(), ndc=new THREE.Vector2();
const plane0=new THREE.Plane(new V3(0,1,0),0), planeDrag=new THREE.Plane(new V3(0,1,0),-.6), hitV=new V3();
function setRay(e){const r=canvas.getBoundingClientRect(); ndc.set(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1); ray.setFromCamera(ndc,camera);}
function sqAt(x,z){if(Math.abs(x)>=4||Math.abs(z)>=4)return -1; return Math.floor(z+4)*8+Math.floor(x+4);}
function pickSquare(){
  const objs=[]; for(const g of meshes.values())if(!g.userData.grave&&!g.userData.anim)objs.push(g);
  const hit=ray.intersectObjects(objs,true)[0];
  if(hit){let o=hit.object; while(o&&!o.userData.id)o=o.parent; if(o&&o.userData.sq>=0)return o.userData.sq;}
  return ray.ray.intersectPlane(plane0,hitV)?sqAt(hitV.x,hitV.z):-1;}
const lampHit=()=>ray.intersectObjects([shade,bulb,shadeCap],false).length>0;
const pieceAt=i=>{for(const g of meshes.values())if(g.userData.sq===i&&!g.userData.grave)return g; return null;};
function canMove(){return G&&!G.over&&!thinking&&!busy&&!(G.mode==='ai'&&cur().turn!==G.human)&&$('promoVeil').hidden;}
function select(i){sel=i; targets=E.legal(cur()).filter(m=>m.from===i); renderMarks(); Snd.pick();
  if(!targets.length){say('pinned'); wiggle(i);}}
function deselect(){sel=null; targets=[]; renderMarks();}
function wiggle(i){const g=pieceAt(i); if(g)g.userData.wig=now();}
function tryMove(from,to){
  if(!canMove())return false;
  const c=E.legal(cur()).filter(m=>m.from===from&&m.to===to); if(!c.length)return false;
  if(c.length>1){askPromo(cur().turn).then(t=>doMove(c.find(x=>x.promo===t)||c[0])); return true;}
  doMove(c[0]); return true;}
function swingLamp(){lampState.vx+=(Math.random()-.5)*.9; lampState.vz+=(Math.random()<.5?-1:1)*(.5+Math.random()*.5); Snd.lamp(); if(Math.random()<.6)say('lamp');}

const pointers=new Map(); let gesture=null; const dragPt=new V3();
canvas.addEventListener('pointerdown',e=>{
  Snd.ensure(); try{canvas.setPointerCapture(e.pointerId);}catch(_){} pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){if(gesture&&gesture.type==='piece'){const g=pieceAt(gesture.i); if(g)g.userData.dragged=false;}
    const [a,b]=[...pointers.values()]; gesture={type:'pinch',d0:Math.hypot(a.x-b.x,a.y-b.y),r0:cam.g.r}; return;}
  if(pointers.size>2)return;
  setRay(e);
  if(lampHit()){swingLamp(); gesture={type:'none'}; return;}
  const i=pickSquare(), s=cur();
  if(canMove()&&i>=0){
    if(sel!==null&&targets.some(m=>m.to===i)){tryMove(sel,i); gesture={type:'none'}; return;}
    const p=s.b[i]; if(p&&p.c===s.turn){const was=sel===i; if(!was)select(i); gesture={type:'piece',i,was,x:e.clientX,y:e.clientY,started:false}; return;}
  }
  gesture={type:'orbit',x:e.clientX,y:e.clientY,moved:false,tap:i,th0:cam.g.theta,ph0:cam.g.phi};
  canvas.style.cursor='grabbing';
});
canvas.addEventListener('pointermove',e=>{
  if(pointers.has(e.pointerId))pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  wake();
  if(!gesture){setRay(e); if(ray.ray.intersectPlane(plane0,hitV)){pointerWorld.set(hitV.x,.55,hitV.z); pointerActive=Math.abs(hitV.x)<6&&Math.abs(hitV.z)<6;} const lh=lampHit(); const i=lh?-1:pickSquare(); setHover(i);
    const s=G&&cur(), own=i>=0&&canMove()&&s.b[i]&&s.b[i].c===s.turn, tgt=sel!==null&&targets.some(m=>m.to===i);
    canvas.style.cursor=lh||own||tgt?'pointer':'grab'; return;}
  if(gesture.type==='pinch'){const [a,b]=[...pointers.values()]; if(!a||!b)return; cam.g.r=THREE.MathUtils.clamp(gesture.r0*gesture.d0/Math.max(20,Math.hypot(a.x-b.x,a.y-b.y)),7,Math.max(34,cam.fitR*1.75)); return;}
  if(gesture.type==='piece'){
    if(!gesture.started){if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<6)return; gesture.started=true; const g=pieceAt(gesture.i); if(g){g.userData.dragged=true; dragPt.copy(g.position);}}
    setRay(e); if(ray.ray.intersectPlane(planeDrag,hitV)){dragPt.set(THREE.MathUtils.clamp(hitV.x,-4.3,4.3),.6,THREE.MathUtils.clamp(hitV.z,-4.3,4.3)); pointerWorld.copy(dragPt); pointerActive=true;}
    const t=sqAt(dragPt.x,dragPt.z); setHover(targets.some(m=>m.to===t)?t:-1); return;}
  if(gesture.type==='orbit'){const dx=e.clientX-gesture.x, dy=e.clientY-gesture.y; if(Math.hypot(dx,dy)>4)gesture.moved=true;
    if(gesture.moved){cam.g.theta=gesture.th0-dx*.006; cam.g.phi=THREE.MathUtils.clamp(gesture.ph0-dy*.005,.03,1.38); cam.auto=false;}}
});
function endPointer(e,cancel){
  pointers.delete(e.pointerId); const gs=gesture; if(!gs)return;
  if(gs.type==='pinch'){if(pointers.size===0)gesture=null; return;}
  gesture=null; canvas.style.cursor='grab';
  if(gs.type==='piece'){
    const g=pieceAt(gs.i);
    if(!gs.started){if(gs.was)deselect(); return;}
    if(g)g.userData.dragged=false; setHover(-1);
    const to=cancel?-1:sqAt(dragPt.x,dragPt.z);
    if(to>=0&&to!==gs.i&&targets.some(m=>m.to===to)){tryMove(gs.i,to); return;}
    if(to>=0&&to!==gs.i){Snd.nope(); say('illegal');}
    return;}
  if(gs.type==='orbit'&&!gs.moved&&!cancel){
    const s=cur(), p=gs.tap>=0?s.b[gs.tap]:null;
    if(sel!==null){deselect(); if(gs.tap>=0&&!p){Snd.nope();}}
    if(p&&G&&!G.over){wiggle(gs.tap); if(G.mode==='ai'&&p.c!==G.human)say('notyours'); Snd.knock(300,.12);}
  }
}
canvas.addEventListener('pointerup',e=>endPointer(e,false));
canvas.addEventListener('pointercancel',e=>endPointer(e,true));
canvas.addEventListener('pointerleave',()=>{pointerActive=false; if(!gesture)setHover(-1);});
canvas.addEventListener('pointerdown',wake,true);
canvas.addEventListener('wheel',e=>{e.preventDefault(); cam.g.r=THREE.MathUtils.clamp(cam.g.r*(1+Math.sign(e.deltaY)*Math.min(.15,Math.abs(e.deltaY)*.0012)),7,Math.max(34,cam.fitR*1.75));},{passive:false});
function setHover(i){hoverSq=i; if(i>=0){place(hoverMark,i);} else hoverMark.visible=false;}
addEventListener('keydown',e=>{wake(); if(e.key==='Escape'&&sel!==null)deselect();});

/* ---- typed moves ---- */
function playTypedMove(){Snd.ensure(); const inp=$('moveInput'), raw=inp.value.trim(); if(!raw)return;
  if(!canMove()){if(thinking)say('think',{bot:botName()}); else say('wait'); return;}
  const s=cur(), all=E.legal(s), clean=raw.replace(/[+#!?\s]/g,'').replace(/0/g,'O');
  let m=all.find(x=>E.san(s,x,all).replace(/[+#]/g,'')===clean);
  if(!m){const u=clean.toLowerCase().match(/^([a-h][1-8])-?([a-h][1-8])=?([qrbn])?$/); if(u){const f=(8-+u[1][1])*8+'abcdefgh'.indexOf(u[1][0]), t=(8-+u[2][1])*8+'abcdefgh'.indexOf(u[2][0]); m=all.find(x=>x.from===f&&x.to===t&&(x.promo||'q')===(u[3]||'q').toUpperCase());}}
  if(!m){const lc=all.filter(x=>E.san(s,x,all).replace(/[+#]/g,'').toLowerCase()===clean.toLowerCase()); if(lc.length===1)m=lc[0];}
  if(!m){say('badtype',{t:raw}); Snd.nope(); return;}
  inp.value=''; sel=m.from; doMove(m);}
$('playMoveBtn').addEventListener('click',e=>{e.preventDefault(); playTypedMove();});
$('moveInput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault(); playTypedMove();}});
$('moveForm').addEventListener('submit',e=>{e.preventDefault(); playTypedMove();});

/* ---- promotion picker ---- */
function askPromo(color){return new Promise(res=>{const row=$('promoRow'); row.innerHTML='';
  for(const t of 'QRBN'){const b=document.createElement('button'); b.type='button'; b.className=color; b.innerHTML=`<span class="g">${GLYPH[t]}${VS}</span>`; b.setAttribute('aria-label',PNAME[t]);
    b.onclick=()=>{$('promoVeil').hidden=true; res(t);}; row.appendChild(b);}
  $('promoVeil').hidden=false; row.firstChild.focus();});}

/* ---- buttons ---- */
$('undoBtn').onclick=()=>{
  if(!G.hist.length)return; Snd.ensure(); G.token++; thinking=false;
  let n=1; if(G.mode==='ai'){n=cur().turn===G.human?2:1;} n=Math.min(n,G.hist.length);
  for(let k=0;k<n;k++){G.states.pop(); G.hist.pop(); G.keys.pop();}
  G.over=null; $('overVeil').hidden=true; sel=null; targets=[]; clearHint(); cancelAll();
  if(G.clock){G.clock.run=G.hist.length?cur().turn:null; G.clock.last=performance.now();}
  syncPieces('arc'); applyCam(settings.cam); renderHUD(); renderMarks(); say('undo'); Snd.whoosh(.5);
  busy++; tween(.8,()=>{},()=>{busy=Math.max(0,busy-1); maybeAI();});
};
$('hintBtn').onclick=()=>{
  if(!canMove())return; Snd.ensure(); const s=cur(), token=G.token, ply=G.hist.length; $('hintBtn').disabled=true;
  ask(s,1).then(r=>{if(G.token!==token||G.hist.length!==ply||!r)return; const m=findMove(r.from,r.to,r.promo); if(!m)return;
    showHint(m); say('hint',{san:E.san(s,m,E.legal(s))}); Snd.tone(988,0,.2,'sine',.08); renderHUD();});
};
$('flipBtn').onclick=()=>{Snd.ensure(); cam.g.theta+=Math.PI; Snd.whoosh(.6);};
$('aliveBtn').onclick=()=>{Snd.ensure(); settings.alive=!settings.alive; saveSettings(); $('aliveBtn').setAttribute('aria-pressed',settings.alive); if(!settings.alive)sleeping=false; say('alive',{k:settings.alive?'on':'off'});};
function syncBattleBtn(){$('battleBtn').setAttribute('aria-pressed',!!settings.battle);}
$('battleBtn').onclick=()=>{Snd.ensure(); settings.battle=!settings.battle; saveSettings(); syncBattleBtn(); if(!settings.battle)restoreCam(); say('battle',{k:settings.battle?'on':'off'});};
$('camBtn').onclick=()=>{Snd.ensure(); const i=CAMS.findIndex(c=>c.id===settings.cam); applyCam(CAMS[(i+1)%CAMS.length].id,true); saveSettings(); Snd.whoosh(.5);};
document.querySelectorAll('[data-set]').forEach(b=>b.onclick=()=>{Snd.ensure(); if(settings.set!==b.dataset.set){applySet(b.dataset.set); saveSettings(); Snd.tone(660,0,.25,'sine',.08); Snd.tone(990,.08,.3,'sine',.06);}});
function openNew(){const f=$('newForm'); f.elements.mode.value=settings.mode; f.elements.level.value=String(settings.level); f.elements.side.value=settings.side; f.elements.clock.value=settings.clock;
  syncForm(); $('startError').hidden=true; $('newVeil').hidden=false; f.querySelector('input:checked').focus();}
function syncForm(){
  const ai=$('newForm').elements.mode.value==='ai';
  $('levelSet').hidden=!ai;
  $('sideSet').hidden=!ai;
  $('startError').hidden=true;
}
$('newBtn').onclick=()=>{Snd.ensure(); openNew();};
$('newForm').addEventListener('change',syncForm);
$('newCancel').onclick=()=>{$('newVeil').hidden=true;};
function startSetup(){
  const f=$('newForm').elements;
  if(!['ai','2p'].includes(f.mode.value)||!NEW_CLOCKS.includes(f.clock.value)){
    $('startError').textContent='Choose an opponent and a clock.';
    $('startError').hidden=false;
    return;
  }
  settings.mode=f.mode.value;
  settings.level=+f.level.value;
  settings.side=f.side.value;
  settings.clock=f.clock.value;
  saveSettings();
  $('newVeil').hidden=true;
  newGame(settings);
}
$('startBtn').addEventListener('click',e=>{e.preventDefault(); startSetup();});
$('newForm').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName!=='BUTTON'){e.preventDefault(); startSetup();}});
$('newForm').addEventListener('submit',e=>{e.preventDefault(); startSetup();});
$('overLook').onclick=()=>{$('overVeil').hidden=true;};
$('overNew').onclick=()=>{$('overVeil').hidden=true; openNew();};
$('overRematch').onclick=()=>{
  if(G.mode!=='ai')return;
  const cfg=Object.assign({},settings,{mode:'ai',level:G.level,clock:newClock(G.clockCfg),side:E.other(G.human)});
  newGame(cfg);
};
document.querySelectorAll('.veil').forEach(v=>v.addEventListener('pointerdown',e=>{if(e.target===v&&v.id!=='promoVeil')v.hidden=true;}));
$('soundBtn').onclick=()=>{settings.sound=!settings.sound; saveSettings(); $('soundBtn').setAttribute('aria-pressed',settings.sound); Snd.ensure(); Snd.knock(300,.3);};
$('movesToggle').onclick=()=>{const r=$('rail'); r.classList.toggle('show-moves'); $('movesToggle').setAttribute('aria-expanded',r.classList.contains('show-moves')); layout();};
/* ---- living faces: eyes, brows, gaze, moods, naps ---- */
const scleraGeo=new THREE.SphereGeometry(.05,16,12), pupilGeo=new THREE.SphereGeometry(.027,12,10), glintGeo=new THREE.SphereGeometry(.009,8,6), browGeo=new THREE.BoxGeometry(.078,.017,.017);
const EYE={P:{y:.665,R:.138,sp:.055,s:1},R:{y:.76,R:.3,sp:.088,s:1.2},B:{y:.79,R:.184,sp:.062,s:1},Q:{y:.885,R:.187,sp:.068,s:1.05},K:{y:.93,R:.199,sp:.072,s:1.1}};
function makeEye(side){const e=new THREE.Group(); e.userData.rig=true;
  const w=new THREE.Mesh(scleraGeo); w.userData.role='sclera';
  const p=new THREE.Mesh(pupilGeo); p.userData.role='pupil'; p.position.z=.032;
  const gl=new THREE.Mesh(glintGeo); gl.userData.role='glint'; gl.position.set(.009,.011,.022); p.add(gl);
  const lid=new THREE.Group(); lid.add(w,p); e.add(lid);
  const brow=new THREE.Mesh(browGeo); brow.userData.role='brow'; brow.position.set(0,.078,.035); brow.scale.setScalar(.001); e.add(brow);
  Object.assign(e.userData,{lid,pupil:p,brow,side}); return e;}
function buildFace(g,t){const face=new THREE.Group(); face.userData.rig=true; const eyes=[];
  if(t==='N'){face.position.set(.2,.9,0); for(const sz of [1,-1]){const e=makeEye(-sz); e.position.z=.148*sz; if(sz<0)e.rotation.y=Math.PI; face.add(e); eyes.push(e);}}
  else{const c=EYE[t]; face.position.y=c.y; const z=Math.sqrt(c.R*c.R-c.sp*c.sp)-.014; for(const sx of [-1,1]){const e=makeEye(sx); e.position.set(sx*c.sp,0,z); e.scale.setScalar(c.s); face.add(e); eyes.push(e);}}
  g.add(face); Object.assign(g.userData,{face,eyes,blinkAt:now()+1+Math.random()*4,blinkT:-1,faceYaw:0,phase:g.userData.phase??Math.random()*10,gazeUntil:0,gaze:null});}
function paintFace(g){g.traverse(o=>{const r=o.userData.role; if(r)o.material=T[r];});}

let pointerWorld=new V3(0,.5,0), pointerActive=false, focusObj=null, focusUntil=0, lastActive=performance.now()/1000, sleeping=false;
const lookV=new V3(), faceW=new V3(), eyeV=new V3();
const MOOD={calm:{open:1,wide:1,pup:1,brow:0,tilt:0},angry:{open:.6,wide:1.02,pup:1,brow:1,tilt:.5},scared:{open:1.3,wide:1.22,pup:.6,brow:1,tilt:-.45},
  happy:{open:.3,wide:1.06,pup:1,brow:0,tilt:0},sad:{open:.45,wide:1,pup:1,brow:1,tilt:-.3},sleep:{open:.06,wide:1,pup:1,brow:0,tilt:0},dizzy:{open:1.1,wide:1.12,pup:.8,brow:0,tilt:0}};
function liveSets(){const capIds=sel!==null?new Set(targets.filter(m=>m.cap).map(m=>m.cap.id)):null; let kingId=null;
  if(G&&!G.over){const s=cur(); if(E.inCheck(s,s.turn))kingId=s.b[E.kingAt(s,s.turn)].id;} return {capIds,kingId};}
function moodOf(ud,t,L){
  if(ud.phys)return 'dizzy';
  if(ud.grave)return 'sad';
  if(sleeping)return 'sleep';
  if(ud.startle>t)return 'scared';
  if(ud.happyUntil>t)return 'happy';
  if(ud.attacking||sel===ud.sq||ud.flex)return 'angry';
  if(ud.fear||ud.nervous||ud.id===L.kingId||(L.capIds&&L.capIds.has(ud.id))||ud.scaredUntil>t)return 'scared';
  if(hoverSq===ud.sq&&G&&canMove()&&cur().b[ud.sq]&&cur().b[ud.sq].c===cur().turn)return 'happy';
  return 'calm';}
function lookPoint(g,ud,t,L,out){
  if(focusObj&&t<focusUntil&&focusObj!==g)return out.copy(focusObj.position).setY(focusObj.position.y+.6);
  if(sel===ud.sq&&!ud.grave)return pointerActive?out.copy(pointerWorld):out.copy(camera.position);
  if(L.capIds&&L.capIds.has(ud.id)&&sel!==null)return out.copy(sqPos(sel)).setY(.8);
  if(ud.grave)return out.set(0,.4,0);
  if(hoverSq===ud.sq)return out.copy(camera.position);
  if(pointerActive&&Math.hypot(pointerWorld.x-g.position.x,pointerWorld.z-g.position.z)<2.6)return out.copy(pointerWorld);
  if(t>ud.gazeUntil){ud.gazeUntil=t+1.8+Math.random()*4;
    const r=Math.random(), mine=G&&cur().turn===ud.c;
    if(r<(mine?.72:.6))ud.gaze=camera;
    else{const near=[...meshes.values()].filter(o=>o!==g&&!o.userData.grave&&Math.hypot(o.position.x-g.position.x,o.position.z-g.position.z)<(r<.88?2.6:9));
      ud.gaze=near[Math.floor(Math.random()*near.length)]||camera;}}
  const o=ud.gaze||camera; out.copy(o.position); if(o!==camera)out.y+=.6; return out;}
function updateFaces(t,dt){
  const alive=settings.alive, L=liveSets(), k=1-Math.exp(-dt*12);
  for(const g of meshes.values()){const ud=g.userData; if(!ud.face)continue; ud.face.visible=alive; if(!alive)continue;
    const mood=moodOf(ud,t,L), M=MOOD[mood];
    if(t>ud.blinkAt){ud.blinkT=t; ud.blinkAt=t+(mood==='scared'?.7:1.8)+Math.random()*4; if(Math.random()<.18)ud.blinkAt=t+.22;}
    let bl=1; if(ud.blinkT>=0){const a=t-ud.blinkT; if(a<.15)bl=Math.abs(Math.cos(Math.PI*a/.15)); else ud.blinkT=-1;}
    lookPoint(g,ud,t,L,lookV);
    if(ud.t!=='N'){ud.face.getWorldPosition(faceW); const want=Math.atan2(lookV.x-faceW.x,lookV.z-faceW.z)-g.rotation.y;
      ud.faceYaw+=angDiff(ud.faceYaw,want)*(1-Math.exp(-dt*(mood==='scared'?12:6))); ud.face.rotation.y=ud.faceYaw;}
    for(const e of ud.eyes){const lid=e.userData.lid, p=e.userData.pupil, br=e.userData.brow;
      lid.scale.x+=(M.wide-lid.scale.x)*k; lid.scale.z=lid.scale.x;
      const open=Math.max(.05,M.open*bl); lid.scale.y=bl<1?open:lid.scale.y+(open-lid.scale.y)*Math.min(1,k*1.6);
      if(mood==='dizzy')p.position.set(Math.cos(t*16+e.userData.side)*.018,Math.sin(t*16)*.018,.032);
      else{eyeV.copy(lookV); e.worldToLocal(eyeV); eyeV.normalize(); p.position.set(THREE.MathUtils.clamp(eyeV.x,-.85,.85)*.021,THREE.MathUtils.clamp(eyeV.y,-.85,.85)*.021,.032);}
      p.scale.setScalar(p.scale.x+(M.pup-p.scale.x)*k);
      const bs=br.scale.x+(M.brow-br.scale.x)*k; br.scale.setScalar(Math.max(.001,bs)); br.visible=bs>.02;
      br.rotation.z+=(e.userData.side*M.tilt-br.rotation.z)*k; br.position.y+=((mood==='scared'?.095:.078)-br.position.y)*k;}
  }
}
// naps
const zTex=(()=>{const [c,x]=cnv(64,64); x.fillStyle='#fff'; x.font='800 48px "Bricolage Grotesque", sans-serif'; x.textAlign='center'; x.textBaseline='middle'; x.fillText('z',32,32); return tex(c);})();
const zs=[...Array(10)].map(()=>{const s=new THREE.Sprite(new THREE.SpriteMaterial({map:zTex,transparent:true,depthWrite:false})); s.visible=false; scene.add(s); return s;});
function zzz(){const z=zs.find(s=>!s.visible), arr=[...meshes.values()].filter(g=>!g.userData.grave&&!g.userData.anim); if(!z||!arr.length)return;
  const g=arr[Math.floor(Math.random()*arr.length)]; z.position.copy(g.position).setY(1.25); Object.assign(z.userData,{t:now(),x:z.position.x}); z.material.color.set(SET.accent); z.visible=true;}
function updateZ(t,dt){for(const z of zs){if(!z.visible)continue; const a=t-z.userData.t; if(a>2.4||(!sleeping&&a>.1)){z.visible=false; continue;}
  z.position.y+=dt*.45; z.position.x=z.userData.x+Math.sin(a*3)*.15; z.material.opacity=Math.min(1,a*4)*(1-a/2.4); z.scale.setScalar(.18+a*.14);}}
function wake(){lastActive=performance.now()/1000; if(!sleeping)return; sleeping=false;
  for(const g of meshes.values()){const ud=g.userData; if(ud.grave||ud.anim)continue; ud.startle=now()+.8; ud.bump=now()+Math.random()*.15; ud.bumpAmt=.2;}
  say('wake'); Snd.tone(988,0,.15,'triangle',.08); Snd.tone(1319,.07,.2,'triangle',.07);}
function napCheck(rt,rdt){
  if(!sleeping&&settings.alive&&G&&!G.over&&!busy&&!thinking&&!gesture&&$('newVeil').hidden&&rt-lastActive>25){sleeping=true; say('sleep'); Snd.tone(392,0,.6,'sine',.05); Snd.tone(330,.3,.8,'sine',.05);}
  if(sleeping&&Math.random()<rdt*1.8)zzz();}
// team reactions around a capture
function crowdReact(capG,m){const cp=capG.position;
  for(const o of meshes.values()){const u=o.userData; if(u.anim||u.grave||o===capG)continue; const d=Math.hypot(o.position.x-cp.x,o.position.z-cp.z); if(d>3.4)continue;
    if(u.c===m.cap.c){u.scaredUntil=now()+1.7; u.nervous=now()+d*.05;}
    else{u.happyUntil=now()+1.7; u.bump=now()+.15+Math.random()*.3; u.bumpAmt=.15;}}}

/* ================= Loop ================= */
let lastT=performance.now()/1000, hidden=false, idleT=3;
document.addEventListener('visibilitychange',()=>{hidden=document.hidden; lastT=performance.now()/1000;});
function updatePieces(dt,t){const k=1-Math.exp(-dt*14);
  const capIds=sel!==null?new Set(targets.filter(m=>m.cap).map(m=>m.cap.id)):null;
  let kingId=null; if(G&&!G.over){const s=cur(); if(E.inCheck(s,s.turn)){const ki=E.kingAt(s,s.turn); kingId=s.b[ki].id;}}
  for(const g of meshes.values()){const ud=g.userData; if(ud.anim){ud.ly=null; continue;}
    const by=baseRotY(ud.t,ud.c);
    if(ud.dragged){g.position.lerp(dragPt,1-Math.exp(-dt*22)); const vx=(dragPt.x-g.position.x), vz=(dragPt.z-g.position.z); g.rotation.set(THREE.MathUtils.clamp(vz*.6,-.5,.5),by,THREE.MathUtils.clamp(-vx*.6,-.5,.5)); ud.ly=null; continue;}
    if(ud.ly==null){ud.ly=g.position.y; ud.ls=g.scale.x;}
    const target=ud.grave?ud.gpos:sqPos(ud.sq);
    const selected=!ud.grave&&sel===ud.sq, hov=!ud.grave&&hoverSq===ud.sq&&canMove()&&cur().b[ud.sq]&&cur().b[ud.sq].c===cur().turn;
    const lift=selected?.42+Math.sin(t*3.2)*.05:hov?.08:0;
    let hop=0, rx=0, ry=selected?Math.sin(t*1.7)*.18:0, rz=0, mul=1;
    if(!ud.grave&&(ud.fear||(capIds&&capIds.has(ud.id))||ud.id===kingId)){const ph=ud.id.charCodeAt(1)*7+ud.id.charCodeAt(2); const amp=ud.id===kingId?.06:.045; rz+=Math.sin(t*41+ph)*amp; rx+=Math.sin(t*33+ph*2)*amp*.8;}
    if(settings.alive&&!ud.grave)rz+=Math.sin(t*.9+(ud.phase||0))*(sleeping?.035:.012);
    if(ud.wig){const a=t-ud.wig; if(a<.6)rz+=Math.sin(a*30)*.18*(1-a/.6); else ud.wig=0;}
    if(ud.nervous){const a=t-ud.nervous; if(a<.9)rz+=Math.sin(a*36)*.1*(1-a/.9); else ud.nervous=0;}
    if(ud.bump){const a=t-ud.bump; if(a>=0&&a<.42)hop+=Math.sin(Math.PI*a/.42)*ud.bumpAmt; else if(a>=.42)ud.bump=0;}
    if(ud.idle){const a=t-ud.idle; if(a<1.2){if(ud.t==='N')rz+=Math.sin(Math.PI*a/1.2)*.32; else{if(a<.45)hop+=Math.sin(Math.PI*a/.45)*.09; ry+=Math.sin(a*11)*.16*(1-a/1.2);}} else ud.idle=0;}
    if(ud.flex){const a=t-ud.flex; if(a<.5)mul=1+Math.sin(Math.PI*a/.5)*.13; else ud.flex=0;}
    g.position.x+=(target.x-g.position.x)*k; g.position.z+=(target.z-g.position.z)*k;
    ud.ly+=(target.y+lift-ud.ly)*k; g.position.y=ud.ly+hop;
    ud.ls+=((ud.grave?.8:1)-ud.ls)*k; const brth=settings.alive?Math.sin(t*(sleeping?1.3:ud.c===cur().turn?2.8:2.1)+(ud.phase||0))*(sleeping?.03:.016):0;
    g.scale.set(ud.ls*mul*(1-brth*.5),ud.ls*mul*(1+brth),ud.ls*mul*(1-brth*.5));
    g.rotation.set(rx,by+ry,rz);
    const glow=selected?.38:hov?.22:ud.flex?.3:0; ud.glow+=(glow-ud.glow)*k; if(ud.mat)ud.mat.emissiveIntensity=ud.mat.userData.baseEI+ud.glow*(SET.neon?1.4:1);}
}
function updateLamp(dt){const s=lampState; s.vx+=(-s.ax*3.2-s.vx*.35)*dt; s.vz+=(-s.az*3.2-s.vz*.35)*dt; s.ax+=s.vx*dt; s.az+=s.vz*dt; lamp.rotation.x=s.ax; lamp.rotation.z=s.az;}
function frame(){requestAnimationFrame(frame); if(hidden)return;
  const rt=performance.now()/1000, rdt=Math.min(.1,rt-lastT); lastT=rt;
  if(slowT>0){slowT-=rdt; timeScale+=(.2-timeScale)*Math.min(1,rdt*20);} else timeScale+=(1-timeScale)*Math.min(1,rdt*5);
  const dt=rdt*timeScale; gameT+=dt; const t=gameT;
  idleT-=rdt; if(idleT<=0){idleT=2+Math.random()*3.5; if(settings.alive&&!sleeping&&!busy&&!gesture&&G&&!G.over&&!reduced){const list=[...meshes.values()].filter(g=>!g.userData.anim&&!g.userData.grave&&g.userData.sq!==sel); const g=list[Math.floor(Math.random()*list.length)]; if(g)g.userData.idle=now();}}
  napCheck(rt,rdt);
  updateTweens(); updatePhys(dt); updateCamera(rdt); updatePieces(dt,t); updateFaces(t,rdt); updateZ(t,rdt); updateFx(dt); updateMotes(t); updateConf(dt,t); updateLamp(dt);
  const pulse=.5+.5*Math.sin(t*4);
  dotMat.opacity=.6+.3*pulse; ringMat.opacity=.55+.35*pulse; dots.forEach(d=>d.scale.setScalar(.9+.2*pulse));
  if(checkMark.visible){checkMat.opacity=.35+.35*pulse; checkLight.intensity=1.5+1.5*pulse;}
  if(hintObj){hintObj[0].material.opacity=.5+.4*pulse; hintObj[1].position.y=.05+.08*pulse;}
  renderer.render(scene,camera);}

/* ================= Boot ================= */
applySet(settings.set,true);
$('soundBtn').setAttribute('aria-pressed',!!settings.sound); syncBattleBtn(); $('aliveBtn').setAttribute('aria-pressed',!!settings.alive);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{applySet(settings.set,true);});
addEventListener('resize',layout);
layout();
newGame(settings,true);
lastT=performance.now()/1000;
frame();
setTimeout(()=>{$('loader').classList.add('gone'); setTimeout(()=>$('loader').hidden=true,700);},250);
})();
