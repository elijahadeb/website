/* room.js: the painting on the front page, lit while you watch.

   _tools/paint/live.py paints the bench with no light in it, and writes down where in the
   room every stroke stands and which way it faces. this file is the light. it does what the
   painter does, in the painter's own words (_tools/paint/world.py), but every time the lamp
   or the sun moves instead of once:

     1. for each stroke, not each pixel: how much of the lamp can it see past the laptop, the
        phone, the gooseneck? is the sun coming through the bars onto it? what does the sky
        add? about 27,000 answers, worked out on the graphics card and kept in a small
        picture, one pixel a stroke.
     2. for each pixel: take the paint's own colour, put its stroke's light on it, and rake
        that light across the thickness of the paint.

   so a stroke changes colour all at once, the way paint does, and the shadows are real.
   the lamp, its cord and the moths are drawn on a second canvas laid over the first.

   the room can have a guest (reboot.js). it stands in the way of the light like the laptop
   does, it can shine a little itself, and it can ask for more paint: loose strokes, laid
   over the finished picture in the same light.

   plain webgl2, no library. where there isn't any, DSRoom returns null and the page shows
   the picture bench.py painted instead (easel.js).

   usage: DSRoom(canvas, over, {art:"art/", meta:window.DSROOM, still:bool, onstroke:fn(n),
                 ondone:fn, onlamp:fn(u, v, r, on), onfail:fn(why)}) -> what it can be asked to
   do is listed at the end of the file. u and v are 0..1 across and down the picture */
