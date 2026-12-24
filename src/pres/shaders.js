// GLSL for the lit summit. World units match the battle coordinates used by the stage.
const HEAD=`#version 300 es
precision highp float;precision highp int;`;
const NOISE=`
uniform sampler2D uNoise;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n1(vec2 p){return texture(uNoise,p/64.).r;}
float fbm(vec2 p){return n1(p)*.55+n1(p*2.03+7.1)*.28+n1(p*4.1+3.7)*.17;}`;

export const FULL_VS=`#version 300 es
in vec2 a;out vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;

export const BACKDROP_FS=`${HEAD}
in vec2 v;out vec4 o;
uniform vec2 uRes,uOrigin,uCam;uniform float uUnit,uTime,uLod;
uniform sampler2D uTerrain,uDawnTex,uMoonTex;${NOISE}
uniform float uDawn,uHasTerrain;
uniform vec3 uSkyTop,uSkyMid,uSkyLow,uAurA,uAurB,uFogCol,uGround;
uniform float uAurora,uStars,uClouds,uFog,uWind,uDim,uSkyFlash;
uniform vec4 uMoon;uniform vec3 uMoonCol;
uniform int uLights;uniform vec4 uLp[8];uniform vec4 uLc[8];
const float HOR=168.;const vec4 PLATE=vec4(-250.,-201.,1180.,786.67);
vec3 aurora(vec2 p){
 vec2 q=floor(p/2.)*2.;vec3 c=vec3(0.);
 for(int i=0;i<3;i++){
  float k=float(i),t=uTime*(.018+.006*k);
  float base=-28.-k*52.+(n1(vec2(q.x*.014+k*17.+t*1.5,k*9.+t))-.5)*74.+sin(q.x*.011+k*2.+t*2.)*20.;
  float d=base-q.y;
  float body=smoothstep(-3.,9.,d)*exp(-max(d,0.)*(.0135+.003*k));
  float rays=.45+.95*pow(n1(vec2(q.x*.42+t*14.+k*31.,q.y*.012+t*2.)),1.6);
  float patchy=smoothstep(.3,.72,n1(vec2(q.x*.035-t*2.+k*5.,3.+k)));
  c+=mix(uAurA,uAurB,clamp(d/115.,0.,1.))*body*rays*patchy*(1.-.22*k);
 }
 return c;
}
void main(){
 vec2 w=uOrigin+vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)*uUnit;
 vec2 ps=w+uCam*.12;
 float up=clamp((HOR-ps.y)/430.,0.,1.);
 vec3 sky=mix(uSkyLow,uSkyMid,smoothstep(0.,.42,up));sky=mix(sky,uSkyTop,smoothstep(.3,1.,up));
 vec2 cell=floor(ps/17.),f=ps-cell*17.;float h=hash(cell);
 if(h>.76){vec2 at=vec2(hash(cell+3.1),hash(cell+7.7))*13.+2.;float s=h>.975?2.6:h>.9?1.7:1.1;vec2 d=abs(f-at);
  float star=step(max(d.x,d.y),s*.5);float glint=h>.975?step(min(d.x,d.y),.45)*step(max(d.x,d.y),4.2)*.55:0.;
  sky+=(star+glint)*uStars*(.5+.5*sin(uTime*(1.+h*3.)+h*90.))*mix(vec3(.75,.86,1.),vec3(1.,.9,.72),hash(cell+1.7))*smoothstep(.03,.28,up);}
 sky+=aurora(ps)*uAurora;
 vec2 md=ps-uMoon.xy;float mr=length(md);
 sky+=uMoonCol*(exp(-mr/(uMoon.z*.62))*.42+exp(-mr/(uMoon.z*2.9))*.2)*uMoon.w;
 if(mr<uMoon.z){vec3 m=texture(uMoonTex,.5+md/(uMoon.z*2.12)).rgb;m=mix(m,vec3(1.),uDawn);sky=mix(sky,m*uMoonCol*1.28,smoothstep(uMoon.z,uMoon.z-1.4,mr)*uMoon.w);}
 float cl=fbm(vec2(ps.x*.017+uTime*(.03+uWind*.008),ps.y*.052+n1(vec2(ps.x*.009,uTime*.02))*2.2));cl=smoothstep(.5-.26*uClouds,.92-.2*uClouds,cl)*uClouds;
 sky=mix(sky,uFogCol*(.55+.5*exp(-mr/150.)*uMoon.w),cl*(.35+.5*(1.-up)));
 sky+=uSkyFlash*vec3(.55,.6,.9);
 float depth=smoothstep(HOR-30.,HOR+210.,w.y);
 vec2 pt=w+uCam*mix(.34,1.,depth);
 vec2 uv=(pt-PLATE.xy)/PLATE.zw;float below=max(0.,uv.y-1.);
 uv.x=1.-abs(1.-mod(uv.x+2.,2.));uv.y=uv.y>1.?1.-min(below*.6,.35):uv.y;
 float lod=uLod+mix(1.15,0.,smoothstep(HOR-40.,HOR+50.,pt.y))+smoothstep(410.,600.,pt.y)*1.6;
 vec4 t=uv.y<0.?vec4(0.):textureLod(uTerrain,uv,lod);
 if(uDawn>.001)t=mix(t,uv.y<0.?vec4(0.):textureLod(uDawnTex,uv,lod),uDawn);
 vec3 g=t.a>.01?t.rgb/t.a:vec3(0.);
 float isG=smoothstep(HOR-4.,HOR+26.,pt.y);
 g*=uGround;
 g+=uAurA*uAurora*.05*isG*(.4+n1(vec2(pt.x*.05+uTime*.12,pt.y*.03)))*exp(-(pt.y-HOR)/160.);
 float spark=step(.9965,hash(floor(pt/1.6)))*isG*(.5+.5*sin(uTime*2.+hash(floor(pt/1.6)+2.)*60.));g+=spark*uMoonCol*.5*(1.-uFog);
 float pool=exp(-length((pt-vec2(382.,300.))*vec2(.0036,.0085)));g*=mix(.8,1.1,pool);
 for(int i=0;i<uLights;i++){vec2 d=(pt-uLp[i].xy)*vec2(1.,mix(1.,2.6,isG));float a=exp(-dot(d,d)/(uLp[i].z*uLp[i].z));g+=(g*1.5+.05)*uLc[i].rgb*uLc[i].a*a;}
 float hz=exp(-abs(pt.y-HOR)/62.);float drift=fbm(vec2(pt.x*.035-uTime*(.12+uWind*.03),pt.y*.09+uTime*.03));
 g=mix(g,uFogCol,clamp(hz*(.2+.85*uFog)*(.45+drift)+uFog*.3*drift+uFog*uFog*.25*(1.-depth),0.,.94));
 g*=1.-smoothstep(0.,.7,below)*.6;
 vec3 c=mix(sky,g,t.a*uHasTerrain);
 o=vec4(c*(1.-uDim),1.);
}`;

export const SPRITE_VS=`#version 300 es
in vec2 a;out vec2 vUv;out vec2 vW;
uniform vec2 uRes,uOrigin,uCam;uniform float uUnit;uniform vec4 uRect;uniform vec3 uSkew;uniform float uFlip;
void main(){
 vec2 q=a*.5+.5;vec2 p;
 if(uSkew.z>.5)p=vec2(uRect.x+uRect.z*q.x-uSkew.x*uRect.w*(1.-q.y),uRect.y+uRect.w*uSkew.y*(1.-q.y));
 else p=uRect.xy+uRect.zw*q;
 vW=p;p-=uCam;vUv=vec2(uFlip>.5?1.-q.x:q.x,q.y);
 vec2 s=(p-uOrigin)/uUnit/uRes*2.-1.;gl_Position=vec4(s.x,-s.y,0.,1.);
}`;

// Pixel-art sampling that stays crisp at any scale, plus banded moonlight, rim light and dynamic lights per art pixel.
export const SPRITE_FS=`${HEAD}
in vec2 vUv,vW;out vec4 o;
uniform sampler2D uTex,uNorm;${NOISE}
uniform vec2 uSize;uniform vec4 uRect;uniform float uFlip,uWhite,uAlpha,uDissolve,uSnowLine,uUnlit,uClipY;
uniform vec4 uTint;uniform vec3 uAmb,uKey,uL;
uniform int uLights;uniform vec4 uLp[8];uniform vec4 uLc[8];
void main(){
 if(vW.y>uClipY)discard;
 vec2 px=vUv*uSize,sm=floor(px+.5);px=sm+clamp((px-sm)/max(fwidth(px),vec2(1e-4)),-.5,.5);
 vec4 t=texture(uTex,px/uSize);if(t.a<.01)discard;
 vec3 c=t.rgb/t.a;vec2 id=floor(vUv*uSize),tc=(id+.5)/uSize;
 vec4 nn=texture(uNorm,tc);vec3 n=normalize(vec3((nn.xy*2.-1.)*vec2(uFlip>.5?-1.:1.,1.),max(.25,nn.z)));
 vec3 lit;
 if(uUnlit>.5)lit=c*uAmb;
 else{
  float g=dot(c,vec3(.3,.59,.11));c=mix(vec3(g),c,.86);c=mix(c,vec3(.055,.075,.17),(1.-smoothstep(.0,.12,g))*.75);
  float d=dot(n,uL),band=smoothstep(-.1,.06,d)*.5+smoothstep(.42,.56,d)*.5;
  lit=c*(uAmb+uKey*band);
  vec2 e=vec2(uFlip>.5?-1.:1.,-1.)/uSize;
  float rim=(1.-texture(uTex,tc+vec2(e.x,0.)).a)*.65+(1.-texture(uTex,tc+vec2(0.,e.y)).a)*.65;
  lit+=uKey*clamp(rim,0.,1.)*(.42-.3*g);
  vec2 wp=uRect.xy+uRect.zw*vec2(uFlip>.5?1.-tc.x:tc.x,tc.y);
  for(int i=0;i<uLights;i++){vec2 d2=uLp[i].xy-wp;float r=uLp[i].z,a=exp(-dot(d2,d2)/(r*r*.9));vec3 ld=normalize(vec3(d2/r,.55));
   lit+=(c*1.2+.1)*uLc[i].rgb*uLc[i].a*a*(.3+max(0.,dot(n,ld)));}
  if(uSnowLine>0.){float up=uSize.y-id.y-.5,edge=uSnowLine*(.35+1.5*n1(vec2(id.x*1.7,uSize.x)));if(up<edge)discard;
   lit=mix(lit,vec3(.36,.47,.74)*(uAmb+uKey*.8),(1.-smoothstep(edge,edge+uSnowLine*1.4,up))*.62);}
 }
 lit=mix(lit,uTint.rgb*(uAmb+uKey*.6),uTint.a);
 lit=mix(lit,vec3(1.35,1.32,1.2),uWhite);
 float a=t.a*uAlpha;
 if(uDissolve>0.){float h=hash(id+uSize)*.75+(1.-tc.y)*.25,k=uDissolve*1.12;if(h<k)discard;if(h<k+.12)lit+=vec3(.55,.8,1.2);}
 o=vec4(lit*a,a);
}`;

export const SHADOW_FS=`${HEAD}
in vec2 vUv,vW;out vec4 o;uniform sampler2D uTex;uniform float uAlpha;uniform vec3 uCol;
void main(){float k=1.-vUv.y,a=textureLod(uTex,vUv,1.+k*2.4).a;a=smoothstep(.08,.75,a)*uAlpha*(1.-k*.72);o=vec4(uCol*a,a);}`;
export const BLOB_FS=`${HEAD}
in vec2 vUv,vW;out vec4 o;uniform float uAlpha;uniform vec3 uCol;
void main(){float d=length(vUv*2.-1.),a=pow(max(0.,1.-d),1.35)*uAlpha;o=vec4(uCol*a,a);}`;
export const FX_FS=`${HEAD}
in vec2 vUv,vW;out vec4 o;uniform sampler2D uTex;uniform vec3 uGain;
void main(){vec4 t=texture(uTex,vUv);o=vec4(t.rgb*uGain,t.a);}`;

export const AIR_FS=`${HEAD}
in vec2 v;out vec4 o;
uniform vec2 uRes,uOrigin,uCam;uniform float uUnit,uTime;${NOISE}
uniform float uSnow,uWind,uFog;uniform vec3 uFogCol,uFlake;
void main(){
 vec2 w=uOrigin+vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)*uUnit;
 float a=0.;
 for(int i=0;i<5;i++){
  float k=float(i),z=.55+k*.36;vec2 g=vec2(46.,58.)*(.72+k*.33);
  vec2 p=w+uCam*z*1.25;p.x-=uTime*(5.+uWind*3.1)*z+sin(uTime*.5+k*2.+w.y*.012)*7.;p.y-=uTime*(17.+uWind*.75)*z;
  vec2 c=floor(p/g),f=p-c*g;float h=hash(c+k*13.7);
  if(h<uSnow){vec2 at=vec2(hash(c+1.3+k),hash(c+4.9+k))*(g-8.)+4.,d=f-at;d.x/=1.+uWind*.035;d=abs(d);float s=.65+k*.42;
   a+=k<3.5?step(max(d.x,d.y),s)*(.38+.16*k):smoothstep(s*2.6,0.,length(d))*.34;}
 }
 float low=smoothstep(205.,430.,w.y);
 float fog=fbm(vec2(w.x*.028-uTime*(.16+uWind*.045),w.y*.075-uTime*.02))*fbm(vec2(w.x*.06+uTime*.1,w.y*.05+9.));
 float fa=clamp(fog*(.35+1.5*uFog)*low,0.,.62);
 a=clamp(a,0.,1.);o=vec4(uFlake*a+uFogCol*fa*(1.-a),a+fa*(1.-a));
}`;

export const BRIGHT_FS=`${HEAD}
in vec2 v;out vec4 o;uniform sampler2D uTex;uniform vec2 uPx;
vec3 s(vec2 d){vec3 c=texture(uTex,v+d*uPx).rgb;float l=max(c.r,max(c.g,c.b));return min(c*smoothstep(.86,1.4,l),vec3(3.));}
void main(){o=vec4((s(vec2(-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.)))*.25,1.);}`;
export const BLUR_FS=`${HEAD}
in vec2 v;out vec4 o;uniform sampler2D uTex;uniform vec2 uDir;
void main(){vec3 c=texture(uTex,v).rgb*.227;c+=(texture(uTex,v+uDir*1.385).rgb+texture(uTex,v-uDir*1.385).rgb)*.316;c+=(texture(uTex,v+uDir*3.231).rgb+texture(uTex,v-uDir*3.231).rgb)*.0703;o=vec4(c,1.);}`;
export const FINAL_FS=`${HEAD}
in vec2 v;out vec4 o;uniform sampler2D uTex,uB1,uB2;uniform vec2 uRes;uniform float uTime,uBloom,uBars,uFade,uDanger,uVig,uAb;uniform vec4 uFlash;uniform vec3 uGrade;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){
 vec2 d=(v-.5)*uAb;vec3 c=uAb>0.?vec3(texture(uTex,v+d).r,texture(uTex,v).g,texture(uTex,v-d).b):texture(uTex,v).rgb;
 c+=(texture(uB1,v).rgb*.62+texture(uB2,v).rgb*.85)*uBloom;
 c*=uGrade;
 // Compress highlights by their peak so bright light keeps its colour instead of bleaching to white.
 float pk=max(c.r,max(c.g,c.b));if(pk>.78){float k=.78+.22*(1.-exp(-(pk-.78)/.62));c=mix(c*k/pk,vec3(k),smoothstep(1.5,5.,pk)*.55);}
 float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.09);
 vec2 q=(v-.5)*vec2(min(1.25,uRes.x/uRes.y),1.);c*=1.-uVig*smoothstep(.32,.95,length(q));
 c=mix(c,vec3(.75,.1,.18),uDanger*smoothstep(.34,.8,length(q)));
 c=mix(c,uFlash.rgb,uFlash.a);
 c+=(h(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.014;
 c*=uFade;c*=step(uBars,v.y)*step(uBars,1.-v.y);
 o=vec4(c,1.);
}`;
