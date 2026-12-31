/* reboot.js: the little one on the bench, and how it got up there.

   everything in the picture is paint except reboot. it is soldered together out of dead
   parts: a ceramic chip for a body, resistors for arms and legs, a clear led for a head.
   there are no pictures of it anywhere. the shapes are made here, and the light that falls
   on it is the light in the painting at that moment (room.js), so the bulb shows in its
   metal and its shadow falls across the brushwork.

   it has no face. the led points at whatever it is looking at, and dims when it is hurt.
   the stripes on its arms and legs are today's day number, in resistor code.

   plain webgl2, no library. */
(function(){
"use strict";

/* ------------------------------------------------------------------ small vectors */
function add(a,b,k){k=k===undefined?1:k;return [a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k]}
function sub(a,b){return [a[0]-b[0],a[1]-b[1],a[2]-b[2]]}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
function mul(a,k){return [a[0]*k,a[1]*k,a[2]*k]}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
function size(a){return Math.sqrt(dot(a,a))}
function unit(a){return mul(a,1/(size(a)+1e-12))}
function mix(a,b,t){return a.map?a.map(function(x,i){return x+(b[i]-x)*t}):a+(b-a)*t}
function clamp(x,a,b){return x<a?a:x>b?b:x}
function smooth(a,b,x){x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)}

/* ------------------------------------------------------------------- how it is made
   in metres. eighteen joints: the corners of the chip, the two ends of the led, and
   three for each arm and leg (where it is soldered on, the bend, and the end) */
var HL=0,HR=1,SL=2,SR=3,NK=4,TIP=5,AL=6,AR=9,LL=12,LR=15;
var HW=.0095, SW=.0205, TOR=.040, NECK=.0165, HEAD=.035, HEADR=.0165;
var ARM=[.021,.029], LEG=[.021,.029], FOOT=.0056;

/* ------------------------------------------------------------------- the parts bin */
var CERAMIC=0,GOLD=1,TIN=2,LACQUER=3,GLASS=4,FLOOR=5,HALO=6;
/* parts: 0 chip, 1 led, 2 3 its legs, 4..7 upper limbs, 8..11 resistors, 12..15 the ends, 16..19 bends, 20..23 where they join, 24.. floors, 27 halo */
var NP=28;
function parts(){
  var out=[];
  function v(p,n,part,mat,own){out.push(p[0],p[1],p[2],n[0],n[1],n[2],part,mat,own)}
  function quad(a,b,c,d,na,nb,nc,nd,part,mat,own){v(a,na,part,mat,own);v(b,nb,part,mat,own);v(c,nc,part,mat,own);v(a,na,part,mat,own);v(c,nc,part,mat,own);v(d,nd,part,mat,own)}
  /* turned on a lathe: a list of [along, radius], smooth from end to end */
  function lathe(run,seg,part,mat,own,long){                /* long: how long a part drawn from 0 to 1 will really be */
    long=long||1;
    var n=run.map(function(p,i){var a=run[Math.max(0,i-1)],b=run[Math.min(run.length-1,i+1)],y=(b[0]-a[0])*long,r=b[1]-a[1],l=Math.hypot(y,r)||1;return [y/l,-r/l/long]});
    for(var i=0;i<run.length-1;i++)for(var j=0;j<seg;j++){
      var q=[[i,j],[i,j+1],[i+1,j+1],[i+1,j]].map(function(k){
        var t=k[1]/seg*Math.PI*2,c=Math.cos(t),s=Math.sin(t),p=run[k[0]],m=n[k[0]];
        return [[p[1]*c,p[0],p[1]*s],[m[0]*c,m[1],m[0]*s]]});
      quad(q[0][0],q[1][0],q[2][0],q[3][0],q[0][1],q[1][1],q[2][1],q[3][1],part,mat,own);
    }
  }
  /* a box with its edges taken off, because nothing real has sharp ones */
  function box(c,h,r,part,mat,own){
    function cuts(x){return [-x,-x+r*.3,-x+r,x-r,x-r*.3,x]}
    function at(p){var i=p.map(function(x,k){return clamp(x,-h[k]+r,h[k]-r)}),n=unit(sub(p,i));return [add(c,add(i,n,r)),n]}
    for(var ax=0;ax<3;ax++)for(var sg=-1;sg<2;sg+=2){
      var a=(ax+1)%3,b=(ax+2)%3,ca=cuts(h[a]),cb=cuts(h[b]);
      for(var i=0;i<5;i++)for(var j=0;j<5;j++){
        var q=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(function(k){var p=[0,0,0];p[ax]=sg*h[ax];p[a]=ca[k[0]];p[b]=cb[k[1]];return at(p)});
        quad(q[0][0],q[1][0],q[2][0],q[3][0],q[0][1],q[1][1],q[2][1],q[3][1],part,mat,own);
      }
    }
  }
  function ball(r,squash,part,mat,own){
    var run=[];for(var i=0;i<=10;i++){var t=i/10*Math.PI;run.push([-Math.cos(t)*r*squash,Math.sin(t)*r])}
    lathe(run,16,part,mat,own);
  }
  var i,k;
  /* the chip: ceramic, with a gold lid over where the silicon is, and six gold pins a side */
  box([0,0,0],[.0175,.0255,.0055],.0012,0,CERAMIC,0);
  box([0,.0015,.0058],[.0088,.0088,.0009],.0004,0,GOLD,0);
  for(k=-1;k<2;k+=2)for(i=0;i<6;i++){
    var y=-.0205+i*.0082;
    box([k*.0188,y,0],[.0019,.0014,.0005],.0002,0,GOLD,0);
    box([k*.0206,y,-.0032],[.0005,.0010,.0036],.0002,0,GOLD,0);
  }
  /* wire, drawn out to whatever length it has to be */
  for(k=2;k<4;k++)lathe([[0,.0014],[1,.0014]],10,k,TIN,2);
  for(k=4;k<8;k++)lathe([[0,.0018],[1,.0018]],12,k,TIN,k+3);
  /* resistors: a dog-bone of lacquered ceramic with a lead out of each end */
  for(k=8;k<12;k++){
    lathe([[0,.0017],[.16,.0017]],12,k,TIN,k-5);
    lathe([[.84,.0017],[1,.0017]],12,k,TIN,k-5);
    lathe([[.10,.0010],[.105,.0034],[.13,.0049],[.17,.0056],[.24,.0058],[.31,.0055],[.37,.0048],[.44,.0046],[.56,.0046],[.63,.0048],[.69,.0055],[.76,.0058],[.83,.0056],[.87,.0049],[.895,.0034],[.90,.0010]],24,k,LACQUER,k-5,.029);
  }
  /* solder: hands and feet, the bends, and wherever a limb goes on */
  for(k=12;k<14;k++)ball(.0056,.95,k,TIN,k-9);
  for(k=14;k<16;k++)ball(.0070,.80,k,TIN,k-9);
  for(k=16;k<20;k++)ball(.0029,1,k,TIN,k-13);
  for(k=20;k<24;k++)ball(.0036,.9,k,TIN,0);
  var solid=out.length/9;
  /* the led: a flange, a straight side, a dome */
  var R=HEADR,F=R*1.15,run=[],top=HEAD-R;
  lathe([[0,0],[0,F]],36,1,GLASS,2);
  lathe([[0,F],[.0034,F]],36,1,GLASS,2);
  lathe([[.0034,F],[.0034,R]],36,1,GLASS,2);
  run=[[.0034,R],[top*.6,R],[top,R]];
  for(i=1;i<=14;i++){var t=i/14*Math.PI/2;run.push([top+Math.sin(t)*R,Math.cos(t)*R])}
  lathe(run,36,1,GLASS,2);
  var glass=out.length/9;
  /* sheets that are nothing but the shadow on them */
  for(k=24;k<27;k++)quad([-1,0,-1],[1,0,-1],[1,0,1],[-1,0,1],[0,1,0],[0,1,0],[0,1,0],[0,1,0],k,FLOOR,-1);
  quad([-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[0,0,1],[0,0,1],[0,0,1],[0,0,1],27,HALO,-1);
  return {list:new Float32Array(out),solid:solid,glass:glass};
}

/* ------------------------------------------------------------------------ shaders */
var VERT=`#version 300 es
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec3 aM;
uniform vec4 uPart[${NP*3}],uView;uniform vec3 uEye,uF,uR,uU;uniform float uK;
out vec3 P,N,L;flat out int mat,own;
void main(){
  int i=int(aM.x)*3;vec4 p=vec4(aP,1);
  P=vec3(dot(uPart[i],p),dot(uPart[i+1],p),dot(uPart[i+2],p));
  N=vec3(dot(uPart[i].xyz,aN),dot(uPart[i+1].xyz,aN),dot(uPart[i+2].xyz,aN));
  L=aP;mat=int(aM.y);own=int(aM.z);
  vec3 d=P-uEye;float z=dot(d,uF);
  gl_Position=vec4(uK*dot(d,uR)*uView.x+uView.z*z,uK*dot(d,uU)*uView.y+uView.w*z,((z-.4)/3.2*2.-1.)*z,z);
}`;
/* three small programs, not one big one: a graphics card reads every line of a shader before it draws
   anything, and it reads a function again each time it is called. so everything is lit in one place.
   loops start at uZero, which is always 0 and which no compiler can know, or it would write them out in full */
var TOP=`#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;
in vec3 P,N,L;flat in int mat,own;out vec4 o;
uniform vec3 uEye,uLamp,uLampC,uUp,uDn,uSkyP,uSkyC,uSun,uSunC,uScrP,uScrN,uScrC,uHaze,uWall,uDesk,uOut,uLed,uLedC,uLit,uBand[4];
uniform vec4 uPart0[3],uHead[3],uCapA[11],uCapB[11],uWin,uSee;
uniform float uExp,uChroma,uFloor,uBulb;uniform int uCaps,uZero,uSteps;uniform sampler2D tMark;uniform sampler3D tGrain;
`;
var PAST=`
/* how much of a round light gets past its own arms and legs */
float past(vec3 a,vec3 l,float r){
  float v=1.;
  for(int i=uZero;i<uCaps;i++){if(i==own||own==0&&i==1)continue;
    vec3 p=uCapA[i].xyz,u=uCapB[i].xyz-p,w=a-p;
    float A=dot(l,l),B=dot(l,u),C=dot(u,u)+1e-9,E=dot(l,w),F=dot(u,w);
    float s=clamp((B*F-C*E)/max(A*C-B*B,1e-12),0.,1.),t=clamp((B*s+F)/C,0.,1.);s=clamp((B*t-E)/A,0.,1.);
    float d=length(w+l*s-u*t),soft=r*s+.0007;
    if(s>.0005)v*=smoothstep(uCapA[i].w-soft,uCapA[i].w+soft,d);
  }
  return v;
}`;
var LOOK=`
/* what there is to see in a given direction: the painted wall and desk in the light they have, the
   window, the bulb. rough surfaces see it out of focus */
vec3 paintAt(vec3 p,vec3 n,vec3 alb){
  vec3 l=uLamp-p;float d2=dot(l,l);
  return alb*(mix(uDn,uUp,.5+.5*n.y)+uLampC*max(0.,dot(n,l)/sqrt(d2)*.8+.2)/(d2+.015));
}
vec3 look(vec3 a,vec3 d,float rough){
  float tw=d.z<-.002?min(-a.z/d.z,4.):4.,td=d.y<-.002?min((uFloor-a.y)/d.y,4.):4.;
  vec3 w=a+d*tw,k=a+d*td,back=paintAt(w,vec3(0,0,1),uWall),down=paintAt(k,vec3(0,1,0),uDesk);
  down+=uDesk*uLedC*max(0.,uLed.y-k.y)/pow(dot(uLed-k,uLed-k)+.0009,1.2)*.6;
  float e=.004+rough*.35*tw;                                /* the window, with its bars */
  vec4 g=smoothstep(vec4(-e),vec4(e),vec4(w.x-uWin.x,uWin.y-w.x,w.y-uWin.z,uWin.w-w.y));
  float bar=smoothstep(.012-e*.2,.022+e,abs(fract((w.x-uWin.x)/.0833+.5)-.5)*.0833+e*.35);
  back=mix(back,uOut*mix(.45,1.,bar),g.x*g.y*g.z*g.w);
  /* the open front of the room, where you are sitting: dark, with something soft and pale in it */
  vec2 q=d.xy/max(d.z,.12);vec3 here=(uUp+uDn)*.09+(uUp*1.1+uDn*.5+uLampC*.12)*smoothstep(1.1+rough,.10,length((q-vec2(-.35,.42))*vec2(1.,1.4)));
  float f=.004+rough*.30*min(tw,1.2),h=.004+rough*1.1*min(td,1.2);
  vec3 c=d.z<-.002?mix(down,back,smoothstep(-f,f,w.y-uFloor)):mix(down,here,d.y<-.002?smoothstep(.76-h*2.,.76+h,k.z):1.);
  c=mix(c,mix(down,here,.5),smoothstep(.12,.0,abs(d.z))*step(d.y,0.)*rough);
  vec3 l=uLamp-a;float b=dot(l,d);
  if(b>0.){float r=length(l-d*b)/b,s=.034/b,x=s*.25+rough*.55;c+=uLampC*uBulb*(s*s)/(s*s+rough*rough*.30)*smoothstep(s+x,max(s-x*.5,0.),r);}
  return c;
}
/* the same eye that looks at the painting */
vec4 seen(vec3 c){
  vec3 x=1.-exp(-max(c,0.)*uExp);x+=uHaze*(1.-x)*.6;
  float y=dot(x,vec3(.30,.59,.11));return vec4(clamp(y+(x-y)*uChroma,0.,1.),1);
}`;
var SHEET=TOP+PAST+`
void main(){
  if(mat==${HALO}){float r=length(L.xy);if(r>1.)discard;float k=exp(-r*r*5.)*(1.-r);o=vec4(uLit*k*.34,0);return;}
  /* the shadow, close to */
  vec3 n=normalize(N),l=uLamp-P;float a=1.;
  for(int i=uZero;i<uCaps;i++){vec3 p=uCapA[i].xyz,u=uCapB[i].xyz-p,w=P-p;float t=clamp(dot(w,u)/(dot(u,u)+1e-9),0.,1.);
    vec3 d=p+u*t-P;float q=dot(d,d),r=uCapA[i].w;a*=1.-clamp(dot(n,d)/sqrt(q),0.,1.)*clamp(r*r/q,0.,1.)*.95;}
  float near=smoothstep(.085,.0,length(L.xz)*.13),on=clamp(uLampC.r*3.,0.,1.);
  float s=1.-(1.-past(P+n*.0006,l,.020))*on*near*.16;
  float k=(1.-a*s)*smoothstep(1.,.55,length(L.xz))*uSee.z;
  if(k<.004)discard;
  o=vec4(vec3(.010,.012,.030)*k,k*.86);
}`;
var SOLID=TOP+PAST+LOOK+`
float no(vec3 x){vec3 f=fract(x);return texture(tGrain,(floor(x)+f*f*(3.-2.*f)+.5)/32.).r;}      /* a block of random numbers, and what lies between them */
/* the light its own body keeps off it */
float crowd(vec3 a,vec3 n){
  float v=1.;
  for(int i=uZero;i<uCaps;i++){if(i==own||own==0&&i==1)continue;
    vec3 p=uCapA[i].xyz,u=uCapB[i].xyz-p,w=a-p;float t=clamp(dot(w,u)/(dot(u,u)+1e-9),0.,1.);
    vec3 d=p+u*t-a;float q=dot(d,d),r=uCapA[i].w;v*=1.-clamp((dot(n,d)/sqrt(q)+.25)*.8,0.,1.)*clamp(r*r/q,0.,1.)*.85;
  }
  return v;
}
float ggx(float nh,float r){float a=r*r,a2=a*a,d=nh*nh*(a2-1.)+1.;return a2/(3.1416*d*d);}
void main(){
  vec3 v=normalize(uEye-P),n=normalize(N);if(dot(n,v)<0.)n=normalize(n-v*dot(n,v)*1.02);
  /* what it is made of. every surface is a little uneven, each in its own way */
  vec4 m=texture(tMark,vec2(L.x/.0175*.5+.5,.5-L.y/.0255*.5))*step(.0050,L.z);
  vec3 k=vec3(2600),b=vec3(0),alb,f0;float rough,metal=0.,g=0.;
  if(mat==${GOLD})k=vec3(420);else if(mat==${TIN})k=vec3(900.,abs(L.y)>.02?40.:900.,900.);else if(mat==${LACQUER})k=vec3(1500.,45.,1500.);
  for(int i=uZero;i<3;i++){float x=no(L*k+float(i)*9.5)-.5;b+=x*vec3(i==0,i==1,i==2);}
  if(mat<=${GOLD})g=no(L*(mat==${GOLD}?vec3(160.,5000.,160.):vec3(260.))+7.);
  if(mat==${CERAMIC}){
    vec3 f=abs(L)/vec3(.0175,.0255,.0055);
    n=normalize(n+b*.10);
    alb=vec3(.70,.655,.58)*(.98+.12*b.y)*(1.-.16*smoothstep(.62,.95,g+.25*max(f.x,f.y)))*(1.-.10*m.b);
    alb=mix(alb,vec3(.10,.10,.11),m.r*.86);f0=vec3(.05);rough=.42;
    if(m.g>.45){alb=vec3(.10,.06,.02);f0=vec3(.95,.68,.30);rough=.33;metal=.92;}
  }else if(mat==${GOLD}){
    vec2 q=(L.xy-vec2(0,.0015))/.0088;float lid=step(abs(L.x),.0092)*step(.0054,L.z),e=max(abs(q.x),abs(q.y));
    vec2 dent=q*.20*lid+b.xy*.10+vec2(0,(g-.5)*.035);
    n=normalize(n+vec3(uPart0[0].x,uPart0[1].x,uPart0[2].x)*dent.x+vec3(uPart0[0].y,uPart0[1].y,uPart0[2].y)*dent.y);
    alb=vec3(.30,.17,.045);f0=vec3(1.,.77,.40)*(1.-.45*lid*smoothstep(.80,.86,e)*smoothstep(.92,.88,e));rough=.27;metal=.80;
  }else if(mat==${TIN}){
    n=normalize(n+b*.16);alb=vec3(.56,.56,.57);f0=vec3(.86,.85,.83);rough=.27;metal=.62;
  }else{
    vec4 w=smoothstep(.052,.040,abs(vec4((L.y-.10)/.80)-vec4(.145,.385,.535,.855)));
    alb=mix(mix(mix(mix(vec3(.70,.50,.30)*(.99+.14*b.x),uBand[0],w.x),uBand[1],w.y),uBand[2],w.z),uBand[3],w.w);f0=vec3(.045);rough=.16;
    if(w.w>.5){alb*=.5;f0=vec3(.80,.56,.25);rough=.35;metal=.6;}
  }
  /* and the light on it */
  vec3 a=P;float ao=crowd(a,n),gr=clamp((a.y-uFloor)/.022,0.,1.);
  ao*=mix(.55+.45*gr,1.,clamp(.5+.5*n.y,0.,1.));
  vec3 e=mix(uDn*(.65+.35*gr),uUp,.5+.5*n.y)*ao,sp=vec3(0);
  /* the bulb, and the sun where it comes in */
  int lights=uSee.x>0.?2:1;
  for(int i=uZero;i<lights;i++){
    bool sun=i==1;vec3 l=sun?-uSun*.3:uLamp-a,c=sun?uSunC*uSee.x:uLampC;float d2=dot(l,l),d1=sqrt(d2);l/=d1;float nl=dot(n,l);
    if(nl<-.2||c.r<.0004)continue;
    if(!sun)c/=d2+.015;
    c*=past(a+n*.0006,l*d1,sun?.01:.034);
    e+=c*max(0.,sun?nl:(nl+.12)/1.12);
    vec3 h=normalize(l+v);float r=clamp(rough+(sun?.03:.034/(d1*2.5)),.06,1.);
    sp+=c*max(nl,0.)*ggx(max(dot(n,h),0.),r)*(rough*rough)/(r*r)*mix(f0,vec3(1),pow(1.-max(dot(h,v),0.),5.))*.30;
  }
  /* the window, and the terminal */
  vec3 q=uSkyP-a;float d=dot(q,q);e+=uSkyC*max(0.,(dot(n,q)/sqrt(d)+.5)/1.5)/(d+.015)*uSee.y*ao;
  q=uScrP-a;d=dot(q,q);q/=sqrt(d);e+=uScrC*max(0.,(dot(n,q)+.3)/1.3)*max(0.,dot(-q,uScrN))/(d+.010)*1.4;
  /* its own head */
  if(own!=2){q=uLed-a;d=dot(q,q);q/=sqrt(d);float s=max(0.,(dot(n,q)+.25)/1.25);e+=uLedC*s/(d+.0003);
    sp+=uLedC*step(.0001,s)/(d+.0003)*ggx(max(dot(n,normalize(q+v)),0.),max(rough,.25))*f0*.10;}
  vec3 F=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-max(dot(n,v),.02),5.);
  o=seen(alb*(1.-metal)*(1.-F)*e+look(a,reflect(-v,n),rough)*mix(ao,1.,.25)*F+sp);
}`;
var GLASSY=TOP+LOOK+`
/* the inside of the led: a cup with the die in it, a post, and the hair-thin wire between them */
float inside(vec3 p){
  float r=length(p.xz-vec2(-.0016,0)),k=mix(.0036,.0068,clamp((p.y-.0045)/.0095,0.,1.));
  float cup=max(max(r-k,abs(p.y-.0092)-.0047),-max(r-k+.0011,.0098-p.y));
  vec3 q=abs(p-vec3(.0078,.0088,0))-vec3(.0016,.0088,.0026);float post=length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);
  vec3 a=vec3(-.0016,.0105,0),b=vec3(.0076,.0178,0)-a,c=p-a;float t=clamp(dot(c,b)/dot(b,b),0.,1.);
  float wire=length(c-b*t-vec3(0,.0030,0)*sin(t*3.1416))-.00035;
  float stem=max(length(p.xz-vec2(-.0016,0))-.0016,p.y-.006);
  return min(min(cup,post),min(wire,stem));
}
float shell(vec3 p){
  float r=length(p.xz),R=${HEADR},T=${(HEAD-HEADR).toFixed(5)};
  float a=p.y>T?length(p-vec3(0,T,0))-R:r-R,f=max(r-R*1.15,p.y-.0034);return max(min(a,f),-p.y);
}
void main(){
  vec3 v=normalize(uEye-P),n=normalize(N);if(dot(n,v)<0.)n=normalize(n-v*dot(n,v)*1.02);
  mat3 M=mat3(vec3(uHead[0].x,uHead[1].x,uHead[2].x),vec3(uHead[0].y,uHead[1].y,uHead[2].y),vec3(uHead[0].z,uHead[1].z,uHead[2].z));
  float S=length(M[0]);M/=S;
  float nv=max(dot(n,v),0.),F=.04+.96*pow(1.-nv,5.);
  /* in through the front, bending, until it meets the works or comes out of the back */
  vec3 d=refract(-v,n,1./1.5)*M,p=L+d*.0003,g=vec3(0),hot=uLit*.55+vec3(dot(uLit,vec3(.42)));float hit=0.,len=0.;
  for(int i=uZero;i<uSteps;i++){
    float s=inside(p);
    if(s<.0002){hit=1.;break;}
    if(shell(p)>.0001)break;
    float k=min(s*.9,.0013);p+=d*k;len+=k;
    float q=length(p-vec3(-.0016,.0112,0));g+=hot*k*230./(1.+q*q*3.2e5)+uLit*k*(34./(1.+q*q*4e4)+2.6);
  }
  vec3 m=vec3(0),a=M*(p-L)*S+P;                             /* which way what it met is facing */
  for(int i=uZero;i<4;i++){vec3 e=(2.*vec3(((i+3)>>1)&1,(i>>1)&1,i&1)-1.)*.00012;m+=e*(hit>.5?inside(p+e):shell(p+e));}
  m=normalize(m);
  vec3 x=refract(d,-m,1.5);if(dot(x,x)<.01)x=reflect(d,-m);
  vec3 w=M*m,c=vec3(0),r=vec3(0);x=normalize(M*x);if(hit>.5)x=reflect(-v,w);
  for(int i=uZero;i<2;i++){bool in_=i==0;vec3 s=look(in_?a:P,in_?x:reflect(-v,n),in_?mix(.05,.34,hit):.012);if(in_)c=s;else r=s;}
  if(hit>.5){
    vec3 l=uLamp-a;float d2=dot(l,l),q=length(p-vec3(-.0016,.0108,0));
    c=c*vec3(.66,.64,.62)+(mix(uDn,uUp,.5+.5*w.y)+uLampC*max(0.,dot(w,l)/sqrt(d2))/(d2+.015))*.03;
    c+=hot*9./(1.+q*q*7e5)+uLit*.12;
  }
  c*=exp(-len*vec3(9.,7.,11.));
  c=mix(c,(uUp+uDn)*.34+uLampC*.10,.10+.22*pow(1.-nv,2.2));
  o=seen(c*(1.-F)+r*F+g);
}`;

/* what is printed on the chip: ink in red, gold in green, handling in blue. the date code is the
   year and week the log began, and the crack has been mended with gold */
function marks(){
  var c=document.createElement("canvas"),x,i;c.width=256;c.height=372;x=c.getContext("2d");
  x.fillStyle="#000";x.fillRect(0,0,256,372);x.globalCompositeOperation="lighter";
  x.strokeStyle="#00f";
  for(i=0;i<46;i++){x.globalAlpha=.12+.5*((i*37%11)/11);x.lineWidth=.6+(i%3)*.5;x.beginPath();
    var a=(i*83)%256,b=(i*131)%372,t=i*2.4;x.moveTo(a,b);x.lineTo(a+Math.cos(t)*(20+i%5*16),b+Math.sin(t)*(16+i%7*9));x.stroke()}
  x.globalAlpha=1;x.strokeStyle="#0f0";x.lineWidth=5;x.strokeRect(48,95,160,160);
  for(i=0;i<6;i++){var y=372*(.5-(-.0205+i*.0082)/.051);x.lineWidth=4;
    x.beginPath();x.moveTo(0,y);x.lineTo(22,y);x.lineTo(48,clamp(y,100,250));x.moveTo(256,y);x.lineTo(234,y);x.lineTo(208,clamp(y,100,250));x.stroke()}
  x.lineWidth=3.4;x.lineJoin="round";x.beginPath();
  [[182,0],[176,22],[188,41],[170,66],[178,88],[161,112],[150,150],[158,176],[139,205],[128,240],[136,262],[118,290],[123,318],[104,345],[108,372]].forEach(function(p,i){x[i?"lineTo":"moveTo"](p[0],p[1])});x.stroke();
  x.fillStyle="#f00";x.textAlign="center";x.font="700 27px ui-monospace,Menlo,Consolas,monospace";
  x.fillText("DS\u00b7365",112,52);x.font="700 22px ui-monospace,Menlo,Consolas,monospace";x.fillText("2636",74,306);x.fillText("LAGOS",178,342);
  return c;
}
/* the stripes: 0 to 9 the way resistors are marked, and gold for the last one */
var CODE=[[.018,.016,.016],[.20,.085,.035],[.62,.035,.030],[.86,.27,.03],[.90,.66,.04],[.05,.34,.10],[.035,.11,.48],[.27,.08,.40],[.30,.30,.30],[.86,.85,.80]];

/* ------------------------------------------------------------------------ how it stands
   hip: where its hips are. yaw: which way it faces (0 is out of the picture, at you). lean: forward.
   roll: to the side. see: a spot it looks at, or look: [turned, raised]. arm and leg: two each, left
   and right as you see them when it faces you. {to:[x,y,z]} is a spot in the room; [out, up, forward]
   is measured from where the limb is soldered on, 1 being as far as it goes */
function bend(a,e,p,q,pole){                                /* two lengths, two ends: where does the joint go */
  var d=sub(e,a),l=size(d),m=(p+q)*.998;
  if(l>m){e=add(a,d,m/l);d=sub(e,a);l=m}
  l=Math.max(l,Math.abs(p-q)+.0008);
  var u=mul(d,1/(size(d)+1e-9)),w=unit(sub(pole,mul(u,dot(pole,u)))),x=(p*p-q*q+l*l)/(2*l),h=Math.sqrt(Math.max(0,p*p-x*x));
  return [add(add(a,u,x),w,h),e];
}
function axes(yaw,lean,roll){
  var X=[Math.cos(yaw),0,-Math.sin(yaw)],F=[Math.sin(yaw),0,Math.cos(yaw)],U=[0,1,0];
  var U1=add(mul(U,Math.cos(lean)),F,Math.sin(lean)),F1=add(mul(F,Math.cos(lean)),U,-Math.sin(lean));
  return [add(mul(X,Math.cos(roll)),U1,-Math.sin(roll)),add(mul(U1,Math.cos(roll)),X,Math.sin(roll)),F1];
}
function pose(o,S){
  var A=axes(o.yaw||0,o.lean||0,o.roll||0),X=A[0],U=A[1],F=A[2],T=[],k=o.stretch||1;
  var B=o.twist?axes((o.yaw||0)+o.twist,o.lean||0,o.roll||0):A,hip=o.hip,chest=add(hip,U,TOR*S*k),neck=add(chest,U,(.0055+NECK)*S);
  T[HL]=add(hip,X,-HW*S);T[HR]=add(hip,X,HW*S);T[SL]=add(chest,B[0],-SW*S);T[SR]=add(chest,B[0],SW*S);
  var l=o.look||[0,0],g=o.see?unit(sub(o.see,neck)):unit(add(add(mul(F,Math.cos(l[1])*Math.cos(l[0])),X,Math.cos(l[1])*Math.sin(l[0])),U,Math.sin(l[1])));
  T[NK]=add(neck,g,-HEAD*.40*S);T[TIP]=add(T[NK],g,HEAD*S);
  [0,1].forEach(function(i){
    var s=i?1:-1,a=(o.arm||[])[i]||[.22,-.90,.12],r=T[SL+i],e,j,n=(ARM[0]+ARM[1])*S;
    e=a.to||add(add(add(r,B[0],s*a[0]*n),B[1],a[1]*n),B[2],a[2]*n);
    j=bend(r,e,ARM[0]*S,ARM[1]*S,a.pole||add(add(mul(F,-.7),X,s*.75),U,-.25));
    T[AL+i*3]=r.slice();T[AL+i*3+1]=j[0];T[AL+i*3+2]=j[1];
    a=(o.leg||[])[i]||[.12,-.97,0];r=T[HL+i];n=(LEG[0]+LEG[1])*S;
    e=a.to||add(add(add(r,X,s*a[0]*n),U,a[1]*n),F,a[2]*n);
    j=bend(r,e,LEG[0]*S,LEG[1]*S,a.pole||add(F,X,s*.22));
    T[LL+i*3]=r.slice();T[LL+i*3+1]=j[0];T[LL+i*3+2]=j[1];
  });
  return T;
}
/* the same body as a bundle of rods, for shadows */
function rods(p,S){
  var x=unit(sub(add(p[HR],p[SR]),add(p[HL],p[SL]))),u=unit(sub(add(p[SL],p[SR]),add(p[HL],p[HR]))),c=mul(add(add(p[HL],p[HR]),add(p[SL],p[SR])),.25);
  function rod(a,b,r){return [a[0],a[1],a[2],r*S,b[0],b[1],b[2]]}
  function half(s){var m=add(c,x,s*.0076*S);return rod(add(m,u,-.0165*S),add(m,u,.0165*S),.0099)}
  var g=unit(sub(p[TIP],p[NK]));
  return [half(-1),half(1),rod(add(p[NK],g,.010*S),add(p[TIP],g,-HEADR*S),HEADR),
    rod(p[AL+1],p[AL+2],.0056),rod(p[AR+1],p[AR+2],.0056),rod(p[LL+1],p[LL+2],.0060),rod(p[LR+1],p[LR+2],.0060),
    rod(p[AL],p[AL+1],.0021),rod(p[AR],p[AR+1],.0021),rod(p[LL],p[LL+1],.0021),rod(p[LR],p[LR+1],.0021)];
}

/* a block of random numbers, 32 each way, for every surface to be uneven with */
function grain(gl){
  var d=new Uint8Array(32768),n=1,t=gl.createTexture();for(var i=0;i<d.length;i++){n=n*16807%2147483647;d[i]=n>>8}
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_3D,t);gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,32,32,32,0,gl.RED,gl.UNSIGNED_BYTE,d);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);      /* and it repeats, without being asked */
  gl.activeTexture(gl.TEXTURE0);
}

