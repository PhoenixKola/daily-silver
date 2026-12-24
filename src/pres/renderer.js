// Draws one described frame of the summit. WebGL2 with lighting and bloom; a plain 2D painter
// covers browsers without it. Presentation only: it knows nothing about the battle rules.
import {FULL_VS,BACKDROP_FS,SPRITE_VS,SPRITE_FS,SHADOW_FS,BLOB_FS,FX_FS,AIR_FS,BRIGHT_FS,BLUR_FS,FINAL_FS} from './shaders.js';

export const FX_RECT={x:-160,y:-170,w:1088,h:620};
const NO_CLIP=1e6;

export function createRenderer(canvas,options={}){
 const gl=options.force2d?null:canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance'});
 if(!gl)return createPainter(canvas);
 let R=null,lost=false;
 const pixels=new Map();
 const build=()=>{R=setup(gl)};
 build();
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true});
 canvas.addEventListener('webglcontextrestored',()=>{pixels.clear();build();lost=false});

 function upload(source,{mip=true,nearest=false,repeat=false}={}){
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
  if(mip)gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:nearest?gl.NEAREST:gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,nearest?gl.NEAREST:gl.LINEAR);
  const wrap=repeat?gl.REPEAT:gl.CLAMP_TO_EDGE;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap);
  return t;
 }
 const textureOf=image=>{let t=pixels.get(image);if(!t){t={tex:upload(image)};pixels.set(image,t)}return t};
 function spriteTexture(image){
  const t=textureOf(image);
  if(!t.norm){gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);t.norm=normalTexture(gl,image)}
  return t;
 }

 function draw(f){
  if(lost||gl.isContextLost())return;
  const {W,H}=f;R.resize(W,H);
  const view=p=>{p.v2('uRes',W,H);p.v2('uOrigin',f.origin.x,f.origin.y);p.f('uUnit',f.unit);p.v2('uCam',f.cam.x,f.cam.y);p.f('uTime',f.time);p.tex('uNoise',R.noise,3)};
  const lights=p=>{const n=Math.min(8,f.lights.length);p.i('uLights',n);for(let i=0;i<n;i++){const l=f.lights[i];p.v4(`uLp[${i}]`,l.x,l.y,l.r,0);p.v4(`uLc[${i}]`,l.c[0],l.c[1],l.c[2],l.a)}};
  const E=f.env;
  gl.bindFramebuffer(gl.FRAMEBUFFER,R.scene.fb);gl.viewport(0,0,W,H);gl.disable(gl.BLEND);
  let p=R.backdrop.use();view(p);lights(p);
  p.tex('uTerrain',f.terrain?textureOf(f.terrain).tex:R.blank,0);p.f('uHasTerrain',f.terrain?1:0);
  p.tex('uDawnTex',f.dawnImage?textureOf(f.dawnImage).tex:f.terrain?textureOf(f.terrain).tex:R.blank,1);p.f('uDawn',f.dawnImage?E.dawn:0);
  p.tex('uMoonTex',f.moon?textureOf(f.moon).tex:R.white,2);
  p.f('uLod',Math.max(0,Math.log2(f.unit*1.3)));
  for(const k of ['uSkyTop','uSkyMid','uSkyLow','uAurA','uAurB','uFogCol','uGround','uMoonCol'])p.v3(k,...E[k]);
  for(const k of ['uAurora','uStars','uClouds','uFog','uWind'])p.f(k,E[k]);
  p.v4('uMoon',f.moonAt.x,f.moonAt.y,f.moonAt.r,E.moon);p.f('uDim',f.dim);p.f('uSkyFlash',f.skyFlash);R.tri();

  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const sprites=[...f.sprites].sort((a,b)=>a.footY-b.footY);
  for(const s of sprites){
   if(s.noShadow||s.shadow<=.01)continue;
   const lift=Math.max(0,s.footY-s.y-s.h);
   p=R.blob.use();view(p);p.v3('uSkew',0,0,0);p.f('uFlip',0);
   const bw=s.w*.86*(1-Math.min(.4,lift/260)),bh=Math.max(14,s.w*.2);p.v4('uRect',s.x+s.w/2-bw/2,s.footY-bh*.55,bw,bh);p.f('uAlpha',.5*s.shadow);p.v3('uCol',.03,.05,.14);R.tri();
   p=R.shadow.use();view(p);p.v3('uSkew',.62,.26,1);p.f('uFlip',s.flip?1:0);p.v4('uRect',s.x-lift*.35,s.footY-5+lift*.12,s.w,s.h);
   p.tex('uTex',spriteTexture(s.image).tex,0);p.f('uAlpha',.42*s.shadow*(1-Math.min(.6,lift/200)));p.v3('uCol',.035,.055,.17);R.tri();
  }
  for(const s of sprites){
   const t=spriteTexture(s.image);
   p=R.sprite.use();view(p);lights(p);p.v3('uSkew',0,0,0);p.v4('uRect',s.x,s.y,s.w,s.h);p.f('uFlip',s.flip?1:0);
   p.tex('uTex',t.tex,0);p.tex('uNorm',t.norm,1);p.v2('uSize',s.image.naturalWidth||s.image.width,s.image.naturalHeight||s.image.height);
   p.f('uWhite',s.white||0);p.f('uAlpha',s.alpha??1);p.f('uDissolve',s.dissolve||0);p.f('uSnowLine',s.snowLine||0);p.f('uUnlit',s.unlit?1:0);p.f('uClipY',s.clipY??NO_CLIP);
   p.v4('uTint',...(s.tint||[0,0,0,0]));p.v3('uAmb',...(s.unlit?(s.gain||[1,1,1]):E.uAmb));p.v3('uKey',...E.uKey);p.v3('uL',.52,-.5,.69);R.tri();
  }
  if(f.fx){
   gl.bindTexture(gl.TEXTURE_2D,R.fxTex);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
   if(f.fxDirty)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,f.fx);
   p=R.fx.use();view(p);p.v3('uSkew',0,0,0);p.f('uFlip',0);p.v4('uRect',FX_RECT.x,FX_RECT.y,FX_RECT.w,FX_RECT.h);p.tex('uTex',R.fxTex,0);p.v3('uGain',1.3,1.3,1.3);R.tri();
  }
  if(f.foreground&&f.foreAlpha>.01){
   p=R.fx.use();view(p);p.v2('uCam',f.cam.x*1.7,f.cam.y*1.3);p.v3('uSkew',0,0,0);
   const im=f.foreground,vw=W*f.unit,vh=H*f.unit,h=Math.min(vh*.78,vw*.5),w=h*im.width/im.height;
   p.tex('uTex',textureOf(im).tex,0);p.v3('uGain',...E.uGround.map(v=>v*E.fore*f.foreAlpha));
   p.f('uFlip',0);p.v4('uRect',f.origin.x+(vw-Math.max(w,vw*1.04))/2,f.origin.y+vh-h*.98,Math.max(w,vw*1.04),h);R.tri();
  }
  p=R.air.use();view(p);p.f('uSnow',f.snow);p.f('uWind',E.uWind);p.f('uFog',E.uFog*f.fogScale);p.v3('uFogCol',...E.uFogCol);p.v3('uFlake',...E.flake);R.tri();

  gl.disable(gl.BLEND);
  if(f.bloom>0){
   const pass=(prog,src,dst,set)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,dst.fb);gl.viewport(0,0,dst.w,dst.h);const q=prog.use();q.tex('uTex',src.tex,0);set(q);R.tri()};
   pass(R.bright,R.scene,R.b1,q=>q.v2('uPx',1/W,1/H));
   for(const [a,b,k] of [[R.b1,R.t1,1],[R.b2,R.t2,1.25]]){
    if(a===R.b2)pass(R.blur,R.b1,a,q=>q.v2('uDir',1/R.b1.w,0));
    pass(R.blur,a,b,q=>q.v2('uDir',k/a.w,0));pass(R.blur,b,a,q=>q.v2('uDir',0,k/a.h));
    if(a===R.b2){pass(R.blur,a,b,q=>q.v2('uDir',2.1/a.w,0));pass(R.blur,b,a,q=>q.v2('uDir',0,2.1/a.h))}
   }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);
  p=R.final.use();p.tex('uTex',R.scene.tex,0);p.tex('uB1',R.b1.tex,1);p.tex('uB2',R.b2.tex,2);p.v2('uRes',W,H);p.f('uTime',f.time);
  p.f('uBloom',f.bloom);p.f('uBars',f.bars||0);p.f('uFade',f.fade??1);p.f('uDanger',f.danger||0);p.f('uVig',f.vignette??.42);p.f('uAb',f.aberration||0);p.v4('uFlash',...(f.flash||[0,0,0,0]));p.v3('uGrade',...E.grade);R.tri();
 }
 return {kind:'webgl',draw,prime(images){for(const im of images)if(im)textureOf(im)},primeSprite(im){if(im&&!lost)spriteTexture(im)}};
}

