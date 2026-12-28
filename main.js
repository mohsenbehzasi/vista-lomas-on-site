(async()=>{'use strict';
/* Vista Lomas on site: the camera picture with the planned buildings drawn in their surveyed place.
   Page axes: x = east, y = height above sea, z = south, in metres from E0/N0 on the UTM 19N grid. */
const T=THREE,$=i=>document.getElementById(i),RAD=Math.PI/180,DEG=180/Math.PI,TAU=Math.PI*2;
const E0=337950,N0=2184290,LAT=19.7476,LON=-70.546;
const CONV=.524,DECL=-12.1;        // degrees. grid azimuth = true + CONV, true azimuth = compass + DECL (end of 2026)
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),wrap=a=>{a=(a+Math.PI)%TAU;return(a<0?a+TAU:a)-Math.PI},lerp=(a,b,t)=>a+(b-a)*t,smooth=(a,b,v)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v)};
const mem={get(k,d){try{const v=localStorage.getItem('vl.'+k);return v==null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem('vl.'+k,JSON.stringify(v))}catch{}}};
const S={bg:'photo',plan:mem.get('plan','new'),lev:'real',street:false,names:true,hills:true,see:1,eye:1.6,
  pos:{x:0,z:0,has:false,src:'',acc:0,show:null},yaw:0,yawT:0,yawSrc:'',pitch:0,fov:0,fovSrc:'guess',delay:.06,cam:1,
  light:{mode:'now',hour:10},here:{az:0,dist:34,turn:0,type:'A',set:false},sensor:false,line:false,sunFind:false,W:1,H:1,f:1};
if(!['new','1A'].includes(S.plan))S.plan='new';

/* ------------------------------------------------------------------ small geometry helpers */
function utm(lat,lon){              // WGS84 to UTM 19N
  const a=6378137,f=1/298.257223563,k=.9996,e=f*(2-f),ep=e/(1-e),p=lat*RAD,s=Math.sin(p),c=Math.cos(p),t=Math.tan(p),n=a/Math.sqrt(1-e*s*s),t2=t*t,C=ep*c*c,A=c*(lon+69)*RAD;
  const m=a*((1-e/4-3*e*e/64-5*e**3/256)*p-(3*e/8+3*e*e/32+45*e**3/1024)*Math.sin(2*p)+(15*e*e/256+45*e**3/1024)*Math.sin(4*p)-35*e**3/3072*Math.sin(6*p));
  return[k*n*(A+(1-t2+C)*A**3/6+(5-18*t2+t2*t2+72*C-58*ep)*A**5/120)+5e5,k*(m+n*t*(A*A/2+(5-t2+9*C+4*C*C)*A**4/24+(61-58*t2+t2*t2+600*C-330*ep)*A**6/720))]}
function sunAt(d){                  // azimuth on the map grid and height, radians
  const j=(d/864e5+2440587.5-2451545)/36525,L=(280.46646+j*(36000.76983+j*.0003032))*RAD,M=(357.52911+j*(35999.05029-.0001537*j))*RAD,e=.016708634-j*(.000042037+.0000001267*j);
  const C=Math.sin(M)*(1.914602-j*(.004817+.000014*j))+Math.sin(2*M)*(.019993-.000101*j)+Math.sin(3*M)*.000289,o=(125.04-1934.136*j)*RAD,la=L+(C-.00569-.00478*Math.sin(o))*RAD,ep=(23.4392911-j*.0130042+.00256*Math.cos(o))*RAD;
  const dec=Math.asin(Math.sin(ep)*Math.sin(la)),y=Math.tan(ep/2)**2,eq=4*DEG*(y*Math.sin(2*L)-2*e*Math.sin(M)+4*e*y*Math.sin(M)*Math.cos(2*L)-.5*y*y*Math.sin(4*L)-1.25*e*e*Math.sin(2*M));
  const h=(((d/6e4)%1440+eq+4*LON)/4-180)*RAD,p=LAT*RAD;let el=Math.asin(Math.sin(p)*Math.sin(dec)+Math.cos(p)*Math.cos(dec)*Math.cos(h));const az=Math.atan2(Math.sin(h),Math.cos(h)*Math.sin(p)-Math.tan(dec)*Math.cos(p))+Math.PI;
  el+=el>-.01?1.02/Math.tan((el*DEG+10.3/(el*DEG+5.11))*RAD)/60*RAD:0;return{az:az+CONV*RAD,el}}
const dirOf=(az,el,v=new T.Vector3())=>v.set(Math.sin(az)*Math.cos(el),Math.sin(el),-Math.cos(az)*Math.cos(el));
function inside(p,x,z){let k=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[i],b=p[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])k=!k}return k}
function edgeDist(p,x,z){let m=1e9;for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[j],b=p[i],dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);m=Math.min(m,Math.hypot(a[0]+dx*t-x,a[1]+dz*t-z))}return inside(p,x,z)?-m:m}
const say=(t,s)=>{const e=$('say'),k=t+'|'+(s||'');if(e.dataset.k===k)return;e.dataset.k=k;e.textContent='';const b=document.createElement('b');b.textContent=t;e.append(b);if(s){const q=document.createElement('span');q.textContent=s;e.append(q)}};
let toastT=0;const toast=(t,ms=3600)=>{const e=$('toast');e.textContent=t;e.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>e.hidden=true,ms)};

/* ------------------------------------------------------------------ opening picture: drone photo with solved camera */
const PH={x:3050,y:900,w:3300,h:3700,f:5600,E:337515.775,N:2184064.596,H:115.7,yaw:53.154*RAD,pitch:-9.15*RAD,roll:.14*RAD,when:Date.UTC(2025,10,7,16,45,6)};
const gl=$('gl'),video=$('cam'),photo=$('photo');
const renderer=new T.WebGLRenderer({canvas:gl,antialias:true,alpha:true,powerPreference:'high-performance'});
renderer.outputEncoding=T.LinearEncoding;renderer.setClearColor(0,0);renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
const scene=new T.Scene(),camera=new T.PerspectiveCamera();camera.matrixAutoUpdate=false;scene.matrixWorldAutoUpdate=true;
function project(px,py,f,near,far){camera.projectionMatrix.makePerspective(-px/f*near,(S.W-px)/f*near,py/f*near,-(S.H-py)/f*near,near,far);camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();S.f=f;S.px=px;S.py=py}
function size(){
  S.W=innerWidth;S.H=innerHeight;renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.setSize(S.W,S.H,false);
  const wide=S.W>S.H,s=Math.max(S.W/PH.w,S.H/PH.h)*(wide?1.3:1),sx=wide?5000:5230;PH.s=s;PH.ox=clamp(S.W*(wide?.72:.5)-(sx-PH.x)*s,S.W-PH.w*s,0);const tx=wide?0:$('start').querySelector('.in').getBoundingClientRect().top;PH.oy=clamp((tx>90?44+(tx-44)*.72:S.H*.4)-(2470-PH.y)*s,S.H-PH.h*s,0);
  photo.style.width=PH.w*s+'px';photo.style.height=PH.h*s+'px';photo.style.transform=`translate(${PH.ox}px,${PH.oy}px)`;lens()}
function lens(){                    // match the 3D camera to the picture behind it
  if(S.bg==='photo'){project((4096-PH.x)*PH.s+PH.ox,(2304-PH.y)*PH.s+PH.oy,PH.f*PH.s,20,6000);return}
  let vw=video.videoWidth||S.W,vh=video.videoHeight||S.H;if(S.bg!=='video'){vw=S.W;vh=S.H}
  const f=Math.max(vw,vh)/2/Math.tan(S.fov*RAD/2),s=Math.max(S.W/vw,S.H/vh);project(S.W/2,S.H/2,f*s,.4,5000)}
S.fov=(()=>{                        // long side of the picture, degrees: first guess from the phone model, measured later
  const a=Math.min(screen.width,screen.height),b=Math.max(screen.width,screen.height),k=a+'x'+b,m={'375x667':63,'414x736':63,'375x812':66.5,'390x844':67,'428x926':67,'414x896':67,'393x852':69,'430x932':70,'402x874':70.5,'440x956':71.5,'420x912':67};return m[k]||67})();
{const m=mem.get('lens',null);if(m&&m.k===screen.width+'x'+screen.height){S.fov=m.fov;S.fovSrc=m.src;S.delay=m.delay}}
size();addEventListener('resize',()=>{size();mapSize()});

/* ------------------------------------------------------------------ unpack */
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const DB=await(async()=>{const el=$('data'),s=el.textContent.trim(),un=t=>{if(Uint8Array.fromBase64)return Uint8Array.fromBase64(t);const c=atob(t),b=new Uint8Array(c.length);for(let i=0;i<b.length;i++)b[i]=c.charCodeAt(i);return b};el.textContent='';let l;
  if(s)l=[un(s)];                   // everything in one file
  else for(let k=0;;k++)try{        // beside the page: show how much has arrived, try again when the signal drops
    const r=await(k?fetch('data.json',{cache:'reload'}):window.VLDATA||fetch('data.json'));if(!r.ok)throw new Error('answer '+r.status);
    const rd=r.body.getReader(),all=+el.dataset.size,b=[];let n=0,p0=-1;
    for(;;){const{done,value}=await rd.read();if(done)break;b.push(value);n+=value.length;const p=Math.min(99,Math.floor(n/all*100));if(p!==p0){p0=p;$('goT').textContent='Loading the buildings '+p+'%'}}
    l=JSON.parse(await new Blob(b).text()).map(un);break}
  catch(e){if(k>=3)throw Object.assign(e,{net:true});$('goT').textContent='Weak signal, trying again…';await wait(1500*(k+1))}
  const a=await new Response(new Blob(l).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),n=new DataView(a).getUint32(0,true);
  return{H:JSON.parse(new TextDecoder().decode(new Uint8Array(a,4,n))),a,o:4+n}})();
const H=DB.H,u8=r=>new Uint8Array(DB.a,DB.o+r[0],r[1]),i8=r=>new Int8Array(DB.a,DB.o+r[0],r[1]),i16=r=>new Int16Array(DB.a,DB.o+r[0],r[1]>>1),u16=r=>new Uint16Array(DB.a,DB.o+r[0],r[1]>>1),f32=r=>new Float32Array(DB.a,DB.o+r[0],r[1]>>2);
const pic=(r,type)=>new Promise((ok,no)=>{const u=URL.createObjectURL(new Blob([u8(r)],{type})),i=new Image();i.onload=()=>{URL.revokeObjectURL(u);ok(i)};i.onerror=no;i.src=u});
const tex=(img,mip)=>{const t=new T.Texture(img);t.flipY=false;t.generateMipmaps=!!mip;t.minFilter=mip?T.LinearMipmapLinearFilter:T.LinearFilter;t.magFilter=T.LinearFilter;if(mip)t.anisotropy=8;t.needsUpdate=true;return t};
for(const p of H.P)p.id=p.id.replace(/^(\w\w)\./,'$1·');

/* ------------------------------------------------------------------ real ground, from the land survey */
const G=(()=>{const g=H.ground,d=i16(g.d),y=new Float32Array(g.w*g.h);for(let j=0;j<g.h;j++){let a=0;for(let i=0;i<g.w;i++){a+=d[j*g.w+i];y[j*g.w+i]=a/100}}return{...g,y}})();
function groundAt(x,z){const u=clamp((x-G.x0)/G.g,0,G.w-1.001),v=clamp((z-G.z0)/G.g,0,G.h-1.001),i=u|0,j=v|0,a=u-i,b=v-j,k=j*G.w+i,h=G.y;return(h[k]*(1-a)+h[k+1]*a)*(1-b)+(h[k+G.w]*(1-a)+h[k+G.w+1]*a)*b}

/* ------------------------------------------------------------------ materials */
const sun=new T.DirectionalLight(0xffffff,1);sun.castShadow=true;sun.shadow.mapSize.set(3072,3072);sun.shadow.normalBias=.14;sun.shadow.bias=-.0004;sun.shadow.radius=1.6;sun.shadow.autoUpdate=true;scene.add(sun,sun.target);
const U={uSky:{value:new T.Vector3()},uGnd:{value:new T.Vector3()},uSun:{value:new T.Vector3()},uSunDir:{value:new T.Vector3(0,1,0)},uHor:{value:new T.Vector3()},uHorB:{value:new T.Vector3()},uZen:{value:new T.Vector3()},uGndR:{value:new T.Vector3()},uExp:{value:.62},uHaze:{value:1/3500},uDetail:{value:null},uTime:{value:0}};
const LIGHT=`
uniform vec3 uSky,uGnd,uSun,uSunDir,uHor,uHorB,uZen,uGndR;uniform float uExp,uHaze;
#include <common>
#include <packing>
#include <shadowmap_pars_fragment>
float shAt(float r,vec2 o){
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  vec4 q=vDirectionalShadowCoord[0];q.xy+=o/directionalLightShadows[0].shadowMapSize*q.w;return getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowBias,r,q);
#else
  return 1.;
#endif
}
float sunShadow(){return shAt(1.6,vec2(0.));}
float softShadow(){return .25*(shAt(3.,vec2(2.,1.))+shAt(3.,vec2(-1.,2.))+shAt(3.,vec2(-2.,-1.))+shAt(3.,vec2(1.,-2.)));}
vec3 skyCol(vec3 d){float h=max(d.y,0.),s=max(dot(d,uSunDir),0.),w=pow(max(dot(normalize(d.xz+1e-5),normalize(uSunDir.xz+1e-5)),0.),2.);vec3 hz=mix(uHorB,uHor,w);vec3 c=mix(hz,uZen,pow(h,.45))+uSun*(.10*pow(s,90.)+.05*pow(s,9.));return d.y<0.?mix(hz*.8,uGndR,smoothstep(0.,-.12,d.y)):c;}
/* what a window mirrors: trees all round, sky above them */
vec3 envCol(vec3 d){float a=atan(d.x,d.z),e=.10+.022*sin(a*9.)+.016*sin(a*23.+1.)+.010*sin(a*51.);vec3 t=vec3(.050,.075,.030)*(uSky.g*1.2+uSun.g*(.25+.35*max(-dot(normalize(d.xz+1e-5),uSunDir.xz),0.)))*(.75+.25*sin(a*77.)*sin(d.y*130.));return mix(t,skyCol(vec3(d.x,max(d.y,.02),d.z)),smoothstep(e-.02,e+.02,d.y));}
vec3 finish(vec3 c,float dist){c=mix(c,uHorB,1.-exp(-dist*uHaze));c*=uExp;c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}`;
const VERT_SH=`
#include <common>
#include <shadowmap_pars_vertex>`;
const VERT_END=`vec4 worldPosition=modelMatrix*vec4(position,1.);vec3 transformedNormal=normalMatrix*normal;
  #include <shadowmap_vertex>
  vW=worldPosition.xyz;gl_Position=projectionMatrix*viewMatrix*worldPosition;`;
