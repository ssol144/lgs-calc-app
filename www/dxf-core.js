// DXF(ASCII)에서 LWPOLYLINE · POLYLINE · LINE만 읽는 작은 파서. 화면과 무관한 계산만 한다
(function(G){
'use strict';
const UNIT={1:['인치',.0254],2:['피트',.3048],4:['mm',.001],5:['cm',.01],6:['m',1],14:['dm',.1]};
const fail=m=>{throw Object.assign(new Error(m),{user:m})};
function decode(buf){
  const u=new Uint8Array(buf);let head='';for(let i=0;i<Math.min(u.length,22);i++)head+=String.fromCharCode(u[i]);
  if(head.startsWith('AutoCAD Binary DXF'))fail('이진(Binary) DXF는 읽을 수 없습니다. CAD에서 ASCII DXF로 다시 저장하세요.');
  if(/^AC10\d\d/.test(head))fail('DWG 파일입니다. CAD에서 DXF로 저장한 뒤 불러오세요.');
  // 2007 이후는 UTF-8, 그 전의 한글 도면은 CP949
  try{return new TextDecoder('utf-8',{fatal:true}).decode(u)}catch(e){return new TextDecoder('euc-kr').decode(u)}
}
const name=s=>String(s??'0').replace(/\\U\+([0-9A-Fa-f]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16))).trim()||'0';
function parse(buf){
  const L=decode(buf).split(/\r\n|\n|\r/),P=[];for(let i=0;i+1<L.length;i+=2){const c=parseInt(L[i],10);if(Number.isNaN(c)){if(!L[i].trim()&&i+2>=L.length)break;fail('DXF 형식이 아니거나 파일이 손상되었습니다.')}P.push([c,L[i+1].trim()])}
  if(!P.some(x=>x[0]===0&&x[1]==='SECTION'))fail('DXF 형식이 아니거나 파일이 손상되었습니다.');
  let units=0,sec='',cur=null,pl=null;const ent=[],skipped={};
  const done=()=>{const e=cur;cur=null;if(!e)return;
    if(e.t==='VERTEX'){if(pl&&!(e.f&16))pl.pts.push([e.x,e.y,e.b||0]);return}
    if(e.t==='SEQEND'){if(pl&&!(pl.f&(16|64)))ent.push(pl);pl=null;return}
    if(e.paper)return;
    if(e.t==='POLYLINE'){pl=Object.assign(e,{pts:[]});return}
    if(e.t==='LWPOLYLINE'||e.t==='LINE'){ent.push(e);return}
    skipped[e.t]=(skipped[e.t]||0)+1};
  for(let i=0;i<P.length;i++){const [c,v]=P[i];
    if(c===0){done();if(v==='SECTION'){sec=P[i+1]&&P[i+1][0]===2?P[++i][1]:'';continue}if(v==='ENDSEC'){sec='';pl=null;continue}
      if(sec==='ENTITIES')cur={t:v,layer:pl&&v==='VERTEX'?pl.layer:'0',f:0,pts:[],z:1};continue}
    if(sec==='HEADER'&&c===9&&v==='$INSUNITS'&&P[i+1]){units=parseInt(P[i+1][1],10)||0;continue}
    if(!cur)continue;const n=parseFloat(v);
    if(c===8)cur.layer=name(v);else if(c===67)cur.paper=n===1;else if(c===70)cur.f=n|0;else if(c===230)cur.z=n;
    else if(cur.t==='LWPOLYLINE'){if(c===10)cur.pts.push([n,0,0]);else if(c===20&&cur.pts.length)cur.pts[cur.pts.length-1][1]=n;else if(c===42&&cur.pts.length)cur.pts[cur.pts.length-1][2]=n}
    else if(cur.t==='LINE'){if(c===10)cur.x=n;else if(c===20)cur.y=n;else if(c===11)cur.x2=n;else if(c===21)cur.y2=n}
    else if(cur.t==='VERTEX'){if(c===10)cur.x=n;else if(c===20)cur.y=n;else if(c===42)cur.b=n}}
  done();
  const layers=new Map(),lay=n=>{if(!layers.has(n))layers.set(n,{name:n,raw:[],lines:[]});return layers.get(n)};let ext=[Infinity,Infinity,-Infinity,-Infinity];
  const see=p=>{ext=[Math.min(ext[0],p[0]),Math.min(ext[1],p[1]),Math.max(ext[2],p[0]),Math.max(ext[3],p[1])]};
  ent.forEach(e=>{const m=e.z<0&&e.t!=='LINE'?-1:1;
    if(e.t==='LINE'){const a=[e.x,e.y,0],b=[e.x2,e.y2,0];if([...a,...b].every(Number.isFinite)){see(a);see(b);lay(e.layer).lines.push([a,b])}return}
    const p=e.pts.filter(q=>Number.isFinite(q[0])&&Number.isFinite(q[1])).map(q=>[q[0]*m,q[1],q[2]*m]);if(p.length<2)return;p.forEach(see);lay(e.layer).raw.push({p,closed:!!(e.f&1)})});
  const span=Math.max(ext[2]-ext[0],ext[3]-ext[1]),tol=Math.max(span/2e5,1e-9);
  const out=[...layers.values()].map(l=>({name:l.name,items:[...l.raw.map(x=>shape(x.p,x.closed,tol)),...chain(l.lines,tol)].filter(Boolean)})).filter(l=>l.items.length);
  out.sort((a,b)=>a.name<b.name?-1:1);
  return {units,unit:UNIT[units]||null,layers:out,skipped,size:Number.isFinite(span)?[ext[2]-ext[0],ext[3]-ext[1]]:[0,0]};
}
const D=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
// 호(bulge)는 15° 이하의 짧은 현으로 나눈다. pts[i][2]가 1이면 그 점에서 시작하는 변이 앞 변과 이어진 곡선이다
function shape(p,closed,tol){
  const n=p.length,o=[],put=q=>{const l=o[o.length-1];if(l&&D(l,q)<=tol){l[2]=q[2];return}o.push(q)};let arc=false;
  for(let i=0;i<n;i++){const a=p[i],last=i===n-1,b=p[(i+1)%n];put([a[0],a[1],0]);if(last&&!closed||!a[2])continue;
    const d=D(a,b);if(d<=tol)continue;arc=true;const th=4*Math.atan(a[2]),k=Math.max(2,Math.ceil(Math.abs(th)/(Math.PI/12))),R=d/2/Math.sin(th/2),ux=(b[0]-a[0])/d,uy=(b[1]-a[1])/d,h=R*Math.cos(th/2),cx=(a[0]+b[0])/2-uy*h,cy=(a[1]+b[1])/2+ux*h;
    for(let j=1;j<k;j++){const t=th*j/k,x=a[0]-cx,y=a[1]-cy;put([cx+x*Math.cos(t)-y*Math.sin(t),cy+x*Math.sin(t)+y*Math.cos(t),1])}}
  if(o.length>2&&D(o[0],o[o.length-1])<=tol){o.pop();closed=true}
  return clean(o,closed&&o.length>2,arc);
}
// 한 직선 위의 중간 점은 뺀다
function clean(o,closed,arc){
  const bend=(a,b,c)=>{const x=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]),y=(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]);return Math.abs(Math.atan2(x,y))};
  const r=o.filter((q,i)=>{if(!closed&&(i===0||i===o.length-1)||q[2])return true;return bend(o[(i-1+o.length)%o.length],q,o[(i+1)%o.length])>2e-4});
  return r.length<2||closed&&r.length<3?null:{pts:r,closed,arc};
}
// 끝점이 만나는 LINE을 이어 붙인다. 셋 이상이 만나는 점에서는 끊는다
function chain(lines,tol){
  const g=new Map(),nodes=[],t2=tol*4,node=p=>{const x=Math.floor(p[0]/t2),y=Math.floor(p[1]/t2);for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const n of g.get((x+i)+','+(y+j))||[])if(D(nodes[n].p,p)<=t2)return n;
    const n=nodes.push({p,e:[]})-1,k=x+','+y;if(!g.has(k))g.set(k,[]);g.get(k).push(n);return n};
  const E=[],seen=new Set();lines.forEach(([a,b])=>{const i=node(a),j=node(b),k=Math.min(i,j)+'_'+Math.max(i,j);if(i===j||seen.has(k))return;seen.add(k);nodes[i].e.push(E.length);nodes[j].e.push(E.length);E.push([i,j])});
  const used=new Set(),out=[];
  const walk=(e,from)=>{const o=[from];let n=from;for(;;){used.add(e);n=E[e][0]===n?E[e][1]:E[e][0];o.push(n);if(nodes[n].e.length!==2||n===from)break;const x=nodes[n].e.find(y=>!used.has(y));if(x==null)break;e=x}return o};
  const add=o=>{const c=o.length>3&&o[0]===o[o.length-1];if(c)o.pop();out.push(clean(o.map(i=>[nodes[i].p[0],nodes[i].p[1],0]),c,false))};
  E.forEach((x,e)=>{if(used.has(e))return;const s=x.find(i=>nodes[i].e.length!==2);if(s!=null)add(walk(e,s))});
  E.forEach((x,e)=>{if(!used.has(e))add(walk(e,x[0]))});
  return out;
}
// 나란한 두 선(간격 40~350mm)이 많으면 벽을 이중선으로 그린 도면일 가능성이 크다. scale: 도면 단위 → m
function doubled(items,scale){
  const e=[];items.forEach(s=>s.pts.forEach((a,i)=>{const b=s.pts[i+1]||(s.closed?s.pts[0]:null);if(b){const l=D(a,b)*scale;if(l>.5)e.push({a:[a[0]*scale,a[1]*scale],b:[b[0]*scale,b[1]*scale],l})}}));
  if(e.length>1500||!e.length)return false;let hit=0,all=0;
  e.forEach(x=>{all+=x.l;const u=[(x.b[0]-x.a[0])/x.l,(x.b[1]-x.a[1])/x.l],pr=p=>(p[0]-x.a[0])*u[0]+(p[1]-x.a[1])*u[1],of=p=>-(p[0]-x.a[0])*u[1]+(p[1]-x.a[1])*u[0];
    if(e.some(y=>{if(y===x)return false;const o1=of(y.a),o2=of(y.b);if(Math.abs(o1-o2)>.01*y.l||Math.abs(o1)<.04||Math.abs(o1)>.35)return false;const p=[pr(y.a),pr(y.b)].sort((a,b)=>a-b);return Math.min(x.l,p[1])-Math.max(0,p[0])>.6*Math.min(x.l,y.l)}))hit+=x.l});
  return hit>all*.4;
}
G.LGSDxf={parse,doubled};
})(typeof self!=='undefined'?self:globalThis);