function setup(gl){
 const half=gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);
 const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);return s};
 const program=(vs,fs)=>{
  const pr=gl.createProgram(),a=shader(gl.VERTEX_SHADER,vs),b=shader(gl.FRAGMENT_SHADER,fs);
  gl.attachShader(pr,a);gl.attachShader(pr,b);gl.bindAttribLocation(pr,0,'a');gl.linkProgram(pr);
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS)&&!gl.isContextLost())throw Error('Shader failed: '+(gl.getShaderInfoLog(b)||gl.getShaderInfoLog(a)||gl.getProgramInfoLog(pr)));
  const at=new Map(),loc=n=>{if(!at.has(n))at.set(n,gl.getUniformLocation(pr,n));return at.get(n)};
  const api={use(){gl.useProgram(pr);return api},f:(n,x)=>gl.uniform1f(loc(n),x),i:(n,x)=>gl.uniform1i(loc(n),x),v2:(n,x,y)=>gl.uniform2f(loc(n),x,y),v3:(n,x,y,z)=>gl.uniform3f(loc(n),x,y,z),v4:(n,x,y,z,w)=>gl.uniform4f(loc(n),x,y,z,w),
   tex(n,t,unit){const l=loc(n);if(l===null)return;gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(l,unit);gl.activeTexture(gl.TEXTURE0)}};
  return api;
 };
 const plain=(w,h,data,filter,wrap)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,data);for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,filter);for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,wrap);return t};
 let seed=7;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const noise=new Uint8Array(64*64*4);for(let i=0;i<noise.length;i++)noise[i]=rnd()*256;
 const target=(w,h)=>{
  const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  if(half)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
  const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
  return {tex:t,fb,w,h};
 };
 const R={
  backdrop:program(FULL_VS,BACKDROP_FS),sprite:program(SPRITE_VS,SPRITE_FS),shadow:program(SPRITE_VS,SHADOW_FS),blob:program(SPRITE_VS,BLOB_FS),fx:program(SPRITE_VS,FX_FS),
  air:program(FULL_VS,AIR_FS),bright:program(FULL_VS,BRIGHT_FS),blur:program(FULL_VS,BLUR_FS),final:program(FULL_VS,FINAL_FS),
  noise:plain(64,64,noise,gl.LINEAR,gl.REPEAT),blank:plain(1,1,new Uint8Array(4),gl.NEAREST,gl.CLAMP_TO_EDGE),white:plain(1,1,new Uint8Array([235,225,200,255]),gl.NEAREST,gl.CLAMP_TO_EDGE),
  fxTex:plain(1,1,new Uint8Array(4),gl.NEAREST,gl.CLAMP_TO_EDGE),
  w:0,h:0,tri(){gl.drawArrays(gl.TRIANGLE_STRIP,0,4)},
  resize(w,h){
   if(w===R.w&&h===R.h)return;R.w=w;R.h=h;
   for(const k of ['scene','b1','t1','b2','t2'])if(R[k]){gl.deleteTexture(R[k].tex);gl.deleteFramebuffer(R[k].fb)}
   const q=Math.max(1,w>>2),r=Math.max(1,h>>2);R.scene=target(w,h);R.b1=target(q,r);R.t1=target(q,r);R.b2=target(Math.max(1,q>>1),Math.max(1,r>>1));R.t2=target(R.b2.w,R.b2.h);
  }
 };
 return R;
}