const litU=o=>Object.assign(T.UniformsUtils.clone(T.UniformsLib.lights),U,o);
function solidMat(m,light){
  const col=[],det=[];for(const q of m.mats){col.push(new T.Vector4(q[0],q[1],q[2],q[3]));det.push(new T.Vector4(1/q[4],q[5],q[6],0))}
  const mat=new T.ShaderMaterial({lights:true,defines:{NM:m.mats.length},uniforms:litU({uCol:{value:col},uDet:{value:det},uLight:{value:light}}),
  vertexShader:`attribute vec4 lt;attribute vec2 luv;uniform vec4 uCol[NM];uniform vec4 uDet[NM];varying vec3 vL,vNl,vN,vW,vT;varying vec4 vC,vD;varying vec2 vU;${VERT_SH}
  void main(){int m=int(lt.w*255.+.5);vC=uCol[m];vD=uDet[m];vL=position;vNl=normal;vT=lt.xyz;vU=luv;vN=normalize(mat3(modelMatrix)*normal);${VERT_END}}`,
  fragmentShader:`precision highp sampler2DArray;uniform sampler2D uLight;uniform sampler2DArray uDetail;varying vec3 vL,vNl,vN,vW,vT;varying vec4 vC,vD;varying vec2 vU;${LIGHT}
  void main(){
    vec2 L=vT.z>.5?texture2D(uLight,vU).rg:vT.xy;L*=L;vec3 N=normalize(vN),alb=vC.rgb;
    if(vC.w>-.5){vec3 n=normalize(vNl);vec2 uv=abs(n.y)>.7?vL.xz:vec2(dot(vL,normalize(vec3(-n.z,0.,n.x))),-vL.y);uv*=vD.x;float la=floor(vC.w+.5);vec3 t=texture(uDetail,vec3(uv,la)).rgb;
      if(la<.5)t=.5*(t+texture(uDetail,vec3(uv.yx*.173+.31,0.)).rgb);t*=1.992;alb*=mix(vec3(1.),t*t,vD.y);}
    vec3 V=normalize(vW-cameraPosition);float dist=length(vW-cameraPosition),nl=max(dot(N,uSunDir),0.),sh=nl>0.?sunShadow():0.;
    vec3 c=alb*(L.x*uSky+L.y*uGnd+nl*sh*uSun);
    if(vD.z>0.){vec3 r=reflect(V,N);float F=vD.z*(.25+.75*pow(1.-max(dot(-V,N),0.),4.));c+=envCol(r)*F*min(1.,L.x+L.y+.1);}
    gl_FragColor=vec4(finish(c,dist),1.);}`});
  mat.shadowSide=T.DoubleSide;return mat}
const glassMat=new T.ShaderMaterial({lights:true,side:T.DoubleSide,uniforms:litU({}),transparent:true,premultipliedAlpha:true,depthWrite:false,
  vertexShader:`varying vec3 vN,vW;${VERT_SH}
  void main(){vN=normalize(mat3(modelMatrix)*normal);${VERT_END}}`,
  fragmentShader:`varying vec3 vN,vW;${LIGHT}
  void main(){vec3 N=normalize(vN),V=normalize(vW-cameraPosition);float c=abs(dot(N,V)),F=.085+.915*pow(1.-c,5.);vec3 r=reflect(V,N);float s=max(dot(r,uSunDir),0.);
    vec3 k=envCol(r)*F+uSun*F*30.*pow(s,1800.)*sunShadow();float a=1.-.70*(1.-F);gl_FragColor=vec4(finish(k+vec3(.004,.006,.007),length(vW-cameraPosition))*mix(1.,a,.35),a);}`});
const roomMat=new T.ShaderMaterial({lights:true,side:T.DoubleSide,uniforms:litU({}),depthWrite:false,vertexShader:`varying vec3 vL,vW;${VERT_SH}
  void main(){vL=position;${VERT_END}}`,fragmentShader:`varying vec3 vL,vW;${LIGHT}
  void main(){float f=fract(vL.y/3.),k=mix(.016,.040,smoothstep(.75,.1,f));gl_FragColor=vec4(finish(vec3(1.,.98,.94)*k*(uSky.g*1.4+.12),length(vW-cameraPosition)),1.);}`});
/* shade and sun shadow that fall on the real ground: only darkens the camera picture */
const shadeMat=(t,b)=>new T.ShaderMaterial({lights:true,uniforms:litU({uAO:{value:t},uBox:{value:new T.Vector4(...b)},uDark:{value:1}}),transparent:true,premultipliedAlpha:true,depthWrite:false,
  vertexShader:`varying vec3 vW;varying vec2 vU;uniform vec4 uBox;${VERT_SH}
  void main(){vU=(position.xz-uBox.xz)/(uBox.yw-uBox.xz);${VERT_END}}`,
  fragmentShader:`varying vec3 vW;varying vec2 vU;uniform sampler2D uAO;uniform float uDark;${LIGHT}
  void main(){float a=texture2D(uAO,vU).r;vec2 e=min(vU,1.-vU);float k=smoothstep(0.,.05,min(e.x,e.y)),near=smoothstep(.995,.90,a),s=(1.-softShadow())*smoothstep(.02,.22,a)*near*min(1.,uSun.x)*.40,o=(1.-a)*.55*smoothstep(.02,.22,a);gl_FragColor=vec4(0.,0.,0.,(1.-(1.-s)*(1.-o))*k*uDark);}`});

/* ------------------------------------------------------------------ buildings */
function makeGeo(m){
  const V=m.V,P=new Float32Array(V*3),N=new Int8Array(V*4),L=new Uint8Array(V*4),W=new Uint16Array(V*2),I=V>65535?new Uint32Array(m.I):new Uint16Array(m.I);
  for(let k=0;k<3;k++){const d=i16(m.pos[k]),n=i8(m.nor[k]),s=m.s[k],c=m.c[k];let a=0;for(let i=0;i<V;i++){a=(a+d[i])<<16>>16;P[i*3+k]=a*s+c;N[i*4+k]=n[i]}}
  const l0=u8(m.lt[0]),l1=u8(m.lt[1]),sm=u8(m.sm),mt=u8(m.mat),a=u16(m.uv[0]),b=u16(m.uv[1]);for(let i=0;i<V;i++){L[i*4]=l0[i];L[i*4+1]=l1[i];L[i*4+2]=sm[i]?0:255;L[i*4+3]=mt[i];W[i*2]=a[i];W[i*2+1]=b[i]}
  const x=u16(m.idx);let top=0;for(let i=0;i<x.length;i++){const v=top-x[i];I[i]=v;if(v===top)top++}
  const at={position:new T.BufferAttribute(P,3),normal:new T.BufferAttribute(N,4,true),lt:new T.BufferAttribute(L,4,true),luv:new T.BufferAttribute(W,2,true)},ix=new T.BufferAttribute(I,1);
  const lo=new T.Vector3(...m.box[0]),hi=new T.Vector3(...m.box[1]),sp=new T.Sphere(lo.clone().add(hi).multiplyScalar(.5),lo.distanceTo(hi)/2);
  return[0,1,2].map(k=>{const g=new T.BufferGeometry();for(const n in at)g.setAttribute(n,at[n]);g.setIndex(ix);g.setDrawRange(m.st[k],m.st[k+1]-m.st[k]);g.boundingSphere=sp;return m.st[k+1]>m.st[k]?g:null})}
const lay=await Promise.all(H.detail.layers.map(r=>pic(r,'image/jpeg')));
{const n=H.detail.size,c=document.createElement('canvas');c.width=c.height=n;const x=c.getContext('2d',{willReadFrequently:true}),d=new Uint8Array(n*n*4*lay.length);lay.forEach((im,i)=>{x.drawImage(im,0,0);d.set(x.getImageData(0,0,n,n).data,i*n*n*4)});
  const t=new T.DataArrayTexture(d,n,n,lay.length);t.format=T.RGBAFormat;t.wrapS=t.wrapT=T.RepeatWrapping;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;U.uDetail.value=t}
const MOD={},BL=[];
for(const k of'ABS'){const m=H.models[k];MOD[k]={g:makeGeo(m),mat:solidMat(m,tex(await pic(m.light,'image/webp')))}}
function addBuilding(t){const o=new T.Group(),m=MOD[t];o.matrixAutoUpdate=false;m.g.forEach((g,i)=>{if(!g)return;const e=new T.Mesh(g,i===2?glassMat:m.mat);e.castShadow=i===0;e.receiveShadow=true;o.add(e);if(i===2){const r=new T.Mesh(g,roomMat);r.renderOrder=-5;o.add(r)}});scene.add(o);return o}
for(const p of H.P){const o=addBuilding(p.t);o.matrix.fromArray(p.M);o.visible=false;BL.push({...p,o})}
const one={A:addBuilding('A'),B:addBuilding('B')};one.A.visible=one.B.visible=false;
/* base walls down to the ground */
const stone=H.models.S.mats[H.models.S.names.indexOf('Stone rubble')],conc=H.models.S.mats[H.models.S.names.indexOf('Concrete plinth')];
const flat1=new T.DataTexture(new Uint8Array([200,150,0,255]),1,1);flat1.needsUpdate=true;
const wallMat=solidMat({mats:[stone,conc]},flat1);wallMat.side=T.DoubleSide;
function quads(d,n,mat,hn){const P=new Float32Array(n*12),N=new Float32Array(n*12),L=new Uint8Array(n*16),I=new Uint32Array(n*6);
  for(let i=0;i<n;i++){const[x0,t0,z0,b0,x1,t1,z1,b1]=d.subarray(i*8,i*8+8),l=Math.hypot(x1-x0,z1-z0)||1,nx=-(z1-z0)/l,nz=(x1-x0)/l;P.set([x0,b0,z0,x1,b1,z1,x1,t1,z1,x0,t0,z0],i*12);for(let k=0;k<4;k++){N.set([nx,0,nz],i*12+k*3);L.set(i<hn?(k<2?[120,160,0,mat]:[160,150,0,mat]):(k<2?[78,190,0,mat]:[96,200,0,mat]),i*16+k*4)}I.set([0,1,2,0,2,3].map(v=>v+i*4),i*6)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(N,3));g.setAttribute('lt',new T.BufferAttribute(L,4,true));g.setAttribute('luv',new T.BufferAttribute(new Uint16Array(n*8),2,true));g.setIndex(new T.BufferAttribute(I,1));const m=new T.Mesh(g,wallMat);m.receiveShadow=true;m.frustumCulled=false;m.visible=false;scene.add(m);m.all=I;m.d=d;return m}
const SK={};for(const k in H.skirt)SK[k]=quads(f32(H.skirt[k].d),H.skirt[k].n,k==='official'?1:0,H.skirt[k].h);
function skirtOff(b){               // leave out the base walls of the building one stands in
  for(const k in SK){const m=SK[k];if(!b){m.geometry.index.array.set(m.all)}else{const homes=BL.filter(q=>q.fp&&(q.plan==='new')===(k==='new')),n=m.all.length/6;for(let i=0;i<n;i++){const x=(m.d[i*8]+m.d[i*8+4])/2,z=(m.d[i*8+2]+m.d[i*8+6])/2,o=b.fp?edgeDist(b.fp,x,z)<.9:k==='new'&&!homes.some(q=>edgeDist(q.fp,x,z)<.9);if(o)m.geometry.index.array.fill(0,i*6,i*6+6);else m.geometry.index.array.set(m.all.subarray(i*6,i*6+6),i*6)}}m.geometry.index.needsUpdate=true}}

