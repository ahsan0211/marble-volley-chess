import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
let master:any,oscillator:any,Audio:any;
let storage: {getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn>};
beforeEach(()=>{
 vi.resetModules();
 storage={getItem:vi.fn().mockReturnValue(null),setItem:vi.fn()};
 vi.stubGlobal('localStorage',storage);
 master={gain:{setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn().mockReturnThis()};
 oscillator={type:'',frequency:{setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn().mockReturnValue(master),start:vi.fn(),stop:vi.fn()};
 const createGain=vi.fn(()=>({gain:{setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn().mockReturnThis()})).mockReturnValueOnce(master);
 Audio=vi.fn(function(){return {currentTime:1,destination:{},createGain,createOscillator:()=>oscillator,resume:()=>Promise.resolve()};});
 vi.stubGlobal('AudioContext',Audio);
});
afterEach(()=>vi.unstubAllGlobals());
describe('Marble sound preference',()=>{
 it('loads the saved setting from browser storage and suppresses sound',async()=>{
  storage.getItem.mockReturnValueOnce('true');const s=await import('./sfx');s.initialiseSound();s.unlockAudio();s.tone(440);
  expect(s.isMuted()).toBe(true);expect(oscillator.start).not.toHaveBeenCalled();expect(master.gain.setValueAtTime).toHaveBeenCalledWith(0,1);
 });
 it('mutes an existing sound immediately and restores sound on demand',async()=>{
  const s=await import('./sfx');s.unlockAudio();s.tone(440);expect(oscillator.start).toHaveBeenCalledOnce();
  s.setMuted(true);s.tone(440);expect(oscillator.start).toHaveBeenCalledOnce();expect(master.gain.setValueAtTime).toHaveBeenLastCalledWith(0,1);
  s.setMuted(false);s.tone(440);expect(oscillator.start).toHaveBeenCalledTimes(2);expect(master.gain.setValueAtTime).toHaveBeenLastCalledWith(1,1);
  expect(storage.setItem).toHaveBeenLastCalledWith('marble-sound-muted','false');
 });
 it('keeps play usable when preference storage fails',async()=>{
  storage.getItem.mockImplementation(()=>{throw new Error('Storage blocked');});storage.setItem.mockImplementation(()=>{throw new Error('Storage blocked');});const s=await import('./sfx');s.initialiseSound();s.setMuted(true);expect(s.isMuted()).toBe(true);
 });
});