// A soft pseudo-volume from the silhouette: pixels lean away from the nearest edge.
function normalTexture(gl,image){
 const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height,c=document.createElement('canvas');c.width=w;c.height=h;
 const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);
 const px=g.getImageData(0,0,w,h).data,d=new Float32Array(w*h),reach=Math.max(5,Math.min(w,h)*.2);
 for(let i=0;i<w*h;i++)d[i]=px[i*4+3]>40?reach:0;
 const at=(x,y)=>x<0||y<0||x>=w||y>=h?0:d[y*w+x];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(d[i])d[i]=Math.min(d[i],at(x-1,y)+1,at(x,y-1)+1,at(x-1,y-1)+1.4,at(x+1,y-1)+1.4)}
 for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const i=y*w+x;if(d[i])d[i]=Math.min(d[i],at(x+1,y)+1,at(x,y+1)+1,at(x+1,y+1)+1.4,at(x-1,y+1)+1.4)}
 const H=d.map(v=>Math.sqrt(1-Math.pow(1-v/reach,2))*reach);
 const hh=(x,y)=>x<0||y<0||x>=w||y>=h?0:H[y*w+x];
 const out=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let nx=0,ny=0;for(const k of [1,2,3]){nx+=hh(x-k,y)-hh(x+k,y);ny+=hh(x,y-k)-hh(x,y+k)}
  const l=Math.hypot(nx/5,ny/5,1),i=(y*w+x)*4;out[i]=(nx/5/l*.5+.5)*255;out[i+1]=(ny/5/l*.5+.5)*255;out[i+2]=255/l;out[i+3]=255;
 }
 const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,out);
 for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 return t;
}