/* ------------------------------------------------------------------ ground meshes */
const hideMat=new T.ShaderMaterial({colorWrite:false,vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'void main(){gl_FragColor=vec4(0.);}'});
const landMat=new T.ShaderMaterial({lights:true,uniforms:litU({}),vertexShader:`varying vec3 vW,vN;${VERT_SH}
  void main(){vN=normal;${VERT_END}}`,fragmentShader:`precision highp sampler2DArray;uniform sampler2DArray uDetail;varying vec3 vW,vN;${LIGHT}
  void main(){float d=length(vW-cameraPosition);vec3 a=texture(uDetail,vec3(vW.xz*.031,8.)).rgb,b=texture(uDetail,vec3(vW.zx*.0061,4.)).rgb,g=texture(uDetail,vec3(vW.xz*.4,8.)).rgb;float n=a.g*b.g*4.;vec3 c=mix(vec3(.060,.095,.030),vec3(.125,.150,.055),clamp(n*.55,0.,1.))*mix(1.,g.g*2.,.6*exp(-d*.03));
    gl_FragColor=vec4(finish(c*(uSky+uGnd*.2+max(dot(normalize(vN),uSunDir),0.)*sunShadow()*uSun),d),1.);}`});
const land=[],unDelta=q=>{const d=i16(q.y),y=new Float32Array(q.w*q.h);for(let j=0;j<q.h;j++){let a=0;for(let i=0;i<q.w;i++){a+=d[j*q.w+i];y[j*q.w+i]=a/100}}return y};
/* today's ground, dug away only where a floor lies lower than the land */
const GR={};for(const k in H.grade)GR[k]={...H.grade[k],y:unDelta(H.grade[k])};
function gradeAt(k,x,z){const g=GR[k];if(!g)return groundAt(x,z);const u=(x-g.x0)/g.g,v=(z-g.z0)/g.g;if(u<0||v<0||u>=g.w-1||v>=g.h-1)return groundAt(x,z);const i=u|0,j=v|0,a=u-i,b=v-j,o=j*g.w+i,y=g.y;return(y[o]*(1-a)+y[o+1]*a)*(1-b)+(y[o+g.w]*(1-a)+y[o+g.w+1]*a)*b}
function buildLand(k){
  for(const m of land){scene.remove(m);m.geometry.dispose()}land.length=0;const n=GR[k]||GR.new,R=[n.x0,n.x0+(n.w-1)*n.g,n.z0,n.z0+(n.h-1)*n.g];
  const grid=(x0,x1,z0,z1,step,hf,skip,dy)=>{const P=[],N=[],I=[],nx=Math.round((x1-x0)/step),nz=Math.round((z1-z0)/step),e=step/2;
    for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const x=x0+i*step,z=z0+j*step,n=[hf(x-e,z)-hf(x+e,z),step,hf(x,z-e)-hf(x,z+e)],l=Math.hypot(...n);P.push(x,hf(x,z)-dy,z);N.push(n[0]/l,n[1]/l,n[2]/l)}
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){if(skip&&skip(x0+(i+.5)*step,z0+(j+.5)*step))continue;const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;I.push(a,c,b,b,c,d)}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setIndex(I);const m=new T.Mesh(g,hideMat);m.layers.enable(1);m.renderOrder=-10;m.receiveShadow=true;m.frustumCulled=false;scene.add(m);land.push(m)};
  grid(...R,n.g,(x,z)=>gradeAt(k,x,z),null,0);grid(-330,330,-330,330,5,groundAt,(x,z)=>x>R[0]&&x<R[1]&&z>R[2]&&z<R[3],0);grid(G.x0,G.x0+(G.w-1)*5,G.z0,G.z0+(G.h-1)*5,25,groundAt,(x,z)=>Math.abs(x)<300&&Math.abs(z)<300,.8)}
const shade={};
const SY={y:unDelta(H.street)};
for(const k in H.shade){const q=H.shade[k],b=q.b,t=tex(await pic(q.d,'image/webp')),n=k==='one'?1:2.5,nx=k==='one'?1:Math.round((b[1]-b[0])/n),nz=k==='one'?1:Math.round((b[3]-b[2])/n),P=[],I=[];
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){const x=lerp(b[0],b[1],i/nx),z=lerp(b[2],b[3],j/nz);P.push(x,k==='one'?-.14:gradeAt(k,x,z)+.04,z)}
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i;I.push(a,a+nx+1,a+1,a+1,a+nx+1,a+nx+2)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(P.map((v,i)=>i%3===1?1:0),3));g.setIndex(I);const m=new T.Mesh(g,shadeMat(t,b));m.receiveShadow=true;m.frustumCulled=false;m.visible=false;m.renderOrder=2;shade[k]=m;if(k==='one'){m.matrixAutoUpdate=false}scene.add(m)}
/* finished streets, pools and gardens */
const street=await(async()=>{const q=H.street,w=q.w,h=q.h,al=u8(q.a),y=SY.y,b=q.b,P=new Float32Array(w*h*3),N=new Float32Array(w*h*3),A=new Uint8Array(w*h),I=[];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const k=j*w+i,l=y[j*w+Math.max(i-1,0)],r=y[j*w+Math.min(i+1,w-1)],u=y[Math.max(j-1,0)*w+i],v=y[Math.min(j+1,h-1)*w+i],n=Math.hypot((l-r)/2,1,(u-v)/2);P.set([b[0]+(i+.5)*q.g,y[k],b[2]+(j+.5)*q.g],k*3);N.set([(l-r)/2/n,1/n,(u-v)/2/n],k*3);A[k]=al[k];
    if(i<w-1&&j<h-1&&(al[k]||al[k+1]||al[k+w]||al[k+w+1]))I.push(k,k+w,k+1,k+1,k+w,k+w+1)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(N,3));g.setAttribute('al',new T.BufferAttribute(A,1,true));g.setIndex(I);
  const ao=shade.new.material.uniforms.uAO.value,mat=new T.ShaderMaterial({lights:true,uniforms:litU({uMap:{value:tex(await pic(q.img,'image/jpeg'),true)},uAO:{value:ao},uBox:{value:new T.Vector4(...b)}}),transparent:true,premultipliedAlpha:true,
    vertexShader:`attribute float al;varying float vA;varying vec3 vW,vN;varying vec2 vU;uniform vec4 uBox;${VERT_SH}
    void main(){vA=al;vN=normal;vU=(position.xz-uBox.xz)/(uBox.yw-uBox.xz);${VERT_END}}`,
    fragmentShader:`precision highp sampler2DArray;uniform sampler2DArray uDetail;uniform sampler2D uMap,uAO;varying float vA;varying vec3 vW,vN;varying vec2 vU;${LIGHT}
    void main(){float d=length(vW-cameraPosition);vec3 a=pow(texture2D(uMap,vU).rgb,vec3(2.2)),g=texture(uDetail,vec3(vW.xz*.55,8.)).rgb;float gr=smoothstep(.0,.05,a.g-max(a.r*.93,a.b)),pool=smoothstep(.12,.3,a.b-a.r);a*=mix(1.,g.g*2.,(.35+.4*gr)*exp(-d*.05)*(1.-pool));
      vec3 N=normalize(vN),V=normalize(vW-cameraPosition);float o=texture2D(uAO,vU).r,sh=softShadow();vec3 c=a*(uSky*o+uGnd*.12+max(dot(N,uSunDir),0.)*sh*uSun);
      if(pool>.01){vec3 w=normalize(vec3(.02*sin(vW.x*3.1+uTimeS()),1.,.02*cos(vW.z*2.7)));vec3 r=reflect(V,w);r.y=abs(r.y);float F=.03+.97*pow(1.-max(dot(-V,w),0.),5.);c=mix(c,skyCol(r),F*pool);}
      float k=vA;gl_FragColor=vec4(finish(c,d)*k,k);}`.replace('uTimeS()','0.')});
  const o=new T.Group(),m=new T.Mesh(g,mat);m.receiveShadow=true;m.frustumCulled=false;m.renderOrder=1;o.add(m);
  const wl=q.walls,W=f32(wl.d),lm=u8(wl.l),n=wl.n,NN=new Float32Array(n*9),L=new Uint8Array(n*12);for(let i=0;i<n;i++){const p=W.subarray(i*9,i*9+9),a=[p[3]-p[0],p[4]-p[1],p[5]-p[2]],c=[p[6]-p[0],p[7]-p[1],p[8]-p[2]],v=[a[1]*c[2]-a[2]*c[1],a[2]*c[0]-a[0]*c[2],a[0]*c[1]-a[1]*c[0]],l=Math.hypot(...v)||1;for(let k=0;k<3;k++){NN.set(v.map(t=>t/l),i*9+k*3);L.set([185,120,0,lm[i]===4?0:1],i*12+k*4)}}
  const gw=new T.BufferGeometry();gw.setAttribute('position',new T.BufferAttribute(new Float32Array(W),3));gw.setAttribute('normal',new T.BufferAttribute(NN,3));gw.setAttribute('lt',new T.BufferAttribute(L,4,true));gw.setAttribute('luv',new T.BufferAttribute(new Uint16Array(n*6),2,true));const mw=new T.Mesh(gw,wallMat);mw.receiveShadow=mw.castShadow=true;mw.frustumCulled=false;o.add(mw);o.visible=false;scene.add(o);
  return{o,y,al,b,w,h}})();
/* no-camera view: sky, and the road and sheds that stand there today */
const dome=new T.Mesh(new T.SphereGeometry(3000,32,20),new T.ShaderMaterial({lights:true,uniforms:litU({}),side:T.BackSide,depthTest:false,depthWrite:false,vertexShader:`varying vec3 vD,vW;${VERT_SH}
  void main(){vD=position;${VERT_END}}`,fragmentShader:`varying vec3 vD,vW;${LIGHT}
  void main(){vec3 d=normalize(vD);float s=max(dot(d,uSunDir),0.);gl_FragColor=vec4(finish(skyCol(d)*1.15+uSun*(smoothstep(.99990,.99996,s)*8.+.5*pow(s,700.)),0.),1.);}`}));dome.renderOrder=-20;dome.visible=false;dome.frustumCulled=false;scene.add(dome);
const today=(()=>{const P=[],C=[],I=[],add=(q,c)=>{const n=P.length/3;for(const p of q){P.push(...p);C.push(...c)}for(let i=2;i<q.length;i++)I.push(n,n+i-1,n+i)};
  const strip=(l,w,c,up)=>{for(let i=0;i+1<l.length;i++){const a=l[i],b=l[i+1],L=Math.hypot(b[0]-a[0],b[1]-a[1]),m=Math.max(1,Math.round(L/6)),nx=-(b[1]-a[1])/L*w,nz=(b[0]-a[0])/L*w;for(let k=0;k<m;k++){const p=[lerp(a[0],b[0],k/m),lerp(a[1],b[1],k/m)],q=[lerp(a[0],b[0],(k+1)/m),lerp(a[1],b[1],(k+1)/m)],y=(x,z)=>groundAt(x,z)+up,yp=y(p[0],p[1]),yq=y(q[0],q[1]);add([[p[0]+nx,yp,p[1]+nz],[p[0]-nx,yp,p[1]-nz],[q[0]-nx,yq,q[1]-nz],[q[0]+nx,yq,q[1]+nz]],c)}}};
  for(const[k,l]of H.map.roads)if(k==='primary'){strip(l,3.9,[.11,.11,.115],.35)}else strip(l,k==='track'?1.6:2.6,[.26,.20,.13],.25);
  for(const b of H.map.bld){const y=Math.min(...b.map(p=>groundAt(...p))),h=4;let area=0;b.forEach((p,i)=>{const q=b[(i+1)%b.length];area+=p[0]*q[1]-q[0]*p[1]});const r=area>0?b:[...b].reverse();r.forEach((p,i)=>{const q=r[(i+1)%r.length];add([[p[0],y-1,p[1]],[p[0],y+h,p[1]],[q[0],y+h,q[1]],[q[0],y-1,q[1]]],[.34,.32,.28])});add([...r].reverse().map(p=>[p[0],y+h,p[1]]),[.42,.41,.38])}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('color',new T.Float32BufferAttribute(C,3));g.setIndex(I);g.computeVertexNormals();
  const m=new T.Mesh(g,new T.ShaderMaterial({lights:true,side:T.DoubleSide,uniforms:litU({}),vertexShader:`attribute vec3 color;varying vec3 vC,vW,vN;${VERT_SH}
  void main(){vC=color;vN=normal;${VERT_END}}`,fragmentShader:`varying vec3 vC,vW,vN;${LIGHT}
  void main(){vec3 N=normalize(cross(dFdx(vW),dFdy(vW)));gl_FragColor=vec4(finish(vC*(uSky*(.6+.4*N.y)+uGnd*.3+max(dot(N,uSunDir),0.)*uSun),length(vW-cameraPosition)),1.);}`}));m.visible=false;m.frustumCulled=false;scene.add(m);return m})();
