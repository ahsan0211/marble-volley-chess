import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cameraSteering,Controls} from './input';
import {StageRun,STEP} from '../game/match';
import {gemGrab} from '../game/stages/gemGrab';
import {mulberry32} from '../game/math';
describe('keyboard, mouse and focus-safe controls',()=>{
 const handlers=new Map<string,(e:any)=>void>();let controls:Controls;
 const stick={style:{display:'',left:'',top:''}},knob={style:{transform:''}};
 const root={focus:vi.fn(),setPointerCapture:vi.fn(),hasPointerCapture:vi.fn(()=>true),releasePointerCapture:vi.fn()};
 const fire=(type:string,extra:object={})=>{const event={target:root,preventDefault:vi.fn(),code:'',button:0,pointerId:1,pointerType:'mouse',clientX:100,clientY:100,...extra};handlers.get(type)?.(event);return event;};
 beforeEach(()=>{handlers.clear();vi.clearAllMocks();vi.stubGlobal('window',{innerWidth:1000,addEventListener:vi.fn((type,fn)=>handlers.set(type,fn)),removeEventListener:vi.fn()});vi.stubGlobal('document',{hidden:false,addEventListener:vi.fn((type,fn)=>handlers.set(type,fn)),removeEventListener:vi.fn()});vi.stubGlobal('matchMedia',()=>({matches:false}));controls=new Controls(root as unknown as HTMLElement,stick as unknown as HTMLElement,knob as unknown as HTMLElement);});
 afterEach(()=>{controls.dispose();vi.unstubAllGlobals();});
 it('steers with WASD and arrow keys, normalises diagonals and stops on release',()=>{fire('keydown',{code:'KeyW'});fire('keydown',{code:'ArrowRight'});controls.poll();expect(controls.steerX).toBeCloseTo(Math.SQRT1_2);expect(controls.steerZ).toBeCloseTo(Math.SQRT1_2);fire('keyup',{code:'KeyW'});fire('keyup',{code:'ArrowRight'});controls.poll();expect(controls.steerX).toBe(0);expect(controls.steerZ).toBe(0);});
 it('counts jump and dash once per press, and prevents arrow scrolling even on repeats',()=>{fire('keydown',{code:'Space'});fire('keydown',{code:'Space',repeat:true});fire('keydown',{code:'ShiftLeft'});expect(controls.jump).toBe(1);expect(controls.dash).toBe(1);expect(fire('keydown',{code:'ArrowUp',repeat:true}).preventDefault).toHaveBeenCalled();});
 it.each(['ShiftLeft','ShiftRight'])('%s drives a dash from rest through authoritative physics',code=>{
  const run=new StageRun(gemGrab(),[{id:'me',name:'Test',skin:0,perk:'grip',bot:false}],mulberry32(1));
  const base={t:'input' as const,x:0,z:0,jump:0,dash:0,respawn:0,emote:0,emoteSeq:0};
  run.applyInput('me',base);
  const me=run.marble('me')!;me.body.position.set(2,1,-6);me.body.velocity.set(0,0,0);
  fire('keydown',{code,key:'Shift'});controls.poll();
  run.applyInput('me',{...base,...cameraSteering(controls.steerX,controls.steerZ,0,true),dash:controls.dash});run.step(STEP);
  expect(me.body.velocity.z).toBeLessThan(-8);expect(me.dashCd).toBe(3);
  const velocity=me.body.velocity.z;
  fire('keyup',{code});fire('keydown',{code,key:'Shift'});
  run.applyInput('me',{...base,...cameraSteering(0,0,0,true),dash:controls.dash});run.step(STEP);
  expect(me.body.velocity.z).toBeGreaterThan(velocity-1);expect(me.dashCd).toBeLessThan(3);
 });
 it('keeps Mac and Windows physical key bindings while Shift changes letter case',()=>{fire('keydown',{code:'KeyW',key:'W',shiftKey:true});fire('keydown',{code:'ShiftRight',key:'Shift'});controls.poll();expect(controls.steerZ).toBe(1);expect(controls.dash).toBe(1);});
 it('opens controls with Escape from a button without making Space hijack buttons',()=>{controls.onMenu=vi.fn();fire('keydown',{code:'Escape',target:{closest:()=>({})}});expect(controls.onMenu).toHaveBeenCalledOnce();});
 it('clears held movement when the controls menu opens',()=>{fire('keydown',{code:'KeyW'});controls.poll();controls.reset();controls.poll();expect(controls.steerZ).toBe(0);expect(controls.steerX).toBe(0);});
 it('left-drag steers with capture, then stops on pointer cancellation',()=>{fire('pointerdown');fire('pointermove',{clientX:155,clientY:45});controls.poll();expect(controls.steerX).toBeGreaterThan(0);expect(controls.steerZ).toBeGreaterThan(0);expect(root.setPointerCapture).toHaveBeenCalledWith(1);fire('pointercancel');controls.poll();expect(controls.steerX).toBe(0);expect(controls.steerZ).toBe(0);expect(root.releasePointerCapture).toHaveBeenCalledWith(1);});
 it('right-drag looks around without steering or browser context menus',()=>{fire('pointerdown',{button:2});fire('pointermove',{clientX:125,clientY:115});controls.poll();expect(controls.steerX).toBe(0);expect(controls.takeLook()).toEqual([25,15]);expect(fire('contextmenu').preventDefault).toHaveBeenCalled();});
 it('supports independent left-thumb movement and right-side look, then cancels both safely',()=>{
  fire('pointerdown',{pointerType:'touch',pointerId:1,clientX:100});fire('pointermove',{pointerType:'touch',pointerId:1,clientX:100,clientY:45});
  fire('pointerdown',{pointerType:'touch',pointerId:2,clientX:800});fire('pointermove',{pointerType:'touch',pointerId:2,clientX:825,clientY:115});
  controls.poll();expect(controls.steerZ).toBe(1);expect(controls.takeLook()).toEqual([25,15]);
  fire('pointercancel',{pointerId:1});fire('pointercancel',{pointerId:2});controls.poll();expect(controls.steerZ).toBe(0);
 });
 it('clears keyboard and mouse state when focus is lost',()=>{fire('keydown',{code:'KeyW'});fire('pointerdown');fire('pointermove',{clientX:155});fire('blur');controls.poll();expect(controls.steerX).toBe(0);expect(controls.steerZ).toBe(0);expect(stick.style.display).toBe('none');});
 it('keeps Tab available for navigation and does not hijack typing or buttons',()=>{expect(fire('keydown',{code:'Tab'}).preventDefault).not.toHaveBeenCalled();fire('keydown',{code:'Space',target:{closest:()=>({})}});expect(controls.jump).toBe(0);});
 it('removes every listener on dispose',()=>{controls.dispose();expect(window.removeEventListener).toHaveBeenCalledTimes(8);expect(document.removeEventListener).toHaveBeenCalledWith('visibilitychange',expect.any(Function));});
});

describe('camera-relative dash direction',()=>{
 it('dashes towards the camera facing direction from rest, without adding idle movement',()=>{
  expect(cameraSteering(0,0,0)).toEqual({x:0,z:-0});
  expect(cameraSteering(0,0,0,true).z).toBe(-1);
  expect(cameraSteering(0,0,Math.PI/2,true).x).toBeCloseTo(-1);
 });
 it('preserves a held steering direction and diagonal length',()=>{
  const direction=cameraSteering(Math.SQRT1_2,Math.SQRT1_2,Math.PI/2,true);
  expect(direction.x).toBeCloseTo(-Math.SQRT1_2);expect(direction.z).toBeCloseTo(-Math.SQRT1_2);
  expect(Math.hypot(direction.x,direction.z)).toBeCloseTo(1);
 });
});
