import * as THREE from 'three';

// Rasterize the complete Blender meshes into one pixel surface. Up to 2x sampling
// supplies antialiasing without thousands of Canvas fill/stroke calls per frame.
export class SoftwareRenderer {
 constructor({canvas}){
  this.canvas=canvas;this.ctx=canvas.getContext('2d');this.shadowMap={};this.ratio=1;
  this.surface=canvas.ownerDocument.createElement('canvas');this.surfaceContext=this.surface.getContext('2d');
  this.cache=new WeakMap();this.meshCache=new WeakMap();this.vp=new THREE.Matrix4();this.mv=new THREE.Matrix4();this.normal=new THREE.Matrix3();this.color=new THREE.Color();
  this.colorWord=new Uint32Array(1);this.colorBytes=new Uint8Array(this.colorWord.buffer);this.shadowColor=this._color(30,60,64);
  this.frames=0;this.transparent=[];this.facePool=[];this.stats={triangles:0,projectedVertices:0};
 }
 _color(r,g,b){this.colorBytes.set([r,g,b,255]);return this.colorWord[0];}
 setPixelRatio(v){this.ratio=Math.min(1.25,v);}
 setSize(w,h){
  this.w=w;this.h=h;this.canvas.width=Math.round(w*this.ratio);this.canvas.height=Math.round(h*this.ratio);
  const sampleScale=Math.min(2,Math.sqrt(2000000/Math.max(1,this.canvas.width*this.canvas.height)));
  this.rw=Math.max(1,Math.floor(this.canvas.width*sampleScale));this.rh=Math.max(1,Math.floor(this.canvas.height*sampleScale));this.surface.width=this.rw;this.surface.height=this.rh;
  this.image=this.surfaceContext.createImageData(this.rw,this.rh);this.pixels=new Uint32Array(this.image.data.buffer);this.depth=new Float32Array(this.rw*this.rh);
  this.sky=null;this.meshCache=new WeakMap();
 }
 _geometry(geo){
  const pos=geo.attributes.position,norm=geo.attributes.normal,idx=geo.index,groups=geo.groups.length?geo.groups:[{start:0,count:idx?idx.count:pos.count,materialIndex:0}];
  const signature=groups.map(g=>`${g.start}/${g.count}/${g.materialIndex}`).join(',');let c=this.cache.get(geo);
  if(c&&c.pos===pos&&c.norm===norm&&c.idx===idx&&c.indexVersion===idx?.version&&c.normalVersion===norm?.version&&c.signature===signature)return c;
  const triangles=[];
  for(const group of groups)for(let j=group.start;j<group.start+group.count;j+=3){
   const a=idx?idx.getX(j):j,b=idx?idx.getX(j+1):j+1,d=idx?idx.getX(j+2):j+2;
   triangles.push({a,b,c:d,material:group.materialIndex,nx:norm?(norm.getX(a)+norm.getX(b)+norm.getX(d))/3:0,ny:norm?(norm.getY(a)+norm.getY(b)+norm.getY(d))/3:0,nz:norm?(norm.getZ(a)+norm.getZ(b)+norm.getZ(d))/3:0});
  }
  c={pos,norm,idx,indexVersion:idx?.version,normalVersion:norm?.version,signature,triangles};this.cache.set(geo,c);return c;
 }
 _project(o,g){
  this.mv.multiplyMatrices(this.vp,o.matrixWorld);this.normal.getNormalMatrix(o.matrixWorld);const mat=this.mv.elements,nm=this.normal.elements;let c=this.meshCache.get(o);
  if(!c||c.geometry!==g){c={geometry:g,verts:new Float32Array(g.pos.count*4),matrix:[],normal:[],colors:[],materials:[]};this.meshCache.set(o,c);}
  if(c.positionVersion!==g.pos.version||mat.some((n,i)=>n!==c.matrix[i])){
   const p=g.pos,v=c.verts;
   for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),k=i*4;
    const px=mat[0]*x+mat[4]*y+mat[8]*z+mat[12],py=mat[1]*x+mat[5]*y+mat[9]*z+mat[13],pz=mat[2]*x+mat[6]*y+mat[10]*z+mat[14],pw=mat[3]*x+mat[7]*y+mat[11]*z+mat[15];
    v[k]=(px/pw*.5+.5)*this.rw;v[k+1]=(-py/pw*.5+.5)*this.rh;v[k+2]=pz/pw;v[k+3]=pw;
   }
   c.matrix=mat.slice();c.positionVersion=g.pos.version;this.stats.projectedVertices+=p.count;
  }
  const materials=Array.isArray(o.material)?o.material:[o.material],signatures=materials.map(m=>`${m.color?.r??1}/${m.color?.g??1}/${m.color?.b??1}/${!!m.isMeshStandardMaterial}`);
  if(nm.some((n,i)=>n!==c.normal[i])||signatures.some((s,i)=>s!==c.materials[i])){
   const bases=materials.map(m=>{this.color.copy(m.color||new THREE.Color('white')).convertLinearToSRGB();return[this.color.r*255,this.color.g*255,this.color.b*255];});
   for(let i=0;i<g.triangles.length;i++){const t=g.triangles[i],mi=materials[t.material]?t.material:0,m=materials[mi],base=bases[mi];let shade=1;
    if(m.isMeshStandardMaterial&&g.norm){const light=-(nm[0]*t.nx+nm[3]*t.ny+nm[6]*t.nz)*.35+(nm[1]*t.nx+nm[4]*t.ny+nm[7]*t.nz)*.75+(nm[2]*t.nx+nm[5]*t.ny+nm[8]*t.nz)*.45;shade=.72+Math.max(0,light)*.28;}
    c.colors[i]=this._color(Math.min(255,Math.round(base[0]*shade)),Math.min(255,Math.round(base[1]*shade)),Math.min(255,Math.round(base[2]*shade)));
   }
   c.normal=nm.slice();c.materials=signatures;
  }
  return c;
 }
 _blend(i,color,alpha){
  if(alpha>=1){this.pixels[i]=color;return;}
  const data=this.image.data,k=i*4,da=data[k+3]/255,out=alpha+da*(1-alpha),weight=da*(1-alpha);this.colorWord[0]=color;
  data[k]=(this.colorBytes[0]*alpha+data[k]*weight)/out;data[k+1]=(this.colorBytes[1]*alpha+data[k+1]*weight)/out;data[k+2]=(this.colorBytes[2]*alpha+data[k+2]*weight)/out;data[k+3]=out*255;
 }
 _triangle(x1,y1,z1,x2,y2,z2,x3,y3,z3,color,alpha,writeDepth){
  const area=(x2-x1)*(y3-y1)-(y2-y1)*(x3-x1);if(Math.abs(area)<1e-12)return;
  const dzdx=((z2-z1)*(y3-y1)-(z3-z1)*(y2-y1))/area,dzdy=((x2-x1)*(z3-z1)-(x3-x1)*(z2-z1))/area,ox=x1,oy=y1,oz=z1;
  if(y1>y2){[x1,x2]=[x2,x1];[y1,y2]=[y2,y1];}if(y2>y3){[x2,x3]=[x3,x2];[y2,y3]=[y3,y2];}if(y1>y2){[x1,x2]=[x2,x1];[y1,y2]=[y2,y1];}
  const lo=Math.max(0,Math.ceil(y1-.5)),hi=Math.min(this.rh,Math.ceil(y3-.5)),long=(x3-x1)/(y3-y1),top=y2>y1?(x2-x1)/(y2-y1):0,bottom=y3>y2?(x3-x2)/(y3-y2):0;
  for(let y=lo;y<hi;y++){
   const py=y+.5,a=x1+(py-y1)*long,b=py<y2?x1+(py-y1)*top:x2+(py-y2)*bottom,left=Math.max(0,Math.ceil(Math.min(a,b)-.5)),right=Math.min(this.rw,Math.ceil(Math.max(a,b)-.5));
   let z=oz+(left+.5-ox)*dzdx+(py-oy)*dzdy,index=y*this.rw+left;
   for(let x=left;x<right;x++,index++,z+=dzdx)if(z>=-1&&z<=1&&z<=this.depth[index]+1e-7){if(writeDepth){this.depth[index]=z;this.pixels[index]=color;}else this._blend(index,color,alpha);}
  }
 }
 _emit(v,a,b,c,color,alpha,side){
  const x1=v[a],y1=v[a+1],z1=v[a+2],x2=v[b],y2=v[b+1],z2=v[b+2],x3=v[c],y3=v[c+1],z3=v[c+2],area=(x2-x1)*(y3-y1)-(y2-y1)*(x3-x1);
  if(side===THREE.FrontSide&&area>=0||side===THREE.BackSide&&area<=0)return;
  if(alpha>=1)this._triangle(x1,y1,z1,x2,y2,z2,x3,y3,z3,color,alpha,true);
  else {const f=this.facePool[this.faceCount]||(this.facePool[this.faceCount]={});this.faceCount++;Object.assign(f,{x1,y1,z1,x2,y2,z2,x3,y3,z3,color,alpha,z:(z1+z2+z3)/3,shadow:false});this.transparent.push(f);}
 }
 _clipped(g,a,b,c,color,alpha,side){
  // Transform these vertices directly: division by W is undefined on the eye
  // plane, so reconstructing clip coordinates from screen pixels is unsafe.
  const mat=this.mv.elements,p=g.pos,polygon=[a,b,c].map(i=>{const x=p.getX(i),y=p.getY(i),z=p.getZ(i);return[mat[0]*x+mat[4]*y+mat[8]*z+mat[12],mat[1]*x+mat[5]*y+mat[9]*z+mat[13],mat[2]*x+mat[6]*y+mat[10]*z+mat[14],mat[3]*x+mat[7]*y+mat[11]*z+mat[15]];}),out=[];
  for(let n=0;n<3;n++){const p=polygon[n],q=polygon[(n+1)%3],pd=p[2]+p[3],qd=q[2]+q[3];if(pd>=0)out.push(p);if((pd>=0)!==(qd>=0)){const k=pd/(pd-qd);out.push(p.map((x,j)=>x+(q[j]-x)*k));}}
  const projected=[];for(const p of out){if(p[3]<=0)return;projected.push((p[0]/p[3]*.5+.5)*this.rw,(-p[1]/p[3]*.5+.5)*this.rh,p[2]/p[3],p[3]);}
  for(let n=1;n<out.length-1;n++)this._emit(projected,0,n*4,(n+1)*4,color,alpha,side);
 }
 _shadow(f){
  const {p,px,py}=f,ax=px.x-p.x,ay=px.y-p.y,bx=py.x-p.x,by=py.y-p.y,det=ax*by-ay*bx;if(Math.abs(det)<1e-9)return;
  const rx=Math.hypot(ax,bx),ry=Math.hypot(ay,by),left=Math.max(0,Math.floor(p.x-rx)),right=Math.min(this.rw,Math.ceil(p.x+rx)),top=Math.max(0,Math.floor(p.y-ry)),bottom=Math.min(this.rh,Math.ceil(p.y+ry));
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
   const dx=x+.5-p.x,dy=y+.5-p.y,u=(dx*by-dy*bx)/det,v=(dy*ax-dx*ay)/det,r=Math.hypot(u,v);if(r>=1)continue;
   const z=p.z+u*(px.z-p.z)+v*(py.z-p.z)-1e-5,index=y*this.rw+x;if(z>this.depth[index]+1e-7)continue;
   const opacity=r<.04?.3:r<.5?.3-(r-.04)/.46*.16:.14*(1-r)/.5;this._blend(index,this.shadowColor,opacity*f.alpha);
  }
 }
 render(scene,camera){
  const ctx=this.ctx,w=this.w,h=this.h;ctx.setTransform(this.ratio,0,0,this.ratio,0,0);
  if(!this.sky){this.sky=ctx.createLinearGradient(0,0,w*.35,h);this.sky.addColorStop(0,'#d9eaf1');this.sky.addColorStop(.55,'#edf4f1');this.sky.addColorStop(1,'#f3f1df');}
  ctx.globalAlpha=1;ctx.fillStyle=this.sky;ctx.fillRect(0,0,w,h);scene.updateMatrixWorld();camera.updateMatrixWorld();this.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const project=v=>{v.applyMatrix4(this.vp);return{x:(v.x*.5+.5)*this.rw,y:(-v.y*.5+.5)*this.rh,z:v.z};};
  for(const group of scene.children.filter(g=>g.userData.cloud))for(const puff of group.children){
   const center=puff.getWorldPosition(new THREE.Vector3()),p=project(center.clone()),e=project(center.clone().add(new THREE.Vector3(puff.scale.x,0,0))),scale=this.rw/w,radius=Math.max(1,Math.abs(e.x-p.x)/scale*1.25),x=p.x/scale,y=p.y/(this.rh/h);
   if(x+radius<0||x-radius>w||y+radius<0||y-radius>h)continue;
   ctx.save();ctx.translate(x,y);ctx.scale(1,.6);const cloud=ctx.createRadialGradient(0,-radius*.16,radius*.15,0,0,radius);cloud.addColorStop(0,'rgba(255,255,255,.9)');cloud.addColorStop(.65,'rgba(255,255,255,.65)');cloud.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=cloud;ctx.fillRect(-radius,-radius,radius*2,radius*2);ctx.restore();
  }
  this.pixels.fill(0);this.depth.fill(Infinity);this.transparent.length=0;this.faceCount=0;this.stats.triangles=0;this.stats.projectedVertices=0;
  scene.traverse(o=>{
   if(!o.isMesh||!o.visible||o.userData.skipCPU||!o.geometry?.attributes.position)return;let parent=o.parent;while(parent){if(!parent.visible||parent.userData.skipCPU)return;parent=parent.parent;}
   if(o.userData.softShadow){const center=o.getWorldPosition(new THREE.Vector3()),r=o.userData.softShadow*o.scale.x,p=project(center.clone()),px=project(center.clone().add(new THREE.Vector3(r,0,0))),py=project(center.clone().add(new THREE.Vector3(0,0,r)));this.transparent.push({shadow:true,p,px,py,z:p.z,alpha:o.material.opacity});return;}
   const g=this._geometry(o.geometry),cache=this._project(o,g),v=cache.verts,materials=Array.isArray(o.material)?o.material:[o.material];
   for(let i=0;i<g.triangles.length;i++){
    const t=g.triangles[i],m=materials[t.material]||materials[0],alpha=m.opacity??1;if(!m.visible||alpha<=0)continue;this.stats.triangles++;
    const a=t.a*4,b=t.b*4,c=t.c*4;
    if(v[a+2]<-1||v[b+2]<-1||v[c+2]<-1||v[a+3]<=0||v[b+3]<=0||v[c+3]<=0)this._clipped(g,t.a,t.b,t.c,cache.colors[i],alpha,m.side);
    else this._emit(v,a,b,c,cache.colors[i],alpha,m.side);
   }
  });
  this.transparent.sort((a,b)=>b.z-a.z);for(const f of this.transparent)if(f.shadow)this._shadow(f);else this._triangle(f.x1,f.y1,f.z1,f.x2,f.y2,f.z2,f.x3,f.y3,f.z3,f.color,f.alpha,false);
  this.surfaceContext.putImageData(this.image,0,0);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(this.surface,0,0,w,h);this.frames++;
 }
}