(function(){
"use strict";

/* ------------------------------------------------------------------ small vectors */
function add(a,b,k){k=k===undefined?1:k;return [a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k]}
function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
function mul(a,k){return [a[0]*k,a[1]*k,a[2]*k]}
function unit(a){return mul(a,1/(Math.sqrt(dot(a,a))+1e-12))}
function mix(a,b,t){return a.map?a.map(function(x,i){return x+(b[i]-x)*t}):a+(b-a)*t}
function smooth(a,b,x){x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)}

/* --------------------------------------------------- the room, as bench.py has it */
var DESK=.75, HOME=[-.16,1.255,.38], WIN=[-.93,-.43,.965,1.66], LAMP=[.5,.38,.22];
var BARS=[0,1,2,3,4,5].map(function(i){return WIN[0]+(WIN[1]-WIN[0])*(i+.5)/6});

/* where the sun is over lagos (6.52 n, 3.38 e), minutes past midnight there. good to a
   fraction of a degree, which is finer than a brush. in the painting the window looks west,
   so there is no sun in the room before about one, and it goes down behind the bars. */
var LAT=6.5244*Math.PI/180, LON=3.3792, FACING=271;
function sunOver(day,min){
  var b=2*Math.PI*(day-81)/365, off=9.87*Math.sin(2*b)-7.53*Math.cos(b)-1.5*Math.sin(b);
  var dec=23.44*Math.PI/180*Math.sin(2*Math.PI*(284+day)/365);
  var h=((min+4*(LON-15)+off)/4-180)*Math.PI/180;
  var el=Math.asin(Math.sin(LAT)*Math.sin(dec)+Math.cos(LAT)*Math.cos(dec)*Math.cos(h));
  var az=Math.atan2(Math.sin(h),Math.cos(h)*Math.sin(LAT)-Math.tan(dec)*Math.cos(LAT))+Math.PI;
  var t=FACING*Math.PI/180-az;
  return {el:el*180/Math.PI,dir:[Math.cos(el)*Math.sin(t),-Math.sin(el),Math.cos(el)*Math.cos(t)]};
}
/* the colours a given sun makes. night and mid-afternoon are the painter's own two sets;
   what lies between is mixed from how high the sun is. */
function lightAt(day,min){
  var s=sunOver(day,min), e=s.el;
  var d=smooth(-5,13,e), gold=Math.exp(-Math.pow((e-4)/(e>4?10:5),2)), blue=Math.exp(-Math.pow((e+6)/4,2));
  var warm=[1+.16*gold,1-.09*gold,1-.30*gold];
  var back=smooth(4,24,e)*smooth(.10,-.55,s.dir[2]);          /* morning: the sun is on the houses opposite, and comes back in */
  function w(c){return [c[0]*warm[0],c[1]*warm[1],c[2]*warm[2]]}
  return {el:e, day:d, sun:s.dir,
    sunC:mul(mix([2.9,1.15,.34],[2.5,1.95,1.15],smooth(2,27,e)),smooth(-.6,2.5,e)),
    up:add(w(mix([.050,.105,.290],[.52,.63,.80],d)),[.05,.045,.11],blue),
    dn:add(w(mix([.035,.055,.150],[.60,.52,.40],d)),[.03,.02,.05],blue),
    sky:add(add(add(mix([.0022,.0042,.011],[.264,.304,.33],d),[.62,.22,-.05],gold),[.02,.024,.07],blue),[.34,.25,.10],back),
    haze:mix([.035,.050,.115],[.03,.04,.07],d), exp:mix(1.45,1.6,d), chroma:mix(1.38,1.45,d),
    wall:mix([1,1,1],[.714,.974,1],d), glow:mix(1,.55,d),
    out:smooth(-7,5,e)*(1+.10*back), dusk:[.85*gold+.10*blue,.30*gold+.03*blue,.02*gold+.10*blue]};
}

/* ------------------------------------------------------------------------ shaders */
var QUAD="#version 300 es\nout vec2 uv;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0,1);}";
var HEAD="#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n";

/* 1. one pixel a stroke: the light that reaches it (rgb, and the shine in a), and which way
   across the canvas that light comes */
function LIGHT(nb,ns){return HEAD+`
uniform sampler2D tRoom;uniform int uRows,uFine;
uniform vec3 uLo,uHi,uEye,uR,uU;
uniform vec3 uLamp,uLampC,uScrP,uScrN,uScrC,uSkyP,uSkyC,uUp,uDn,uSun,uSunC,uWallC;
uniform ivec2 uWall;uniform vec4 uWin;uniform float uBar[6];
uniform vec3 uBC[${nb}],uBH[${nb}];uniform mat3 uBR[${nb}];uniform vec4 uBall[${ns}];uniform vec3 uBallLo,uBallHi;
uniform int uBody,uSteps;uniform vec4 uCapA[14],uCapB[14],uNear;uniform vec3 uStepA[10],uStepB[10],uStackA,uStackB,uLed,uLedC;
layout(location=0) out vec4 oLight;layout(location=1) out vec4 oRake;

vec3 solid(vec3 d){return d+vec3(lessThan(abs(d),vec3(1e-7)))*1e-7;}
/* how near a ray passes to a rod, squared */
float near(vec3 o,vec3 d,vec3 a,vec3 b){
  vec3 u=b-a,w=o-a;float A=dot(d,d),B=dot(d,u),C=dot(u,u)+1e-9,D=dot(d,w),E=dot(u,w);
  float s=clamp((B*E-C*D)/max(A*C-B*B,1e-12),0.,1.),t=clamp((B*s+E)/C,0.,1.);
  s=clamp((B*t-D)/A,0.,1.);vec3 g=w+d*s-u*t;return dot(g,g);
}
bool bare=false;
bool slab(vec3 o,vec3 d,vec3 lo,vec3 hi){
  vec3 q=1./solid(d),a=(lo-o)*q,b=(hi-o)*q,n=min(a,b),f=max(a,b);
  return max(max(n.x,n.y),max(n.z,1e-3))<min(min(f.x,f.y),min(f.z,1.));
}
/* does anything stand between o and o+d? */
bool open(vec3 o,vec3 d){
  for(int i=0;i<${nb};i++){
    vec3 p=(o-uBC[i])*uBR[i],q=1./solid(d*uBR[i]),a=(-uBH[i]-p)*q,b=(uBH[i]-p)*q,n=min(a,b),f=max(a,b);
    if(max(max(n.x,n.y),max(n.z,1e-3))<min(min(f.x,f.y),min(f.z,1.)))return false;
  }
  /* the gooseneck is a string of beads. only look at them if the ray goes near */
  vec3 q=1./solid(d),a=(uBallLo-o)*q,b=(uBallHi-o)*q,n=min(a,b),f=max(a,b);
  if(max(max(n.x,n.y),max(n.z,0.))<min(min(f.x,f.y),min(f.z,1.))){
    float dd=1./dot(d,d);
    for(int i=0;i<${ns};i++){
      vec3 c=uBall[i].xyz-o;float r=uBall[i].w*uBall[i].w;
      vec3 e=c-d*clamp(dot(c,d)*dd,0.,1.);
      if(dot(e,e)<r&&dot(c,c)>r*3.)return false;
    }
  }
  /* the guest is a bundle of rods, and may have built something. on the bare wall and desk its
     shadow is finer than a brush stroke, so that is left for the last pass */
  if(uBody>0&&!bare){
    vec3 c=uNear.xyz-o,e=c-d*clamp(dot(c,d)/dot(d,d),0.,1.);
    if(dot(e,e)<uNear.w*uNear.w)for(int i=0;i<uBody;i++)if(near(o,d,uCapA[i].xyz,uCapB[i].xyz)<uCapA[i].w*uCapA[i].w)return false;
  }
  if(uSteps>0&&slab(o,d,uStackA,uStackB))for(int i=0;i<uSteps;i++)if(slab(o,d,uStepA[i],uStepB[i]))return false;
  return true;
}
/* what the window lets through: the opening, less its frame and the bars */
float gate(vec2 q){
  if(q.x<uWin.x+.03||q.x>uWin.y-.03||q.y<uWin.z+.03||q.y>uWin.w)return 0.;
  if(abs(q.x-(uWin.x+uWin.y)*.5)<.022)return 0.;
  if(abs(mod(q.y-uWin.z,.22)-.11)<.006)return 0.;
  for(int i=0;i<6;i++)if(abs(q.x-uBar[i])<.007)return 0.;
  return 1.;
}
float lum(vec3 c){return dot(c,vec3(.30,.59,.11));}
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy);int id=at.y*256+at.x;
  vec3 a=floor(texelFetch(tRoom,at,0).rgb*255.+.5),b=floor(texelFetch(tRoom,at+ivec2(0,uRows),0).rgb*255.+.5);
  int low=int(b.x);
  vec3 P=uLo+(uHi-uLo)*(a*4.+vec3(low&3,(low>>2)&3,(low>>4)&3))/1023.;
  float gloss=float[4](0.,.3,.5,.9)[low>>6];
  vec2 f=(b.yz-128.)/127.;vec3 N=vec3(f,1.-abs(f.x)-abs(f.y));
  if(N.z<0.)N.xy=(1.-abs(N.yx))*vec2(N.x>=0.?1.:-1.,N.y>=0.?1.:-1.);
  N=normalize(N);bare=N.z>.93&&P.z<.03||N.y>.93&&abs(P.y-.75)<.006;
  vec3 O=P+N*.006,V=normalize(uEye-P);
  float up=.5+.5*N.y,shine=0.;
  vec3 tot=uUp*up+uDn*(1.-up);
  float sum=lum(tot);vec2 rake=vec2(0);
  float turn=fract(sin(float(id)*12.9898)*43758.5453)*6.2832;
  /* the lamp: a small round thing, so its shadows are soft */
  if(uLampC.r>.0005){
    vec3 l=uLamp-P;float d2=dot(l,l);vec3 w=l/sqrt(d2);
    float nd=(dot(N,w)+.25)/1.25;
    if(nd>0.){
      vec3 s=normalize(cross(w,abs(w.y)<.9?vec3(0,1,0):vec3(1,0,0))),t=cross(w,s);
      float v=0.;int n=uFine>0?14:6;
      for(int i=0;i<n;i++){
        float r=sqrt((float(i)+.5)/float(n))*.036,g=float(i)*2.39996+turn;
        if(open(O,uLamp+(s*cos(g)+t*sin(g))*r-O))v+=1.;
      }
      v/=float(n);
      vec3 c=uLampC*nd*v/(d2+.015);
      tot+=c;float k=lum(c);sum+=k;rake+=k*vec2(dot(w,uR),-dot(w,uU));
      shine+=pow(max(0.,dot(N,normalize(w+V))),60.)*gloss*v*uLampC.r/(d2+.015);
    }
  }
  /* the terminal, which has no shadow to speak of */
  {vec3 l=uScrP-P;float d2=dot(l,l);vec3 w=l/sqrt(d2);
   float nd=(dot(N,w)+.1)/1.1,e=dot(-w,uScrN);
   if(nd>0.&&e>0.){vec3 c=uScrC*nd*e/(d2+.015);tot+=c;float k=lum(c);sum+=k;rake+=k*vec2(dot(w,uR),-dot(w,uU));}}
  /* the sky, by way of the window */
  {vec3 l=uSkyP-P;float d2=dot(l,l);vec3 w=l/sqrt(d2);
   float nd=(dot(N,w)+.6)/1.6;
   if(nd>0.&&uSkyC.b/(d2+.015)>.004){
     float v=0.;
     for(int i=0;i<4;i++){float g=float(i)*2.4+turn;
       if(open(O,uSkyP+vec3(cos(g)*.16,sin(g)*.2,0.)*sqrt((float(i)+.5)*.25)-O))v+=.25;}
     vec3 c=uSkyC*nd*v/(d2+.015);tot+=c;float k=lum(c);sum+=k;rake+=k*vec2(dot(w,uR),-dot(w,uU));}}
  /* the sun, through the bars */
  float ns=dot(N,-uSun);
  if(ns>0.&&uSun.z>.02&&uSunC.r>.001){
    float v=0.;
    for(int i=0;i<6;i++){
      float g=float(i)*2.39996+turn;vec3 o=O+vec3(cos(g)*.016,0.,sin(g)*.010)*sqrt(float(i)/6.);
      float t=o.z/uSun.z;vec3 q=o-uSun*t;
      if(t>0.&&gate(q.xy)>0.&&open(o,-uSun*t))v+=1./6.;
    }
    if(v>0.){vec3 c=uSunC*ns*v;tot+=c;float k=lum(c);sum+=k;rake+=k*vec2(dot(-uSun,uR),dot(uSun,uU));
      shine+=pow(max(0.,dot(N,normalize(-uSun+V))),40.)*gloss*v*uSunC.r;}
  }
  /* and whatever light the guest has of its own */
  if(uLedC.r+uLedC.g+uLedC.b>1e-5){vec3 l=uLed-P;float d2=dot(l,l);vec3 w=l/sqrt(d2);float nd=(dot(N,w)+.35)/1.35;
   if(nd>0.&&d2<1.){vec3 c=uLedC*nd/(d2+.0016);tot+=c;float k=lum(c);sum+=k;rake+=k*vec2(dot(w,uR),-dot(w,uU));}}
  if(id>uWall.x&&id<=uWall.y)tot*=uWallC;
  oLight=vec4(tot,shine);
  /* and two numbers of its own, because no two strokes are mixed quite alike */
  oRake=vec4(rake/max(sum,1e-4),(vec2(fract(turn*37.7),fract(turn*91.3))-.5)*(id>uWall.x&&id<=uWall.y?.34:.42));
}`}

/* 2. half size: each pixel looks up the stroke that owns it. after this the card can blend
   one stroke's light softly into the next by itself */
var SHARE=HEAD+`
uniform sampler2D tStrokes,tLight,tRake,tPaint;uniform vec2 uHalf;uniform float uNow,uBlock,uUnder,uExp;
layout(location=0) out vec4 oLight;layout(location=1) out vec4 oRake;
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy);vec3 t=floor(texelFetch(tStrokes,at,0).rgb*255.+.5);
  int id=int(t.r)*256+int(t.g);ivec2 cell=ivec2(id&255,id>>8);
  vec4 l=texelFetch(tLight,cell,0),r=texelFetch(tRake,cell,0);
  /* no two strokes are mixed quite alike. bench.py does that to the finished colour, so here
     it is worked back through the tone curve to where the light goes in: a lean in hue, and as
     much of the light and dark as the curve would flatten */
  vec3 x=max(textureLod(tPaint,(vec2(at)+.5)/uHalf,1.).rgb*l.rgb*uExp,1e-3),e=exp(-x);
  float batch=float((uint(id)*2654435769u)>>16)/65535.-.5;
  vec3 lean=1.+.30*batch*(1.-x*e/(1.-e))+.145*(r.z*vec3(.9,-.2,-.8)+r.w*vec3(.35,-.75,.55));
  l.rgb*=-log(1.-min(lean*(1.-e),.995))/x;
  float n=float(id),done=n<=uNow?1.:0.,laid=done<1.&&t.b>0.&&uUnder+(t.b-1.)/254.*(uBlock-uUnder)<=uNow?1.:0.;
  oLight=l;oRake=vec4(r.xy,done,laid);
}`;

/* worked out once: the four plans side by side in one pixel, and the slope of the paint */
var PLANS=HEAD+`
uniform sampler2D tMasks;uniform ivec2 uSize;out vec4 o;
void main(){ivec2 at=ivec2(gl_FragCoord.xy);
  float lit=texelFetch(tMasks,at,0).r,glass=texelFetch(tMasks,at+ivec2(uSize.x,0),0).r;
  float cover=texelFetch(tMasks,at+ivec2(0,uSize.y),0).r,pencil=texelFetch(tMasks,at+uSize,0).r;
  o=vec4(min(1.,lit/max(cover,.2)),min(1.,glass/max(cover,.2)),cover,pencil);}`;
var SLOPE=HEAD+`
uniform sampler2D tRelief;uniform vec2 uStep,uSize;uniform float uGain;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/uSize;
  float x=texture(tRelief,uv+vec2(uStep.x,0)).r-texture(tRelief,uv-vec2(uStep.x,0)).r;
  float y=texture(tRelief,uv+vec2(0,uStep.y)).r-texture(tRelief,uv-vec2(0,uStep.y)).r;
  o=vec4(vec2(x,y)*uGain,texture(tRelief,uv).r,1);}`;

/* 3. one pixel a pixel: paint, light, thickness */
var PAINT=HEAD+`
uniform sampler2D tPaint,tBlock,tSlope,tGlow,tPlans,tDay,tNight,tLight,tRake;
uniform vec4 uGlass,uBulb,uCursor;
uniform float uExp,uChroma,uGlow,uOut,uBlink,uTallness,uReplay,uHang;
uniform vec3 uHaze,uDusk,uPencil;
uniform sampler2D tStrokes,tRoom;uniform int uBody,uRows;uniform vec4 uCapA[14],uCapB[14],uNear;
uniform vec3 uLo,uHi,uEye,uF,uR,uU,uLamp,uLampC,uUp,uDn,uSun,uSunC,uSkyP,uSkyC;uniform float uK;
in vec2 uv;out vec4 o;
/* how much of a light gets past the guest: a is lit from a+l, by something r across */
float past(vec3 a,vec3 l,float r){
  vec3 c=uNear.xyz-a,e=c-l*clamp(dot(c,l)/dot(l,l),0.,1.);float v=1.,A=dot(l,l);
  if(dot(e,e)>uNear.w*uNear.w*1.2)return 1.;
  for(int i=0;i<uBody;i++){
    vec3 p=uCapA[i].xyz,u=uCapB[i].xyz-p,w=a-p;float B=dot(l,u),C=dot(u,u)+1e-9,D=dot(l,w),E=dot(u,w);
    float s=clamp((B*E-C*D)/max(A*C-B*B,1e-12),0.,1.),t=clamp((B*s+E)/C,0.,1.);s=clamp((B*t-D)/A,0.,1.);
    float q=r*s+.0012;v*=smoothstep(uCapA[i].w-q,uCapA[i].w+q,length(w+l*s-u*t));
  }
  return v;
}
/* the guest isn't paint, so its shadow isn't either: it falls across the brushwork, and only
   its edge is roughened by the strokes it lands on */
vec3 shaded(vec3 light){
  ivec3 t=ivec3(texelFetch(tStrokes,ivec2(uv*vec2(textureSize(tStrokes,0))),0).rgb*255.+.5);ivec2 at=ivec2(t.g,t.r);
  vec3 a=floor(texelFetch(tRoom,at,0).rgb*255.+.5),b=floor(texelFetch(tRoom,at+ivec2(0,uRows),0).rgb*255.+.5);int low=int(b.x);
  vec3 P=uLo+(uHi-uLo)*(a*4.+vec3(low&3,(low>>2)&3,(low>>4)&3))/1023.;
  vec2 f=(b.yz-128.)/127.;vec3 N=vec3(f,1.-abs(f.x)-abs(f.y));if(N.z<0.)return light;N=normalize(N);
  bool wall=N.z>.93&&P.z<.03,desk=N.y>.93&&abs(P.y-.75)<.006;if(!wall&&!desk)return light;
  vec3 ray=uF*uK+uR*(uv.x-.5)-uU*(uv.y-.5)*uTallness,p=uEye+ray*(wall?(P.z-uEye.z)/ray.z:(P.y-uEye.y)/ray.y);
  p=mix(p,P,.09)+N*.001;
  vec3 floor_=min(light,uUp*(.5+.5*N.y)+uDn*(.5-.5*N.y)),l=uLamp-p;float d2=dot(l,l),nd=(dot(N,l)/sqrt(d2)+.25)/1.25;
  /* what would be left of the light without the lamp, or without the sun */
  const vec3 Y=vec3(.30,.59,.11);
  vec3 q=uSkyP-p;float k=dot(q,q),sky=dot(uSkyC,Y)*max(0.,(dot(N,q)/sqrt(k)+.5)/1.5)/(k+.015)+.004;
  float by=uLampC.r>.0005&&nd>0.?dot(uLampC,Y)*nd/(d2+.015):0.,ns=dot(N,-uSun),day=ns>0.?dot(uSunC,Y)*ns:0.;
  if(day>.001){                                             /* only where the sun does come in */
    float in_=smoothstep(.45,.85,(dot(light-floor_,Y)-sky-by)/day);
    if(in_>0.)light=mix(light,floor_+(light-floor_)*(sky+by)/(sky+by+day),(1.-past(p,-uSun*.6,.012))*in_);}
  if(by>0.)light=mix(floor_+(light-floor_)*sky/(sky+by),light,past(p,l,.011));
  return light;
}
vec3 tone(vec3 x){
  vec3 c=1.-exp(-max(x,0.)*uExp);c+=uHaze*(1.-c);
  float g=dot(c,vec3(.30,.59,.11));return clamp(g+(c-g)*uChroma,0.,1.);}
void main(){
  vec4 plan=texture(tPlans,uv),light=texture(tLight,uv),rake=texture(tRake,uv);
  vec3 slope=texelFetch(tSlope,ivec2(uv*vec2(textureSize(tSlope,0))),0).xyz;
  if(uBody>0)light.rgb=shaded(light.rgb);
  vec3 c=tone(texture(tPaint,uv).rgb*light.rgb+light.a*vec3(1.,.80,.55))*plan.r;
  if(plan.g>.004){
    vec2 g=clamp((uv-uGlass.xy)/uGlass.zw,.004,.996);
    vec3 day=texture(tDay,g).rgb,night=texture(tNight,g).rgb;
    vec3 far=mix(night,day*mix(vec3(1),vec3(1.05,.72,.62),clamp(uDusk.r,0.,1.)),uOut);
    far+=uDusk*smoothstep(.05,.8,g.y)*(.22+.5*far)*(1.-.4*uOut);
    c+=clamp(far,0.,1.)*plan.g;
  }
  vec2 gu=uv;                                                /* the cursor, off: borrow the bare screen beside it */
  if(uBlink<.5&&uv.x>uCursor.x&&uv.x<uCursor.z&&uv.y>uCursor.y&&uv.y<uCursor.w)gu.x+=(uCursor.z-uCursor.x)*1.1;
  c+=texture(tGlow,gu).rgb*uGlow;
  float there=1.;
  if(uReplay>.5){
    there=rake.z+rake.w;
    if(rake.z<.999)c=mix(tone(texture(tBlock,uv).rgb*light.rgb),c,rake.z/max(there,1e-3));
  }
  /* the thickness of the paint. some of its light is the room's, as if the picture hung by
     a window (more of it when the lamp is out). the rest comes from where this stroke's does */
  float s=dot(slope.xy,vec2(-.18,-.27)*uHang+rake.xy*1.15);
  c=c*(1.+.52*tanh(s*2.6))+clamp(s*2.2-.55,0.,1.)*(.04+.10*dot(c,vec3(.33)));
  /* the air round the bulb, warm */
  if(uBulb.w>0.){
    vec2 d=(uv-uBulb.xy)*vec2(1,uTallness);float r=length(d)/uBulb.z;
    float a=.52*exp(-r*r/38.)*(.86+.5*(slope.z-.5))*uBulb.w;
    c=mix(c,mix(vec3(1.,.835,.54),vec3(1.,.70,.28),smoothstep(1.5,6.,r)),clamp(a,0.,1.));
  }
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)*.018;
  float on=smoothstep(.22,.72,plan.b+.35*(slope.z-.5))*there,line=plan.a*.85*(1.-on);
  o=vec4(clamp(c,0.,1.)*on+uPencil*line,on+line);
}`;

/* 4. loose strokes, laid on top: one instance each. where it is, how it lies, how wide, what
   colour (already lit), and which way the light rakes it. all in pixels of the picture */
var DABV=`#version 300 es
layout(location=0) in vec4 aAt;layout(location=1) in vec4 aCol;layout(location=2) in vec4 aHow;
uniform vec2 uSize;out vec2 q;flat out vec4 col,how;flat out vec2 half_;
void main(){vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;float L=max(length(aAt.zw),1e-3);
  vec2 a=aAt.zw/L,b=vec2(-a.y,a.x),h=vec2(L,aHow.x);q=k*(h+1.2);half_=h;col=aCol;how=vec4(aHow.x,aHow.y,dot(aHow.zw,a),dot(aHow.zw,b));
  vec2 p=(aAt.xy+a*q.x+b*q.y)/uSize*2.-1.;gl_Position=vec4(p.x,-p.y,0,1);}`;
var DABF=HEAD+`
in vec2 q;flat in vec4 col,how;flat in vec2 half_;out vec4 o;
float r1(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
float no(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(r1(i),r1(i+vec2(1,0)),f.x),mix(r1(i+vec2(0,1)),r1(i+vec2(1,1)),f.x),f.y);}
float hair(vec2 p){return .62*no(vec2(p.x*.05+how.y*9.,p.y*.85+how.y*31.))+.38*no(vec2(p.x*.16+how.y*5.,p.y*1.9+how.y*17.));}
void main(){
  float v=q.y/half_.y,n=no(vec2(v*2.6+how.y*7.,how.y*13.)),rag=min(half_.x*.5,half_.y*(.25+1.1*n))*(how.y>1.5?.22:1.);      /* a seed over 2 is for something with corners */
  float in_=min(half_.x-rag*(.35+.65*abs(v))-abs(q.x)+half_.y*.18,half_.y*(1.-.10*no(vec2(q.x*.12+how.y*3.,how.y)))-abs(q.y));
  float a=clamp(in_+.5,0.,1.)*col.a;if(a<.004)discard;
  float s=(hair(q+vec2(0,.55))-hair(q-vec2(0,.55)))*how.w*1.5+(hair(q+vec2(.8,0))-hair(q-vec2(.8,0)))*how.z;
  s+=smoothstep(.55,1.,abs(v))*sign(v)*-.32*how.w;
  vec3 c=col.rgb*(1.+.52*tanh(s*2.6))+clamp(s*2.2-.55,0.,1.)*(.04+.10*dot(col.rgb,vec3(.33)));
  o=vec4(clamp(c,0.,1.)*a,a);}`;

/* ------------------------------------------------------------------------ the room */
window.DSRoom=function(cv,over,opt){
var gl=null;
try{gl=cv.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,
  failIfMajorPerformanceCaveat:!opt.any})}catch(e){}
