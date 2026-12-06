import {afterEach,describe,expect,it,vi} from 'vitest';
import {modePicker} from './mode-picker';
import {GAME_MODES} from '../game/modes';

class ElementStub {
  children:ElementStub[]=[]; attributes:Record<string,string>={}; className=''; textContent=''; type=''; onclick?:()=>void;
  append(...children:ElementStub[]){this.children.push(...children);}
  setAttribute(key:string,value:string){this.attributes[key]=value;}
}
afterEach(()=>vi.unstubAllGlobals());
describe('single-game chooser',()=>{
  it('selects exactly one game, updates its objective and passes its original stage ID',()=>{
    vi.stubGlobal('document',{createElement:()=>new ElementStub()}); const changed=vi.fn();
    const picker=modePicker(0,changed) as unknown as ElementStub;const [choices,description]=picker.children;
    expect(choices.children.map(b=>b.attributes['aria-pressed'])).toEqual(['true','false','false','false']);
    for(const mode of GAME_MODES){
      choices.children[mode.stage].onclick!();
      expect(changed).toHaveBeenLastCalledWith(mode.stage);
      expect(choices.children.filter(b=>b.attributes['aria-pressed']==='true')).toHaveLength(1);
      expect(choices.children[mode.stage].attributes['aria-label']).toBe(mode.label);
      expect(description.textContent).toContain(mode.objective);
    }
  });
});
