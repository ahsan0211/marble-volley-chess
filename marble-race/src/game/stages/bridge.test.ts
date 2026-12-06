import {describe,expect,it} from 'vitest';
import * as CANNON from 'cannon-es';
import {StageRun} from '../match';
import {mulberry32} from '../math';
import {bookshelfDrop} from './bookshelfDrop';

describe('Bookshelf Drop curved bridge',()=>{
 it('keeps the deck continuous across segment joins and both sides guarded',()=>{
  const run=new StageRun(bookshelfDrop(),[],mulberry32(1));
  const start=run.path.project([-56,8.5,-136]);
  const end=run.path.project([-56,7,-164]);
  expect(end-start).toBeGreaterThan(40);
  for(let d=start+0.5;d<end-0.5;d+=0.7){
   const {pos,dir}=run.path.pointAt(d);const length=Math.hypot(dir[0],dir[2]);const rx=-dir[2]/length;const rz=dir[0]/length;
   for(const lane of [-5.2,0,5.2]){
    const x=pos[0]+rx*lane,z=pos[2]+rz*lane;const hit=new CANNON.RaycastResult();
    run.world.raycastClosest(new CANNON.Vec3(x,pos[1]+4,z),new CANNON.Vec3(x,pos[1]-4,z),{collisionFilterMask:1,skipBackfaces:true},hit);
    expect(hit.hasHit,`deck at ${d}, lane ${lane}`).toBe(true);expect(hit.hitNormalWorld.y).toBeGreaterThan(0.7);
   }
   for(const side of [-1,1]){
    const hit=new CANNON.RaycastResult();
    run.world.raycastClosest(new CANNON.Vec3(pos[0],pos[1]+0.8,pos[2]),new CANNON.Vec3(pos[0]+rx*10*side,pos[1]+0.8,pos[2]+rz*10*side),{collisionFilterMask:1,skipBackfaces:true},hit);
    expect(hit.hasHit,`guard at ${d}, side ${side}`).toBe(true);
   }
  }
 });
});