if(!gl||!(gl.getExtension("EXT_color_buffer_float")||gl.getExtension("EXT_color_buffer_half_float")))return null;
if(gl.getParameter(gl.MAX_TEXTURE_SIZE)<2048)return null;

var art=opt.art||"art/", still=!!opt.still, dead=false, api={};
var ctx=over.getContext("2d"), sheet=null;                  /* the bulb and the moths, ready painted */
var M=null, view="", loading=0;                             /* the picture that is hanging */
var P={}, T={}, F={};                                       /* programs, textures, things to draw into */
var sky=null;
/* the lamp: where it is, how fast it is going, where it is wanted, and how bright */
var lamp={p:HOME.slice(),v:[0,0,0],to:HOME.slice(),held:false,on:0,want:1,warm:0};
var sun=1, sunWant=1;                                       /* a cloud, for the end of the replay */
var ALL=1e9, now=ALL, clock=null, lampAfter=1, unlit=false;              /* how many strokes are down, and the replay */
var blink=1, dirty=0, fresh=true, half=0, raf=0, last=0, seen=true;
var quality=1, able=pacer(24), stirred=0, sharpen=0;        /* how large to draw, now and while things move */

function fail(why){if(dead)return;dead=true;cancelAnimationFrame(raf);clearInterval(blinker);if(opt.onfail)opt.onfail(why)}
cv.addEventListener("webglcontextlost",function(e){e.preventDefault();fail("lost")});