/* lines on the real ground for lining up */
const guides=(()=>{const o=new T.Group(),rib=(l,h,c,close)=>{const P=[],I=[],q=close?[...l,l[0]]:l;for(let i=0;i+1<q.length;i++){const a=q[i],b=q[i+1],L=Math.hypot(b[0]-a[0],b[1]-a[1]),m=Math.max(1,Math.round(L/4));for(let k=0;k<=m;k++){const x=lerp(a[0],b[0],k/m),z=lerp(a[1],b[1],k/m),y=groundAt(x,z);P.push(x,y,z,x,y+h,z)}}
    const n=P.length/6;for(let i=0;i+1<n;i++)I.push(i*2,i*2+1,i*2+2,i*2+2,i*2+1,i*2+3);const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setIndex(I);const m=new T.Mesh(g,new T.MeshBasicMaterial({color:c,side:T.DoubleSide,transparent:true,opacity:.95,depthWrite:false}));m.frustumCulled=false;m.renderOrder=5;m.layers.set(1);o.add(m)};
  rib(H.map.avenue[0],.5,0xffffff);for(const b of H.map.bld)if(Math.hypot(b[0][0],b[0][1])<560){rib(b,.35,0xffffff,true);for(const p of b)rib([[p[0]-.12,p[1]],[p[0]+.12,p[1]]],3,0xffffff)}rib(H.map.parcel,.7,0xffc21a,true);for(const p of H.map.parcel.filter((p,i,a)=>{const q=a[(i+a.length-1)%a.length],r=a[(i+1)%a.length];return Math.abs(wrap(Math.atan2(p[1]-q[1],p[0]-q[0])-Math.atan2(r[1]-p[1],r[0]-p[0])))>.5}))rib([[p[0]-.15,p[1]],[p[0]+.15,p[1]]],4,0xffc21a);
  o.visible=false;scene.add(o);return o})();

/* ------------------------------------------------------------------ light */
let sunNow={az:0,el:1};
function setLight(){
  const now=Date.now(),l=S.light,day=new Date(now-4*36e5),t=S.bg==='photo'?PH.when:l.mode==='time'?Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),day.getUTCDate())+(l.hour+4)*36e5:now;
  const s=sunAt(t);sunNow=sunAt(now);const cloud=l.mode==='cloud'&&S.bg!=='photo',e=s.el*DEG,hi=smooth(3,38,e),up=smooth(-1.5,6,e),night=1-smooth(-7,2,e);
  const c=cloud?[.0,.0,.0]:[lerp(1.55,1.9,hi)*up,lerp(.86,1.8,hi)*up,lerp(.40,1.63,hi)*up];U.uSun.value.set(...c);
  const k=lerp(cloud?1:lerp(.74,1,hi),.10,night),sk=cloud?[.72*k,.78*k,.84*k]:[.465*k,lerp(.5,.585,hi)*k,lerp(.66,.75,hi)*k];U.uSky.value.set(...sk);
  const g=Math.max(Math.sin(s.el),0),al=S.plan==='here'?[.30,.29,.27]:[.24,.25,.16];U.uGnd.value.set(...[0,1,2].map(i=>al[i]*(sk[i]*.95+c[i]*g*.9)));
  U.uHor.value.set(...(cloud?[.80,.84,.88]:[lerp(1.0,.70,hi),lerp(.72,.83,hi),lerp(.56,.95,hi)]).map(v=>v*lerp(1,.1,night)));U.uHorB.value.set(...(cloud?[.80,.84,.88]:[lerp(.66,.70,hi),lerp(.72,.83,hi),lerp(.86,.95,hi)]).map(v=>v*lerp(1,.1,night)));U.uZen.value.set(...(cloud?[.62,.67,.72]:[lerp(.26,.19,hi),lerp(.36,.36,hi),lerp(.60,.72,hi)]).map(v=>v*lerp(1,.1,night)));U.uGndR.value.set(.10,.12,.06).multiplyScalar(lerp(.35,1,hi));
  // the camera opens up when there is less light: keep a white wall about equally bright by day
  const wall=(sk[1]*.5+U.uGnd.value.y*.5+c[1]*.35);S.gain=clamp(.95/Math.max(wall,.02),.95,lerp(1.75,1.15,night));
  dirOf(s.az,Math.max(s.el,4*RAD),U.uSunDir.value);fitShadow()}
function fitShadow(){               // the shadow picture covers exactly the buildings that are shown
  const bx=new T.Box3(),d=U.uSunDir.value,v=new T.Vector3();scene.updateMatrixWorld();
  const pts=[];for(const b of[...BL.map(b=>b.o),one.A,one.B])if(b.visible){const m=b===one.A?'A':b===one.B?'B':BL.find(q=>q.o===b).t,q=H.models[m].box;for(let i=0;i<8;i++)pts.push(new T.Vector3(q[i&1][0],q[i>>1&1][1],q[i>>2][2]).applyMatrix4(b.matrix))}
  if(!pts.length)return;pts.forEach(p=>bx.expandByPoint(p));bx.getCenter(v);sun.target.position.copy(v);sun.position.copy(v).addScaledVector(d,400);sun.updateMatrixWorld();sun.target.updateMatrixWorld();
  const c=sun.shadow.camera,m=new T.Matrix4().lookAt(sun.position,v,new T.Vector3(0,1,0)).setPosition(sun.position).invert(),q=new T.Vector3();let a=[1e9,1e9,1e9],z=[-1e9,-1e9,-1e9];for(const p of pts){q.copy(p).applyMatrix4(m);[q.x,q.y,q.z].forEach((t,i)=>{a[i]=Math.min(a[i],t);z[i]=Math.max(z[i],t)})}
  c.left=a[0]-3;c.right=z[0]+3;c.bottom=a[1]-3;c.top=z[1]+3;c.near=Math.max(1,-z[2]-20);c.far=-a[2]+90;c.updateProjectionMatrix();const px=Math.max((c.right-c.left)/3072,(c.top-c.bottom)/3072);sun.shadow.normalBias=clamp(px*1.9,.03,.2);sun.shadow.bias=-.25*px/(c.far-c.near)-.00012;renderer.shadowMap.needsUpdate=true}

/* ------------------------------------------------------------------ what is shown */
const hereMat=new T.Matrix4(),planList=()=>BL.filter(b=>b.plan===S.plan);
function placeHere(){const h=S.here,o=one[h.type],a=h.az,r=a+(h.type==='B'?0:Math.PI)+h.turn*RAD,s=Math.sin(r),c=Math.cos(r);// local front (-z) faces the viewer
  hereMat.set(-c,0,s*-1,Math.sin(a)*h.dist, 0,1,0,h.type==='A'?.15:-.2, -s,0,c,-Math.cos(a)*h.dist, 0,0,0,1);
  // columns: local x, up, local z (z points away from the front)
  hereMat.makeBasis(new T.Vector3(-c,0,-s),new T.Vector3(0,1,0),new T.Vector3(-s,0,c)).setPosition(Math.sin(a)*h.dist,h.type==='A'?.15:-.2,-Math.cos(a)*h.dist);
  o.matrix.copy(hereMat);shade.one.matrix.copy(hereMat);if(h.type==='B')shade.one.matrix.setPosition(Math.sin(a)*h.dist,.15,-Math.cos(a)*h.dist)}
function show(){
  const p=S.bg==='photo'?'new':S.plan,here=p==='here',st=(S.street||S.bg==='photo')&&p==='new',off=p==='1A'&&S.lev==='design';
  for(const b of BL){b.o.visible=b.plan===p&&b!==S.in;if(b.plan==='1A'){b.y=off?b.fl:b.rl;b.o.matrix.elements[13]=b.y}else b.y=b.fl}
  one.A.visible=here&&S.here.type==='A';one.B.visible=here&&S.here.type==='B';if(here)placeHere();
  for(const k in SK)SK[k].visible=k==='new'?p==='new':k==='official'?off:p==='1A'&&!off;street.o.visible=st;shade.new.visible=p==='new'&&!st;shade['1A'].visible=p==='1A';shade.one.visible=here;
  const sky=S.bg==='sky';dome.visible=sky;today.visible=sky&&!here;for(const m of[shade.new,shade['1A'],shade.one])m.material.uniforms.uDark.value=S.bg==='video'?.85:1;
  const key=here?'':off?'none':p==='1A'?'1A':st?'street':'new';if(key&&key!==show.key){show.key=key;buildLand(key)}
  for(const m of land){m.material=sky?landMat:hideMat;m.visible=!here&&S.bg!=='photo'&&(sky||S.hills);m.position.y=sky?-.03:-.12}flatG.visible=here&&sky;
  guides.visible=S.line&&!here;scene.updateMatrixWorld(true);setLight()}
const flatG=new T.Mesh(new T.CircleGeometry(900,48).rotateX(-Math.PI/2),landMat);flatG.receiveShadow=true;flatG.visible=false;flatG.renderOrder=-10;flatG.position.y=-.02;scene.add(flatG);

/* ------------------------------------------------------------------ direction of the phone */
const hist=[],qx=new T.Quaternion(-Math.SQRT1_2,0,0,Math.SQRT1_2),q0=new T.Quaternion(),eul=new T.Euler(),zee=new T.Vector3(0,0,1),up=new T.Vector3(0,1,0);
let flip=0,upN=0;const scrA=()=>((window.orientation!=null?window.orientation:screen.orientation&&screen.orientation.angle||0)+flip)*RAD;
const devQ=(q,a,b,g,o)=>{eul.set(b,a,-g,'YXZ');return q.setFromEuler(eul).multiply(qx).multiply(q0.setFromAxisAngle(zee,-o))};
const comp={d:[],prog:0,acc:0,bad:0,med:null,lean:0,since:0};let look={az:0,el:0,on:false};
function onOri(e){if(e.alpha==null||e.beta==null)return;const t=performance.now(),a=e.alpha*RAD,b=e.beta*RAD,g=e.gamma*RAD,q=devQ(new T.Quaternion(),a,b,g,scrA());S.sensor=true;look.on=false;
  // sideways: gravity tells which way round the phone is, whatever the browser reports
  if(S.W>S.H){upN=1-2*(q.x*q.x+q.z*q.z)<-.35?upN+1:0;if(upN>12){upN=0;flip=(flip+180)%360;hist.length=0;return}}
  hist.push({t,q});while(hist.length>90)hist.shift();
  if(typeof e.webkitCompassHeading==='number'&&e.webkitCompassHeading>=0&&!absOK)compass(e.webkitCompassHeading*RAD,e.webkitCompassAccuracy,a,b,g)}
let absOK=false,relA=null;
function onAbs(e){if(e.alpha==null||!e.absolute)return;absOK=true;const h=hist[hist.length-1];if(!h){onOri(e);return}compass(-e.alpha*RAD,8,h.a0||0,e.beta*RAD,e.gamma*RAD,true)}
function compass(h,acc,a,b,g,abs){  // only when the phone is tilted so that its top edge and its camera point the same way
  if(acc!=null&&acc<0){comp.bad++;return}comp.bad=0;comp.acc=acc||0;if(b<12*RAD||b>78*RAD||Math.abs(g)>40*RAD)return;
  const q=hist[hist.length-1].q,f=new T.Vector3(0,0,-1).applyQuaternion(q),u=new T.Vector3(0,1,0).applyQuaternion(q0.setFromAxisAngle(zee,scrA()).premultiply(q)),cam=Math.atan2(f.x,-f.z),top=Math.atan2(u.x,-u.z),off=Math.abs(wrap(cam-top))*DEG,t=performance.now();if(!S.yawSrc&&!comp.since)comp.since=t;
  if(off>(S.yawSrc?6:clamp(6+(t-comp.since-2500)/450,6,22))){comp.lean=Math.min(comp.lean+1,60);return}comp.lean=Math.max(0,comp.lean-2);
  comp.d.push(wrap(h+(DECL+CONV)*RAD-(off>6?(cam+wrap(top-cam)/2):top)));if(comp.d.length>60)comp.d.shift();const d=comp.d.slice(-24);if(d.length<12){comp.prog=d.length/12;return}
  const m=d[d.length>>1],s=d.map(v=>wrap(v-m)).sort((x,y)=>x-y),med=wrap(m+s[s.length>>1]),spread=s[Math.floor(s.length*.85)]-s[Math.floor(s.length*.15)];comp.prog=spread<9*RAD?1:.8;
  if(comp.prog<1)return;comp.med=med;comp.since=0;if(!S.yawSrc){S.yaw=S.yawT=wrap(med+(S.fix||0));S.yawSrc=S.fixSrc||'compass';hudT=0}else if(S.yawSrc==='compass')S.yawT=wrap(S.yawT+wrap(med-S.yawT)*.02)}
const cq=new T.Quaternion(),cp=new T.Vector3(),rq=new T.Quaternion(),one1=new T.Vector3(1,1,1),fw=new T.Vector3();
function poseAt(t,q){if(!hist.length)return false;let i=hist.length-1;if(t>=hist[i].t){q.copy(hist[i].q);return true}while(i>0&&hist[i-1].t>t)i--;if(i===0){q.copy(hist[0].q);return true}const a=hist[i-1],b=hist[i];q.copy(a.q).slerp(b.q,(t-a.t)/Math.max(1,b.t-a.t));return true}
function pose(now,dt){
  if(S.bg==='photo'){const a=PH.yaw,b=PH.pitch,r=PH.roll,F=dirOf(a,b),R=new T.Vector3(Math.cos(a),0,Math.sin(a)),Q=new T.Vector3().crossVectors(R,F),x=R.clone().multiplyScalar(Math.cos(r)).addScaledVector(Q,Math.sin(r)),y=R.multiplyScalar(-Math.sin(r)).addScaledVector(Q,Math.cos(r));
    camera.matrix.makeBasis(x,y,F.negate()).setPosition(PH.E-E0,PH.H,-(PH.N-N0));camera.updateMatrixWorld(true);return}
  if(S.sensor&&poseAt((S.bg==='video'&&now-vt.t<160?vt.t:now)-S.delay*1e3,cq)){S.yaw=wrap(S.yaw+wrap(S.yawT-S.yaw)*(1-Math.exp(-dt/.3)));cq.premultiply(rq.setFromAxisAngle(up,-(S.plan==='here'?0:S.yaw)))}
  else cq.setFromEuler(eul.set(look.el,-look.az,0,'YXZ'));
  fw.set(0,0,-1).applyQuaternion(cq);S.az=Math.atan2(fw.x,-fw.z);S.el=Math.asin(clamp(fw.y,-1,1));if(S.pitch&&S.plan!=='here')cq.premultiply(rq.setFromAxisAngle(new T.Vector3(Math.cos(S.az),0,Math.sin(S.az)),S.pitch));
  if(S.plan==='here'){cp.set(0,S.eye,0);if(!S.here.set){S.here.set=true;S.here.az=S.az;show()}}else{const p=S.pos,s=p.show||(p.show={x:p.x,z:p.z,y:groundAt(p.x,p.z)}),k=Math.hypot(p.x-s.x,p.z-s.z)>40?1:1-Math.exp(-dt/.55);s.x+=(p.x-s.x)*k;s.z+=(p.z-s.z)*k;s.y+=(groundAt(s.x,s.z)-s.y)*(k===1?1:1-Math.exp(-dt/.4));cp.set(s.x,s.y+S.eye,s.z)}
  camera.matrix.compose(cp,cq,one1);camera.updateMatrixWorld(true)}

