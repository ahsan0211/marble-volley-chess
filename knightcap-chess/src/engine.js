/* Knightcap chess engine: rules, move generation, SAN, evaluation and the bot search.
   Self-contained on purpose: the page ships this function's source to a Web Worker via Engine.toString(). */
function Engine(){
  const FILES='abcdefgh';
  const VAL={P:100,N:320,B:330,R:500,Q:900,K:0};
  const MATE=100000;
  const NO=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  const KO=[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
  const BD=[[-1,-1],[-1,1],[1,-1],[1,1]], RD=[[-1,0],[1,0],[0,-1],[0,1]], QD=BD.concat(RD);
  const PST={
    P:[0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
    N:[-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
    B:[-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
    R:[0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
    Q:[-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
    K:[-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20],
    KE:[-50,-40,-30,-20,-20,-30,-40,-50,-30,-20,-10,0,0,-10,-20,-30,-30,-10,20,30,30,20,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,30,40,40,30,-10,-30,-30,-10,20,30,30,20,-10,-30,-30,-30,0,0,0,0,-30,-30,-50,-30,-30,-30,-30,-30,-30,-50]
  };
  const other=c=>c==='w'?'b':'w';
  const nm=i=>FILES[i&7]+(8-(i>>3));

  function initial(){
    const b=Array(64).fill(null), back='RNBQKBNR';
    for(let f=0;f<8;f++){
      b[f]={c:'b',t:back[f],id:'b'+back[f]+f}; b[8+f]={c:'b',t:'P',id:'bP'+f};
      b[48+f]={c:'w',t:'P',id:'wP'+f}; b[56+f]={c:'w',t:back[f],id:'w'+back[f]+f};
    }
    return {b,turn:'w',cr:{wK:1,wQ:1,bK:1,bQ:1},ep:-1,half:0,full:1};
  }

  function attacked(b,i,by){
    const r=i>>3,f=i&7, pr=by==='w'?r+1:r-1;
    if(pr>=0&&pr<8) for(const df of [-1,1]){const ff=f+df; if(ff<0||ff>7)continue; const p=b[pr*8+ff]; if(p&&p.c===by&&p.t==='P')return true;}
    for(const [dr,df] of NO){const rr=r+dr,ff=f+df; if(rr<0||rr>7||ff<0||ff>7)continue; const p=b[rr*8+ff]; if(p&&p.c===by&&p.t==='N')return true;}
    for(const [dr,df] of KO){const rr=r+dr,ff=f+df; if(rr<0||rr>7||ff<0||ff>7)continue; const p=b[rr*8+ff]; if(p&&p.c===by&&p.t==='K')return true;}
    for(const [dr,df] of BD){let rr=r+dr,ff=f+df; while(rr>=0&&rr<8&&ff>=0&&ff<8){const p=b[rr*8+ff]; if(p){if(p.c===by&&(p.t==='B'||p.t==='Q'))return true; break;} rr+=dr;ff+=df;}}
    for(const [dr,df] of RD){let rr=r+dr,ff=f+df; while(rr>=0&&rr<8&&ff>=0&&ff<8){const p=b[rr*8+ff]; if(p){if(p.c===by&&(p.t==='R'||p.t==='Q'))return true; break;} rr+=dr;ff+=df;}}
    return false;
  }

  function pseudo(s,capsOnly){
    const b=s.b, us=s.turn, them=other(us), out=[];
    const add=(from,to,pt,flag)=>{
      const cap=flag==='ep'?b[to+(us==='w'?8:-8)]:b[to];
      const promo=pt==='P'&&(to<8||to>55);
      if(capsOnly&&!cap&&!promo)return;
      if(promo){for(const pr of 'QRBN')out.push({from,to,pt,cap,promo:pr,flag});}
      else out.push({from,to,pt,cap,flag});
    };
    for(let i=0;i<64;i++){
      const p=b[i]; if(!p||p.c!==us)continue; const r=i>>3,f=i&7;
      if(p.t==='P'){
        const dir=us==='w'?-1:1, r1=r+dir;
        if(r1<0||r1>7)continue;
        if(!b[r1*8+f]){add(i,r1*8+f,'P'); const start=us==='w'?6:1; if(r===start&&!b[(r+2*dir)*8+f])add(i,(r+2*dir)*8+f,'P','double');}
        for(const df of [-1,1]){const ff=f+df; if(ff<0||ff>7)continue; const t=r1*8+ff;
          if(b[t]&&b[t].c===them)add(i,t,'P'); else if(t===s.ep)add(i,t,'P','ep');}
      } else if(p.t==='N'||p.t==='K'){
        for(const [dr,df] of (p.t==='N'?NO:KO)){const rr=r+dr,ff=f+df; if(rr<0||rr>7||ff<0||ff>7)continue; const t=rr*8+ff; if(!b[t]||b[t].c===them)add(i,t,p.t);}
        if(p.t==='K'&&!capsOnly){
          const rook=(sq)=>b[sq]&&b[sq].t==='R'&&b[sq].c===us;
          if(us==='w'&&i===60){
            if(s.cr.wK&&!b[61]&&!b[62]&&rook(63)&&!attacked(b,60,them)&&!attacked(b,61,them)&&!attacked(b,62,them))add(60,62,'K','castle');
            if(s.cr.wQ&&!b[59]&&!b[58]&&!b[57]&&rook(56)&&!attacked(b,60,them)&&!attacked(b,59,them)&&!attacked(b,58,them))add(60,58,'K','castle');
          }
          if(us==='b'&&i===4){
            if(s.cr.bK&&!b[5]&&!b[6]&&rook(7)&&!attacked(b,4,them)&&!attacked(b,5,them)&&!attacked(b,6,them))add(4,6,'K','castle');
            if(s.cr.bQ&&!b[3]&&!b[2]&&!b[1]&&rook(0)&&!attacked(b,4,them)&&!attacked(b,3,them)&&!attacked(b,2,them))add(4,2,'K','castle');
          }
        }
      } else {
        const dirs=p.t==='B'?BD:p.t==='R'?RD:QD;
        for(const [dr,df] of dirs){let rr=r+dr,ff=f+df;
          while(rr>=0&&rr<8&&ff>=0&&ff<8){const t=rr*8+ff; if(b[t]){if(b[t].c===them)add(i,t,p.t); break;} add(i,t,p.t); rr+=dr;ff+=df;}}
      }
    }
    return out;
  }

  function make(s,m){
    const b=s.b.slice(), p=b[m.from]; let cap=b[m.to];
    b[m.to]=m.promo?{c:p.c,t:m.promo,id:p.id}:p; b[m.from]=null;
    if(m.flag==='ep'){const ci=m.to+(p.c==='w'?8:-8); cap=b[ci]; b[ci]=null;}
    if(m.flag==='castle'){
      if(m.to===62){b[61]=b[63];b[63]=null;} else if(m.to===58){b[59]=b[56];b[56]=null;}
      else if(m.to===6){b[5]=b[7];b[7]=null;} else if(m.to===2){b[3]=b[0];b[0]=null;}
    }
    const cr={...s.cr};
    if(p.t==='K'){if(p.c==='w'){cr.wK=0;cr.wQ=0;}else{cr.bK=0;cr.bQ=0;}}
    for(const q of [m.from,m.to]){if(q===63)cr.wK=0; if(q===56)cr.wQ=0; if(q===7)cr.bK=0; if(q===0)cr.bQ=0;}
    return {b,turn:other(s.turn),cr,ep:m.flag==='double'?(m.from+m.to)/2:-1,
      half:(p.t==='P'||cap)?0:s.half+1, full:s.full+(s.turn==='b'?1:0)};
  }
  function kingAt(s,c){for(let i=0;i<64;i++){const p=s.b[i]; if(p&&p.t==='K'&&p.c===c)return i;} return -1;}
  function inCheck(s,c){const k=kingAt(s,c); return k>=0&&attacked(s.b,k,other(c));}
  function legal(s){return pseudo(s).filter(m=>!inCheck(make(s,m),s.turn));}

  function san(s,m,all){
    if(m.flag==='castle')return ((m.to&7)===6?'O-O':'O-O-O')+suffix(s,m);
    const p=s.b[m.from]; let str='';
    if(p.t!=='P'){
      str=p.t;
      const amb=all.filter(o=>o.to===m.to&&o.from!==m.from&&s.b[o.from].t===p.t);
      if(amb.length){
        const sameFile=amb.some(o=>(o.from&7)===(m.from&7)), sameRank=amb.some(o=>(o.from>>3)===(m.from>>3));
        if(!sameFile)str+=FILES[m.from&7]; else if(!sameRank)str+=8-(m.from>>3); else str+=nm(m.from);
      }
    }
    if(m.cap){if(p.t==='P')str+=FILES[m.from&7]; str+='x';}
    str+=nm(m.to); if(m.promo)str+='='+m.promo;
    return str+suffix(s,m);
  }
  function suffix(s,m){const n=make(s,m); if(!inCheck(n,n.turn))return ''; return legal(n).length?'+':'#';}

  function key(s){
    let k=''; for(const p of s.b)k+=p?(p.c==='w'?p.t:p.t.toLowerCase()):'.';
    return k+s.turn+(s.cr.wK?'K':'')+(s.cr.wQ?'Q':'')+(s.cr.bK?'k':'')+(s.cr.bQ?'q':'')+s.ep;
  }

  function evaluate(s){
    let npm=0; for(const p of s.b)if(p&&p.t!=='P'&&p.t!=='K')npm+=VAL[p.t];
    const endgame=npm<=1400; let sc=0;
    for(let i=0;i<64;i++){const p=s.b[i]; if(!p)continue;
      const idx=p.c==='w'?i:(7-(i>>3))*8+(i&7);
      const tbl=p.t==='K'&&endgame?PST.KE:PST[p.t];
      const v=VAL[p.t]+tbl[idx]; sc+=p.c==='w'?v:-v;}
    return s.turn==='w'?sc:-sc;
  }
  const mscore=m=>(m.cap?10000+10*VAL[m.cap.t]-VAL[m.pt]:0)+(m.promo?VAL[m.promo]+5000:0);
  const order=ms=>ms.sort((a,b)=>mscore(b)-mscore(a));

  function quiesce(s,alpha,beta,qd){
    const stand=evaluate(s); if(stand>=beta)return beta; if(stand>alpha)alpha=stand; if(qd>=6)return alpha;
    const caps=order(pseudo(s,true));
    for(const m of caps){const n=make(s,m); if(inCheck(n,s.turn))continue;
      const sc=-quiesce(n,-beta,-alpha,qd+1); if(sc>=beta)return beta; if(sc>alpha)alpha=sc;}
    return alpha;
  }
  function search(s,d,alpha,beta,ply){
    if(d<=0)return quiesce(s,alpha,beta,0);
    const moves=legal(s);
    if(!moves.length)return inCheck(s,s.turn)?-MATE+ply:0;
    if(s.half>=100)return 0;
    order(moves);
    for(const m of moves){const sc=-search(make(s,m),d-1,-beta,-alpha,ply+1); if(sc>=beta)return beta; if(sc>alpha)alpha=sc;}
    return alpha;
  }
  function best(s,level){
    const cfg=[{d:1,noise:150,rand:.2},{d:2,noise:25,rand:0},{d:4,noise:0,rand:0}][level]||{d:2,noise:0,rand:0};
    const moves=legal(s); if(!moves.length)return null;
    const pack=m=>({from:m.from,to:m.to,promo:m.promo||null});
    if(cfg.rand&&Math.random()<cfg.rand)return pack(moves[Math.floor(Math.random()*moves.length)]);
    for(let i=moves.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1)); [moves[i],moves[j]]=[moves[j],moves[i]];}
    order(moves);
    let bm=moves[0], bs=-Infinity, alpha=-Infinity;
    for(const m of moves){
      let sc;
      if(cfg.noise){sc=-search(make(s,m),cfg.d-1,-Infinity,Infinity,1)+(Math.random()*2-1)*cfg.noise;}
      else{sc=-search(make(s,m),cfg.d-1,-Infinity,-alpha,1); if(sc>alpha)alpha=sc;}
      if(sc>bs){bs=sc;bm=m;}
    }
    return pack(bm);
  }
  return {FILES,VAL,initial,legal,pseudo,make,inCheck,san,key,best,nm,other,kingAt};
}
if(typeof module!=='undefined'&&module.exports)module.exports=Engine;