/* ------------------------------------------------------------- the card's own things */
/* start them compiling now, while the pictures load, and only ask how it went later */
function program(fs,vs){
  var p=gl.createProgram();p.parts=[[gl.VERTEX_SHADER,vs||QUAD],[gl.FRAGMENT_SHADER,fs]].map(function(k){
    var s=gl.createShader(k[0]);gl.shaderSource(s,k[1]);gl.compileShader(s);gl.attachShader(p,s);return s});
  gl.linkProgram(p);return {p:p,u:null};
}
function use(name,set){
  var g=P[name],p=g.p;
  if(!g.u){
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))
      throw new Error(name+": "+(p.parts.map(function(s){return gl.getShaderInfoLog(s)}).join("")||gl.getProgramInfoLog(p)));
    g.u={};
    for(var i=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i--;){var a=gl.getActiveUniform(p,i);g.u[a.name.replace("[0]","")]={at:gl.getUniformLocation(p,a.name),type:a.type}}
  }
  gl.useProgram(p);
  for(var k in set){
    var u=g.u[k],v=set[k];if(!u)continue;
    switch(u.type){
      case gl.FLOAT:v.length?gl.uniform1fv(u.at,v):gl.uniform1f(u.at,v);break;
      case gl.FLOAT_VEC2:gl.uniform2fv(u.at,v);break;
      case gl.FLOAT_VEC3:gl.uniform3fv(u.at,v);break;
      case gl.FLOAT_VEC4:gl.uniform4fv(u.at,v);break;
      case gl.FLOAT_MAT3:gl.uniformMatrix3fv(u.at,false,v);break;
      case gl.INT_VEC2:gl.uniform2iv(u.at,v);break;
      default:gl.uniform1i(u.at,v);
    }
  }
}
/* draw with a program: what it reads, and where it goes */
function draw(name,to,w,h,reads,set){
  var i=0;set=set||{};
  for(var k in reads){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,reads[k]);set[k]=i++}
  use(name,set);gl.bindFramebuffer(gl.FRAMEBUFFER,to);gl.viewport(0,0,w,h);gl.drawArrays(gl.TRIANGLES,0,3);
}
function texture(filter,wrap){
  var t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
  return t;
}
function picture(im,kind){                                  /* kind: "data" is read exactly, "grey" has one channel */
  var t=texture(kind==="data"?gl.NEAREST:gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
  gl.texImage2D(gl.TEXTURE_2D,0,kind==="grey"?gl.R8:gl.RGBA8,kind==="grey"?gl.RED:gl.RGBA,gl.UNSIGNED_BYTE,im);
  if(kind!=="data"){gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)}
  return t;
}
function target(name,w,h,n,format,filter){
  drop(name);
  var f={f:gl.createFramebuffer(),t:[],w:w,h:h};
  for(var i=0;i<n;i++){
    f.t[i]=texture(filter);gl.texStorage2D(gl.TEXTURE_2D,1,format,w,h);
    gl.bindFramebuffer(gl.FRAMEBUFFER,f.f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0+i,gl.TEXTURE_2D,f.t[i],0);
  }
  if(n>1)gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error("can't draw into "+name);
  return F[name]=f;
}
function drop(name){var f=F[name];if(f){f.t.forEach(function(t){gl.deleteTexture(t)});gl.deleteFramebuffer(f.f);delete F[name]}}
function image(src){return new Promise(function(ok,no){var im=new Image();im.decoding="async";
  im.onload=function(){(im.decode?im.decode():Promise.resolve()).then(function(){ok(im)},function(){ok(im)})};
  im.onerror=function(){no(new Error(src))};im.src=src})}