/* ------------------------------------------------------------------------ drawing it */
function figure(cv){
  var gl=null;
  try{gl=cv.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:true,depth:true,stencil:false})}catch(e){}
  if(!gl)return null;
  var soon=gl.getExtension("KHR_parallel_shader_compile"),all={},list=null,vao=gl.createVertexArray(),M=new Float32Array(NP*12),api={lost:false};
  var vert=shader(gl.VERTEX_SHADER,VERT),learnt=0,done=null;
  function shader(k,t){var s=gl.createShader(k);gl.shaderSource(s,t);gl.compileShader(s);return s}
  [["sheet",SHEET],["solid",SOLID],["glass",GLASSY]].forEach(function(k){
    var p=gl.createProgram(),f=shader(gl.FRAGMENT_SHADER,k[1]);gl.attachShader(p,vert);gl.attachShader(p,f);gl.linkProgram(p);all[k[0]]={p:p,f:f,u:null}});
  cv.addEventListener("webglcontextlost",function(e){e.preventDefault();api.lost=true});
  /* one at a time, and only when the card says it has finished, so nothing else has to wait for it */
  function ready(){
    if(api.lost)return false;
    if(learnt===3){if(done&&gl.getSyncParameter(done,gl.SYNC_STATUS)===gl.SIGNALED){gl.deleteSync(done);done=null}return !done}
    for(var k in all){var q=all[k];
      if(q.u)continue;
      if(soon&&!gl.getProgramParameter(q.p,soon.COMPLETION_STATUS_KHR))return false;
      if(!gl.getProgramParameter(q.p,gl.LINK_STATUS)){      /* not on this card. then the picture does without, and nothing waits for it */
        if(!gl.isContextLost())console.warn("reboot, "+k+": "+[vert,q.f].map(function(s){return gl.getShaderInfoLog(s)}).join("")+gl.getProgramInfoLog(q.p));
        api.lost=true;return false}
      q.u={};for(var i=gl.getProgramParameter(q.p,gl.ACTIVE_UNIFORMS);i--;){var a=gl.getActiveUniform(q.p,i);q.u[a.name.replace("[0]","")]={at:gl.getUniformLocation(q.p,a.name),t:a.type}}
      if(++learnt<3)return false;
    }
    list=parts();
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,list.list,gl.STATIC_DRAW);
    for(i=0;i<3;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,i*12)}
    var t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,marks());gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    grain(gl);
    for(k in all){gl.useProgram(all[k].p);["tMark","tGrain"].forEach(function(n,i){var a=all[k].u[n];if(a)gl.uniform1i(a.at,i)})}
    paint();                                                /* once, with nothing to show, because the first time is the slow one */
    done=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
    return false;
  }
  function set(q,o){
    gl.useProgram(q.p);
    for(var k in o){var a=q.u[k],v=o[k];if(!a)continue;
      switch(a.t){case gl.FLOAT:gl.uniform1f(a.at,v);break;case gl.FLOAT_VEC3:gl.uniform3fv(a.at,v);break;case gl.FLOAT_VEC4:gl.uniform4fv(a.at,v);break;default:gl.uniform1i(a.at,v)}}
  }
  /* first the shadows on whatever it stands on, then it, then its glow */
  function paint(o){
    var a=list.solid,b=list.glass;
    if(o)for(var k in all)set(all[k],o);
    gl.bindVertexArray(vao);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.BLEND);gl.depthMask(false);gl.useProgram(all.sheet.p);gl.drawArrays(gl.TRIANGLES,b,18);
    gl.disable(gl.BLEND);gl.depthMask(true);gl.useProgram(all.solid.p);gl.drawArrays(gl.TRIANGLES,0,a);
    gl.useProgram(all.glass.p);gl.drawArrays(gl.TRIANGLES,a,b-a);
    gl.enable(gl.BLEND);gl.depthMask(false);gl.useProgram(all.sheet.p);gl.drawArrays(gl.TRIANGLES,b+18,6);gl.depthMask(true);
  }
  function put(i,x,y,z,c){var o=i*12;for(var r=0;r<3;r++){M[o+r*4]=x[r];M[o+r*4+1]=y[r];M[o+r*4+2]=z[r];M[o+r*4+3]=c[r]}}
  function gone(i){put(i,[0,0,0],[0,0,0],[0,0,0],[0,-9,0])}
  function along(i,a,b,S,x){                                /* a part laid from one joint to the next */
    var y=sub(b,a),l=size(y)||1e-6,z;y=mul(y,1/l);z=cross(x,y);z=size(z)<.05?cross([0,0,1],y):z;z=unit(z);
    put(i,mul(cross(y,z),S),mul(y,l),mul(z,S),a);
  }
  /* o: pts, S, light (room.light()), view {W,H,x,y,w,h} in css pixels of the picture, sharp (canvas pixels to one of
     those), lit and ledC (the led to look at, and what it throws), loose (its head has come off), bands, floors [{c,x,y,z}], floor, see */
  api.draw=function(o){
    if(api.lost||!ready())return;
    var p_=o.pts,S=o.S,L=o.light,w=o.view,i;
    var W=Math.max(2,Math.round(w.w*o.sharp)),H=Math.max(2,Math.round(w.h*o.sharp));
    if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}
    gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    if(!p_)return;
    var X=unit(sub(add(p_[HR],p_[SR]),add(p_[HL],p_[SL]))),Y=sub(add(p_[SL],p_[SR]),add(p_[HL],p_[HR]));Y=unit(sub(Y,mul(X,dot(X,Y))));
    var Z=cross(X,Y),c=mul(add(add(p_[HL],p_[HR]),add(p_[SL],p_[SR])),.25);
    put(0,mul(X,S),mul(Y,S),mul(Z,S),c);
    var hy=unit(sub(p_[TIP],p_[NK])),hx=sub(X,mul(hy,dot(X,hy)));hx=size(hx)<.1?cross(hy,Y):hx;hx=unit(hx);var hz=cross(hx,hy);
    put(1,mul(hx,S),mul(hy,S),mul(hz,S),p_[NK]);
    [-1,1].forEach(function(k,j){
      var a=add(add(c,Y,.0250*S),X,k*.0045*S),b=add(p_[NK],hx,k*.0046*S);
      along(2+j,o.loose?add(b,hy,-(j?.017:.014)*S):a,add(b,hy,.0004*S),S,X)});
    [AL,AR,LL,LR].forEach(function(k,j){
      along(4+j,p_[k],p_[k+1],S,X);along(8+j,p_[k+1],p_[k+2],S,X);
      put(12+j,mul(X,S),mul(Y,S),mul(Z,S),p_[k+2]);put(16+j,mul(X,S),mul(Y,S),mul(Z,S),p_[k+1]);put(20+j,mul(X,S),mul(Y,S),mul(Z,S),p_[k])});
    for(i=0;i<3;i++){var f=o.floors&&o.floors[i];if(f)put(24+i,f.x,f.y,f.z,f.c);else gone(24+i)}
    var C=L.cam,e=add(p_[NK],hy,HEADR*S),b=sub(C.pos,e),r=.105*S*(o.halo===undefined?1:o.halo);b=unit(b);
    var bx=unit(cross([0,1,0],b)),by=cross(b,bx);put(27,mul(bx,r),mul(by,r),b,add(e,b,HEADR*S*1.3));
    /* stop down as it nears the bulb, the way a camera would, or the chip burns out to white */
    var near=sub(L.lamp,c),glare=dot(L.lampC,[.30,.59,.11])/(dot(near,near)+.015),stop=1/(1+Math.max(0,glare-1.1)*.24),up=Math.pow(stop,-.7);
    var R=rods(p_,S),ca=new Float32Array(44),cb=new Float32Array(44);
    R.forEach(function(q,i){ca.set(q.slice(0,4),i*4);cb.set(q.slice(4),i*4)});
    paint({uPart:M,uView:[2*w.W/w.w,2*w.W/w.h,(.5*w.W-w.x)*2/w.w-1,1-(.5*w.H-w.y)*2/w.h],uEye:C.pos,uF:C.f,uR:C.r,uU:C.u,uK:C.k,
      uLamp:L.lamp,uLampC:L.lampC,uUp:L.up,uDn:L.dn,uSkyP:L.skyP,uSkyC:L.skyC,uSun:L.sun,uSunC:L.sunC,uScrP:L.scrP,uScrN:L.scrN,uScrC:L.scrC,
      uHaze:L.haze,uExp:L.exp*stop,uChroma:1+(L.chroma-1)*.42,uWin:L.win,uWall:[.50*L.wall[0],.56*L.wall[1],.46*L.wall[2]],uDesk:[.33,.205,.125],
      uOut:mix([.030,.042,.10],[1.5,1.62,1.55],L.out),uBulb:46,uLed:add(p_[NK],hy,HEADR*1.25*S),uLedC:o.ledC,uLit:mul(o.lit,up),uBand:o.bands,
      uCapA:ca,uCapB:cb,uCaps:R.length,uHead:[M.subarray(12,24)].map(function(a){return new Float32Array(a)})[0],uSee:o.see||[0,1,1,0],uPart0:M.subarray(0,12),uFloor:o.floor,uZero:0,uSteps:44});
  };
  api.ready=function(){return !api.lost&&ready()};
  api.gl=gl;
  return api;
}
window.DSReboot={figure:figure,pose:pose,rods:rods,CODE:CODE,axes:axes,bend:bend,
  size:{HW:HW,SW:SW,TOR:TOR,NECK:NECK,HEAD:HEAD,HEADR:HEADR,ARM:ARM,LEG:LEG,FOOT:FOOT},
  v:{add:add,sub:sub,dot:dot,mul:mul,cross:cross,size:size,unit:unit,mix:mix,clamp:clamp,smooth:smooth}};
})();