/* ------------------------------------------------------------------ position */
function setPos(x,z,src,acc){const p=S.pos;p.x=x;p.z=z;p.has=true;p.src=src;p.acc=acc||0;if(src!=='gps')mem.set('pos',[x,z]);inCheck();hudT=0;if(!$('sMap').hidden)mapDraw()}
let gps={on:false,want:true,last:null,v:1e9,t:0,err:''};
function onGPS(p){const c=p.coords,[e,n]=utm(c.latitude,c.longitude),x=e-E0,z=-(n-N0),r=Math.max(3,c.accuracy||20),t=performance.now();gps.on=true;gps.err='';
  const dt=Math.min(20,(t-gps.t)/1e3);gps.t=t;if(!gps.last||Math.hypot(x-gps.last[0],z-gps.last[1])>r*3+25){gps.last=[x,z];gps.v=r*r}else{gps.v+=dt*1.2;const k=gps.v/(gps.v+r*r);gps.last=[gps.last[0]+(x-gps.last[0])*k,gps.last[1]+(z-gps.last[1])*k];gps.v*=1-k}
  gps.acc=r;if(gps.want)setPos(gps.last[0],gps.last[1],'gps',Math.sqrt(gps.v)*1.5)}
const inClaude=!!(window.claude&&window.claude.use);
function startGPS(){if(inClaude||!navigator.geolocation||gps.id!=null)return;try{gps.id=navigator.geolocation.watchPosition(onGPS,e=>{gps.err=e.code===1?'no':'wait';if(e.code===1&&!S.pos.has&&S.plan!=='here'&&S.bg!=='photo')openSheet('Map')},{enableHighAccuracy:true,maximumAge:1000,timeout:20000})}catch{gps.err='no'}}
function inCheck(){const p=S.pos;let b=null;if(S.plan!=='here'&&S.bg!=='photo'){b=planList().find(q=>q.fp&&edgeDist(q.fp,p.x,p.z)<.6)||null;if(!b&&S.plan==='new'&&shopTop(p.x,p.z)!=null)b=BL.find(q=>q.t==='S')}
  S.inName=!b?'':b.t==='S'?(p.x<-22?'the shops':'the motel'):b.plan==='1A'?b.id:'home '+b.id;if(b!==S.in){S.in=b;skirtOff(b);show()}}
/* ---- what hides what: homes as upright blocks, shops and motel as a 2 m height grid, hills from the survey */
const SG=(()=>{const g=H.shopG;return{...g,t:i16(g.t)}})();
function shopTop(x,z){const i=Math.floor((x-SG.x0)/SG.g),j=Math.floor((z-SG.z0)/SG.g);if(i<0||j<0||i>=SG.w||j>=SG.h)return null;const v=SG.t[j*SG.w+i];return v<-9000?null:v/100}
function cuts(p,ax,az,dx,dz){const o=[];for(let i=0,j=p.length-1;i<p.length;j=i++){const a=p[j],b=p[i],ex=b[0]-a[0],ez=b[1]-a[1],D=dx*ez-dz*ex;if(Math.abs(D)<1e-9)continue;const wx=a[0]-ax,wz=a[1]-az,t=(wx*ez-wz*ex)/D,u=(wx*dz-wz*dx)/D;if(t>0&&u>=0&&u<=1)o.push(t)}return o}
const WALL={A:13,B:12.6};            // roof edge above the floor
function seen(x,y,z,own){const e=camera.matrixWorld.elements,ax=e[12],ay=e[13],az=e[14],dx=x-ax,dy=y-ay,dz=z-az,L=Math.hypot(dx,dz);
  if(S.hills)for(let i=1;i<26;i++){const t=i/26;if(groundAt(ax+dx*t,az+dz*t)>ay+dy*t+.4)return false}
  for(const b of planList()){if(!b.fp||b===own||b===S.in)continue;const cx=b.M[12]-ax,cz=b.M[14]-az,t=(cx*dx+cz*dz)/(L*L);if(t<-.1||t>1.1||Math.hypot(cx-dx*t,cz-dz*t)>16)continue;for(const q of cuts(b.fp,ax,az,dx,dz))if(q<.985&&ay+dy*q<b.y+WALL[b.t])return false}
  if(S.plan==='new'&&own!=='S'&&!(S.in&&S.in.t==='S'))for(let d=2;d<L-3;d+=2){const t=d/L,h=shopTop(ax+dx*t,az+dz*t);if(h!=null&&h>ay+dy*t)return false}return true}
function aimed(){const e=camera.matrixWorld.elements,ax=e[12],ay=e[13],az=e[14],dx=Math.sin(S.az),dz=-Math.cos(S.az),k=Math.tan(clamp(S.el,-1.3,1.3));let best=null,bd=420;
  for(const b of planList()){if(!b.fp||b===S.in)continue;const c=cuts(b.fp,ax,az,dx,dz);if(!c.length)continue;const t=Math.min(...c);if(t<bd&&ay+t*k<b.y+WALL[b.t]+1.5){bd=t;best=b}}
  if(S.plan==='new'&&!(S.in&&S.in.t==='S'))for(let d=2;d<bd;d+=2){const h=shopTop(ax+dx*d,az+dz*d);if(h!=null&&ay+d*k<h+1){bd=d;best=ax+dx*d<-22?'Shops':'Motel';break}}
  return best?{b:best,d:bd}:null}

/* ------------------------------------------------------------------ camera picture: brightness, lens and delay measured from the picture itself, sun finder */
const sm=document.createElement('canvas'),sx=sm.getContext('2d',{willReadFrequently:true});let cal=null,lastV=0,vN=0;
const NT=11,newCal=()=>({prev:null,xy:new Float64Array(NT),xx:new Float64Array(NT),yy:new Float64Array(NT),n:0,f:0,k:0,odd:0});cal=newCal();
function prof(d,w,h){const c=new Float32Array(w),r=new Float32Array(h),x0=w*.18|0,x1=w*.82|0,y0=h*.18|0,y1=h*.82|0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const g=d[(y*w+x)*4+1];if(y>=y0&&y<y1)c[x]+=g;if(x>=x0&&x<x1)r[y]+=g}return[hp(c),hp(r)]}
function hp(a){const n=a.length,k=Math.max(3,Math.round(n/14)),o=new Float32Array(n);let s=0;const p=new Float64Array(n+1);for(let i=0;i<n;i++)p[i+1]=p[i]+a[i];for(let i=0;i<n;i++){const l=Math.max(0,i-k),r=Math.min(n,i+k+1);o[i]=a[i]-(p[r]-p[l])/(r-l)}return o}
function shift(a,b,m){              // how far b moved against a, in pixels
  const n=a.length,co=[];let best=-2,bi=0;for(let s=-m;s<=m;s++){let ab=0,aa=0,bb=0;const l=Math.max(4,s+4),r=Math.min(n-4,n+s-4);for(let i=l;i<r;i++){const u=a[i-s],v=b[i];ab+=u*v;aa+=u*u;bb+=v*v}const c=ab/Math.sqrt(aa*bb+1e-6);co.push(c);if(c>best){best=c;bi=co.length-1}}
  if(best<.86||bi<1||bi>co.length-2)return null;const p=co[bi-1],q=co[bi],r=co[bi+1];return bi-m+.5*(p-r)/(p-2*q+r)}
const qa=new T.Quaternion(),qb=new T.Quaternion();
const vt={t:0,off:1e12};              // time of the camera frame that is on the screen now, on the same clock as the motion sensors
function onFrame(_,meta){
  const w0=performance.now();if(S.bg!=='video')return;if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(onFrame);
  let t=w0;const m=meta&&meta.mediaTime*1e3;if(m>0){const o=w0-m;if(Math.abs(o-vt.off)>400)vt.off=o;vt.off=Math.min(vt.off+.05,o);t=m+vt.off}vt.t=t;
  if(t-lastV<75&&t>=lastV||video.readyState<2)return;lastV=t;vN++;
  const vw=video.videoWidth,vh=video.videoHeight;if(!vw)return;const w=vw>vh?228:128,h=Math.round(w*vh/vw);if(sm.width!==w||sm.height!==h){sm.width=w;sm.height=h;cal=newCal();lens()}
  sx.drawImage(video,0,0,w,h);const d=sx.getImageData(0,0,w,h).data;
  if(vN%5===0){let s=0,n=0;for(let i=0;i<d.length;i+=52){s+=d[i]*.3+d[i+1]*.59+d[i+2]*.11;n++}const m=s/n/255;S.cam=lerp(S.cam,clamp(Math.pow(Math.max(m,.02)/.42,.42),.42,1.12),.2)}
  if(S.sunFind){findSun(d,w,h);return}
  if(!S.sensor||S.fovSrc==='hand')return;const[c,r]=prof(d,w,h),p=cal.prev;cal.prev={t,c,r};if(!p||t-p.t>260)return;if(!poseAt(t,qb)||!poseAt(p.t,qa))return;
  if(qa.angleTo(qb)<.35*RAD||hist[hist.length-1].t<t-120)return;const sX=shift(p.c,c,w*.22|0),sY=shift(p.r,r,h*.16|0);if(sX==null||sY==null)return;
  // points away from the middle move a little more than f*angle: allow for that over the strip that was compared
  const f0=Math.max(w,h)/2/Math.tan(S.fov*RAD/2),gx=1+(.47*w/f0)**2/3,gy=1+(.47*h/f0)**2/3,RX=[],RY=[];
  for(let k=0;k<NT;k++){const o=k*20;poseAt(p.t-o,qa);poseAt(t-o,qb);qa.invert().multiply(qb);const s=qa.w<0?-2:2;RX[k]=qa.x*s*gy;RY[k]=qa.y*s*gx;if(Math.abs(qa.z*s)>.06||Math.hypot(RX[k],RY[k])>.16)return}
  if(Math.max(...RX)-Math.min(...RX)>.09||Math.max(...RY)-Math.min(...RY)>.09)return;
  if(cal.f){const e=Math.hypot(sX-cal.f*RY[cal.k],sY-cal.f*RX[cal.k]);if(e>1.6+.22*Math.hypot(sX,sY)){if(++cal.odd>40)cal=newCal();return}cal.odd=Math.max(0,cal.odd-1)}
  for(let k=0;k<NT;k++){cal.xy[k]+=sX*RY[k]+sY*RX[k];cal.xx[k]+=RY[k]**2+RX[k]**2;cal.yy[k]+=sX*sX+sY*sY}cal.n++;
  if(cal.n>=45&&cal.n%8===0){let b=0,br=0;const R=[];for(let k=0;k<NT;k++){R[k]=cal.xy[k]**2/(cal.xx[k]*cal.yy[k]+1e-9);if(R[k]>br){br=R[k];b=k}}
    const f=cal.xy[b]/cal.xx[b],fov=2*Math.atan(Math.max(w,h)/2/f)*DEG;if(br>.965&&cal.xx[b]*DEG*DEG>120&&fov>44&&fov<116){cal.f=f;cal.k=b;let o=b;if(b>0&&b<NT-1)o+=.5*(R[b-1]-R[b+1])/(R[b-1]-2*R[b]+R[b+1]);const was=S.fov;S.fov=S.fovSrc==='measured'?lerp(S.fov,fov,.4):fov;S.delay=clamp(o*.02,0,.2);S.fovSrc='measured';S.fit=br;mem.set('lens',{k:screen.width+'x'+screen.height,fov:S.fov,delay:S.delay,src:'measured'});lens();if(Math.abs(was-S.fov)>1.2){const p=cal.prev;cal=newCal();cal.prev=p;return}}
    if(cal.n>400)for(const a of[cal.xy,cal.xx,cal.yy])for(let k=0;k<NT;k++)a[k]*=.5,cal.n=200}}