/* two of the pictures are lists of numbers. add up a row of each, to be sure this browser reads
   them the way they were written */
function exact(t,w,row,sum){
  var f=gl.createFramebuffer(),px=new Uint8Array(w*4),h=2166136261;
  gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
  gl.readPixels(0,row,w,1,gl.RGBA,gl.UNSIGNED_BYTE,px);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(f);
  for(var i=0;i<px.length;i++)if(i%4<3)h=Math.imul(h^px[i],16777619)>>>0;
  return h===sum;
}

/* ------------------------------------------------------------- hanging a picture */
var PARTS=["paint","block","relief","glow","masks","strokes","room","out-day","out-night"];
var KIND={strokes:"data",room:"data",masks:"grey",relief:"grey"};
(function(){var m=opt.meta.wide;P.light=program(LIGHT(m.boxes.length,m.balls.length));P.share=program(SHARE);P.plans=program(PLANS);P.slope=program(SLOPE);P.paint=program(PAINT);P.dab=program(DABF,DABV)})();
/* the guest: g.rods [[ax,ay,az,r,bx,by,bz],..], g.steps [[lo],[hi]] pairs, g.led and g.ledC, g.dim (how far
   the house lights are down, 0..1), g.dabs and g.ndabs (loose strokes, 12 numbers each) */
var guest=null, looseBuf=null, looseVao=null, cursorIs=null;
function loose(){
  if(!guest||!guest.ndabs||!P.dab)return;
  try{use("dab",{uSize:[M.w,M.h]})}catch(e){console.warn(e.message);P.dab=null;return}      /* a card that can't: the picture goes on without */
  if(!looseVao){
    looseVao=gl.createVertexArray();looseBuf=gl.createBuffer();gl.bindVertexArray(looseVao);gl.bindBuffer(gl.ARRAY_BUFFER,looseBuf);
    for(var i=0;i<3;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,i*16);gl.vertexAttribDivisor(i,1)}
    gl.bindVertexArray(null);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,cv.width,cv.height);
  gl.bindVertexArray(looseVao);gl.bindBuffer(gl.ARRAY_BUFFER,looseBuf);
  gl.bufferData(gl.ARRAY_BUFFER,guest.dabs.subarray(0,guest.ndabs*12),gl.DYNAMIC_DRAW);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,guest.ndabs);
  gl.disable(gl.BLEND);gl.bindVertexArray(null);
}
var NONE4=new Float32Array(56),NONE3=new Float32Array(30);
function company(set){                                      /* what the light needs to know about the guest */
  var g=guest,rods=g&&g.rods||[],st=g&&g.steps||[],i,j;
  set.uBody=rods.length;set.uSteps=st.length;set.uLedC=g&&g.ledC||[0,0,0];set.uLed=g&&g.led||[0,0,0];
  if(rods.length){
    var A=NONE4.slice(),B=NONE4.slice(),c=[0,0,0],r=0;
    for(i=0;i<rods.length;i++)for(j=0;j<3;j++)c[j]+=(rods[i][j]+rods[i][j+4])/2/rods.length;
    for(i=0;i<rods.length;i++){var a=rods[i],b=[a[4],a[5],a[6]];
      A.set(a.slice(0,4),i*4);B.set(b,i*4);
      [a,b].forEach(function(p){var d=sub(p,c);r=Math.max(r,Math.sqrt(dot(d,d))+a[3])})}
    set.uCapA=A;set.uCapB=B;set.uNear=[c[0],c[1],c[2],r];
  }
  if(st.length){
    var lo=NONE3.slice(),hi=NONE3.slice(),L=[9,9,9],H=[-9,-9,-9];
    for(i=0;i<st.length;i++)for(j=0;j<3;j++){lo[i*3+j]=st[i][0][j];hi[i*3+j]=st[i][1][j];L[j]=Math.min(L[j],st[i][0][j]);H[j]=Math.max(H[j],st[i][1][j])}
    set.uStepA=lo;set.uStepB=hi;set.uStackA=L;set.uStackB=H;
  }
  return set;
}
function house(){return 1-(guest&&guest.dim||0)}

function hang(name){
  /* v changes with every repaint, so an old picture never meets a new list of strokes */
  var me=++loading,m=opt.meta[name],b=art+"live-"+name+"-",v=".webp"+(m.v?"?v="+m.v:"");
  view=name;M=null;size(m);
  /* the pencil first, so there is something on the easel straight away */
  if(now<ALL)image(b+"masks"+v).then(function(im){if(me===loading&&!M)sketch(im)}).catch(function(){});
  return Promise.all(PARTS.map(function(p){return image(b+p+v)}).concat(sheet||image(art+"live-lamp.webp"))).then(function(im){
    if(me!==loading||dead)return;
    try{
      gl.disable(gl.BLEND);
      for(var k in T)gl.deleteTexture(T[k]);T={};
      PARTS.forEach(function(p,i){T[p]=picture(im[i],KIND[p])});
      sheet=im[PARTS.length];
      if(m.sum&&!(exact(T.strokes,im[5].naturalWidth,m.sum[0][0],m.sum[0][1])&&exact(T.room,im[6].naturalWidth,m.sum[1][0],m.sum[1][1])))
        throw new Error("the list of strokes arrived changed");
      var w=m.w/2,h=m.h/2;
      target("light",256,im[6].naturalHeight/2,2,gl.RGBA16F,gl.NEAREST);
      target("share",w,h,2,gl.RGBA16F,gl.LINEAR);
      target("plans",w,h,1,gl.RGBA8,gl.LINEAR);
      M=m;fixed();
      draw("plans",F.plans.f,w,h,{tMasks:T.masks},{uSize:[w,h]});
      drop("slope");size();
    }catch(e){fail(e.message);return}
    fresh=true;touch();
  }).catch(function(e){if(me===loading)fail(e.message)});
}
function size(m){
  m=m||M;if(!m||dead)return;
  var css=cv.clientWidth||m.w,dpr=window.devicePixelRatio||1;
  /* drawn a little larger than it is shown: brushwork goes to noise if it is drawn small */
  var w=Math.round(Math.min(m.w,css*Math.max(dpr,1.5))*quality),h=Math.round(w*m.h/m.w);
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
  var k=Math.min(2,dpr),ow=Math.round(css*k),oh=Math.round(ow*m.h/m.w);
  if(over.width!==ow||over.height!==oh){over.width=ow;over.height=oh}
  if(M&&(!F.slope||F.slope.w!==w)){                         /* how the paint slopes, at the size it will be seen */
    var step=Math.max(1,M.w/w);
    gl.disable(gl.BLEND);target("slope",w,h,1,gl.RGBA16F,gl.NEAREST);
    draw("slope",F.slope.f,w,h,{tRelief:T.relief},{uStep:[step/M.w,step/M.h],uSize:[w,h],uGain:.72/step});
  }
  dirty=Math.max(dirty,1);
}
/* the underdrawing on its own, while the paint is on its way */
function sketch(im){
  var w=over.width,h=over.height,c=document.createElement("canvas");c.width=w;c.height=h;
  var x=c.getContext("2d");x.drawImage(im,im.naturalWidth/2,im.naturalHeight/2,im.naturalWidth/2,im.naturalHeight/2,0,0,w,h);
  try{var d=x.getImageData(0,0,w,h),a=d.data,p=pencilInk();
    for(var i=0;i<a.length;i+=4){a[i+3]=a[i]*.85;a[i]=p[0]*255;a[i+1]=p[1]*255;a[i+2]=p[2]*255}
    ctx.clearRect(0,0,w,h);ctx.putImageData(d,0,0)}catch(e){}
}
function pencilInk(){return sky&&sky.day>.5?[.357,.373,.431]:[.498,.545,.722]}
/* what doesn't change while a picture hangs */
function fixed(){
  var m=M,flat=function(k,a,b){return [].concat.apply([],m[k].map(function(x){return x.slice(a,b)}))};
  var s=m.boxes[1],n=s.slice(12,15);                        /* the laptop's lid, and the way it faces */
  var lo=[0,1,2].map(function(i){return Math.min.apply(null,m.balls.map(function(b){return b[i]-b[3]}))});
  var hi=[0,1,2].map(function(i){return Math.max.apply(null,m.balls.map(function(b){return b[i]+b[3]}))});
  use("light",{uRows:F.light.h,uLo:m.box[0],uHi:m.box[1],uEye:m.cam.pos,uR:m.cam.r,uU:m.cam.u,
    uBC:flat("boxes",0,3),uBH:flat("boxes",3,6),uBR:flat("boxes",6,15),uBall:flat("balls",0,4),uBallLo:lo,uBallHi:hi,
    uWin:WIN,uBar:BARS,uSkyP:[-.68,1.28,.12],uScrN:n,uScrP:add(s.slice(0,3),n,.0235),uWall:[m.n[0],m.n[1]]});
  use("share",{uHalf:[m.w/2,m.h/2],uUnder:m.n[0],uBlock:m.n[2]});
  use("paint",{uGlass:m.win,uCursor:m.cursor||[0,0,0,0],uTallness:m.h/m.w,
    uRows:F.light.h,uLo:m.box[0],uHi:m.box[1],uEye:m.cam.pos,uF:m.cam.f,uR:m.cam.r,uU:m.cam.u,uK:m.cam.k,uSkyP:[-.68,1.28,.12]});
}

