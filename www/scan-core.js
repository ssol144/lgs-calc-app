/* 형광펜으로 칠한 벽을 스캔 이미지에서 찾는다. 화면과 무관한 순수 계산이며 Web Worker로도, 일반 스크립트로도 쓴다.
   좌표 단위는 이미지 픽셀이다. */
(function(G){
'use strict';
const hypot=Math.hypot;
// 종이 색(가장 흔한 밝은 값). 누렇게 스캔된 종이를 흰색으로 되돌리는 기준
function paper(d){
  const h=[0,1,2].map(()=>new Uint32Array(256));
  for(let i=0;i<d.length;i+=28){h[0][d[i]]++;h[1][d[i+1]]++;h[2][d[i+2]]++}
  return h.map(a=>{let b=255,m=0;for(let v=150;v<256;v++){const n=a[v]+(a[v-1]||0)+(a[v+1]||0);if(n>m){m=n;b=v}}return b});
}
// [색상각 0~360, 채도, 명도]
function hsv(r,g,b){
  const x=Math.max(r,g,b),n=Math.min(r,g,b),c=x-n;if(!c)return [0,0,x/255];
  const h=x===r?((g-b)/c+6)%6:x===g?(b-r)/c+2:(r-g)/c+4;return [h*60,c/x,x/255];
}
const hd=(a,b)=>{const d=Math.abs(a-b)%360;return d>180?360-d:d};
const wb=(d,i,p)=>[Math.min(255,d[i]*255/p[0]),Math.min(255,d[i+1]*255/p[1]),Math.min(255,d[i+2]*255/p[2])];
// 한 점 주변의 대표 색. 검은 도면 선은 빼고 색이 있는 픽셀의 중앙값을 쓴다
function pick({data,w,h},x,y,r=9){
  const p=paper(data),a=[];x=Math.round(x);y=Math.round(y);
  for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){const X=x+i,Y=y+j;if(X<0||Y<0||X>=w||Y>=h)continue;const c=wb(data,(Y*w+X)*4,p),v=hsv(...c);if(v[1]>.1&&v[2]>.5)a.push(c)}
  if(a.length<(2*r+1)**2*.2)return null;
  return [0,1,2].map(k=>Math.round(a.map(c=>c[k]).sort((m,n)=>m-n)[a.length>>1]));
}
// 형광펜으로 보이는 색을 넓이 순으로 제안한다
function suggest({data,w,h}){
  const p=paper(data),N=72,cnt=new Float64Array(N),sum=Array.from({length:N},()=>[0,0,0]);
  // 가는 색 선(도장·중심선)을 빼려고 주변 8px도 같은 색이거나 검은 벽선인 곳만 센다
  const hs=(x,y)=>{const v=hsv(...wb(data,(y*w+x)*4,p));return v[2]<.5?-2:v[1]>.16&&v[2]>.55?v[0]:-1};
  for(let y=8;y<h-8;y+=4)for(let x=8;x<w-8;x+=4){
    const a=hs(x,y);if(a<0)continue;let ok=0;for(const [i,j] of [[4,4],[-4,4],[4,-4],[-4,-4]]){const b=hs(x+i,y+j);if(b===-2||b>=0&&hd(a,b)<20)ok++}
    if(ok<3)continue;const k=Math.floor(a/360*N)%N,c=wb(data,(y*w+x)*4,p);cnt[k]++;for(let q=0;q<3;q++)sum[k][q]+=c[q];
  }
  const out=[],left=cnt.slice(),min=Math.max(30,w*h/16*.0004);
  for(let t=0;t<4;t++){
    let b=0,m=0;for(let k=0;k<N;k++){const s=left[k]+left[(k+1)%N]+left[(k+N-1)%N];if(s>m){m=s;b=k}}
    if(m<min||out.length&&m<out[0].n*.03)break;
    const s=[0,0,0];let n=0;for(let i=-1;i<=1;i++){const k=(b+i+N)%N;n+=cnt[k];for(let q=0;q<3;q++)s[q]+=sum[k][q]}
    out.push({rgb:s.map(v=>Math.round(v/n)),n});for(let i=-5;i<=5;i++)left[(b+i+N)%N]=0;
  }
  return out.map(o=>o.rgb);
}
// 가로·세로 최댓값(확장) / 최솟값(축소) 필터
function morph(m,w,h,r,on){
  const run=(src,dst,n,st,cnt,st2)=>{for(let c=0;c<cnt;c++){const o=c*st2;let last=-1e9;
    for(let i=0;i<n;i++){if(src[o+i*st]===on)last=i;dst[o+i*st]=i-last<=r?on:1-on}
    last=1e9;for(let i=n-1;i>=0;i--){if(src[o+i*st]===on)last=i;if(last-i<=r)dst[o+i*st]=on}}};
  const a=new Uint8Array(m.length),b=new Uint8Array(m.length);run(m,a,w,1,h,w);run(a,b,h,w,w,1);return b;
}
function thin(m,w,h){ // Guo–Hall 세선화. 대각선이 끝에서부터 지워지지 않는다
  const act0=[];for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++)if(m[y*w+x])act0.push(y*w+x);
  let act=act0,ch=true;
  for(let g=0;g<400&&ch;g++){ch=false;for(let s=0;s<2;s++){const del=[];
    for(const i of act){if(!m[i])continue;const a=m[i-w],b=m[i-w+1],c=m[i+1],d=m[i+w+1],e=m[i+w],f=m[i+w-1],k=m[i-1],l=m[i-w-1];
      if((!a&(b|c))+(!c&(d|e))+(!e&(f|k))+(!k&(l|a))!==1)continue;
      const n=Math.min((l|a)+(b|c)+(d|e)+(f|k),(a|b)+(c|d)+(e|f)+(k|l));if(n<2||n>3)continue;
      if(s?((a|b|!d)&c):((e|f|!l)&k))continue;del.push(i)}
    if(del.length){ch=true;del.forEach(i=>m[i]=0)}}act=act.filter(i=>m[i])}
  return m;
}
function dist(m,w,h){ // 가장자리까지 거리(근사)
  const d=new Float32Array(m.length),D=Math.SQRT2;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(m[i])d[i]=x&&y&&x<w-1&&y<h-1?Math.min(d[i-1]+1,d[i-w]+1,d[i-w-1]+D,d[i-w+1]+D):1}
  for(let y=h-2;y>0;y--)for(let x=w-2;x>0;x--){const i=y*w+x;if(m[i])d[i]=Math.min(d[i],d[i+1]+1,d[i+w]+1,d[i+w+1]+D,d[i+w-1]+D)}
  return d;
}
function trace(sk,w){ // 뼈대를 갈림점 사이의 선으로 나눈다
  const N=[1,-1,w,-w,w+1,w-1,-w+1,-w-1],px=[],deg=new Map();
  for(let i=0;i<sk.length;i++)if(sk[i])px.push(i);
  // 직각으로 이어진 이웃이 있으면 대각선 이웃은 세지 않는다
  const nb=i=>{const o=N.slice(0,4).filter(z=>sk[i+z]).map(z=>i+z);for(const [z,p,q] of [[w+1,1,w],[w-1,-1,w],[-w+1,1,-w],[-w-1,-1,-w]])if(sk[i+z]&&!sk[i+p]&&!sk[i+q])o.push(i+z);return o};
  px.forEach(i=>deg.set(i,nb(i)));
  const used=new Set(),out=[],key=(a,b)=>a<b?a*1e8+b:b*1e8+a,seen=new Set();
  const walk=(s,n)=>{const l=[s];let p=s,c=n;used.add(key(s,n));for(;;){l.push(c);seen.add(c);const q=deg.get(c);if(q.length!==2)break;const t=q[0]===p?q[1]:q[0];if(used.has(key(c,t)))break;used.add(key(c,t));p=c;c=t}return l};
  px.forEach(i=>{const q=deg.get(i);if(q.length===2)return;seen.add(i);q.forEach(n=>{if(!used.has(key(i,n)))out.push(walk(i,n))})});
  px.forEach(i=>{if(!seen.has(i)&&deg.get(i).length===2)out.push(walk(i,deg.get(i)[0]))});
  return out.map(l=>l.map(i=>[i%w,Math.floor(i/w)]));
}
function rdp(p,e){
  const cut=(a,b)=>{let m=0,k=-1;const [x,y]=p[a],dx=p[b][0]-x,dy=p[b][1]-y,L=hypot(dx,dy);
    for(let i=a+1;i<b;i++){const d=L?Math.abs((p[i][0]-x)*dy-(p[i][1]-y)*dx)/L:hypot(p[i][0]-x,p[i][1]-y);if(d>m){m=d;k=i}}
    return m>e?[...cut(a,k).slice(0,-1),...cut(k,b)]:[a,b]};
  return cut(0,p.length-1);
}
function fit(P){ // 점들에 가장 잘 맞는 직선
  const n=P.length;let x=0,y=0,a=0,b=0,c=0;P.forEach(p=>{x+=p[0];y+=p[1]});x/=n;y/=n;P.forEach(p=>{const u=p[0]-x,v=p[1]-y;a+=u*u;b+=u*v;c+=v*v});
  const t=Math.atan2(2*b,a-c)/2,u=[Math.cos(t),Math.sin(t)],s=P.map(p=>(p[0]-x)*u[0]+(p[1]-y)*u[1]);
  return {c:[x,y],u,t0:Math.min(...s),t1:Math.max(...s),P};
}
const at=(l,t,o=0)=>[l.c[0]+l.u[0]*t-l.u[1]*o,l.c[1]+l.u[1]*t+l.u[0]*o];
const proj=(l,p)=>(p[0]-l.c[0])*l.u[0]+(p[1]-l.c[1])*l.u[1],off=(l,p)=>-(p[0]-l.c[0])*l.u[1]+(p[1]-l.c[1])*l.u[0];
const ang=(a,b)=>Math.acos(Math.min(1,Math.abs(a.u[0]*b.u[0]+a.u[1]*b.u[1])))*180/Math.PI;
function cross(a,b){const D=a.u[0]*b.u[1]-a.u[1]*b.u[0];const x=b.c[0]-a.c[0],y=b.c[1]-a.c[1];return at(a,(x*b.u[1]-y*b.u[0])/D)}