const sunHit=[];
function findSun(d,w,h){            // brightest round spot whose height above the horizon is right for the sun
  let s=0,cx=0,cy=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(d[i]>247&&d[i+1]>247&&d[i+2]>235){s++;cx+=x;cy+=y}}
  const P=$('lineP');if(s<4){P.textContent='Point the phone at the sun. Look at the screen, not at the sun.';sunHit.length=0;return}cx/=s;cy/=s;let v=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(d[i]>247&&d[i+1]>247&&d[i+2]>235)v+=(x-cx)**2+(y-cy)**2}
  const rr=Math.sqrt(v/s),f=Math.max(w,h)/2/Math.tan(S.fov*RAD/2);poseAt(vt.t-S.delay*1e3,qa);const r=new T.Vector3((cx+.5-w/2)/f,-(cy+.5-h/2)/f,-1).normalize().applyQuaternion(qa),el=Math.asin(r.y),az=Math.atan2(r.x,-r.z);
  if(rr>w*.2||Math.abs(el-sunNow.el)>6*RAD){P.textContent=rr>w*.2?'Too much bright sky. Put the sun in the middle of the picture.':'That bright spot is not the sun. Look for the sun '+Math.round(sunNow.el*DEG)+'° above the horizon.';sunHit.length=0;return}
  sunHit.push(wrap(sunNow.az-az));if(sunHit.length<7){P.textContent='Found the sun. Hold still.';return}const m=sunHit[3],q=sunHit.map(t=>wrap(t-m)).sort((a,b)=>a-b);if(q[6]-q[0]>1.6*RAD){sunHit.shift();return}
  S.yawT=S.yaw=wrap(m+q[3]);keepFix('sun');S.sunFind=false;sunHit.length=0;$('sun').hidden=true;P.textContent=lineText();toast('Lined up with the sun.');nudgeText()}

/* ------------------------------------------------------------------ labels, arrow, messages */
const tagEl=[];for(let i=0;i<9;i++){const e=document.createElement('div');e.className='tag';e.hidden=true;e.append(document.createElement('b'),document.createElement('span'));$('tags').append(e);tagEl.push(e)}
/* the long row of shops: one possible label place every 6 m */
const AN=(()=>{const o=[];for(let i=0;i<SG.w;i+=3){let n=0,z=0,y=-1e9;for(let j=0;j<SG.h;j++)for(let k=i;k<Math.min(i+3,SG.w);k++){const v=SG.t[j*SG.w+k];if(v>-9000){n++;z+=SG.z0+(j+.5)*SG.g;y=Math.max(y,v/100)}}if(n>5){const x=SG.x0+(i+1.5)*SG.g;o.push({id:x<-22?'Shops':'Motel',x,z:z/n,y})}}return o})();
function anchors(){if(S.plan==='here'){const m=one[S.here.type].matrix.elements;return[{id:'Model '+S.here.type,x:m[12],z:m[14],y:S.eye+13,d:S.here.dist-7,h:13,v:true}]}
  const p=S.pos.show||S.pos,l=planList().filter(b=>b.fp&&b!==S.in).map(b=>{const x=b.M[12],z=b.M[14],y=b.y+WALL[b.t]-.8,L=Math.hypot(x-p.x,z-p.z)||1,sx=-(z-p.z)/L*6.5,sz=(x-p.x)/L*6.5,a={id:b.plan==='1A'?b.id:'Home '+b.id,x,z,y:b.y+Math.min(H.models[b.t].box[1][1],17)+.4,mid:b.y+6,d:Math.max(0,edgeDist(b.fp,p.x,p.z)),b,v:false};if(a.d<420)for(const k of[0,-1,1])if(seen(x+sx*k,y,z+sz*k,b)){a.v=true;a.x+=sx*k*.7;a.z+=sz*k*.7;break}return a});
  if(S.plan==='new'&&!(S.in&&S.in.t==='S'))for(const id of['Shops','Motel']){let d=1e9;for(let j=0;j<SG.h;j++)for(let i=0;i<SG.w;i++)if(SG.t[j*SG.w+i]>-9000){const x=SG.x0+(i+.5)*SG.g;if((x<-22)===(id==='Shops'))d=Math.min(d,Math.hypot(x-p.x,SG.z0+(j+.5)*SG.g-p.z))}
    let c=null,cs=1e9;for(const a of AN)if(a.id===id){const[x,,k]=toScr(a.x,a.y,a.z);let w=k?Math.abs(x-S.W/2):4e3+Math.hypot(a.x-p.x,a.z-p.z);if(anchors[id]===a)w-=S.W*.18;if(w<cs&&(d>420||seen(a.x,a.y-.6,a.z,'S'))){cs=w;c=a}}const a=c||AN.find(a=>a.id===id);anchors[id]=c;l.push({id,x:a.x,z:a.z,y:a.y+.8,mid:a.y-3,d:Math.max(0,d-1),v:!!c})}return l}
