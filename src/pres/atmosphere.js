// The evolving summit: four atmospheric stages blended continuously, plus the dawn and aftermath
// lighting used by the endings. Returns lighting parameters for the renderer; draws nothing itself.
export const STAGE_NAMES=['Stillness','Rising Wind','Whiteout','Last Light'];
// Last Light begins when Red's final ally steps up, so it is earned and visible during play.
export const stageForFallen=fallen=>fallen<2?0:fallen<4?1:fallen<5?2:3;

const STAGES=[
 {uSkyTop:[.012,.024,.085],uSkyMid:[.035,.085,.225],uSkyLow:[.15,.29,.53],uAurA:[.1,.95,.7],uAurB:[.42,.26,1],uFogCol:[.42,.55,.83],uGround:[.9,.93,1.04],uMoonCol:[1,.95,.82],uAmb:[.44,.5,.74],uKey:[.6,.58,.5],flake:[.9,.95,1],grade:[1,1,1.02],
  uAurora:1,uStars:1.25,uClouds:.12,uFog:.1,uWind:1,moon:1,snow:.16,fore:.8},
 {uSkyTop:[.016,.028,.095],uSkyMid:[.05,.1,.24],uSkyLow:[.2,.33,.55],uAurA:[.12,.8,.78],uAurB:[.4,.3,.95],uFogCol:[.48,.6,.85],uGround:[.86,.9,1.02],uMoonCol:[.95,.94,.88],uAmb:[.45,.51,.73],uKey:[.55,.55,.52],flake:[.92,.96,1],grade:[.99,1,1.03],
  uAurora:.72,uStars:.8,uClouds:.5,uFog:.28,uWind:7,moon:.9,snow:.36,fore:.75},
 {uSkyTop:[.13,.18,.31],uSkyMid:[.24,.32,.47],uSkyLow:[.44,.54,.7],uAurA:[.2,.6,.6],uAurB:[.3,.3,.7],uFogCol:[.66,.76,.92],uGround:[.86,.92,1.],uMoonCol:[.85,.9,1],uAmb:[.58,.64,.8],uKey:[.4,.42,.45],flake:[1,1,1],grade:[1,1.01,1.03],
  uAurora:.12,uStars:.06,uClouds:1,uFog:.78,uWind:17,moon:.35,snow:.8,fore:.7},
 {uSkyTop:[.05,.012,.085],uSkyMid:[.24,.05,.16],uSkyLow:[.92,.32,.2],uAurA:[1,.24,.2],uAurB:[.62,.1,.62],uFogCol:[.62,.32,.42],uGround:[1.16,.76,.82],uMoonCol:[1,.62,.42],uAmb:[.52,.4,.58],uKey:[.66,.42,.3],flake:[1,.78,.6],grade:[1.04,.98,.98],
  uAurora:.85,uStars:.9,uClouds:.3,uFog:.18,uWind:3,moon:1,snow:.2,fore:.72}
];
const DAWN={uSkyTop:[.2,.32,.62],uSkyMid:[.78,.52,.66],uSkyLow:[1.05,.74,.42],uAurA:[1,.8,.5],uAurB:[1,.6,.7],uFogCol:[1,.8,.68],uGround:[1.02,.98,.96],uMoonCol:[1.35,1.05,.66],uAmb:[.64,.56,.68],uKey:[.52,.42,.28],flake:[1,.95,.8],grade:[1.02,1,.98],
 uAurora:0,uStars:.05,uClouds:.4,uFog:.12,uWind:1,moon:1,snow:.13,fore:.95};
const AFTER={uSkyTop:[.05,.07,.12],uSkyMid:[.11,.15,.23],uSkyLow:[.27,.34,.45],uAurA:[.2,.4,.5],uAurB:[.2,.2,.4],uFogCol:[.38,.45,.58],uGround:[.5,.57,.7],uMoonCol:[.7,.78,.9],uAmb:[.4,.45,.6],uKey:[.4,.44,.52],flake:[.8,.86,.95],grade:[.96,.99,1.04],
 uAurora:0,uStars:0,uClouds:.95,uFog:.5,uWind:5,moon:.3,snow:.42,fore:.6};

const mix=(a,b,t)=>Array.isArray(a)?a.map((v,i)=>v+(b[i]-v)*t):a+(b-a)*t;
const blendInto=(env,to,t)=>{if(t<=0)return env;const out={};for(const k of Object.keys(env))out[k]=mix(env[k],to[k],t);return out};
export function environment(blend,{dawn=0,after=0}={}){
 const b=Math.max(0,Math.min(3,blend)),i=Math.min(2,Math.floor(b));
 return {...blendInto(blendInto(blendInto(STAGES[i],STAGES[i+1],b-i),DAWN,dawn),AFTER,after),dawn};
}