function detect({data,w,h},colors){
  const p=paper(data),R=colors.map(c=>hsv(...c)),n=w*h,cls=new Uint8Array(n),dark=new Uint8Array(n);
  for(let i=0;i<n;i++){
    const [r,g,b]=wb(data,i*4,p),x=Math.max(r,g,b);if(x<150){dark[i]=1;if(x<90)continue}
    const v=hsv(r,g,b);let k=-1,m=26;for(let j=0;j<R.length;j++){const d=hd(v[0],R[j][0]);if(d<m&&v[1]>Math.max(.09,R[j][1]*.42)){m=d;k=j}}
    if(k>=0)cls[i]=k+1;
  }
  const lines=[],close=Math.max(3,Math.round(Math.max(w,h)/430)),q=3,gw=Math.floor(w/q)+2,gh=Math.floor(h/q)+2;
  colors.forEach((_,k)=>{
    let m=new Uint8Array(n);for(let i=0;i<n;i++)if(cls[i]===k+1)m[i]=1;
    // 색 위에 인쇄된 검은 벽선 때문에 생긴 틈을 메운다
    m=morph(morph(m,w,h,close,1),w,h,close,0);
    const g=new Uint8Array(gw*gh);
    for(let y=0;y<gh-2;y++)for(let x=0;x<gw-2;x++){let s=0;for(let j=0;j<q;j++)for(let i=0;i<q;i++)s+=m[(y*q+j)*w+x*q+i];if(s>=5)g[(y+1)*gw+x+1]=1}
    const D=dist(g,gw,gh),sk=thin(g.slice(),gw,gh),ws=[];for(let i=0;i<sk.length;i++)if(sk[i]&&D[i]>=1.2)ws.push(D[i]);
    if(ws.length<8)return;ws.sort((a,b)=>a-b);const bw=Math.max(3,ws[Math.floor(ws.length*.6)]*2-1);
    let seg=[];
    trace(sk,gw).forEach(l=>{const loop=l.length>8&&hypot(l[0][0]-l.at(-1)[0],l[0][1]-l.at(-1)[1])<3;
      let ix;if(loop){let f=0,d=0;l.forEach((c,i)=>{const e=hypot(c[0]-l[0][0],c[1]-l[0][1]);if(e>d){d=e;f=i}});ix=[...rdp(l.slice(0,f+1),bw*.32).slice(0,-1),...rdp(l.slice(f),bw*.32).map(i=>i+f)]}else ix=rdp(l,bw*.32);
      for(let i=1;i<ix.length;i++){const P=l.slice(ix[i-1],ix[i]+1);if(P.length<bw*.8)continue;
        const t=Math.floor(Math.min(P.length*.25,bw*.5)),f=fit(P.slice(t,P.length-t).length>2?P.slice(t,P.length-t):P);
        const wd=P.reduce((s,c)=>s+D[c[1]*gw+c[0]],0)/P.length*2-1;
        const s=[P[0],P.at(-1)].map(c=>proj(f,c));f.t0=Math.min(...s,f.t0);f.t1=Math.max(...s,f.t1);f.wd=wd;f.P=P;seg.push(f)}});
    // 칠한 끝의 모서리에서 갈라진 짧은 가지는 더 긴 선의 폭 안에 있으므로 버린다
    const twig=()=>{seg=seg.filter(b=>{const lb=b.t1-b.t0;if(lb>bw*2)return true;const e=[at(b,b.t0),at(b,b.t1)];
      return !seg.some(a=>a!==b&&a.t1-a.t0>lb*1.3&&e.every(x=>{const t=proj(a,x);return Math.abs(off(a,x))<bw*.85&&t>a.t0-bw&&t<a.t1+bw}))})};
    twig();
    // 갈림점이나 손떨림으로 나뉜 같은 직선을 다시 잇는다
    for(let again=true;again;){again=false;seg.sort((a,b)=>(b.t1-b.t0)-(a.t1-a.t0));
      out:for(let i=0;i<seg.length;i++)for(let j=i+1;j<seg.length;j++){const a=seg[i],b=seg[j],la=a.t1-a.t0,lb=b.t1-b.t0;
        const e=[at(b,b.t0),at(b,b.t1)],t=e.map(x=>proj(a,x)),lo=Math.min(...t),hi=Math.max(...t);
        if(ang(a,b)>(lb<bw*3?22:9)||e.some(x=>Math.abs(off(a,x))>bw*.6))continue;
        const gap=Math.max(lo-a.t1,a.t0-hi);if(gap>bw*1.15)continue;
        if(gap>1){let miss=0;const s=lo>a.t1?a.t1:hi;for(let z=0;z<=gap;z++){const c=at(a,s+z).map(Math.round);if(!g[c[1]*gw+c[0]])miss++}if(miss>1)continue}
        const P=a.P.concat(b.P),f=fit(P);f.wd=(a.wd*la+b.wd*lb)/(la+lb);seg[i]=f;seg.splice(j,1);again=true;break out}}
    twig();seg=seg.filter(s=>s.wd>=Math.max(1.6,bw*.45)&&s.t1-s.t0>bw*.55);
    seg.forEach(s=>{ // 원래 해상도로
      const l={k,c:[(s.c[0]-.5)*q,(s.c[1]-.5)*q],u:s.u,t0:s.t0*q,t1:s.t1*q,w:s.wd*q,m};recenter(l,bw*q,w,h);recenter(l,bw*q,w,h);refine(l,dark,w,h);
      const ends=[-1,1].map(d=>reach(l,d,w,h));l.e0=ends[0];l.e1=ends[1];lines.push(l)});
  });
  // 같은 색 띠 위에 겹쳐 잡힌 선은 긴 것만 남긴다
  lines.sort((a,b)=>(b.e1-b.e0)-(a.e1-a.e0));
  for(let i=lines.length-1;i>0;i--){const b=lines[i];
    if(lines.slice(0,i).some(a=>{if(a.k!==b.k||ang(a,b)>40)return false;let n=0;for(let z=0;z<=10;z++){const c=at(b,b.e0+(b.e1-b.e0)*z/10),t=proj(a,c);if(Math.abs(off(a,c))<a.w*.8&&t>a.e0-a.w*.5&&t<a.e1+a.w*.5)n++}return n>=7}))lines.splice(i,1)}
  // 만나는 벽이나 검은 벽 때문에 끊긴 같은 직선을 잇는다
  for(let again=true;again;){again=false;
    out2:for(const a of lines)for(const b of lines){if(a===b||a.k!==b.k||a.e1-a.e0<b.e1-b.e0||ang(a,b)>12)continue;
      const t=[proj(a,at(b,b.e0)),proj(a,at(b,b.e1))],lo=Math.min(...t),hi=Math.max(...t);
      const o=[b.e0,b.e1].map(z=>Math.abs(off(a,at(b,z))));if(Math.max(lo-a.e1,a.e0-hi)>a.w*1.3||Math.min(...o)>a.w*.5||Math.max(...o)>a.w)continue;
      a.e0=Math.min(a.e0,lo);a.e1=Math.max(a.e1,hi);a.t0=a.e0;a.t1=a.e1;lines.splice(lines.indexOf(b),1);again=true;break out2}}
  // 끝점: 다른 벽과 만나면 중심선 교점, 아니면 도면의 벽선 끝, 그것도 없으면 칠한 끝
  lines.forEach(l=>{l.P=[null,null];l.kind=['','']});
  lines.forEach(a=>[0,1].forEach(z=>{const te=z?a.e1:a.e0,d=z?1:-1;let best=null;
    lines.forEach(b=>{if(a===b||ang(a,b)<25)return;const X=cross(a,b),ta=proj(a,X),tb=proj(b,X),over=(te-ta)*d;
      if(over<-.5*b.w-.5*a.w||over>1.3*Math.max(a.w,b.w))return;
      const o0=b.e0-tb,o1=tb-b.e1;if(o0>.5*a.w+.5*b.w||o1>.5*a.w+.5*b.w)return;
      const s=Math.abs(over);if(!best||s<best.s)best={s,X,b}});
    if(best){a.P[z]=best.X;a.kind[z]='x'}}));
  const segs=lines.filter(l=>{const inner=l.kind[0]&&l.kind[1]?0:.35;return l.e1-l.e0>l.w*(1.3+inner)}).map(l=>{
    const ends=[0,1].map(z=>{if(l.P[z])return l.P[z];const te=z?l.e1:l.e0,s=face(l,z?1:-1,te,dark,w,h);if(s!=null)l.kind[z]='f';return at(l,s??te)});
    return {c:l.k,a:ends[0],b:ends[1],ka:l.kind[0]||'p',kb:l.kind[1]||'p',w:l.w}});
  return segs.filter(s=>hypot(s.a[0]-s.b[0],s.a[1]-s.b[1])>s.w);
}
// 칠한 띠를 가로질러 재어 가운데를 지나는 직선으로 다시 맞춘다. 다른 벽과 겹쳐 넓어진 곳은 뺀다
function recenter(l,bw,w,h){
  const e0=reach(l,-1,w,h),e1=reach(l,1,w,h),on=(t,o)=>{const p=at(l,t,o),X=Math.round(p[0]),Y=Math.round(p[1]);return X>=0&&Y>=0&&X<w&&Y<h&&l.m[Y*w+X]};
  let P=[];const N=Math.min(160,Math.max(24,Math.round((e1-e0)/3)));
  for(let i=1;i<N;i++){const t=e0+(e1-e0)*i/N;if(!on(t,0))continue;let a=0,b=0;while(a<bw*1.5&&on(t,-a-1))a++;while(b<bw*1.5&&on(t,b+1))b++;if(a+b+1<bw*1.4&&a+b+1>bw*.4)P.push([t,(b-a)/2])}
  for(let k=0;k<3;k++){
    if(P.length<6||P.at(-1)[0]-P[0][0]<bw*.6)return;
    let x=0,y=0,xx=0,xy=0;P.forEach(p=>{x+=p[0];y+=p[1]});x/=P.length;y/=P.length;P.forEach(p=>{xx+=(p[0]-x)**2;xy+=(p[0]-x)*(p[1]-y)});const m=xy/xx,f=p=>Math.abs(p[1]-y-m*(p[0]-x));
    const rs=P.map(f).sort((a,b)=>a-b),lim=Math.max(1.5,rs[rs.length>>1]*3);
    if(k<2&&rs.at(-1)>lim){P=P.filter(p=>f(p)<=lim);continue}
    const c=at(l,x,y),u=[l.u[0]-l.u[1]*m,l.u[1]+l.u[0]*m],n=hypot(...u);l.c=c;l.u=[u[0]/n,u[1]/n];l.t0=e0-x;l.t1=e1-x;return}
}
// 칠한 색 아래에 인쇄된 벽선을 찾아 기울기와 중심을 벽선에 맞춘다
function refine(l,dark,w,h){
  const L=l.t1-l.t0,r=Math.max(4,Math.round(l.w*.55)),N=Math.min(260,Math.max(20,Math.round(L/4)));if(L<l.w*1.2)return;
  const a0=l.t0+L*.08,a1=l.t1-L*.08,mid=(a0+a1)/2,half=(a1-a0)/2,max=Math.min(l.w*.4,half*.06),st=Math.max(.75,max/14);
  let best=null;
  for(let s=-max;s<=max+1e-6;s+=st){const pr=new Float32Array(2*r+1);
    for(let i=0;i<N;i++){const t=a0+(a1-a0)*i/(N-1),o=s*(t-mid)/half;for(let j=-r;j<=r;j++){const X=Math.round(l.c[0]+l.u[0]*t-l.u[1]*(j+o)),Y=Math.round(l.c[1]+l.u[1]*t+l.u[0]*(j+o));if(X>=0&&Y>=0&&X<w&&Y<h&&dark[Y*w+X])pr[j+r]++}}
    let e=0;for(const v of pr)e+=v*v;if(!best||e>best.e*1.0001)best={e,s,pr}}
  const g=[];best.pr.forEach((v,i)=>{if(v/N<.6)return;const x=g.at(-1);if(x&&i-x[1]<=1)x[1]=i;else g.push([i,i])});
  if(!g.length)return;
  const c=at(l,mid),th=best.s/half,u=[l.u[0]-l.u[1]*th,l.u[1]+l.u[0]*th],k=hypot(...u);u[0]/=k;u[1]/=k;
  const lo=g[0],hi=g.at(-1),one=g.length===1&&hi[1]-lo[0]<3;
  const o=one?0:(lo[0]+hi[1])/2-r;// 벽선이 하나만 보이면 중심은 칠한 중심을 그대로 쓴다
  l.c=[c[0]-u[1]*o,c[1]+u[0]*o];l.u=u;l.t0-=mid;l.t1-=mid;l.f=(g.length===1?[g[0]]:[lo,hi]).map(x=>(x[0]+x[1])/2-r-o);
}
// 칠한 색이 끝나는 위치
function reach(l,d,w,h){
  const e=d>0?l.t1:l.t0,s=e-d*Math.min(l.w*.8,(l.t1-l.t0)*.4);let last=s,miss=0;const r=Math.max(1,Math.round(l.w*.28));
  for(let t=s;miss<5&&Math.abs(t-s)<w+h;t+=d*.5){let n=0,c=0;for(let o=-r;o<=r;o+=Math.max(1,r/4)){const p=at(l,t,o),X=Math.round(p[0]),Y=Math.round(p[1]);c++;if(X>=0&&Y>=0&&X<w&&Y<h&&l.m[Y*w+X])n++}
    if(n>=c*.5){last=t;miss=0}else miss+=.5}
  return last;
}
// 벽선이 끝나는 위치. 칠한 끝에서 형광펜 폭 이내에 있을 때만 쓴다
function face(l,d,e,dark,w,h){
  if(!l.f)return null;const lim=l.w*1.05,out=[];
  for(const o of l.f){const hit=t=>{for(let j=-1.5;j<=1.5;j+=.75){const p=at(l,t,o+j),X=Math.round(p[0]),Y=Math.round(p[1]);if(X>=0&&Y>=0&&X<w&&Y<h&&dark[Y*w+X])return true}return false};
    const s=e-d*Math.min(lim,(l.e1-l.e0)*.4);let last=null,miss=0;for(let t=s;(t-e)*d<=lim+5&&miss<5;t+=d*.5){if(hit(t)){last=t;miss=0}else miss+=.5}
    if(last!=null&&(last-e)*d<lim&&Math.abs(last-e)<lim*.98)out.push(last)}
  if(!out.length)return null;if(out.length===2&&Math.abs(out[0]-out[1])>l.w*.6)return null;
  return out.reduce((a,b)=>a+b,0)/out.length-d*.5;
}