/* --------------------------------------------------------- between room and canvas */
function onCanvas(P){                       /* a spot in the room -> 0..1 across, 0..1 down, and how big a metre is there */
  var c=M.cam,d=sub(P,c.pos),z=Math.max(.05,dot(d,c.f));
  return [.5+c.k*dot(d,c.r)/z,.5-c.k*dot(d,c.u)/z*M.w/M.h,c.k/z];
}
function hit(o,d){                          /* the nearest thing along a line of sight */
  var t=1e9;
  if(d[2]<0)t=Math.min(t,-o[2]/d[2]);
  if(d[1]<0)t=Math.min(t,(DESK-o[1])/d[1]);
  M.boxes.forEach(function(b){
    var n=-1e9,f=1e9;
    for(var i=0;i<3;i++){var ax=b.slice(6+i*3,9+i*3),p=dot(sub(o,b),ax),q=dot(d,ax)||1e-9,a=(-b[3+i]-p)/q,e=(b[3+i]-p)/q;
      n=Math.max(n,Math.min(a,e));f=Math.min(f,Math.max(a,e))}
    if(n<f&&n>0&&n<t)t=n});
  return t;
}
function sight(u,v){var c=M.cam;return unit(add(add(mul(c.f,c.k),c.r,u-.5),c.u,-(v-.5)*M.h/M.w))}
/* hold the lamp over a point of the picture: a hand's breadth in front of whatever is
   there, and a little above it, so the bulb doesn't hide what it lights */
function reach(u,v,lift){
  var d=sight(u,v),t=hit(M.cam.pos,d),p=add(M.cam.pos,d,Math.max(.6,t-.27));
  p=add(p,M.cam.u,lift===undefined?.095:lift);
  p[1]=Math.max(p[1],DESK+.085);p[0]=Math.max(-1.05,Math.min(1.05,p[0]));
  return p;
}

/* ------------------------------------------------------------------------ drawing */
/* the light is laid over the last frame's light, so it settles softly. while things move,
   half the strokes are looked at each frame, and fewer rays are sent. but when the lamp has just
   jumped from dark to bright it is all of them, or half the picture would be left behind */
var litAt=0;
function drawLight(ease,fine){
  var s=sky,f=F.light,mid=f.h>>1;
  if(ease<1){gl.enable(gl.BLEND);gl.blendColor(0,0,0,ease);gl.blendFunc(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA)}
  var all=fine||Math.abs(lamp.on-litAt)>.08;litAt=lamp.on;
  if(!all){half=1-half;gl.enable(gl.SCISSOR_TEST);gl.scissor(0,half?mid:0,256,half?f.h-mid:mid)}
  var k=house();
  draw("light",f.f,256,f.h,{tRoom:T.room},company({uFine:fine?1:0,uLamp:lamp.p,uLampC:mul(LAMP,lamp.on),
    uScrC:screenLight(),uSkyC:mul(s.sky,k),uUp:mul(s.up,k),uDn:mul(s.dn,k),uSun:s.sun,uSunC:mul(s.sunC,sun*k),uWallC:s.wall}));
  gl.disable(gl.BLEND);gl.disable(gl.SCISSOR_TEST);
}
function screenLight(){return mul([.055,.072,.1],1+1.6*(1-Math.min(1,lamp.on))*(1-sky.day))}
function exposure(){return sky.exp*(1+.38*(1-Math.min(1,lamp.on))*(1-sky.day))}       /* with the lamp out, your eyes adjust */
function drawShare(){
  draw("share",F.share.f,F.share.w,F.share.h,{tStrokes:T.strokes,tLight:F.light.t[0],tRake:F.light.t[1],tPaint:T.paint},
    {uNow:Math.min(now,M.strokes),uExp:exposure()});
}
function drawPaint(){
  var s=sky,b=onCanvas(lamp.p),dark=(1-Math.min(1,lamp.on))*(1-s.day);
  var k=house();
  draw("paint",null,cv.width,cv.height,{tPaint:T.paint,tBlock:T.block,tSlope:F.slope.t[0],tGlow:T.glow,tPlans:F.plans.t[0],
    tDay:T["out-day"],tNight:T["out-night"],tLight:F.share.t[0],tRake:F.share.t[1],tStrokes:T.strokes,tRoom:T.room},
    company({uLamp:lamp.p,uLampC:mul(LAMP,lamp.on),uUp:mul(s.up,k),uDn:mul(s.dn,k),uSun:s.sun,uSunC:mul(s.sunC,sun*k),uSkyC:mul(s.sky,k),uExp:exposure(),uChroma:s.chroma-.30*dark,uGlow:s.glow,uOut:s.out*(1-.75*(1-house())),uBlink:cursorIs===null?blink:cursorIs,uReplay:now<M.strokes?1:0,
     uHaze:s.haze,uDusk:s.dusk,uHang:2-Math.min(1,lamp.on)*(1-.5*s.day),uPencil:pencilInk(),uBulb:[b[0],b[1],b[2]*.03,now<M.strokes?0:lamp.on]}));
  loose();
}

/* the lamp on its cord, and whoever has come to see it */
var REST=[[.115,.045,.02],[-.135,-.055,.03],[.055,-.15,.05]];
var moths=[0,1,2].map(function(k){return {k:k,p:add(HOME,REST[k]),v:[0,0,0],
  a:k*2.1,r:[.13,.15,.16][k],w:[1.1,-1.5,.9][k],span:[.052,.040,.058][k],beat:k*1.7,head:[.6,2.5,-1.2][k],here:0}});
