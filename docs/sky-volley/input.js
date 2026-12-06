const MAPS = [
 {left:'KeyA',right:'KeyD',up:'KeyW',down:'KeyS',jump:'Space',lob:'KeyQ',dive:'KeyE'},
 {left:'ArrowLeft',right:'ArrowRight',up:'ArrowUp',down:'ArrowDown',jump:'Enter',lob:'Slash',dive:'ShiftRight'}
];
const GAME_KEYS = new Set(MAPS.flatMap(m=>Object.values(m)));
export class InputState {
 constructor(){this.epoch=0;this.reset(true);}
 reset(newMatch=false){this.epoch=newMatch?0:this.epoch+1;this.keys=new Set();this.touch={x:0,z:0,jump:false,lob:false,dive:false};this.sequences=[{jump:0,lob:0,dive:0},{jump:0,lob:0,dive:0}];}
 key(code,down){if(!GAME_KEYS.has(code))return false;if(down&&!this.keys.has(code)){MAPS.forEach((m,i)=>{for(const action of ['jump','lob','dive'])if(m[action]===code)this.sequences[i][action]++;});}if(down)this.keys.add(code);else this.keys.delete(code);return true;}
 action(action,down){if(down&&!this.touch[action])this.sequences[0][action]++;this.touch[action]=down;}
 move(x,z){const length=Math.max(1,Math.hypot(x,z));this.touch.x=x/length;this.touch.z=z/length;}
 sample(p2=false,arrowsForP1=false){const i=p2?1:0,m=MAPS[i],t=p2?{}:this.touch,seq=this.sequences[i];return {x:t.x||(Number(this.keys.has(m.right)||(!p2&&arrowsForP1&&this.keys.has('ArrowRight')))-Number(this.keys.has(m.left)||(!p2&&arrowsForP1&&this.keys.has('ArrowLeft')))),z:t.z||(Number(this.keys.has(m.down)||(!p2&&arrowsForP1&&this.keys.has('ArrowDown')))-Number(this.keys.has(m.up)||(!p2&&arrowsForP1&&this.keys.has('ArrowUp')))),jump:!!t.jump||this.keys.has(m.jump),lob:!!t.lob||this.keys.has(m.lob),dive:!!t.dive||this.keys.has(m.dive),jumpSeq:seq.jump,lobSeq:seq.lob,diveSeq:seq.dive,epoch:this.epoch};}
}
export function bindKeyboard(target,doc,controls,{active,pause,reset}){
 const down=e=>{
  if(e.code==='Escape'&&active()){e.preventDefault();pause();return;}
  const el=doc.activeElement;
  if(!active()||el?.matches?.('input,textarea,select,[contenteditable="true"]')||e.ctrlKey||e.metaKey||e.altKey)return;
  if(controls.key(e.code,true))e.preventDefault();
 };
 const up=e=>{controls.key(e.code,false);};
 const blur=()=>reset();target.addEventListener('keydown',down);target.addEventListener('keyup',up);target.addEventListener('blur',blur);
 return ()=>{target.removeEventListener('keydown',down);target.removeEventListener('keyup',up);target.removeEventListener('blur',blur);};
}