/* 선들을 벽체로 묶는다. mm: 1픽셀의 실제 길이(mm). doors: {끊긴 곳 id: true(문)|false} */
function link(segs,mm,doors={}){
  const L=s=>hypot(s.a[0]-s.b[0],s.a[1]-s.b[1]),lines=segs.map(s=>{const l=L(s)||1;return {s,c:s.a,u:[(s.b[0]-s.a[0])/l,(s.b[1]-s.a[1])/l],l}});
  const near=(p,q,t=3)=>hypot(p[0]-q[0],p[1]-q[1])<t;
  // 끊긴 곳: 같은 색의 일직선 두 벽 사이 0.4~3.2m
  const gaps=[];
  lines.forEach((a,i)=>lines.forEach((b,j)=>{if(j<=i||a.s.c!==b.s.c||ang(a,b)>6)return;
    const t=[proj(a,b.s.a),proj(a,b.s.b)],o=Math.max(Math.abs(off(a,b.s.a)),Math.abs(off(a,b.s.b)));if(o>Math.max(a.s.w||8,b.s.w||8)*.7)return;
    const lo=Math.min(...t),hi=Math.max(...t),fwd=lo>=a.l;if(!fwd&&hi>0)return;
    const pa=fwd?a.s.b:a.s.a,pb=(t[0]<t[1])===fwd?b.s.a:b.s.b,g=hypot(pa[0]-pb[0],pa[1]-pb[1]),m=g*mm/1000;if(m<.4||m>3.2)return;
    // 사이에 다른 벽이 지나가면 문이 아니다
    if(lines.some(c=>{if(c===a||c===b||ang(a,c)<25)return false;const X=cross(a,c),ta=proj(a,X),tc=proj(c,X),z=fwd?[a.l,lo]:[hi,0];return ta>z[0]-2&&ta<z[1]+2&&tc>-4&&tc<c.l+4}))return;
    gaps.push({id:[a.s.id,b.s.id].sort().join('|'),i,j,pa,pb,m})}));
  // 문으로 확인된 곳을 이어 하나의 구간으로 만든다
  const up=lines.map((_,i)=>i),root=i=>up[i]===i?i:(up[i]=root(up[i])),open=gaps.filter(g=>doors[g.id]===true);
  open.forEach(g=>up[root(g.i)]=root(g.j));
  const R=[];lines.forEach((l,i)=>{const r=root(i);(R[r]=R[r]||[]).push(i)});
  const runs=R.filter(Boolean).map(ix=>{const base=lines[ix.reduce((m,i)=>lines[i].l>lines[m].l?i:m)],pts=ix.flatMap(i=>[lines[i].s.a,lines[i].s.b]).sort((p,q)=>proj(base,p)-proj(base,q));
    const a=pts[0],b=pts.at(-1),l=hypot(a[0]-b[0],a[1]-b[1]),ss=ix.map(i=>lines[i].s),own=ss.find(s=>s.len>0);
    return {segs:ss.map(s=>s.id),c:base.s.c,w:base.s.w||8,a,b,u:l?[(b[0]-a[0])/l,(b[1]-a[1])/l]:base.u,px:l,m:own?own.len:Math.round(l*mm/10)/100,edited:!!own,sep:ss.some(s=>s.sep),doors:open.filter(g=>ix.includes(g.i)).map(g=>g.m),tj:0,
      ends:[a,b].map(p=>{const s=ss.find(s=>s.a===p||s.b===p);return s?(s.a===p?s.ka:s.kb):'p'})}});
  // T자: 어떤 벽의 끝이 다른 벽의 중간에 닿은 곳
  runs.forEach(r=>[r.a,r.b].forEach(p=>{const t=runs.find(o=>{if(o===r)return false;const l={c:o.a,u:o.u},x=proj(l,p);return Math.abs(off(l,p))<4&&x>o.w*.5&&x<o.px-o.w*.5});if(t)t.tj++}));
  // 모서리: 같은 색 벽 둘의 끝이 한 점에서 만나는 곳
  const nx=runs.map(()=>[-1,-1]);
  runs.forEach((r,i)=>[r.a,r.b].forEach((p,z)=>{const m=[];runs.forEach((o,j)=>{if(j!==i)[o.a,o.b].forEach((q,y)=>{if(near(p,q))m.push([j,y])})});
    if(m.length!==1)return;const o=runs[m[0][0]];if(o.c===r.c&&!o.sep&&!r.sep&&ang({u:o.u},{u:r.u})>=25)nx[i][z]=m[0][0]}));
  const seen=new Set(),walls=[];
  const add=(list,shape)=>walls.push({c:runs[list[0]].c,shape,runs:list.map(i=>runs[i])});
  const go=(i,from)=>{const o=[i];seen.add(i);let p=from,c=i;for(;;){const n=nx[c].find(x=>x>=0&&x!==p&&!seen.has(x));if(n==null)break;o.push(n);seen.add(n);p=c;c=n}return o};
  const S=['','I','L','U'];let lost=0;
  const put=(o,closed)=>{if(closed&&o.length===4){add(o,'O');return}
    for(let i=0;i<o.length;i+=3){const x=o.slice(i,i+3);add(x,S[x.length]);if(i)lost++}if(closed)lost++};
  runs.forEach((r,i)=>{if(!seen.has(i)&&nx[i].filter(x=>x>=0).length<2)put(go(i,-1),false)});
  runs.forEach((r,i)=>{if(!seen.has(i))put(go(i,-1),true)});
  // 위에서 아래, 왼쪽에서 오른쪽 순서로 번호를 매긴다
  const key=x=>Math.min(...x.runs.flatMap(r=>[r.a[1],r.b[1]])),kx=x=>Math.min(...x.runs.flatMap(r=>[r.a[0],r.b[0]]));
  const band=Math.max(40,...runs.map(r=>r.w*2));walls.sort((a,b)=>Math.round(key(a)/band)-Math.round(key(b)/band)||kx(a)-kx(b));
  return {walls,gaps,lost};
}
G.LGSScan={paper,pick,suggest,detect,link};
if(typeof WorkerGlobalScope!=='undefined'&&G instanceof WorkerGlobalScope)G.onmessage=e=>{const {fn,img,args}=e.data;try{G.postMessage({r:G.LGSScan[fn](img,...args)})}catch(x){G.postMessage({e:String(x&&x.message||x)})}};
})(typeof self!=='undefined'?self:globalThis);