function drawOver(){
  var w=over.width,h=over.height;ctx.clearRect(0,0,w,h);
  if(now<M.strokes)return;
  var b=onCanvas(lamp.p),x=b[0]*w,y=b[1]*h,r=b[2]*.03*w,k=r/62;
  var a=onCanvas([HOME[0],2.2,HOME[2]]),ax=a[0]*w,ay=Math.min(-r,a[1]*h);        /* the hook in the ceiling */
  var lean=Math.atan2(x-ax,y-ay)*-.62-Math.max(-.35,Math.min(.35,lamp.v[0]*.22));
  var hx=x+Math.sin(lean)*r*2.95,hy=y-Math.cos(lean)*r*2.95,lag=lamp.v[0]*w*.035;
  if(lamp.on>.02)glass(w,h);
  ctx.strokeStyle=sky.day>.5?"#24252b":"#05060d";ctx.lineCap="round";
  [[1,1],[.55,.8]].forEach(function(s,i){
    ctx.globalAlpha=s[1];ctx.lineWidth=Math.max(1.2,w*.00185*s[0]);
    ctx.beginPath();ctx.moveTo(ax+i*.7,ay);
    ctx.quadraticCurveTo((ax+hx)/2-lag+(hx-ax)*.16,(ay+hy)/2+Math.abs(hx-ax)*.18,hx+i*.7,hy);ctx.stroke()});
  ctx.save();ctx.translate(x,y);ctx.rotate(lean);
  [[240,1],[0,Math.min(1,lamp.on*1.15)]].forEach(function(s){if(s[1]<.01)return;
    ctx.globalAlpha=s[1];ctx.drawImage(sheet,s[0],0,240,300,-120*k,-190*k,240*k,300*k)});
  ctx.restore();
  moths.forEach(function(m){
    if(m.here<=.01)return;
    var q=onCanvas(m.p),s=q[2]*m.span*w/90,pose=still?0:[0,1,2,1][Math.floor(m.beat)%4];
    ctx.save();ctx.globalAlpha=m.here;ctx.translate(q[0]*w,q[1]*h);ctx.rotate(m.head+Math.PI/2);
    ctx.drawImage(sheet,480+m.k*112,pose*112,112,112,-56*s,-56*s,112*s,112*s);ctx.restore()});
}
/* the lamp, seen in the laptop's screen: where its mirror image crosses the glass */
function glass(w,h){
  var b=M.boxes[1],n=b.slice(12,15),c=add(b.slice(0,3),n,b[5]*1.02),eye=M.cam.pos,side=dot(sub(lamp.p,c),n);
  if(side<=0)return;
  var m=add(lamp.p,n,-2*side),d=sub(m,eye),t=dot(sub(c,eye),n)/dot(d,n),p=add(eye,d,t),q=sub(p,c);
  var u=dot(q,b.slice(6,9))/b[3],v=dot(q,b.slice(9,12))/b[4];
  if(Math.abs(u)>1.5||Math.abs(v)>1.5)return;
  function at(i,j){var o=onCanvas(add(add(c,b.slice(6,9),i*b[3]),b.slice(9,12),j*b[4]));return [o[0]*w,o[1]*h]}
  ctx.save();ctx.beginPath();
  [[-.94,.91],[.94,.91],[.94,-.86],[-.94,-.86]].forEach(function(e,i){var o=at(e[0],e[1]);ctx[i?"lineTo":"moveTo"](o[0],o[1])});
  ctx.clip();
  var o=onCanvas(p),r=o[2]*.075*w,g=ctx.createRadialGradient(0,0,0,0,0,r);
  g.addColorStop(0,"rgba(255,214,140,.62)");g.addColorStop(.16,"rgba(255,190,96,.30)");g.addColorStop(1,"rgba(255,170,70,0)");
  ctx.globalAlpha=Math.min(1,lamp.on)*(1-.45*sky.day);ctx.translate(o[0]*w,o[1]*h);ctx.rotate(-.5);ctx.scale(1.7,.72);
  ctx.fillStyle=g;ctx.fillRect(-r,-r,2*r,2*r);ctx.restore();
}
/* a moth keeps the lamp off one shoulder and turns, so it goes round. it is not good at it */
function fly(dt,t){
  var out=0,come=sky.el<1&&lamp.on>.5&&now>=M.strokes;
  moths.forEach(function(m){
    if(still){m.here=come?1:0;m.p=add(lamp.p,REST[m.k]);return}
    m.here+=((come?1:0)-m.here)*Math.min(1,dt*(come?1.6:2.4));
    if(m.here<.01&&!come){m.here=0;m.p=[-.7,1.35,.12];m.v=[0,0,0];return}      /* back out of the window */
    out++;
    m.a+=dt*m.w*(1+.6*Math.sin(t*.9+m.k*2));
    var r=m.r*(1+.35*Math.sin(t*1.3+m.k*4));
    var want=add(lamp.p,[Math.cos(m.a)*r,Math.sin(m.a*1.3+m.k)*r*.75,.04+.05*Math.sin(m.a*.7+m.k)]);
    var pull=sub(want,m.p),f=9+3*m.k;
    for(var i=0;i<3;i++){m.v[i]+=(pull[i]*f-m.v[i]*3.2+(Math.sin(t*(7+i*3)+m.k*9+i)*.35))*dt;m.p[i]+=m.v[i]*dt}
    m.p[1]=Math.max(m.p[1],DESK+.03);m.p[2]=Math.max(m.p[2],.03);
    var c=M.cam,vx=dot(m.v,c.r),vy=-dot(m.v,c.u),sp=Math.hypot(vx,vy);
    if(sp>.03){var to=Math.atan2(vy,vx),d=Math.atan2(Math.sin(to-m.head),Math.cos(to-m.head));m.head+=d*Math.min(1,dt*6)}
    m.beat+=dt*(9+sp*26)});
  return out;
}

/* ---------------------------------------------------------------------- each frame */
function ease(x){return x<.5?2*x*x:1-Math.pow(-2*x+2,2)/2}
function move(dt){                                          /* returns whether anything is still moving */
  var busy=false,i,go=0;
  if(still){lamp.p=lamp.to.slice();lamp.v=[0,0,0];lamp.on=lamp.want;sun=sunWant;return false}
  /* it hangs on a cord: led, it follows; let go, it swings home */
  var K=lamp.held?70:26,C=lamp.held?15:3.4;
  for(i=0;i<3;i++){lamp.v[i]+=((lamp.to[i]-lamp.p[i])*K-lamp.v[i]*C)*dt;lamp.p[i]+=lamp.v[i]*dt;
    go+=Math.abs(lamp.v[i])+Math.abs(lamp.to[i]-lamp.p[i])}
  if(go>.004)busy=true;else{lamp.p=lamp.to.slice();lamp.v=[0,0,0]}
  if(Math.abs(lamp.on-lamp.want)>.004){
    lamp.warm=lamp.want?lamp.warm+dt:0;
    var to=lamp.want&&lamp.warm>.09&&lamp.warm<.17?.12:lamp.want;               /* a filament catches, drops, and holds */
    lamp.on+=(to-lamp.on)*Math.min(1,dt*(lamp.want?(lamp.warm<.17?26:7):13));busy=true;
  }else{lamp.on=lamp.want;lamp.warm=0}
  if(Math.abs(sun-sunWant)>.004){sun+=(sunWant-sun)*Math.min(1,dt*2.6);busy=true}else sun=sunWant;
  return busy;
}
/* how large a machine can draw and still keep up, learned from how the last frames went. a slow one
   gets a smaller picture, not a slower lamp. if a smaller one is no quicker (a phone saving its
   battery draws thirty frames a second whatever you do) it gets it back */