const pv=new T.Vector3(),toScr=(x,y,z)=>{pv.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);const k=pv.z<-.5;pv.applyMatrix4(camera.projectionMatrix);return[(pv.x+1)/2*S.W,(1-pv.y)/2*S.H,k]};
const metres=d=>d<100?Math.round(d)+' m':d<1000?Math.round(d/5)*5+' m':(d/1e3).toFixed(1)+' km';
let AC=[],hudT=0;
function tags(){let n=0;const used=[];if(S.names&&$('start').hidden)for(const a of AC){if(n>=tagEl.length)break;if(a.d>420||!a.v)continue;const[x,y0,k]=toScr(a.x,a.y,a.z);if(!k||x<20||x>S.W-20||y0<-60||y0>S.H-120)continue;const e=tagEl[n],w=Math.max(74,a.id.length*8.4+20);let y=Math.max(y0-44,120);if(used.some(u=>Math.abs(u[0]-x)<(u[2]+w)/2+4&&Math.abs(u[1]-y)<42))continue;used.push([x,y,w]);
    if(e.dataset.k!==a.id+a.m){e.dataset.k=a.id+a.m;e.firstChild.textContent=a.id;e.lastChild.textContent=a.m}e.hidden=false;e.style.transform=`translate(-50%,0) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;n++}
  for(;n<tagEl.length;n++)tagEl[n].hidden=true}
function hud(now){
  const live=$('start').hidden;AC=anchors();for(const a of AC)a.m=metres(a.d);AC.sort((a,b)=>a.d-b.d);if(!live)return;
  const p=S.pos,here=S.plan==='here',near=AC[0];let any=false,best=null,bs=1e9;for(const a of AC){const[x,y,k]=toScr(a.x,a.mid||a.y-7,a.z);if(k&&x>-30&&x<S.W+30&&y>-S.H*.2&&y<S.H*1.15){any=true;const c=(Math.abs(x-S.W/2)+40)*(1+a.d/60)*(a.v?1:9);if(c<bs){bs=c;best=a}}}
  const aim=here?null:aimed();if(aim){const a=AC.find(a=>typeof aim.b==='string'?a.id===aim.b:a.b===aim.b);if(a){any=true;best=a.b?a:{...a,m:metres(aim.d)}}}
  const needComp=S.sensor&&!S.yawSrc&&!here,open=!!document.querySelector('.sheet:not([hidden])'),ed=$('edge');
  $('ring').toggleAttribute('hidden',!(needComp&&p.has&&$('sMap').hidden));if(needComp)$('ringP').style.strokeDashoffset=365*(1-comp.prog);
  if(!any&&near&&!needComp&&$('sMap').hidden&&!S.sunFind){const a=wrap(Math.atan2(near.x-camera.matrix.elements[12],-(near.z-camera.matrix.elements[14]))-S.az),r=a>0;$('edgeT').textContent=near.id+', '+near.m;$('edgeA').style.transform=r?'':'scaleX(-1)';ed.style.flexDirection=r?'row-reverse':'row';ed.style.left=r?'auto':'12px';ed.style.right=r?'12px':'auto';ed.style.top=S.H*.46+'px';ed.hidden=false}else ed.hidden=true;
  if(needComp&&p.has&&S.W>S.H)say('Hold the phone upright first','It reads the compass upright. Then you can turn it sideways.');
  else if(needComp&&p.has)say(comp.bad>20?'The compass needs a moment':comp.lean>25?'Hold the phone straight':'Tilt the phone down a little',comp.bad>20?'Move the phone in a figure of eight, away from cars and metal.':comp.lean>25?'It leans to one side. Keep it level, tilted as if reading a message.':'As if reading a message, and hold it still. It is reading the compass.');
  else if(here)say('Model '+S.here.type+', '+metres(S.here.dist),S.sensor?'Slide it with one finger. Up is farther away.':'Drag to look around.');
  else if(!p.has)say('Where are you standing?','Tap Position.');
  else if(near&&near.d>1500)say('You are '+metres(near.d)+' from the land','The buildings only show when you are near. Tap Position to choose a place on the map.');
  else if(S.in)say('You are where '+S.inName+' will stand','Step back to see '+(S.inName==='the shops'?'them':'it')+' from outside.');
  else if(best)say(best.id+', '+best.m+' away',srcText());else say(S.bg==='sky'?'Standing on the land':'Turn towards the buildings',srcText());
  radar()}
const srcText=()=>{const p=S.pos;if(!S.sensor)return'Drag to look around.';return(p.src==='gps'?'GPS ±'+Math.max(3,Math.round(p.acc))+' m':'Place from the map')+(S.yawSrc==='compass'?', compass'+(comp.acc>0?' ±'+Math.round(comp.acc)+'°':''):S.yawSrc==='sun'?', lined up with the sun':S.yawSrc==='hand'?', lined up by hand':'')};

/* ------------------------------------------------------------------ small round map */
const rc=$('radar').firstElementChild,rx=rc.getContext('2d');
function radar(){const p=S.pos.show||S.pos,here=S.plan==='here',c=here?{x:0,z:0}:p,R=here?60:Math.max(90,Math.min(260,(AC[0]?AC[0].d:0)+90)),k=96/R*.92,x=rx;x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,192,192);x.translate(96,96);const hf=Math.atan(S.W/2/S.f);x.fillStyle='rgba(255,255,255,.17)';x.beginPath();x.moveTo(0,0);x.arc(0,0,96,-Math.PI/2-hf,-Math.PI/2+hf);x.fill();
  x.rotate(-(S.az||0));x.scale(k,k);x.translate(-c.x,-c.z);const poly=(q,f)=>{x.beginPath();q.forEach((v,i)=>x[i?'lineTo':'moveTo'](v[0],v[1]));x.closePath();x.fillStyle=f;x.fill()};
  if(!here){x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=7;for(const[t,l]of H.map.roads)if(t==='primary'){x.beginPath();l.forEach((v,i)=>x[i?'lineTo':'moveTo'](v[0],v[1]));x.stroke()}for(const b of planList())if(b.fp)poly(b.fp,b===S.in?'#ffb648':'#fff');if(S.plan==='new')H.shops.forEach(q=>poly(q,'#e0a27e'))}
  else{const m=one[S.here.type].matrix.elements,g=(a,b)=>[m[0]*a+m[8]*b+m[12],m[2]*a+m[10]*b+m[14]];poly([g(-11,-7),g(11,-7),g(11,7),g(-11,7)],'#fff')}
  x.setTransform(1,0,0,1,96,96);x.fillStyle='#fff';x.beginPath();x.arc(0,0,10,0,TAU);x.fill();x.fillStyle='#2f8cff';x.beginPath();x.arc(0,0,7,0,TAU);x.fill();x.rotate(-(S.az||0));x.fillStyle='#ffb648';x.font='600 22px sans-serif';x.textAlign='center';x.fillText('N',0,-74)}

/* ------------------------------------------------------------------ site map */
const mc=$('map'),mx=mc.getContext('2d'),mv={x:-40,z:-60,k:1,W:1,H:1,pin:null};
function mapSize(){const b=$('mapbox').getBoundingClientRect(),r=Math.min(devicePixelRatio||1,2.5);if(!b.width)return;mv.W=b.width;mv.H=b.height;mc.width=b.width*r;mc.height=b.height*r;mv.r=r;mapDraw()}
const cont=H.map.contour.map(([l,p])=>({l,p,t:l%10===0})),px2=v=>[(v[0]-mv.x)*mv.k+mv.W/2,(v[1]-mv.z)*mv.k+mv.H/2];
function mapDraw(){const x=mx,r=mv.r||1;x.setTransform(r,0,0,r,0,0);x.fillStyle='#eceee4';x.fillRect(0,0,mv.W,mv.H);const path=(q,c)=>{x.beginPath();for(let i=0;i<q.length;i++){const X=(q[i][0]-mv.x)*mv.k+mv.W/2,Y=(q[i][1]-mv.z)*mv.k+mv.H/2;i?x.lineTo(X,Y):x.moveTo(X,Y)}if(c)x.closePath()};x.lineJoin=x.lineCap='round';
  path(H.map.parcel,1);x.fillStyle='#dfe8cf';x.fill();
  for(const c of cont){if(!c.t&&mv.k<.9)continue;path(c.p);x.strokeStyle=c.t?'#a9b594':'#cbd3bb';x.lineWidth=c.t?1.2:.8;x.stroke()}
  for(const w of[1,0])for(const[k,l]of H.map.roads){const m=k==='primary'?7.8:k==='track'?3.2:5;path(l);x.strokeStyle=w?(k==='primary'?'#8e948f':'#b3b5a8'):(k==='primary'?'#c9cdc8':'#fbfbf6');x.lineWidth=Math.max(k==='primary'?4:2,m*mv.k)+(w?2:0);x.stroke()}
  for(const b of H.map.bld){path(b,1);x.fillStyle='#c3bcae';x.fill();x.strokeStyle='#9b9486';x.lineWidth=.8;x.stroke()}
  path(H.map.parcel,1);x.strokeStyle='#c98a00';x.lineWidth=2.4;x.stroke();
  const pl=S.plan==='here'?'new':S.plan;if(pl==='new')for(const q of H.shops){path(q,1);x.fillStyle='#b4623c';x.fill()}for(const b of BL)if(b.plan===pl&&b.fp){path(b.fp,1);x.fillStyle='#22302f';x.fill()}
  const lab=(t,X,Z,o={})=>{const[a,b]=px2([X,Z]);x.save();x.translate(a,b);x.rotate(o.r||0);x.font=(o.w||600)+' '+(o.s||13)+'px -apple-system,"Segoe UI",Roboto,sans-serif';x.textAlign='center';x.textBaseline='middle';x.lineWidth=3.5;x.strokeStyle=o.h||'rgba(243,244,238,.92)';if(o.h!==0)x.strokeText(t,0,0);x.fillStyle=o.c||'#26302f';x.fillText(t,0,0);x.restore()};
  if(mv.k>.75){for(const c of cont)if(c.t&&c.p.length>12){const v=c.p[c.p.length>>1],w=c.p[(c.p.length>>1)+1];let a=Math.atan2(w[1]-v[1],w[0]-v[0]);if(Math.abs(a)>Math.PI/2)a+=Math.PI;lab(c.l+' m',v[0],v[1],{r:a,s:11,w:500,c:'#7d8a68'})}}
  lab('Autopista Puerto Plata – Sosúa',-60,-181,{r:.08,s:13});if(pl==='new'){lab('Shops',-98,-88);lab('Motel',14,-82)}if(mv.k>1.7)for(const b of BL)if(b.plan===pl&&b.fp)lab(b.id.replace('Block ',''),b.M[12],b.M[14],{c:'#fff',h:0,s:12});if(mv.k>.7)lab('Existing sheds',-302,-105,{s:12,w:500,c:'#6b6353'});
  const pt=mv.pin||(S.pos.has?S.pos:null);if(pt){const[a,b]=px2([pt.x,pt.z]);if(S.az!=null&&(S.yawSrc||!S.sensor)){const h=Math.atan(S.W/2/S.f);x.fillStyle='rgba(47,140,255,.24)';x.beginPath();x.moveTo(a,b);x.arc(a,b,70,S.az-Math.PI/2-h,S.az-Math.PI/2+h);x.fill()}
    if(!mv.pin&&S.pos.acc){x.fillStyle='rgba(47,140,255,.14)';x.beginPath();x.arc(a,b,S.pos.acc*mv.k,0,TAU);x.fill()}x.fillStyle='#fff';x.beginPath();x.arc(a,b,12,0,TAU);x.fill();x.fillStyle='#2f8cff';x.beginPath();x.arc(a,b,8.5,0,TAU);x.fill()}
  const m=[10,20,50,100,200].find(v=>v*mv.k>58)||200;x.strokeStyle='#26302f';x.lineWidth=2;x.beginPath();x.moveTo(16,mv.H-18);x.lineTo(16+m*mv.k,mv.H-18);x.stroke();x.fillStyle='#26302f';x.font='500 13px -apple-system,"Segoe UI",Roboto,sans-serif';x.textAlign='left';x.fillText(m+' m',16,mv.H-26);x.font='700 14px -apple-system,"Segoe UI",Roboto,sans-serif';x.textAlign='center';x.fillText('N',28,42);x.beginPath();x.moveTo(28,10);x.lineTo(22,26);x.lineTo(34,26);x.closePath();x.fill()}
const mpt=new Map();let mg=null;
mc.addEventListener('pointerdown',e=>{mc.setPointerCapture(e.pointerId);mpt.set(e.pointerId,[e.offsetX,e.offsetY]);mg={moved:mpt.size>1,sx:e.offsetX,sy:e.offsetY}});
mc.addEventListener('pointermove',e=>{const p=mpt.get(e.pointerId);if(!p)return;const n=[e.offsetX,e.offsetY];if(mpt.size===1){if(!mg.moved&&Math.hypot(n[0]-mg.sx,n[1]-mg.sy)<9)return;mg.moved=true;mv.x-=(n[0]-p[0])/mv.k;mv.z-=(n[1]-p[1])/mv.k}else{const o=[...mpt.entries()].find(q=>q[0]!==e.pointerId)[1],d0=Math.hypot(p[0]-o[0],p[1]-o[1]),d1=Math.hypot(n[0]-o[0],n[1]-o[1]);zoom(d1/Math.max(d0,1),(n[0]+o[0])/2,(n[1]+o[1])/2);mg.moved=true}mpt.set(e.pointerId,n);limit();mapDraw()});
const mUp=e=>{if(!mpt.delete(e.pointerId))return;if(e.type==='pointerup'&&mg&&!mg.moved&&!mpt.size){mv.pin={x:(e.offsetX-mv.W/2)/mv.k+mv.x,z:(e.offsetY-mv.H/2)/mv.k+mv.z};mapState();mapDraw()}};mc.addEventListener('pointerup',mUp);mc.addEventListener('pointercancel',mUp);mc.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015),e.offsetX,e.offsetY);limit();mapDraw()},{passive:false});
function zoom(f,a,b){const k=clamp(mv.k*f,.35,9),X=(a-mv.W/2)/mv.k+mv.x,Z=(b-mv.H/2)/mv.k+mv.z;mv.k=k;mv.x=X-(a-mv.W/2)/k;mv.z=Z-(b-mv.H/2)/k}
const limit=()=>{mv.x=clamp(mv.x,-760,960);mv.z=clamp(mv.z,-720,600)};
$('mIn').onclick=()=>{zoom(1.5,mv.W/2,mv.H/2);mapDraw()};$('mOut').onclick=()=>{zoom(1/1.5,mv.W/2,mv.H/2);mapDraw()};
const SPOT=[['On the Autopista',-72,-175.5],['New entrance',69,-158],['In the courtyard',4,18],['Top of the land',5,96]];
for(const[t,x,z]of SPOT){const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=()=>{mv.pin={x,z};mv.x=x;mv.z=z+20;mv.k=Math.max(mv.k,1.3);mapState();mapDraw()};$('spots').append(b)}
function mapState(){const g=gps.on&&!mv.pin;$('mapH').textContent=g&&gps.want?'You are here':'Where are you standing?';$('mapP').textContent=mv.pin?'Move the map if the blue dot is not exactly where you stand.':g?'From the phone’s GPS, ±'+Math.round(gps.acc)+' m. Tap the map to correct it.':'Tap your place on the map. Pinch to zoom in.';$('mapOK').textContent=mv.pin?'I am here':S.pos.has?'Continue':'Tap the map first';$('mapOK').disabled=!mv.pin&&!S.pos.has}
$('mapOK').onclick=()=>{if(mv.pin){gps.want=false;setPos(mv.pin.x,mv.pin.z,'map',0);const a=anchors().sort((a,b)=>a.d-b.d)[0];if(!S.sensor&&a)look.az=Math.atan2(a.x-mv.pin.x,-(a.z-mv.pin.z));mv.pin=null}closeSheets()};
function parseLL(s){const m=[...s.matchAll(/(\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*['′’]\s*)?(?:(\d+(?:\.\d+)?)\s*["″”]\s*)?\s*([NSEWO])?/gi)];if(m.length>1){const v=m.slice(0,2).map(q=>(+q[1]+(+q[2]||0)/60+(+q[3]||0)/3600)*(/[SWO]/i.test(q[4]||'')?-1:1));return[v[0],-Math.abs(v[1])]}const n=s.match(/-?\d+[.,]\d+/g);return n&&n.length>1?[+n[0].replace(',','.'),-Math.abs(+n[1].replace(',','.'))]:null}
$('paste').onsubmit=e=>{e.preventDefault();const v=parseLL($('ll').value);if(!v||Math.abs(v[0]-LAT)>.6||Math.abs(v[1]-LON)>.6){toast('Those numbers are not near Sosúa. Example: 19.7476, -70.5460');return}const[a,b]=utm(...v);mv.pin={x:a-E0,z:-(b-N0)};mv.x=clamp(mv.pin.x,-760,960);mv.z=clamp(mv.pin.z,-720,600);mv.k=Math.max(mv.k,1.4);$('ll').blur();mapState();mapDraw()};

/* ------------------------------------------------------------------ panels */
const SH={Map:'bMap',Line:'bLine',Light:'bLight',Plan:'bPlan',Info:'',Photo:''};
function closeSheets(){for(const k in SH){$('s'+k).hidden=true;if(SH[k])$(SH[k]).setAttribute('aria-expanded','false')}if(S.line){S.line=false;S.sunFind=false;$('sun').hidden=true;guides.visible=false;gl.style.opacity=S.see}mv.pin=null;hudT=0}
function openSheet(k){const was=!$('s'+k).hidden;closeSheets();if(was)return;$('s'+k).hidden=false;if(SH[k])$(SH[k]).setAttribute('aria-expanded','true');
  if(k==='Map'){if(S.plan==='here'){S.plan=mem.get('plan','new');show();panel()}const l=planList().filter(b=>b.fp),c=l.map(b=>[b.M[12],b.M[14]]).concat(S.pos.has&&Math.hypot(S.pos.x,S.pos.z)<450?[[S.pos.x,S.pos.z]]:[[-60,-176]]);$('sMap').offsetHeight;const b=$('mapbox').getBoundingClientRect(),x=c.map(v=>v[0]),z=c.map(v=>v[1]),x0=Math.min(...x)-28,x1=Math.max(...x)+28,z0=Math.min(...z)-34,z1=Math.max(...z)+34;mv.k=clamp(Math.min(b.width/(x1-x0),b.height/(z1-z0)),.4,5);mv.x=(x0+x1)/2;mv.z=(z0+z1)/2;mapState();mapSize()}
  if(k==='Line'){if(S.plan==='here'||S.bg!=='video'){closeSheets();toast(S.bg!=='video'?'Line up needs the camera picture.':'Line up is for the real place. Choose Newest plan or Phase 1A first.');return}S.line=true;guides.visible=true;gl.style.opacity=Math.min(S.see,.7);$('lineP').textContent=lineText();$('fov').value=S.fov;fovText();nudgeText();$('useSun').hidden=S.bg!=='video'||!S.sensor;$('useComp').hidden=!S.sensor}
  if(k==='Plan'||k==='Light')panel()}
for(const k in SH)if(SH[k])$(SH[k]).onclick=()=>openSheet(k);$('radar').onclick=()=>openSheet('Map');$('bInfo').onclick=()=>openSheet('Info');document.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeSheets);
const lineText=()=>'Drag the picture until the lines lie on the real ones. White: edge of the Autopista, sheds and houses. Yellow: edge of the land.';
const nudgeText=()=>{$('nT').textContent=S.yawSrc==='sun'?'Lined up with the sun':S.yawSrc==='hand'?'Lined up by hand':S.yawSrc==='compass'?'From the compass':'Turn a little'};
const fovText=()=>{$('fovO').textContent=S.fov.toFixed(0)+'°'};
const keepFix=k=>{S.yawSrc=k;S.fix=comp.med==null?0:wrap(S.yawT-comp.med);S.fixSrc=comp.med==null?'':k};
const turnBy=a=>{S.yawT=wrap(S.yawT-a);S.yaw=S.yawT;if(!S.sensor)look.az-=a;keepFix('hand');nudgeText();hudT=0};
$('nL').onclick=()=>turnBy(-.5*RAD);$('nR').onclick=()=>turnBy(.5*RAD);
$('fov').oninput=e=>{S.fov=+e.target.value;S.fovSrc='hand';mem.set('lens',{k:screen.width+'x'+screen.height,fov:S.fov,delay:S.delay,src:'hand'});fovText();lens()};
$('useSun').onclick=()=>{if(sunNow.el<4*RAD){toast('The sun is too low. Use the road edge instead.');return}S.sunFind=!S.sunFind;sunHit.length=0;$('sun').hidden=!S.sunFind;$('lineP').textContent=S.sunFind?'Point the phone at the sun. Look at the screen, not at the sun.':lineText()};
const readAgain=()=>{S.yawSrc='';comp.d.length=0;comp.prog=0;comp.since=0;comp.lean=0;hudT=0};
$('useComp').onclick=()=>{S.fix=0;S.fixSrc='';S.pitch=0;readAgain();closeSheets()};
const segs=(id,get,set)=>{$(id).querySelectorAll('button').forEach(b=>b.onclick=()=>{set(b.dataset.v);panel()});segs.l.push(()=>$(id).querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.v===get()))))};segs.l=[];
segs('planSeg',()=>S.plan,v=>{S.plan=v;S.in=null;if(v==='here')S.here.set=false;else mem.set('plan',v);show();inCheck();hudT=0;if(v!=='here'&&!S.sensor&&S.pos.has&&S.bg!=='photo'){const l=anchors().sort((a,b)=>a.d-b.d);if(l.length){const m=v==='1A'?l.reduce((q,b)=>({x:q.x+b.x/l.length,z:q.z+b.z/l.length}),{x:0,z:0}):l[0];look.az=Math.atan2(m.x-S.pos.x,-(m.z-S.pos.z))}}if(v!=='here'&&!S.pos.has&&S.bg!=='photo'&&!gps.on)openSheet('Map')});
segs('levSeg',()=>S.lev,v=>{S.lev=v;show()});segs('oneSeg',()=>S.here.type,v=>{S.here.type=v;show()});segs('lightSeg',()=>S.light.mode,v=>{S.light.mode=v;setLight()});
const sw=(id,k,f)=>{$(id).onclick=()=>{S[k]=!S[k];f&&f();panel()};segs.l.push(()=>$(id).setAttribute('aria-checked',String(S[k])))};sw('tStreet','street',show);sw('tNames','names');sw('tHills','hills',show);
$('dist').oninput=e=>{S.here.dist=+e.target.value;placeHere();fitShadow();panel()};$('turn').oninput=e=>{S.here.turn=+e.target.value;placeHere();fitShadow();panel()};$('see').oninput=e=>{S.see=e.target.value/100;gl.style.opacity=S.see;panel()};$('hour').oninput=e=>{S.light.hour=+e.target.value;setLight();panel()};
function panel(){segs.l.forEach(f=>f());const h=S.plan==='here';$('levSeg').hidden=S.plan!=='1A';$('oneSeg').hidden=$('distR').hidden=$('turnR').hidden=!h;$('tStreet').hidden=S.plan!=='new';$('tNames').hidden=h;$('tHills').hidden=h||S.bg==='sky';$('planP').textContent=h?'One building in front of you, for showing it anywhere. It does not use the real place.':S.plan==='new'?'20 homes, the shops and the motel, as in the plan of 22 December.':S.lev==='design'?'3 buildings at the floor levels written in the drawings: 35.10, 34.00 and 31.00 m. Today’s ground there is about 4 to 7.5 m lower.':'3 buildings from the November drawings, set down on the ground as it is today.';
  $('dist').value=S.here.dist;$('distO').textContent=Math.round(S.here.dist)+' m';$('turn').value=S.here.turn;$('turnO').textContent=S.here.turn+'°';$('see').value=S.see*100;$('seeO').textContent=Math.round(S.see*100)+'%';$('hourR').hidden=S.light.mode!=='time';$('hour').value=S.light.hour;const q=S.light.hour;$('hourO').textContent=Math.floor(q)+':'+String(Math.round(q%1*60)).padStart(2,'0');
  $('lightP').textContent=S.light.mode==='now'?(sunNow.el>0?'The sun is '+Math.round(sunNow.el*DEG)+'° above the horizon now. Shadows match it.':'The sun is down. Choose an hour to see the buildings by day.'):S.light.mode==='time'?'Sun and shadows for today’s date at this hour.':'Soft light without sun shadows.'}

/* ------------------------------------------------------------------ fingers on the picture */
const pt=new Map();let pin0=0;
gl.addEventListener('pointerdown',e=>{gl.setPointerCapture(e.pointerId);pt.set(e.pointerId,[e.clientX,e.clientY]);if(!document.querySelector('.sheet:not([hidden])'))return;if(!S.line)closeSheets()});
gl.addEventListener('pointermove',e=>{const p=pt.get(e.pointerId);if(!p||S.bg==='photo')return;const n=[e.clientX,e.clientY],dx=n[0]-p[0],dy=n[1]-p[1];
  if(pt.size===2&&S.line){const o=[...pt.entries()].find(q=>q[0]!==e.pointerId)[1],a=Math.hypot(p[0]-o[0],p[1]-o[1]),b=Math.hypot(n[0]-o[0],n[1]-o[1]);const f=S.f*b/Math.max(a,1),vw=S.bg==='video'?video.videoWidth:S.W,vh=S.bg==='video'?video.videoHeight:S.H,s=Math.max(S.W/vw,S.H/vh);S.fov=clamp(2*Math.atan(Math.max(vw,vh)*s/2/f)*DEG,45,115);S.fovSrc='hand';$('fov').value=S.fov;fovText();lens()}
  else if(pt.size===1){const a=dx/S.f,b=dy/S.f;if(S.line&&S.sensor){turnBy(a);S.pitch=clamp(S.pitch+b,-8*RAD,8*RAD)}else if(S.plan==='here'&&S.sensor){S.here.az=wrap(S.here.az+a);S.here.dist=clamp(S.here.dist*Math.exp(-dy*.005),14,120);placeHere();fitShadow()}else if(!S.sensor){look.az=wrap(look.az-a);look.el=clamp(look.el+b,-1.3,1.3)}}
  pt.set(e.pointerId,n)});
for(const t of['pointerup','pointercancel'])gl.addEventListener(t,e=>pt.delete(e.pointerId));

/* ------------------------------------------------------------------ switching on */
let perms=null,permOK=false,permMo=false,stream=null,lock=null;
const permRead=async()=>{const a=await perms.state('camera'),b=await perms.state('motion');permOK=a==='granted'&&b==='granted';permMo=b==='granted';return a};
if(inClaude)claude.use('permissions').then(async p=>{perms=p;try{if(p&&p.state){const a=await permRead();if(permOK)$('goT').textContent='Camera allowed. Tap to start';if(a==='unavailable'){$('go').hidden=$('goHere').hidden=true;$('goSky').className='btn main';$('note').classList.add('must');$('note').textContent='The camera does not work inside the Claude app. Copy the link of this page and open it in Safari.'}}}catch{}}).catch(()=>{});
const askMotion=async()=>{const l=[window.DeviceOrientationEvent,window.DeviceMotionEvent].filter(c=>c&&c.requestPermission).map(c=>c.requestPermission());if(!l.length)return true;try{return(await Promise.all(l)).every(r=>r==='granted')}catch{return false}};
function listen(){if(listen.on)return;listen.on=true;addEventListener('deviceorientation',onOri);addEventListener('deviceorientationabsolute',onAbs)}
const camHelp=e=>{const n=e&&e.name||'';return(n==='NotAllowedError'||n==='SecurityError'?(/iP(hone|ad)/.test(navigator.userAgent)&&!/Safari\//.test(navigator.userAgent)?'This app blocks the camera. Copy the address and open it in Safari.':'The camera is blocked. In Safari tap the page menu beside the address, then Website Settings, and set Camera to Allow. Then reload the page.'):n==='NotReadableError'||n==='AbortError'?'Another app is using the camera. Close it and reload the page.':'The camera did not start. Reload the page in Safari.')+(n?' ('+n+')':'')};
async function openCamera(){if(!navigator.mediaDevices)throw{name:'SecurityError'};stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}});video.srcObject=stream;video.hidden=false;await video.play().catch(()=>{})}
async function start(mode,here){
  const b=[$('go'),$('goHere'),$('goSky')];b.forEach(e=>e.disabled=true);let cam=mode==='video',msg='',st='';if(cam)$('goT').textContent='Opening the camera…';
  try{let mot;if(inClaude&&cam&&!permOK&&perms){$('goT').textContent='Allow the camera and motion';try{await perms.request(['camera','motion'])}catch{}try{st=await permRead()}catch{}if(permOK){$('goT').textContent='Camera allowed. Tap to start';return}}
    mot=inClaude&&!cam&&!permMo?Promise.resolve(true):askMotion();if(cam)try{await openCamera()}catch(e){cam=false;msg=e&&e.name==='NotFoundError'?'No camera found here, so this is the land without the camera.':st==='denied'?'The camera is not allowed, so this is the land without the camera. To change it, open the menu beside the page title and choose Permissions.':camHelp(e)}
    const ok=await mot;if(!inClaude||permMo||cam)listen();for(let i=0;i<20&&!S.sensor;i++)await new Promise(r=>setTimeout(r,60));if(!S.sensor&&!ok)msg=msg||'The motion sensors are off, so drag to look around. To use them, reload the page and allow motion.'}
  finally{b.forEach(e=>e.disabled=false)}
  S.bg=cam?'video':'sky';photo.hidden=true;$('start').hidden=true;$('hud').hidden=false;S.plan=here?'here':mem.get('plan','new');if(here)S.here.set=false;video.hidden=!cam;
  if(cam){if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(onFrame);else setInterval(onFrame,80);video.addEventListener('resize',lens);video.addEventListener('loadedmetadata',lens)}
  try{lock=await navigator.wakeLock.request('screen')}catch{}
  if(!here){startGPS();if(!S.pos.has){const p=mem.get('pos',null);if(mode==='sky'||(!cam&&!S.sensor)){setPos(SPOT[0][1],SPOT[0][2],'map',0);look.az=170*RAD;look.el=.06}else{if(p)mv.last=p;if(!gps.on)setTimeout(()=>{if(!S.pos.has)openSheet('Map')},inClaude||!navigator.geolocation?0:2500)}}}else look.el=.08;
  lens();show();inCheck();hudT=0;if(msg)toast(msg,9000)}
$('go').onclick=()=>start('video',false);$('goHere').onclick=()=>start('video',true);$('goSky').onclick=()=>start('sky',false);
document.addEventListener('visibilitychange',async()=>{if(document.hidden||S.bg!=='video')return;const t=stream&&stream.getVideoTracks()[0];if(!t||t.readyState==='ended'||t.muted)try{await openCamera()}catch{}else video.play().catch(()=>{});try{lock=await navigator.wakeLock.request('screen')}catch{}});
document.addEventListener('visibilitychange',()=>{if(document.hidden||S.bg==='photo'||!S.sensor)return;hist.length=0;if(S.yawSrc)readAgain()});


/* ------------------------------------------------------------------ photo */
let shotBlob=null,dl=null;if(inClaude)claude.use('downloads').then(d=>dl=d).catch(()=>{});
$('shot').onclick=async()=>{const r=Math.min(devicePixelRatio||1,3),c=document.createElement('canvas');c.width=S.W*r;c.height=S.H*r;const x=c.getContext('2d');if(S.bg==='video'&&video.videoWidth){const vw=video.videoWidth,vh=video.videoHeight,s=Math.max(c.width/vw,c.height/vh);x.drawImage(video,(c.width-vw*s)/2,(c.height-vh*s)/2,vw*s,vh*s)}
  draw();x.globalAlpha=S.see;x.drawImage(gl,0,0,c.width,c.height);const f=$('flash');f.style.transition='none';f.style.opacity=.8;requestAnimationFrame(()=>{f.style.transition='opacity .4s';f.style.opacity=0});
  shotBlob=await new Promise(o=>c.toBlob(o,'image/jpeg',.92));closeSheets();const i=$('phImg');if(i.src)URL.revokeObjectURL(i.src);i.src=URL.createObjectURL(shotBlob);$('phSave').hidden=inClaude&&!dl;$('sPhoto').hidden=false};
$('phSave').onclick=async()=>{const n='Vista Lomas '+new Date().toISOString().slice(0,16).replace('T',' ').replace(':','.')+'.jpg';if(dl){try{await dl.save({filename:n,data:shotBlob});toast('Photo saved.')}catch(e){if(e&&e.code!=='declined')toast('Could not save here. Press and hold the picture to save it.')}return}
  const f=new File([shotBlob],n,{type:'image/jpeg'});if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch{}return}const a=document.createElement('a');a.href=URL.createObjectURL(shotBlob);a.download=n;a.click()};

/* ------------------------------------------------------------------ run */
function draw(){renderer.render(scene,camera);if(!guides.visible)return;renderer.autoClear=false;renderer.clearDepth();camera.layers.set(1);renderer.render(scene,camera);camera.layers.set(0);renderer.autoClear=true}
photo.decode&&await photo.decode().catch(()=>{});show();panel();let last=performance.now(),lightT=last,ex=1.12;gl.style.opacity=0;requestAnimationFrame(()=>requestAnimationFrame(()=>gl.style.opacity=1));
let seenT=-1;
function frame(now){requestAnimationFrame(frame);if(document.hidden)return;const tn=performance.now();if(S.bg==='video'&&video.requestVideoFrameCallback&&vt.t===seenT&&tn-vt.t<160&&now-last<95)return;seenT=vt.t;const dt=Math.min(.1,(now-last)/1e3);last=now;pose(performance.now(),dt);
  if(now-lightT>6e4){lightT=now;if(S.light.mode==='now')setLight()}ex=lerp(ex,S.bg==='video'?S.cam:S.bg==='photo'?1.12:1,.06);U.uExp.value=.62*ex*(S.gain||1);dome.position.setFromMatrixPosition(camera.matrixWorld);
  if(now-hudT>120){hudT=now;hud(now)}draw();tags();
  if(S.line&&S.bg!=='photo'){const d=dirOf(sunNow.az,sunNow.el),e=camera.matrixWorld.elements,[x,y,k]=toScr(e[12]+d.x*1e3,e[13]+d.y*1e3,e[14]+d.z*1e3),s=$('sun');s.hidden=!k||sunNow.el<2*RAD||S.bg!=='video';s.style.transform=`translate(${x}px,${y}px)`}}
requestAnimationFrame(frame);for(const i of['go','goHere','goSky'])$(i).disabled=false;if($('goT').textContent.startsWith('Loading'))$('goT').textContent='Turn on the camera';
})().catch(e=>{console.error(e);const n=document.getElementById('note');if(n)n.classList.add('must');if(n)n.textContent=e&&e.net?'The buildings did not arrive. Check the signal and open the page again.':'The 3D buildings could not open on this phone. Update iOS to 16.4 or newer and open the page again in Safari. Reason: '+(e&&e.message||e)+'.';for(const i of['go','goHere','goSky']){const b=document.getElementById(i);if(b)b.hidden=true}});