// ---- 2D fallback ----
function createPainter(canvas){
 const ctx=canvas.getContext('2d',{alpha:false}),css=c=>`rgb(${c.map(v=>Math.round(Math.min(1,Math.max(0,v))*255)).join(',')})`;
 const mask=document.createElement('canvas'),mg=mask.getContext('2d');
 return {kind:'2d',prime(){},primeSprite(){},draw(f){
  const {W,H,env:E}=f,k=1/f.unit;ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  const hy=(168-f.origin.y)*k,sky=ctx.createLinearGradient(0,Math.min(0,hy-420*k),0,Math.max(1,hy));sky.addColorStop(0,css(E.uSkyTop));sky.addColorStop(.6,css(E.uSkyMid));sky.addColorStop(1,css(E.uSkyLow));
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);ctx.imageSmoothingEnabled=true;
  ctx.setTransform(k,0,0,k,(-f.origin.x-f.cam.x)*k,(-f.origin.y-f.cam.y)*k);
  if(f.moon&&E.moon>.05){ctx.save();ctx.globalAlpha=E.moon;ctx.beginPath();ctx.arc(f.moonAt.x,f.moonAt.y,f.moonAt.r,0,7);ctx.clip();ctx.drawImage(f.moon,f.moonAt.x-f.moonAt.r*1.06,f.moonAt.y-f.moonAt.r*1.06,f.moonAt.r*2.12,f.moonAt.r*2.12);ctx.restore()}
  if(f.terrain)ctx.drawImage(E.dawn>.5&&f.dawnImage?f.dawnImage:f.terrain,-250,-201,1180,786.67);else{ctx.fillStyle='#3d5688';ctx.fillRect(-600,168,2400,1200)}
  ctx.fillStyle='#22345f';ctx.fillRect(-600,620,2400,1200);
  ctx.imageSmoothingEnabled=false;
  for(const s of [...f.sprites].sort((a,b)=>a.footY-b.footY)){
   ctx.save();if(s.clipY!==undefined){ctx.beginPath();ctx.rect(-600,-900,2400,900+s.clipY);ctx.clip()}
   if(!s.noShadow){ctx.fillStyle='rgba(10,18,48,.4)';ctx.beginPath();ctx.ellipse(s.x+s.w/2,s.footY-4,s.w*.4,s.w*.09,0,0,7);ctx.fill()}
   ctx.globalAlpha=(s.alpha??1)*(1-(s.dissolve||0));if(s.flip){ctx.translate(s.x*2+s.w,0);ctx.scale(-1,1)}
   ctx.drawImage(s.image,s.x,s.y,s.w,s.h);
   if(s.white>.02){mask.width=s.image.naturalWidth||s.image.width;mask.height=s.image.naturalHeight||s.image.height;mg.drawImage(s.image,0,0);mg.globalCompositeOperation='source-in';mg.fillStyle='#fff';mg.fillRect(0,0,mask.width,mask.height);ctx.globalAlpha*=Math.min(1,s.white);ctx.drawImage(mask,s.x,s.y,s.w,s.h)}
   ctx.restore();
  }
  if(f.fx)ctx.drawImage(f.fx,FX_RECT.x,FX_RECT.y,FX_RECT.w,FX_RECT.h);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle='#eef5fb';const n=Math.round(140*f.snow);for(let i=0;i<n;i++){const s=1+(i%3),x=((i*197.3+f.time*(8+E.uWind*2)*s)%W+W)%W,y=((i*91.7+f.time*26*s)%H+H)%H;ctx.globalAlpha=.4+.2*s;ctx.fillRect(x,y,s+1,s+1)}ctx.globalAlpha=1;
  if(f.dim){ctx.fillStyle=`rgba(5,9,24,${f.dim})`;ctx.fillRect(0,0,W,H)}
  if(f.flash&&f.flash[3]>.01){ctx.fillStyle=`rgba(${f.flash.slice(0,3).map(v=>Math.round(v*255)).join(',')},${f.flash[3]})`;ctx.fillRect(0,0,W,H)}
  if(f.bars){ctx.fillStyle='#04070f';ctx.fillRect(0,0,W,f.bars*H);ctx.fillRect(0,H-f.bars*H,W,f.bars*H)}
  if((f.fade??1)<1){ctx.fillStyle=`rgba(4,7,15,${1-f.fade})`;ctx.fillRect(0,0,W,H)}
 }};
}