function pacer(slow){
  var o={q:1},pace=[],took=0,before=0,after=0,tries=0;
  o.tell=function(ms,t){                                    /* one frame took so long. 24 of them are enough to go on, or two seconds of them */
    if(t<after)return;
    took+=ms;if(pace.push(ms)<(took<2000?24:8))return;
    var mid=pace.sort(function(a,b){return a-b})[pace.length>>1];pace=[];took=0;
    if(before&&mid>before*.88){o.q/=.7;before=0;tries++;after=t+8000}
    else if(mid>slow&&o.q>.5&&tries<2){before=mid;o.q*=.7}
    else before=0;
  };
  return o;
}
function frame(t){
  raf=0;if(dead||!M)return;
  var spent=last?t-last:16,dt=Math.min(.05,spent/1000),lit=dirty>0;last=t;
  if(clock){                                                /* the replay */
    var g=(t-clock.t0)/clock.ms,n=M.n;
    if(g>=1){now=ALL;clock=null;unlit=true;if(!opt.ondone||opt.ondone(lightUp)!==false)lightUp()}
    /* slow at the first touch, quick through the walls, slow again for the small things */
    else{g=Math.max(0,g);now=g<.42?n[0]+(n[2]-n[0])*ease(g/.42):n[2]+(M.strokes-n[2])*ease((g-.42)/.58);if(opt.onstroke)opt.onstroke(now)}
    lit=true;
  }
  var busy=move(dt);
  if(busy||clock||dirty>0&&guest&&!guest.calm){              /* drawn as large as it can be while things move, and in full once they don't */
    stirred=t;if(!still){able.tell(spent,t);if(quality!==able.q){quality=able.q;size()}}
  }else if(quality!==1&&t-stirred>2400){quality=1;size()}
  if(busy)dirty=12;                                         /* a few frames more, for the light to settle */
  if(busy||dirty>0){
    var end=dirty<=1||still;
    drawLight(fresh||still?1:end?.6:Math.min(1,dt*30),fresh||end);fresh=false;lit=true;
    if(!busy)dirty--;
  }
  if(lit){drawShare();drawPaint()}else if(blinked){drawPaint();blinked=false}
  var out=fly(dt,t/1000);
  drawOver();
  if(opt.onlamp){var at=onCanvas(lamp.p);opt.onlamp(at[0],at[1],at[2]*.03,now<M.strokes?0:lamp.on)}
  if(seen&&!document.hidden&&(dirty>0||busy||clock||out&&!still)){if(!raf)raf=requestAnimationFrame(frame)}      /* once: something above may have asked already */
  else{last=0;if(quality!==1&&!sharpen)sharpen=setTimeout(function(){sharpen=0;kick()},2500)}
}
/* the last stroke is down. the light comes on now, or, if ondone says false, when it calls this */
function lightUp(){if(!unlit)return;unlit=false;lamp.want=lampAfter;sunWant=1;lamp.v=[.55,0,0];touch()}
function kick(){if(!raf&&!dead&&M)raf=requestAnimationFrame(frame)}
function touch(){dirty=Math.max(dirty,still?1:12);kick()}
/* the terminal's cursor, while the picture is on screen */
var blinked=false,blinker=setInterval(function(){if(still||!M||!seen||document.hidden||now<ALL)return;blink=1-blink;blinked=true;kick()},640);
new IntersectionObserver(function(e){seen=e[e.length-1].isIntersecting;if(seen){dirty=Math.max(dirty,1);kick()}},{rootMargin:"80px"}).observe(cv);
document.addEventListener("visibilitychange",function(){if(!document.hidden){last=0;dirty=Math.max(dirty,1);kick()}});

/* ------------------------------------------------------------- what the page can ask */
/* hang a picture. play: watch it get painted first, in whatever light there is without the lamp */
api.show=function(name,play){
  play=play&&!still;now=play?0:ALL;clock=null;
  return hang(name).then(function(){if(!dead&&M&&play&&now<ALL)api.play()});
};
api.play=function(ms){
  if(still)return;
  now=0;if(!M)return;
  if(!clock&&!unlit)lampAfter=lamp.want;
  unlit=false;
  lamp.want=lamp.on=0;sunWant=sun=0;now=M.n[0];fresh=true;
  clock={t0:performance.now()+320,ms:ms||5200};touch();
};
api.finish=function(){now=ALL;if(clock||unlit){clock=null;unlit=false;lamp.want=lampAfter;sunWant=1}touch()};
/* the time in the room: which day of the year, and minutes past midnight in lagos */
api.hour=function(d,m){sky=lightAt(d,m);touch();return sky};
api.lampOn=function(on){if(clock||unlit)lampAfter=on?1:0;else lamp.want=on?1:0;touch()};
api.isOn=function(){return (clock||unlit?lampAfter:lamp.want)>0};
/* the lamp: over a point of the picture, to a spot in the room, back to its hook */
api.hold=function(u,v,lift){if(!M)return;lamp.to=reach(u,v,lift);lamp.held=true;touch()};
api.carry=function(p){lamp.to=p.slice();lamp.held=true;touch()};
api.drop=function(){lamp.to=HOME.slice();lamp.held=false;touch()};
api.nudge=function(){if(still)return;lamp.v[0]+=.22;lamp.v[1]-=.34;touch()};
/* the spot in the room under a point of the picture */
api.at=function(u,v){if(!M)return null;var d=sight(u,v);return add(M.cam.pos,d,hit(M.cam.pos,d))};
/* somebody has come in (or, with nothing, gone out again). call it whenever they move */
api.guest=function(g){guest=g||null;dirty=Math.max(dirty,g?3:12);kick()};
/* is there a clear line from o to o+d? where does the sun come in? */
api.open=function(o,d){return hit(o,d)>.999};
api.sunny=function(p){
  var s=sky.sun;if(s[2]<=.02||!sky.sunC[0])return 0;
  var t=p[2]/s[2],x=p[0]-s[0]*t,y=p[1]-s[1]*t;
  if(x<WIN[0]+.03||x>WIN[1]-.03||y<WIN[2]+.03||y>WIN[3])return 0;
  return api.open(p,mul(s,-t*.98))?1:0;
};
/* a spot in the room -> across, down (0..1) and the size of a metre there; and back again, at a given depth */
api.project=function(p){return M?onCanvas(p):null};
api.unproject=function(u,v,z){var d=sight(u,v),o=M.cam.pos;return add(o,d,(z-o[2])/d[2])};
/* a spot on the laptop's screen (0..1 across and down it), and how far off the glass */
api.screen=function(u,v,off){var b=M.boxes[1],a=function(i){return b.slice(6+i*3,9+i*3)};
  return add(add(add(b.slice(0,3),a(0),(u*2-1)*b[3]),a(1),(1-v*2)*b[4]),a(2),b[5]+(off||0))};
api.boxes=function(){return M?M.boxes:null};
/* put the lamp somewhere at once, give it a shove, or hold the cursor on or off (null lets it blink) */
api.put=function(p,v){lamp.p=p.slice();lamp.to=p.slice();lamp.v=(v||[0,0,0]).slice();lamp.held=true;touch()};
api.shove=function(v){lamp.v=add(lamp.v,v);lamp.held=false;touch()};
/* a surge in the wire: brighter than it should be, for a moment */
api.flash=function(x){lamp.on=Math.max(lamp.on,x);touch()};
api.cursor=function(x){cursorIs=x;blinked=true;kick()};
api.home=HOME;
/* the light as it stands, for anyone who has to be lit by it */
api.light=function(){
  if(!M)return null;
  var s=sky,k=house(),n=M.boxes[1].slice(12,15),dark=(1-Math.min(1,lamp.on))*(1-s.day);
  return {lamp:lamp.p.slice(),lampC:mul(LAMP,lamp.on),on:lamp.on,up:mul(s.up,k),dn:mul(s.dn,k),skyP:[-.68,1.28,.12],skyC:mul(s.sky,k),
    sun:s.sun,sunC:mul(s.sunC,sun*k),scrP:add(M.boxes[1].slice(0,3),n,.0235),scrN:n,scrC:screenLight(),exp:exposure(),chroma:s.chroma-.30*dark,
    haze:s.haze,wall:s.wall,day:s.day*k,out:s.out*k,el:s.el,win:WIN,cam:M.cam,w:M.w,h:M.h,ready:now>=M.strokes};
};
api.view=function(){return view};
api.pacer=pacer;
api.resize=function(){size();touch()};
api.still=function(on){still=!!on;if(still)api.finish();touch()};
/* for checking on it: the light on some strokes, as the card worked it out; how long each pass takes; where things are */
api.probe=function(ids){
  drawLight(1,true);gl.bindFramebuffer(gl.FRAMEBUFFER,F.light.f);gl.readBuffer(gl.COLOR_ATTACHMENT0);
  return ids.map(function(id){var b=new Float32Array(4);gl.readPixels(id&255,id>>8,1,1,gl.RGBA,gl.FLOAT,b);return Array.from(b)})};
api.time=function(n){
  var px=new Float32Array(4),pb=new Uint8Array(4),r={};n=n||20;
  function wait(f){gl.bindFramebuffer(gl.FRAMEBUFFER,f?f.f:null);if(f){gl.readBuffer(gl.COLOR_ATTACHMENT0);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,px)}else gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pb)}
  [["light",function(){drawLight(.5,false)},F.light],["fine",function(){drawLight(1,true)},F.light],["share",drawShare,F.share],["paint",drawPaint,null]].forEach(function(k){
    k[1]();wait(k[2]);var t=performance.now();for(var i=0;i<n;i++)k[1]();wait(k[2]);r[k[0]]=+((performance.now()-t)/n).toFixed(2)});
  return r};
api.state=function(){return {lamp:lamp.p.slice(),on:lamp.on,quality:quality,now:now,w:cv.width,h:cv.height,sky:sky}};
return api;
};
window.DSRoom.sun=sunOver;window.DSRoom.light=lightAt;
})();
