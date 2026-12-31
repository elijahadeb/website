/* climb.js: what reboot does up there.

   it wants to get to the light. it jumps, and falls on its face. it climbs the laptop, and
   falls. it catches the lamp, and falls right out of the picture and comes apart. then the
   days come off the wall planner, one brick for every day in the log, and it goes up them
   one at a time.

   nothing is recorded. every fall is worked out while you watch, so no two are the same,
   and the stairs are as many bricks as data.js has days. click on it and it falls off. it
   always gets back up. */
(function(){
"use strict";
var R=window.DSReboot;if(!R)return;
var V=R.v,add=V.add,sub=V.sub,dot=V.dot,mul=V.mul,unit=V.unit,cross=V.cross,size=V.size,mix=V.mix,clamp=V.clamp,smooth=V.smooth;
var HL=0,HR=1,SL=2,SR=3,NK=4,TIP=5,AL=6,AR=9,LL=12,LR=15,N=18;
var DESK=.75, EDGE=.765;                                    /* how high the desk is, and where it ends */

/* ------------------------------------------------------------------------ falling
   eighteen points, held apart by fixed lengths. gravity is gentler than ours: at its
   size it would hit the desk before you had time to feel sorry for it */
var G=2.9;
function body(S){
  var B={p:new Float64Array(N*3),v:new Float64Array(N*3),goal:new Float64Array(N*3),gv:new Float64Array(N*3),
    grip:new Float64Array(N),weld:[1,1,1,1,1],pins:{},pinned:{},hit:0,hitAt:null,S:S,boxes:[],floor:null};
  var p=B.p,v=B.v,was=new Float64Array(N*3),pre=new Float64Array(N*3),nor=new Float64Array(N*3),on=new Uint8Array(N);
  var D=R.size,W=[],i;
  function link(a,b,l){W.push([a,b,l*S])}
  link(HL,HR,2*D.HW);link(SL,SR,2*D.SW);
  var side=Math.hypot(D.TOR,D.SW-D.HW),diag=Math.hypot(D.TOR,D.SW+D.HW);
  link(HL,SL,side);link(HR,SR,side);link(HL,SR,diag);link(HR,SL,diag);link(NK,TIP,D.HEAD);
  [AL,AR].forEach(function(k){link(k,k+1,D.ARM[0]);link(k+1,k+2,D.ARM[1])});
  [LL,LR].forEach(function(k){link(k,k+1,D.LEG[0]);link(k+1,k+2,D.LEG[1])});
  /* what bumps into things: [a, b, how far from a to b, how big] */
  var K=[[HL,HL,0,.0056],[HR,HR,0,.0056],[SL,SL,0,.0058],[SR,SR,0,.0058],[NK,TIP,.53,D.HEADR],[NK,TIP,.12,D.HEADR*1.08],
    [AL+1,AL+1,0,.0030],[AR+1,AR+1,0,.0030],[AL+2,AL+2,0,.0056],[AR+2,AR+2,0,.0056],[AL+1,AL+2,.5,.0056],[AR+1,AR+2,.5,.0056],
    [LL+1,LL+1,0,.0030],[LR+1,LR+1,0,.0030],[LL+2,LL+2,0,.0060],[LR+2,LR+2,0,.0060],[LL+1,LL+2,.5,.0058],[LR+1,LR+2,.5,.0058]]
    .map(function(k){return [k[0],k[1],k[2],k[3]*S,[]]});
  function keep(a,b,l,least){                               /* two points, a length apart (or at least that) */
    a*=3;b*=3;
    var x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2],d=Math.sqrt(x*x+y*y+z*z)+1e-9;
    if(least&&d>l)return;
    d=(d-l)/d*.5;x*=d;y*=d;z*=d;p[a]+=x;p[a+1]+=y;p[a+2]+=z;p[b]-=x;p[b+1]-=y;p[b+2]-=z;
  }
  var ENDS=[AL,AR,LL,LR].map(function(k){return [k,k,0,.0019*S,[]]});    /* where a limb was soldered on, once it isn't */
  var NI=[NK,TIP,SL,SR,HL,HR],NC=[.6,.4,-.775,-.775,.275,.275],NW=0;
  for(i=0;i<6;i++)NW+=NC[i]*NC[i];
  function neck(){                                          /* the head sits on two wires, a little above the chip */
    for(var a=0;a<3;a++){var c=0,j;for(j=0;j<6;j++)c+=NC[j]*p[NI[j]*3+a];c/=NW;for(j=0;j<6;j++)p[NI[j]*3+a]-=NC[j]*c}
  }
  function off(k,nx,ny,nz,d){                               /* pushed out of something by d, along n, with some grip on it */
    var a=k[0]*3,b=k[1]*3,t=k[2],wa=1-t,wb=t,s=wa*wa+wb*wb,m;
    for(m=0;m<2;m++){var i=m?b:a,w=(m?wb:wa)/s;if(!w)continue;
      p[i]+=nx*d*w;p[i+1]+=ny*d*w;p[i+2]+=nz*d*w;
      var x=p[i]-was[i],y=p[i+1]-was[i+1],z=p[i+2]-was[i+2],q=x*nx+y*ny+z*nz;x-=q*nx;y-=q*ny;z-=q*nz;
      var l=Math.sqrt(x*x+y*y+z*z)+1e-9,f=Math.min(1,.62*d*w/l+.02);p[i]-=x*f;p[i+1]-=y*f;p[i+2]-=z*f;
      i/=3;on[i]=1;nor[i*3]=nx;nor[i*3+1]=ny;nor[i*3+2]=nz;
      if(a===b)break}
  }
  function near(k,dt){                                      /* what it could possibly touch before the next look round */
    var a=k[0]*3,b=k[1]*3,t=k[2],x=p[a]+(p[b]-p[a])*t,y=p[a+1]+(p[b+1]-p[a+1])*t,z=p[a+2]+(p[b+2]-p[a+2])*t,l=k[4],n=0;
    var far=k[3]+.05*S+1.6*dt*Math.sqrt(Math.max(v[a]*v[a]+v[a+1]*v[a+1]+v[a+2]*v[a+2],v[b]*v[b]+v[b+1]*v[b+1]+v[b+2]*v[b+2]));
    for(var j=0;j<B.boxes.length;j++){var o=B.boxes[j],dx=x-o[0],dy=y-o[1],dz=z-o[2],r=o[15]+far;if(dx*dx+dy*dy+dz*dz<r*r)l[n++]=o}
    l.length=n;
  }
  function bump(k){
    var a=k[0]*3,b=k[1]*3,t=k[2],r=k[3],x=p[a]+(p[b]-p[a])*t,y=p[a+1]+(p[b+1]-p[a+1])*t,z=p[a+2]+(p[b+2]-p[a+2])*t,j;
    if(z<r)off(k,0,0,1,r-z);
    /* the desk, and past its edge the page itself */
    if(z<EDGE+r&&y<DESK+r){
      var up=DESK+r-y,out=EDGE+r-z;
      if(z<EDGE&&up<=out+.02||up<out)off(k,0,1,0,up);else if(B.floor!==null)off(k,0,0,1,out);
    }
    if(B.floor!==null&&z>=EDGE&&y<B.floor+r)off(k,0,1,0,B.floor+r-y);
    if(B.floor===null&&z>EDGE-.03-r)off(k,0,0,-1,z-EDGE+.03+r);else if(z>.90)off(k,0,0,-1,z-.90);
    for(j=0;j<k[4].length;j++){
      var o=k[4][j],dx=x-o[0],dy=y-o[1],dz=z-o[2];
      if(dx*dx+dy*dy+dz*dz>(o[15]+r)*(o[15]+r))continue;
      var l0=dx*o[6]+dy*o[7]+dz*o[8],l1=dx*o[9]+dy*o[10]+dz*o[11],l2=dx*o[12]+dy*o[13]+dz*o[14];
      var e0=o[3]-Math.abs(l0),e1=o[4]-Math.abs(l1),e2=o[5]-Math.abs(l2);
      if(e0<-r||e1<-r||e2<-r)continue;
      var q0=0,q1=0,q2=0,d;
      if(e0>0&&e1>0&&e2>0){                                 /* it is inside: out by the shortest way */
        if(e1<=e0&&e1<=e2){q1=l1<0?-1:1;d=e1+r}else if(e0<e2){q0=l0<0?-1:1;d=e0+r}else{q2=l2<0?-1:1;d=e2+r}
      }else{
        q0=e0<0?(l0<0?e0:-e0):0;q1=e1<0?(l1<0?e1:-e1):0;q2=e2<0?(l2<0?e2:-e2):0;
        d=Math.sqrt(q0*q0+q1*q1+q2*q2)+1e-9;if(d>r)continue;q0/=d;q1/=d;q2/=d;d=r-d;
      }
      off(k,q0*o[6]+q1*o[9]+q2*o[12],q0*o[7]+q1*o[10]+q2*o[13],q0*o[8]+q1*o[11]+q2*o[14],d);
    }
  }
  function sub_(h,held){
    var i,j,a,k;
    for(i=0;i<N;i++){k=B.grip[i];on[i]=0;
      for(j=0;j<3;j++){a=i*3+j;
        var f=j===1?-G:0;
        v[a]=k>0?(v[a]+h*(f+k*k*(B.goal[a]-p[a])+2*k*B.gv[a]))/(1+2*k*h+k*k*h*h):v[a]+h*f;
        pre[a]=v[a];was[a]=p[a];p[a]+=v[a]*h}}
    for(j=0;j<7;j++){
      for(i=0;i<W.length;i++)keep(W[i][0],W[i][1],W[i][2]);
      if(B.weld[0])keep(AL,SL,0);if(B.weld[1])keep(AR,SR,0);if(B.weld[2])keep(LL,HL,0);if(B.weld[3])keep(LR,HR,0);
      if(B.weld[4]){neck();keep(TIP,SL,.030*S,true);keep(TIP,SR,.030*S,true);keep(NK,SL,.018*S,true);keep(NK,SR,.018*S,true)}
      for(i=0;i<2;i++){                                     /* its hands and feet don't go through it */
        if(B.weld[i]){keep(AL+i*3+2,i?HR:HL,.016*S,true);keep(AL+i*3+2,i?HL:HR,.020*S,true)}
        if(B.weld[2+i])keep(LL+i*3+2,i?SR:SL,.026*S,true)}
      for(i=0;i<K.length;i++)bump(K[i]);
      for(i=0;i<4;i++)if(!B.weld[i])bump(ENDS[i]);
      for(i=0;i<held.length;i++){var q=B.pins[held[i]],o=B.pinned[held[i]]||q;k=held[i]*3;for(a=0;a<3;a++)p[k+a]=o[a]+(q[a]-o[a])*B.way}
    }
    for(i=0;i<N;i++){a=i*3;
      for(j=0;j<3;j++)v[a+j]=(p[a+j]-was[a+j])/h;
      if(on[i]){
        var vn=pre[a]*nor[a]+pre[a+1]*nor[a+1]+pre[a+2]*nor[a+2];
        if(vn<-.18){var now=v[a]*nor[a]+v[a+1]*nor[a+1]+v[a+2]*nor[a+2],b=-.30*vn-Math.max(0,now);
          if(b>0)for(j=0;j<3;j++)v[a+j]+=nor[a+j]*b;
          if(-vn>B.hit){B.hit=-vn;B.hitAt=[p[a],p[a+1],p[a+2]]}}
      }
      var s=1-h*(on[i]?2.2:.25);for(j=0;j<3;j++)v[a+j]*=s;
    }
  }
  B.step=function(dt){
    B.hit=0;var n=Math.max(1,Math.ceil(dt*240)),h=dt/n,held=Object.keys(B.pins),i;
    for(i=0;i<K.length;i++)near(K[i],dt);for(i=0;i<4;i++)near(ENDS[i],dt);
    for(i=1;i<=n;i++){B.way=i/n;sub_(h,held)}
    B.pinned={};held.forEach(function(k){B.pinned[k]=B.pins[k].slice()})};
  B.at=function(i){i*=3;return [p[i],p[i+1],p[i+2]]};
  B.points=function(){var o=[];for(var i=0;i<N;i++)o.push(B.at(i));return o};
  B.speed=function(){var s=0;for(var i=0;i<N*3;i++)s+=v[i]*v[i];return Math.sqrt(s/N)};
  /* a shove: everything at once, or turning about its middle, or one point and what hangs off it */
  B.shove=function(d,spin,at){
    var c=at||B.middle();
    for(var i=0;i<N;i++){var r=sub(B.at(i),c),w=spin?cross(spin,r):[0,0,0];for(var j=0;j<3;j++)v[i*3+j]+=d[j]+w[j]}
  };
  B.middle=function(){return mul(add(add(B.at(HL),B.at(HR)),add(B.at(SL),B.at(SR))),.25)};
  return B;
}


/* ------------------------------------------------------------------------ acting
   a pose is thirty-eight numbers, and every one of them is on a spring: say where they
   should be and they get there in their own time, the arms a little after the body */
var CH={hip:[0,3],yaw:[3,1],lean:[4,1],roll:[5,1],twist:[6,1],az:[7,1],el:[8,1],armL:[9,3],armR:[12,3],legL:[15,3],legR:[18,3],
  footL:[21,3],footR:[24,3],onL:[27,1],onR:[28,1],handL:[29,3],handR:[32,3],holdL:[35,1],holdR:[36,1],bow:[37,1]}, NCH=38;
function actor(S){
  var x=new Float64Array(NCH),y=new Float64Array(NCH),g=new Float64Array(NCH),w=new Float64Array(NCH),z=new Float64Array(NCH);
  var A={S:S,x:x,y:y,see:null},D=R.size,n;
  function each(o,fn){for(var k in o){var c=CH[k],v=o[k];for(var i=0;i<c[1];i++)fn(c[0]+i,c[1]>1?v[i]:v,k)}}
  /* its usual tempers: the body is quick, the head a little late, the arms loose */
  var MOOD={hip:[24,.85],yaw:[15,.8],lean:[16,.7],roll:[15,.6],twist:[14,.6],az:[13,.72],el:[13,.72],armL:[17,.5],armR:[16,.5],legL:[24,.8],legR:[24,.8],
    footL:[60,1],footR:[60,1],onL:[34,1],onR:[34,1],handL:[40,1],handR:[40,1],holdL:[26,1],holdR:[26,1],bow:[14,1]};
  A.mood=function(o){for(var k in o||MOOD){var c=CH[k],m=(o||MOOD)[k];for(var i=0;i<c[1];i++){w[c[0]+i]=m[0];z[c[0]+i]=m[1]}}};
  A.mood();
  A.to=function(o,f,d){each(o,function(i,v,k){
    if(k==="yaw")v=x[i]+Math.atan2(Math.sin(v-x[i]),Math.cos(v-x[i]));          /* turn the short way */
    g[i]=v;if(f){w[i]=f;z[i]=d===undefined?.8:d}})};
  A.set=function(o,vel){each(o,function(i,v){g[i]=x[i]=v;y[i]=0});if(vel)each(vel,function(i,v){y[i]=v})};
  A.get=function(k){var c=CH[k];return c[1]>1?Array.prototype.slice.call(x,c[0],c[0]+3):x[c[0]]};
  A.goal=function(k){var c=CH[k];return c[1]>1?Array.prototype.slice.call(g,c[0],c[0]+3):g[c[0]]};
  A.kick=function(o){each(o,function(i,v){y[i]+=v})};
  A.step=function(dt){
    if(A.see){
      var t=typeof A.see==="function"?A.see():A.see,a=R.axes(x[3],x[4],x[5]),d=t&&sub(t,add([x[0],x[1],x[2]],a[1],.062*S));
      if(d){var fx=dot(d,a[2]),rx=dot(d,a[0]),ux=dot(d,a[1]);
        g[7]=clamp(Math.atan2(rx,fx),-1.5,1.5);g[8]=clamp(Math.atan2(ux,Math.sqrt(fx*fx+rx*rx)),-.95,1.45)}
    }
    for(var k=0,h=dt/3;k<3;k++)for(n=0;n<NCH;n++){
      y[n]=(y[n]+h*w[n]*w[n]*(g[n]-x[n]))/(1+2*z[n]*w[n]*h+w[n]*w[n]*h*h);x[n]+=y[n]*h}
  };
  A.follow=function(B){
    var h=mul(add(B.at(HL),B.at(HR)),.5),c=mul(add(B.at(SL),B.at(SR)),.5),U=unit(sub(c,h)),X=unit(sub(add(B.at(HR),B.at(SR)),add(B.at(HL),B.at(SL)))),F=unit(cross(X,U));
    var yaw=Math.atan2(F[0],F[2]),lean=-Math.asin(clamp(F[1],-1,1)),a=R.axes(yaw,lean,0);
    [h[0],h[1],h[2],yaw,lean,Math.atan2(-dot(X,a[1]),dot(X,a[0]))].forEach(function(v,i){x[i]=g[i]=v;y[i]=0});
  };
  A.points=function(){
    var a=R.axes(x[3],x[4],x[5]),b=R.axes(x[3]+x[6],x[4],x[5]),X=a[0],U=a[1],F=a[2],hip=[x[0],x[1],x[2]],o={hip:hip,yaw:x[3],lean:x[4],roll:x[5],twist:x[6],look:[x[7],x[8]],arm:[],leg:[]};
    var chest=add(hip,U,D.TOR*S);
    [0,1].forEach(function(i){
      var s=i?1:-1,r=add(chest,b[0],s*D.SW*S),n=(D.ARM[0]+D.ARM[1])*S,c=9+i*3,e=add(add(add(r,b[0],s*x[c]*n),b[1],x[c+1]*n),b[2],x[c+2]*n);
      o.arm[i]={to:mix(e,[x[29+i*3],x[30+i*3],x[31+i*3]],x[35+i])};
      r=add(hip,X,s*D.HW*S);n=(D.LEG[0]+D.LEG[1])*S;c=15+i*3;e=add(add(add(r,X,s*x[c]*n),U,x[c+1]*n),F,x[c+2]*n);
      o.leg[i]={to:mix(e,[x[21+i*3],x[22+i*3],x[23+i*3]],x[27+i]),pole:add(add(mul(F,1-.8*x[37]),X,s*(.22+x[37])),U,.25*x[37])};
    });
    return R.pose(o,S);
  };
  return A;
}

/* ------------------------------------------------------------------- on the stage */
var RED=[1,.085,.025], AMBER=[1,.40,.05], GREEN=[.10,1,.30];
var MARK=[.40,.078,.055], REST=[.25,.30,.40], CREAM=[.86,.78,.60];
window.DSClimb=function(room,opt){
var cv=opt.canvas,easel=opt.easel,fig=opt.body||R.figure(cv);if(!fig)return null;
var api={},view="",S=1.2,A=null,B=null,geo=null;
var script=null,sides=[],raf=0,last=0,slow=1,loosely=false,pts=null,prev=null,slip=null,slipT=0;
var led={c:RED.slice(),l:0,to:0,want:RED,fl:0,now:0},dim=0,dimTo=0,t0=0,time=0,front=false;
var fell=0,resting=false,told=false,seen=true,shown=false,quiet=0;
var W=1,H=1,pix=0,able=room.pacer(30),bench=null,guide={},cord=null,grab=null,adrift=false;

/* ------------------------------------------------------------------ the lie of the land */
function lay(){
  view=room.view()||"wide";var tall=view==="tall";S=tall?1.5:1.2;
  A=actor(S);B=body(S);
  var bx=room.boxes(),lid=bx[1],X=lid.slice(6,9),Y=lid.slice(9,12),Z=lid.slice(12,15);
  geo={tall:tall,bx:bx,wall:bx.map(function(b){return b.concat(Math.hypot(b[3],b[4],b[5]))}),
    /* the top edge of the laptop: 0..1 along it. and a spot in front of its glass, up from the bottom */
    lid:function(u,up){return add(add(add(lid.slice(0,3),X,(u*2-1)*lid[3]),Y,lid[4]),[0,1,0],up||0)},
    glass:function(u,v,off){return room.screen(u,v,off)},
    face:Math.atan2(-Z[0],-Z[2]),out:Math.atan2(Z[0],Z[2]),
    start:tall?[-.27,.43]:[-.315,.42],seat:tall?.66:.70,
    x0:tall?-.555:-.645,x1:tall?-.185:-.205,back:.166,rise:tall?.285:.33};
  B.boxes=geo.wall.slice();
  bench=null;
}
function ground(x,z,below){
  if(z>=EDGE)return B.floor===null?DESK:B.floor;
  var y=DESK;
  for(var i=0;i<B.boxes.length;i++){var b=B.boxes[i];if(b[10]<.99)continue;          /* only what lies flat */
    var dx=x-b[0],dz=z-b[2],a=Math.abs(dx*b[6]+dz*b[8]),c=Math.abs(dx*b[12]+dz*b[14]),t=b[1]+b[4];
    if(a<b[3]+.004&&c<b[5]+.004&&t>y&&t<(below||1.05))y=t}
  return y;
}

/* ------------------------------------------------------------------ small movements
   scripts are generators: each yield is a frame, and gives back how long it was */
function* wait(s){var t=0;while(t<s)t+=yield}
function* over(s,fn){var t=0;while(t<s){fn(t/s);t+=yield}fn(1)}
function* until(fn,most){var t=0;while(!fn()&&t<most)t+=yield}
function also(g){sides.push(g)}
function ease(k){return k*k*(3-2*k)}
var SOLE=.0050;
function foot(i,x,z,yaw,wide,y){var s=i?1:-1,q=(wide||.0125)*S,a=x+Math.cos(yaw)*s*q,c=z-Math.sin(yaw)*s*q;return [a,(y===undefined?ground(a,c):y)+SOLE*S,c]}
function plant(x,z,yaw,wide,y){A.to({footL:foot(0,x,z,yaw,wide,y),footR:foot(1,x,z,yaw,wide,y),onL:1,onR:1})}
var EASY={armL:[.26,-.90,.10],armR:[.26,-.90,.10],legL:[.10,-.97,.02],legR:[.10,-.97,.02],holdL:0,holdR:0,bow:0,roll:0,twist:0};
function stand(x,z,yaw,y){
  var top=y===undefined?ground(x,z):y;
  plant(x,z,yaw,.0125,y);A.to({hip:[x,top+.0535*S,z],yaw:yaw,lean:0});A.to(EASY);
}
/* step out: x, z where to, o.pace seconds a step, o.stride how far, o.lean */
function* walk(x,z,o){
  o=o||{};
  var a=A.get("hip"),dx=x-a[0],dz=z-a[2],d=Math.hypot(dx,dz),len=(o.stride||.052)*S,n=Math.max(1,Math.round(d/len)),yaw=Math.atan2(dx,dz),T=o.pace||.17,i;
  var side=o.first||0,F=[A.get("footL"),A.get("footR")],lean=o.lean===undefined?.16:o.lean;
  A.to({yaw:yaw,lean:lean,onL:1,onR:1,holdL:0,holdR:0},16,.8);A.mood({hip:[30,.9]});
  for(i=1;i<=n;i++){
    var k=Math.min(1,(i+(i<n?.5:0))/n),me=side?"footR":"footL",from=F[side],to=foot(side,a[0]+dx*k,a[2]+dz*k,yaw),hop=(o.lift||.011)*S+Math.max(0,to[1]-from[1])*.6;
    var h0=A.get("hip"),h1=[a[0]+dx*i/n,0,a[2]+dz*i/n],low=Math.min(F[1-side][1],to[1]),t=0;
    var sw=(o.swing||.62)*(side?1:-1);
    A.to({armL:[.24,-.72,sw],armR:[.24,-.72,-sw],roll:(side?1:-1)*.05,twist:sw*.28,lean:lean+.03*(i%2)});
    while(t<T){
      t+=yield;var q=Math.min(1,t/T),e=ease(q),f=mix(from,to,e);f[1]+=Math.sin(Math.PI*Math.min(1,q*1.06))*hop;
      var s={};s[me]=f;A.set(s);
      A.to({hip:[h0[0]+(h1[0]-h0[0])*q,low+(.0445+.0052*Math.sin(Math.PI*q))*S,h0[2]+(h1[2]-h0[2])*q]});
    }
    F[side]=to;side=1-side;
  }
  /* bring the other foot up beside it */
  if(!o.go){
    var last=side?"footR":"footL",p=F[side],e_=foot(side,x,z,yaw);
    A.to(EASY);A.to({hip:[x,ground(x,z)+.0535*S,z],lean:0});
    yield* over(T*.8,function(k){var f=mix(p,e_,ease(k)),s={};f[1]+=Math.sin(Math.PI*k)*.008*S;s[last]=f;A.set(s)});
    A.mood({hip:[24,.85]});
  }
}
/* bend at the knees, arms back */
function* crouch(t,o){
  o=o||{};var h=A.goal("hip"),y=h[1];h[1]-=(o.deep||.020)*S;
  A.to({hip:h,lean:o.lean===undefined?.55:o.lean,armL:[.30,-.62,-.72],armR:[.30,-.62,-.72]},o.quick?26:17,.85);
  yield* wait(t);h[1]=y;return y;
}
/* leave the ground. hips from where they are to p, clearing the higher end by up. lands on whatever feet say */
function* hop(p,yaw,o){
  o=o||{};
  var a=A.get("hip"),up=(o.up===undefined?.022:o.up)*S,top=Math.max(a[1],p[1])+up,vy=Math.sqrt(2*G*(top-a[1])),T=(vy+Math.sqrt(2*G*(top-p[1])))/G;
  var vx=(p[0]-a[0])/T,vz=(p[2]-a[2])/T,t=0,put=false,y=o.y;
  A.to({onL:0,onR:0},46,1);A.to({yaw:yaw,lean:o.lean||.10},20,.8);
  A.to({legL:o.legs||[.14,-.86,-.22],legR:o.legs||[.14,-.86,-.22],armL:o.arms||[.52,.50,.40],armR:o.arms||[.52,.50,.40]},20,.6);
  var end=T*(o.stop||1);
  while(t<end){
    t=Math.min(end,t+(yield));
    A.set({hip:[a[0]+vx*t,a[1]+vy*t-.5*G*t*t,a[2]+vz*t]},{hip:[vx,vy-G*t,vz]});
    if(o.along)o.along(t/T);
    if(!put&&!o.limp&&t>T*.55){put=true;                              /* feel for the ground */
      if(!o.feet){A.set({footL:foot(0,p[0],p[2],yaw,.0135,y),footR:foot(1,p[0],p[2],yaw,.0135,y)});A.to({onL:1,onR:1},22,1);A.to({legL:[.16,-.95,.08],legR:[.16,-.95,.08]},22,.8)}
      else o.feet()}
  }
  if(o.limp)return;
  var fall=vy-G*T;
  A.mood({hip:[21,.5]});A.set({hip:p},{hip:[vx*.25,fall*.62,vz*.25]});
  A.to({hip:[p[0],p[1],p[2]],lean:.02});if(!o.keep)A.to({armL:EASY.armL,armR:EASY.armR,lean:.05},13,.5);
}
/* hop on to a spot, feet and all */
function* onto(x,z,yaw,o){o=o||{};yield* crouch(o.crouch||.13,{quick:true,deep:o.deep||.016});yield* hop([x,(o.y===undefined?ground(x,z,o.below):o.y)+.0535*S,z],yaw,o);yield* wait(o.settle===undefined?.12:o.settle)}

/* ------------------------------------------------------------------ letting go of itself */
function limp(grip){                                        /* from acting to falling, keeping whatever speed it had */
  if(!loosely){
    var q=pts||A.points();
    for(var i=0;i<N;i++)for(var j=0;j<3;j++){B.p[i*3+j]=q[i][j];B.v[i*3+j]=prev?clamp((q[i][j]-prev.p[i][j])/prev.dt,-4,4):0}
    loosely=true;
  }
  A.to({onL:0,onR:0,holdL:0,holdR:0},40,1);                  /* nothing to stand on, nothing to hold on to */
  adrift=true;hold(grip||0);
}
function hold(k,only){for(var i=0;i<N;i++)if(!only||only.indexOf(i)>=0)B.grip[i]=k}
function firm(){                                            /* and back. what is left of the difference fades out */
  if(!loosely)return;
  var q=B.points(),a=A.points();slip=q.map(function(p,i){return sub(p,a[i])});slipT=1;loosely=adrift=false;B.pins={};B.weld=[1,1,1,1,1];
}
/* which way its head should point, going by how it is really lying. with far to turn it goes round by
   the top, because the short way might be through its own chest */
function facing(there){
  var U=unit(sub(add(B.at(SL),B.at(SR)),add(B.at(HL),B.at(HR)))),X=unit(sub(add(B.at(HR),B.at(SR)),add(B.at(HL),B.at(SL)))),az=A.get("az"),el=A.get("el");
  var g=add(add(mul(cross(X,U),Math.cos(el)*Math.cos(az)),X,Math.cos(el)*Math.sin(az)),U,Math.sin(el));
  return there?g:unit(add(g,U,Math.max(0,.3-dot(unit(sub(B.at(TIP),B.at(NK))),g))*1.6));
}
/* from facing one way to facing another, up and over */
function nod(a,b,k){return unit(add(mix(a,b,k),Math.abs(a[1]-b[1])>1.2?[0,0,1]:[0,1,0],Math.sin(Math.PI*k)*(.5-.5*dot(a,b))))}
/* the head turns about the spot where its wires hold it */
function head(d,q){var m=mix(d[NK],d[TIP],.4);d[NK]=add(m,q,-.4*R.size.HEAD*S);d[TIP]=add(m,q,.6*R.size.HEAD*S);return d}
/* and that spot, on the chip as it is really sitting */
function socket(){var c=mul(add(B.at(SL),B.at(SR)),.5),p=[];p[NK]=p[TIP]=add(c,sub(c,mul(add(B.at(HL),B.at(HR)),.5)),.55);return head(p,facing(true))}
function* settle(most){yield* until(function(){return B.speed()<.10},most||.8)}
/* up off the floor, whichever way it landed */
function* getup(yaw,o){
  o=o||{};
  var x=unit(sub(add(B.at(HR),B.at(SR)),add(B.at(HL),B.at(SL)))),u=unit(sub(add(B.at(SL),B.at(SR)),add(B.at(HL),B.at(HR)))),f=cross(x,u),c=B.middle();
  var front=f[1]<.15,d=front?u:mul(u,-1),l=Math.hypot(d[0],d[2]);
  var way=l>.25?Math.atan2(d[0],d[2]):Math.atan2(f[0],f[2]),fx=Math.sin(way),fz=Math.cos(way),gx=Math.cos(way),gz=-Math.sin(way);
  var y=ground(c[0],c[2],c[1]+.02),hx=c[0]-fx*.016*S,hz=c[2]-fz*.016*S;
  function flat(a,b){return [c[0]+fx*a*S+gx*b*S,y+.0052*S,c[2]+fz*a*S+gz*b*S]}
  /* hands under it, and push */
  adrift=false;A.mood();
  A.set({hip:[hx,y+(front?.020:.012)*S,hz],yaw:way,lean:front?1.25:.10,roll:0,twist:0,az:0,el:front?-.2:.1,armL:EASY.armL,armR:EASY.armR,legL:[.2,-.6,.4],legR:[.2,-.6,.4],bow:.35,
    footL:flat(front?-.034:.030,-.015),footR:flat(front?-.034:.030,.015),onL:1,onR:1,handL:flat(front?.040:-.022,-.030),handR:flat(front?.040:-.022,.030),holdL:1,holdR:1});
  yield* over(o.slow||.42,function(k){hold(3+k*k*24)});
  A.to({hip:[c[0]-fx*.002*S,y+.034*S,c[2]-fz*.002*S],lean:front?.95:.55,footL:flat(-.010,-.014),footR:flat(-.006,.014)},15,.9);
  yield* over(.26,function(k){hold(27+k*18)});
  firm();
  A.to({holdL:0,holdR:0},16,1);stand(c[0],c[2],yaw===undefined?way:yaw);A.to({hip:[c[0],y+.0535*S,c[2]]},13,.62);A.to({lean:0},11,.6);
  yield* wait(o.rest===undefined?.34:o.rest);
  A.mood();
}

/* hanging from an edge, and getting over it. at(across, down, out) is a spot on the face of it, in its own sizes */
function* heave(at,face,top,o){
  var t=o.fast?.72:1,n=o.tries||(o.fast?3:4),i;
  function feet(l,r){A.to({footL:at(-.0143,l,.0065),footR:at(.0143,r,.0065)},30,1)}
  A.mood({hip:[13,.8]});A.to({hip:at(0,.083,.024),yaw:face,lean:o.lean,el:1.1,onL:1,onR:1});feet(.124,.128);yield* wait((o.fast?.05:.24)*t);
  for(i=0;i<n;i++){var k=(i+1)/n,h=.083-.064*k;                                                       /* scrabble */
    A.to({hip:at(0,h,.022),roll:(i%2?1:-1)*.10,el:.9});feet(h+(i%2?.040:.020),h+(i%2?.020:.040));A.kick({hip:[0,-.05*S,0]});yield* wait((o.fast?.085:.12)*t)}
  /* belly over the edge, a knee up, and stand */
  A.to({hip:add(at(0,.004,.012),[0,.006*S,0]),lean:1.05,roll:.16,el:.2,bow:.8},16,.85);feet(.034,.046);yield* wait(.15*t);
  A.to({footR:foot(1,top[0],top[2],face,.015,top[1]),hip:[top[0],top[1]+.022*S,top[2]],lean:.95,roll:-.10},19,.85);yield* wait(.15*t);
  A.to({footL:foot(0,top[0],top[2],face,.013,top[1]),footR:foot(1,top[0],top[2],face,.013,top[1]),hip:[top[0],top[1]+.034*S,top[2]],roll:0,holdL:0,holdR:0},19,.85);yield* wait(.13*t);
  A.mood();A.to(EASY);A.to({hip:[top[0],top[1]+.0535*S,top[2]],lean:0,armL:[.85,.10,.1],armR:[.85,.10,.1],el:.1},14,.6);yield* wait(.20*t);
}
/* up the front of the laptop: jump, catch the top edge, feet going on the glass, over */
function* scale(u,o){
  o=o||{};
  var l=geo.bx[1],wide=2*l[3],face=geo.face,t=o.fast?.72:1,s,hang;
  function at(x,down,out){return add(add(geo.lid(u+x*S/wide),l.slice(9,12),-down*S),l.slice(12,15),out*S)}
  s=at(0,l[4]*2/S-.004,.036);
  A.see=null;A.to({az:0,el:.6});
  yield* walk(s[0],s[2],{pace:o.fast?.11:.15,lean:o.fast?.3:.16});
  A.to({yaw:face,el:.9});plant(s[0],s[2],face);yield* wait(.16*t);
  if(o.cursor)yield* o.cursor();
  A.to({handL:at(-.026,.001,.002),handR:at(.026,.001,.002)});
  yield* crouch(.17*t,{deep:.018,lean:.16});
  A.to({holdL:1,holdR:1},19,1);
  hang=at(0,.083,.024);if(hang[1]<A.get("hip")[1])hang[1]=A.get("hip")[1]+.004;
  yield* hop(hang,face,{up:.010,lean:.30,arms:[.10,.97,.18],legs:[.12,-.95,-.05],feet:function(){}});
  yield* heave(at,face,geo.lid(u),{fast:o.fast,lean:.30});
}
/* about face, on seven millimetres of lid */
function* turnabout(u,yaw){
  var p=geo.lid(u);yield* crouch(.10,{deep:.010,lean:.1,quick:true});
  yield* hop([p[0],p[1]+.0535*S,p[2]],yaw,{up:.012,y:p[1],lean:0,arms:[.80,.30,.1],legs:[.12,-.92,0]});
}
function* wobble(s){                                        /* and staying on it */
  var t=0;while(t<s){t+=yield;var k=Math.sin(t*9.5)*Math.exp(-t*1.1);A.to({roll:k*.17,lean:Math.cos(t*7)*.09*Math.exp(-t),armL:[.86,.10+k*.55,.12],armR:[.86,.10-k*.55,.12]})}
  A.to({roll:0,lean:0});
}

/* ------------------------------------------------------------------ the lamp, when it is ours to swing */
var HOOK=[room.home[0],2.2,room.home[2]],LONG=HOOK[1]-room.home[1];
function takeLamp(){
  if(!cord){cord={p:room.light().lamp.slice(),v:[0,0,0],drag:.10,down:0};if(opt.borrow)opt.borrow(true)}
  cord.to=null;return cord}
function giveLamp(){if(cord){cord=null;room.drop();if(opt.borrow)opt.borrow(false)}}
function swing(dt){
  var c=cord,p=c.p,v=c.v,i;
  if(c.to){for(i=0;i<3;i++){v[i]=(v[i]+dt*c.k*c.k*(c.to[i]-p[i]))/(1+2*c.k*dt+c.k*c.k*dt*dt);p[i]+=v[i]*dt}}
  else{
    for(i=0;i<3;i+=2){v[i]+=-(p[i]-HOOK[i])*14*dt;v[i]*=Math.exp(-c.drag*dt);p[i]+=v[i]*dt}
    c.hang=(c.hang||0)+((c.down||0)-(c.hang||0))*Math.min(1,dt*9);
    var dx=p[0]-HOOK[0],dz=p[2]-HOOK[2],l=LONG+c.hang,y=HOOK[1]-Math.sqrt(Math.max(.01,l*l-dx*dx-dz*dz));v[1]=(y-p[1])/dt;p[1]=y;
  }
  room.put(p,v);
}
function lead(p,k){takeLamp();cord.to=p;cord.k=k||6}         /* it can be led somewhere, too */
function lampNow(){return cord?cord.p:room.light().lamp}

/* ------------------------------------------------------------------ in pieces, and out of them */
var LIMB=[[AL,AL+1,AL+2],[AR,AR+1,AR+2],[LL,LL+1,LL+2],[LR,LR+1,LR+2],[NK,TIP]],CHIP=[HL,HR,SL,SR];
function rnd(a,b){return a+(b-a)*Math.random()}
function nudge(ids,d){ids.forEach(function(i){for(var j=0;j<3;j++)B.v[i*3+j]+=d[j]})}
function shatter(k){
  limp(0);B.weld=[0,0,0,0,0];
  var c=B.middle();
  LIMB.forEach(function(l,i){var m=mul(add(B.at(l[0]),B.at(l[l.length-1])),.5),d=unit(sub(m,c));
    nudge(l,[d[0]*k*rnd(.5,1)+rnd(-.1,.1),rnd(.25,.55)*k,d[2]*k*.35]);nudge([l[l.length-1]],[rnd(-.5,.5)*k,rnd(0,.4)*k,rnd(-.2,.2)*k])});
  led.to=0;led.fl=0;
}
/* the light in it catches, goes, and catches */
function* catching(c){
  led.want=c||RED;led.c=led.want.slice();
  var s=[.5,.05,0,.08,.35,.05,0,.17,.7,.07,.15,.08,.55,.06];
  for(var i=0;i<s.length;i+=2){led.to=s[i];led.l=s[i];yield* wait(s[i+1])}
}
/* one part on its way: from where it lay, up and over, to where it goes. k of the way there, and all in one piece */
function home(p,q,k,up){
  var e=ease(k),o=[add(mix(p[0],q[0],e),[0,Math.sin(Math.PI*k)*up*S,0])];
  for(var i=1;i<p.length;i++){var d=sub(q[i],q[i-1]);o.push(add(o[i-1],nod(unit(sub(p[i],p[i-1])),unit(d),e),size(d)))}
  return o;
}
/* the chip is stiff, so it turns: four corners, k of the way from how they lie to how they should, the short way round */
function turned(p,q,k){
  function lie(p){var X=unit(sub(add(p[1],p[3]),add(p[0],p[2]))),U=unit(sub(add(p[2],p[3]),add(p[0],p[1])));return [X,U,cross(X,U)]}
  function mid(p){return mul(add(add(p[0],p[1]),add(p[2],p[3])),.25)}
  var a=lie(p),b=lie(q),n=[0,0,0],m=n,c=-1,e=ease(k),o=mid(p),at=add(mix(o,mid(q),e),[0,Math.sin(Math.PI*k)*.007*S,0]),i;
  for(i=0;i<3;i++){c+=dot(a[i],b[i]);n=add(n,cross(a[i],b[i]));var h=add(a[i],b[i]);if(size(h)>size(m))m=h}
  if(size(n)<.2&&c<0)n=m;                                   /* right about, so any way round is the short one */
  n=unit(n);c=Math.acos(clamp(c/2,-1,1))*e;
  return p.map(function(v){v=sub(v,o);return add(at,add(add(mul(v,Math.cos(c)),cross(n,v),Math.sin(c)),n,dot(n,v)*(1-Math.cos(c))))});
}
function carried(l,p){l.forEach(function(j,i){B.pins[j]=p[i]})}
function let_(l){also((function*(){l.forEach(function(j){delete B.pins[j]})})())}      /* go of it, once it is there */
function on(i,l){B.weld[i]=1;struck(B.at(l[0]),0,true);let_(l)}
/* parts find their way back, one after another, the head last */
function* mend(yaw,quick){
  var c=B.middle(),y=ground(c[0],c[2],c[1]+.03),q=quick?.6:1,i;
  c[2]=Math.min(c[2],(c[2]>EDGE?.90:B.floor===null?EDGE-.03:9)-.060*S);         /* far enough in for its legs to have somewhere to go */
  var F=[Math.sin(yaw),0,Math.cos(yaw)],X=[Math.cos(yaw),0,-Math.sin(yaw)];
  function by(a,b,h){return [c[0]+F[0]*a*S+X[0]*b*S,y+h*S,c[2]+F[2]*a*S+X[2]*b*S]}
  guide={};adrift=false;hold(0);
  /* the head comes to first, and has a look for the rest of itself */
  var n=B.at(NK),flat=y+R.size.HEADR*1.05*S,to=unit([c[0]-n[0]+.001,.03,c[2]-n[2]]);
  function face(d,up){n=B.at(NK);n[1]=flat;guide[NK]=n;guide[TIP]=add(n,unit([d[0],up,d[2]]),R.size.HEAD*S)}
  hold(9,[NK,TIP]);face([.3*F[0]+.7*X[0],0,F[2]],.35);yield* wait(.26*q);
  face(to,.10);yield* wait(.24*q);
  /* sat up, legs out in front, the way you do when you aren't sure what happened */
  A.mood();A.see=null;
  A.set({hip:by(0,0,.0062),yaw:yaw,lean:-.06,roll:0,twist:0,az:0,el:-.3,armL:[.42,-.72,.25],armR:[.42,-.72,.25],legL:[.24,-.02,.95],legR:[.24,-.02,.95],
    onL:0,onR:0,holdL:0,holdR:0,bow:.2});
  face([X[0]*.2+F[0],0,X[2]*.2+F[2]],.75);
  var lay0=CHIP.map(B.at),sat=A.points();
  yield* over(.34*q,function(k){carried(CHIP,turned(lay0,CHIP.map(function(j){return sat[j]}),k))});
  hold(18,CHIP);let_(CHIP);
  var left=4,t=0,go=[2,3,0,1],from=[];
  while(left){t+=yield;
    go.forEach(function(i,n){
      if(i<0)return;var l=LIMB[i],k=Math.min(1,(t-n*.10*q)/(.44*q));if(k<0)return;
      var p=A.points(),c=[SL,SR,HL,HR][i],d=sub(B.at(c),p[c]);                 /* to the corner it came off, wherever that is by now */
      from[i]=from[i]||l.map(B.at);carried(l,home(from[i],l.map(function(j){return add(p[j],d)}),k,.022));
      if(k<1)return;
      on(i,l);hold(18,l);go[n]=-1;left--;
      nudge(CHIP,[rnd(-.05,.05),.12,rnd(-.05,.05)]);led.l=Math.min(1.6,led.l+.5)})}
  yield* wait(.07*q);
  /* and it puts its head on */
  var h0=[B.at(NK),B.at(TIP)];guide={};
  yield* over(.36*q,function(k){var p=socket();carried(LIMB[4],home(h0,[p[NK],p[TIP]],k,.034))});
  on(4,LIMB[4]);led.l=2.2;led.to=1;nudge(CHIP,[0,-.12,0]);
  hold(20);yield* over(.14,function(k){hold(20+k*24)});
  firm();
  /* is everything there? a shake of the head */
  yield* wait(.10);A.to({az:.55,el:.05},19,.6);yield* wait(.12);A.to({az:-.5},19,.6);yield* wait(.13);A.to({az:0,el:-.55},14,.7);yield* wait((quick?.05:.22));
}
/* from sitting to its feet */
function* up(yaw){
  var h=A.get("hip"),x=h[0],z=h[2],y=ground(x,z,h[1]+.01),F=[Math.sin(yaw),0,Math.cos(yaw)];
  A.set({footL:pts[LL+2],footR:pts[LR+2]});                 /* from where its feet are, not from where they last stood */
  A.to({yaw:yaw,lean:.75,el:.2,armL:[.30,-.75,-.45],armR:[.30,-.75,-.45],bow:.3},17,.8);
  plant(x+F[0]*.016*S,z+F[2]*.016*S,yaw,.014,y);yield* wait(.15);
  A.to({hip:[x+F[0]*.010*S,y+.026*S,z+F[2]*.010*S]},17,.85);yield* wait(.15);
  A.to({hip:[x+F[0]*.016*S,y+.0535*S,z+F[2]*.016*S],lean:0},12,.55);A.to(EASY);yield* wait(.30);A.mood();
}
/* on the edge of the laptop, feet over the side */
function* sit(u){
  var p=geo.lid(u),e=.030*S/(2*geo.bx[1][3]);
  A.mood();A.to({hip:[p[0],p[1]+.022*S,p[2]],lean:.55,armL:[.35,-.75,-.40],armR:[.35,-.75,-.40]},15,.85);yield* wait(.16);
  A.to({handL:geo.lid(u-e,.004),handR:geo.lid(u+e,.004),holdL:1,holdR:1},18,1);
  A.to({onL:0,onR:0},16,1);A.to({hip:add(p,[Math.sin(geo.out)*.004,.0066*S,Math.cos(geo.out)*.004]),yaw:geo.out,lean:-.04,roll:0,twist:0,bow:0},15,.7);
  A.to({legL:[.20,-.58,.52],legR:[.20,-.58,.52]},12,.45);yield* wait(.45);
}
/* along the top of the laptop, one foot in front of the other */
function* tightrope(u0,u1,o){
  var n=Math.max(2,Math.round(Math.abs(u1-u0)*2*geo.bx[1][3]/(.034*S))),dir=u1>u0?1:-1,yaw=geo.out+dir*Math.PI/2,T=(o&&o.pace)||.13,F,i,side=0;
  A.see=null;A.to({yaw:yaw,lean:.10,el:-.25,az:0,armL:[.92,.12,0],armR:[.92,.12,0]},15,.7);
  F=[A.get("footL"),A.get("footR")];
  for(i=1;i<=n;i++){
    var a=geo.lid(u0+(u1-u0)*(i-1)/n),b=geo.lid(u0+(u1-u0)*i/n),q=geo.lid(u0+(u1-u0)*Math.min(1,(i+.5)/n)),me=side?"footR":"footL",from=F[side],to=[q[0],q[1]+SOLE*S,q[2]],t=0;
    A.to({roll:(side?1:-1)*.10,armL:[.90,.12+(side?.4:-.2),0],armR:[.90,.12+(side?-.2:.4),0]});
    while(t<T){t+=yield;var k=Math.min(1,t/T),f=mix(from,to,ease(k)),s={};f[1]+=Math.sin(Math.PI*k)*.012*S;s[me]=f;A.set(s);
      A.to({hip:[a[0]+(b[0]-a[0])*k,b[1]+(.0475+.004*Math.sin(Math.PI*k))*S,a[2]+(b[2]-a[2])*k]})}
    F[side]=to;side=1-side;
  }
  A.to({roll:0,lean:0});
}

/* something hit something */
function struck(p,k,solder){
  var i,c,n=solder?6:Math.min(9,Math.round(k*6));
  if(p[2]<EDGE)for(i=0;i<n;i++){                             /* sparks where it is mended, dust where it lands */
    c=solder?[1,rnd(.45,.8),rnd(.1,.3)]:mul([.40,.25,.15],rnd(.7,1.5));
    bit(add(p,[rnd(-.006,.006),solder?0:-.004,rnd(-.004,.006)]),[rnd(-.35,.35)*(solder?1:k*.7),rnd(.12,.5)*(solder?1.1:k*.6),rnd(-.1,.2)],solder?.0045:rnd(.004,.008),c,solder?rnd(.16,.36):rnd(.3,.6),solder)}
  if(p[2]>=EDGE&&!solder&&opt.onland)opt.onland(room.project(p)[0],k);
}

/* ------------------------------------------------------------------ keeping it all moving */
function step(dt){
  dt*=slow;time+=dt;
  var i,d;
  if(cord)swing(dt);
  if(grab)grab();
  for(i=0;i<sides.length;i++)if(sides[i].next(dt).done)sides.splice(i--,1);
  if(script){d=script.next(dt);if(d.done)script=null}
  A.step(dt);if(loosely&&adrift)A.follow(B);
  var a=A.points();
  if(loosely){
    var now=unit(sub(B.at(TIP),B.at(NK))),tip=guide[TIP],q=tip&&unit(sub(tip,guide[NK]));
    if(!tip){if(B.weld[4])head(a,facing())}
    else if(dot(now,q)<.3)tip=add(guide[NK],nod(now,q,.45),R.size.HEAD*S);       /* some of the way, and then the rest */
    for(i=0;i<N;i++){var to=i===TIP&&tip||guide[i]||a[i];
      for(var j=0;j<3;j++){var k=i*3+j;B.gv[k]=prev&&prev.a&&!guide[i]?clamp((a[i][j]-prev.a[i][j])/dt,-3,3):0;B.goal[k]=to[j]}}
    B.step(dt);d=B.points();
    if(B.hit>.45&&B.hitAt)struck(B.hitAt,B.hit);
  }else{
    d=a;
    if(slipT>.001){slipT*=Math.exp(-dt*16);d=a.map(function(p,i){return add(p,slip[i],slipT)});
      head(d,unit(sub(d[TIP],d[NK])));                      /* and nothing gets shorter on the way */
      LIMB.forEach(function(l,i){if(i>3)return;var z=i<2?R.size.ARM:R.size.LEG,j=R.bend(d[l[0]],d[l[2]],z[0]*S,z[1]*S,sub(d[l[1]],mix(d[l[0]],d[l[2]],.5)));d[l[1]]=j[0];d[l[2]]=j[1]})}
  }
  prev={p:pts||d,a:a,dt:dt};pts=d;
  led.l+=(led.to-led.l)*Math.min(1,dt*14);led.c=mix(led.c,led.want,Math.min(1,dt*7));
  led.now=led.l*(1-led.fl*(.5+.5*Math.sin(time*47)*Math.sin(time*31+1)));
  dim+=(dimTo-dim)*Math.min(1,dt*2.2);
  if(bench){if(bench.bricks)lift(dt);bitsOn(dt)}
}

/* ------------------------------------------------------------------ paint, for everything else
   bricks, confetti, dust. room.js puts the strokes down; the light on each is worked out here,
   with the same lamp, sky and sun as the strokes already in the picture */
var MOST=3200;
function table(){return bench||(bench={dabs:new Float32Array(MOST*12),n:0,steps:null,bricks:null,bits:[]})}
/* what the light does to paint at a spot that faces n, and what a colour looks like in it. there are
   hundreds of strokes a frame, so these keep to plain numbers and write their answers into o */
function light_(x,y,z,nx,ny,nz,L,o){
  var q=L.lamp,a=q[0]-x,b=q[1]-y,c=q[2]-z,k=a*a+b*b+c*c,f=Math.max(0,((nx*a+ny*b+nz*c)/Math.sqrt(k)+.15)/1.15)/(k+.015),g,h=0,s,m=.5+.5*ny,i;
  q=L.skyP;a=q[0]-x;b=q[1]-y;c=q[2]-z;k=a*a+b*b+c*c;g=Math.max(0,((nx*a+ny*b+nz*c)/Math.sqrt(k)+.5)/1.5)/(k+.015);
  s=L.sunC[0]>.001?-(nx*L.sun[0]+ny*L.sun[1]+nz*L.sun[2]):0;s=s>0?s*room.sunny([x,y,z]):0;
  if(shown&&pts){q=pts[TIP];a=q[0]-x;b=q[1]-y;c=q[2]-z;k=a*a+b*b+c*c;h=Math.max(0,((nx*a+ny*b+nz*c)/Math.sqrt(k)+.3)/1.3)/(k+.0006)*.0035*led.now}
  for(i=0;i<3;i++)o[i]=L.dn[i]+(L.up[i]-L.dn[i])*m+L.lampC[i]*f+L.skyC[i]*g+L.sunC[i]*s+led.c[i]*h;
  return o;
}
function look(r,g,b,e,L,o){
  r=1-Math.exp(-r*e[0]*L.exp);r+=L.haze[0]*(1-r);g=1-Math.exp(-g*e[1]*L.exp);g+=L.haze[1]*(1-g);b=1-Math.exp(-b*e[2]*L.exp);b+=L.haze[2]*(1-b);
  var y=.30*r+.59*g+.11*b,k=L.chroma*.80;
  o[0]=clamp(y+(r-y)*k,0,1);o[1]=clamp(y+(g-y)*k,0,1);o[2]=clamp(y+(b-y)*k,0,1);return o;
}
function shade(p,n,a,L){return look(a[0],a[1],a[2],light_(p[0],p[1],p[2],n[0],n[1],n[2],L,[0,0,0]),L,[0,0,0])}
function spot(x,y,z,L,o){                                   /* across and down the canvas, and how big a metre is there */
  var c=L.cam,p=c.pos,r=c.r,u=c.u,f=c.f,k;x-=p[0];y-=p[1];z-=p[2];k=c.k*L.w/Math.max(.05,x*f[0]+y*f[1]+z*f[2]);
  o[0]=.5*L.w+k*(x*r[0]+y*r[1]+z*r[2]);o[1]=.5*L.h-k*(x*u[0]+y*u[1]+z*u[2]);o[2]=k;return o;
}
function rake(x,y,z,L,o){                                   /* which way the light comes across the paint */
  var q=L.lamp,r=L.cam.r,u=L.cam.u,k;x=q[0]-x;y=q[1]-y;z=q[2]-z;k=(.75*Math.min(1,L.on)+.2)/Math.sqrt(x*x+y*y+z*z);
  o[0]=-k*(x*r[0]+y*r[1]+z*r[2]);o[1]=k*(x*u[0]+y*u[1]+z*u[2]);return o;
}
function dab(x,y,hx,hy,c,a,w,seed,rx,ry){
  var b=bench,o=b.n*12,d=b.dabs;if(b.n>=MOST)return;b.n++;
  d[o]=x;d[o+1]=y;d[o+2]=hx;d[o+3]=hy;d[o+4]=c[0];d[o+5]=c[1];d[o+6]=c[2];d[o+7]=a;d[o+8]=w;d[o+9]=seed;d[o+10]=rx;d[o+11]=ry;
}
var P0=[0,0,0],P1=[0,0,0],P2=[0,0,0],P3=[0,0,0],E0=[0,0,0],E1=[0,0,0],E2=[0,0,0],TINT=[0,0,0],RK=[0,0];
/* a stroke from p to q in the room, w wide, already the colour it will be */
function stroke(p,q,w,c,a,seed,L){
  spot(p[0],p[1],p[2],L,P0);spot(q[0],q[1],q[2],L,P1);rake((p[0]+q[0])/2,(p[1]+q[1])/2,(p[2]+q[2])/2,L,RK);
  dab((P0[0]+P1[0])/2,(P0[1]+P1[1])/2,(P1[0]-P0[0])/2,(P1[1]-P0[1])/2,c,a,w*(P0[2]+P1[2])/2,seed,RK[0],RK[1]);
}
function chance(n){n=Math.sin(n*127.1+311.7)*43758.5453;return n-Math.floor(n)}
function across(o,a,L){spot(o[0]+a[0],o[1]+a[1],o[2]+a[2],L,P0);spot(o[0]-a[0],o[1]-a[1],o[2]-a[2],L,P1);return Math.hypot(P0[0]-P1[0],P0[1]-P1[1])}
/* one side of a box: strokes along a, laid across b, and a number on it if there is one */
function side(o,a,b,n,rows,col,seed,L,al,num){
  spot(o[0]+a[0],o[1]+a[1],o[2]+a[2],L,P0);spot(o[0]-a[0],o[1]-a[1],o[2]-a[2],L,P1);spot(o[0]+b[0],o[1]+b[1],o[2]+b[2],L,P2);spot(o[0]-b[0],o[1]-b[1],o[2]-b[2],L,P3);
  var x=(P0[0]+P1[0]+P2[0]+P3[0])/4,y=(P0[1]+P1[1]+P2[1]+P3[1])/4,ax=(P0[0]-P1[0])/2,ay=(P0[1]-P1[1])/2,bx=(P2[0]-P3[0])/2,by=(P2[1]-P3[1])/2;
  var wide=Math.abs(bx*ay-by*ax)/(Math.hypot(ax,ay)+1e-6),c=TINT,i,r;
  light_(o[0]-b[0]*.7,o[1]-b[1]*.7,o[2]-b[2]*.7,n[0],n[1],n[2],L,E0);light_(o[0]+b[0]*.7,o[1]+b[1]*.7,o[2]+b[2]*.7,n[0],n[1],n[2],L,E1);rake(o[0],o[1],o[2],L,RK);
  for(i=0;i<3;i++)E2[i]=(E0[i]+E1[i])/2;
  dab(x,y,ax*.96,ay*.96,look(.085,.10,.20,E2,L,c),al,wide*.97+.4,chance(seed)+2,RK[0],RK[1]);      /* blue underneath, like everything else in the picture */
  for(r=0;r<rows;r++){
    var k=(r+.5)/rows*2-1,s=seed+r*3.1,e=.93+.10*chance(s),f=.93+.10*chance(s+1),t=.80+.40*chance(s+2),q=.50*chance(s+3),up=(chance(s+4)-.5)*.10,dn=(chance(s+5)-.5)*.10,w=chance(s+7)>.45,p=1-q;
    for(i=0;i<3;i++)E2[i]=E0[i]+(E1[i]-E0[i])*(.5+k*.714);
    look(col[0]*(t*p+(w?1.18:.55)*q),col[1]*(t*p+(w?2.4:.8)*q)+(w?.06*q:0),col[2]*(t*p+(w?1.5:2.4)*q)+(w?0:.03*q),E2,L,c);
    var dark=.8*(1-smooth(.03,.20,.30*c[0]+.59*c[1]+.11*c[2]));
    if(dark>0){c[0]+=(.055-c[0])*dark;c[1]+=(.085+.02*t-c[1])*dark;c[2]+=(.235+.05*t-c[2])*dark}
    var hx=ax*(e+f)/2+bx*(dn-up)/2,hy=ay*(e+f)/2+by*(dn-up)/2,m=k+(up+dn)/2;
    dab(x+ax*(f-e)/2+bx*m,y+ay*(f-e)/2+by*m,hx,hy,c,al,Math.abs(bx*hy-by*hx)/(Math.hypot(hx,hy)+1e-6)*1.10/rows+.4,chance(s+6)+2,RK[0],RK[1]);
  }
  if(num){                                                  /* by hand */
    var g=String(num),z=1/g.length,h=num>99?.66:num>9?.50:.26,th=size(b)*.085*(P0[2]+P1[2])/2;
    for(i=0;i<3;i++)E2[i]=(E0[i]+E1[i])/2;look(CREAM[0],CREAM[1],CREAM[2],E2,L,c);
    for(i=0;i<g.length;i++){var pen=PEN[+g[i]],x0=0,y0=0;for(r=0;r<pen.length;r++){
      var u=((i+.12+pen[r][0]*.76)*z*2-1)*h,v=(pen[r][1]*2-1)*.5,x1=x+ax*u+bx*v,y1=y+ay*u+by*v;
      if(r)dab((x0+x1)/2,(y0+y1)/2,(x1-x0)/2,(y1-y0)/2,c,al*.92,th,chance(num+r+i*7),RK[0],RK[1]);x0=x1;y0=y1}}
  }
}
var PEN=[[[.5,0],[.1,.3],[.1,.72],[.5,1],[.9,.7],[.9,.28],[.5,0]],[[.25,.22],[.6,0],[.55,1]],[[.1,.25],[.5,0],[.88,.28],[.1,1],[.95,.96]],[[.1,.06],[.85,.06],[.42,.42],[.9,.70],[.5,1],[.06,.86]],
  [[.66,1],[.70,0],[.08,.66],[.95,.66]],[[.86,.03],[.2,.03],[.15,.45],[.75,.45],[.82,.8],[.45,1],[.08,.92]],[[.75,0],[.2,.48],[.2,.88],[.6,1],[.86,.74],[.55,.52],[.22,.66]],[[.08,.05],[.92,.05],[.36,1]],
  [[.5,.46],[.14,.24],[.5,0],[.86,.24],[.14,.74],[.5,1],[.88,.74],[.5,.46]],[[.82,.34],[.45,.50],[.15,.24],[.5,0],[.82,.24],[.68,1]]];
/* a brick: where its middle is, half its size, which way up (three axes), its number */
function brick(o,h,ax,col,num,seed,L,al,hide){
  var eye=L.cam.pos,f=[];
  for(var i=0;i<3;i++)for(var s=-1;s<2;s+=2){
    var n=mul(ax[i],s),c=add(o,n,h[i]),d=dot(n,unit(sub(eye,c)));
    if(d>.02&&!(hide&&(hide&(i===1?1:i===0?2:0))))f.push([d,i,n,c])}
  f.sort(function(a,b){return a[0]-b[0]});
  f.forEach(function(q){
    var i=q[1],a=i===0?2:0,b=i===1?2:1,rows=h[1]>.018?(i===2?4:i===1?3:3):2;
    var u=mul(ax[a],h[a]),v=mul(ax[b],-h[b]);
    if(i===0&&across(q[3],u,L)<across(q[3],v,L)){var t=u;u=v;v=t;rows=2}     /* nearly edge on: paint it upwards instead */
    side(q[3],u,v,q[2],rows,i===1?mul(col,1.12):col,seed+i*17,L,al,i===2&&h[1]>.0125?num:0)});
}

/* the days. n of them, in as even a flight of stairs as n bricks will make: 1, 2, 3 high, and so
   on, with a landing if there are some over. the more days there are, the lower each step */
function stairs(days){
  var n=days.length,m=1,x0=geo.x0,x1=geo.x1,cols=[],i,j,k=0;
  while((m+1)*(m+2)/2<=n)m++;
  var over_=n-m*(m+1)/2;
  for(i=1;i<=m;i++){cols.push(i);if(i===over_)cols.push(i)}
  var h=Math.min(geo.rise/m,.075),w=(x1-x0)/cols.length,b=table();
  b.bricks=[];b.cols=cols.map(function(c,j){return {n:c,x:x0+(j+.5)*w,top:DESK+c*h,up:0}});b.h=h;b.w=w;b.z=geo.back;b.deep=.037;b.slipped=false;
  cols.forEach(function(c,j){for(i=0;i<c;i++){
    var d=days[k++],num=d.d,q=(num-1)%31,r=Math.floor((num-1)/31),u=.045+.0297*q+.011,v=.20+.064*r+.022;
    b.bricks.push({num:num,rest:/^rest/i.test(d.msg),col:j,row:i,to:[b.cols[j].x,DESK+(i+.5)*h,b.z],from:[.47+.46*u,1.215-.30*v,.006],t:-1,down:false,
      turn:[rnd(-2.4,2.4),rnd(2.5,5)*(num%2?1:-1)],arc:[rnd(-.05,.05),rnd(.05,.16),rnd(.10,.24)]})}});
  footing();
}
function footing(){                                         /* what has been built so far, to stand on and to cast a shadow */
  var b=bench,q=b.cols,most=10,per=Math.ceil(q.length/most),st=[],i,j;
  B.boxes=geo.wall.slice();
  q.forEach(function(c){c.up=0});b.bricks.forEach(function(k){if(k.down)q[k.col].up++});
  for(i=0;i<q.length;i+=per){
    var g=q.slice(i,i+per),y=0;g.forEach(function(c){y+=c.up/g.length});
    if(y>0)st.push([[g[0].x-b.w/2,DESK,b.z-b.deep],[g[g.length-1].x+b.w/2,DESK+y*b.h,b.z+b.deep]])}
  q.forEach(function(c){if(c.up){var h=c.up*b.h/2;B.boxes.push([c.x,DESK+h,b.z,b.w/2,h,b.deep,1,0,0,0,1,0,0,0,1,Math.hypot(b.w/2,h,b.deep)])}});
  b.steps=st.length?st:null;
}
var FLY=.62;
function lift(dt){                                          /* the bricks in the air */
  var landed=false;if(!bench.bricks)return;
  bench.bricks.forEach(function(k){
    if(k.t<0||k.down)return;
    k.t+=(k.back?-1:1)*dt/FLY;
    if(k.back){if(k.t<=0)k.t=-1;return}
    if(k.t>=1){k.t=1;k.down=landed=true;k.hit=time;if(bench.onday)bench.onday(k);
      for(var i=0;i<2;i++)bit(add(k.to,[rnd(-.03,.03),-bench.h*.4,bench.deep]),[rnd(-.2,.2),rnd(.05,.25),rnd(0,.15)],rnd(.004,.007),k.rest?REST:MARK,rnd(.25,.5))}
  });
  if(landed)footing();
}
function wall(L){
  var b=bench,h=[b.w/2-.0012,b.h/2-.0010,b.deep],air=[];
  b.bricks.forEach(function(k){
    if(k.t<0)return;if(!k.down){air.push(k);return}
    var c=k.rest?REST:MARK,s=time-k.hit,o=s<.25?add(k.to,[0,Math.sin(s*30)*Math.exp(-s*14)*.004,0]):k.to;
    var above=b.cols[k.col].up>k.row+1,next=b.cols[k.col+1],beside=next&&next.up>k.row;
    brick(o,h,[[1,0,0],[0,1,0],[0,0,1]],c,k.num,k.num*7.7,L,k.fade===undefined?1:k.fade,(above?1:0)|(beside?2:0))});
  air.forEach(function(k){
    var t=k.t,e=t*t*(3-2*t),i=1-e,p0=k.from,p3=k.to,p1=add(p0,[k.arc[0],.02,.14+k.arc[2]]),p2=add(p3,[.05,.20+k.arc[1],.05+k.arc[2]*.5]);
    var o=add(add(mul(p0,i*i*i),p1,3*i*i*e),add(mul(p2,3*i*e*e),p3,e*e*e)),c=k.rest?REST:MARK,g=smooth(.10,.62,t);
    var a=k.turn[1]*(1-e),q=k.turn[0]*(1-e),ca=Math.cos(a),sa=Math.sin(a),cq=Math.cos(q),sq=Math.sin(q);
    var ax=[[ca,sa,0],[-sa*cq,ca*cq,sq],[sa*sq,-ca*sq,cq]];
    if(t<.34){                                              /* it leaves the wall as the cross it was */
      var r=.0052+.022*t,f=1-smooth(.22,.34,t),cc=shade(o,[0,0,1],c,L);
      if(k.rest)stroke(add(add(o,ax[0],-r),ax[1],-r),add(add(o,ax[0],r),ax[1],r),r*.24,cc,f,.3,L);
      else{stroke(add(add(o,ax[0],-r),ax[1],-r),add(add(o,ax[0],r),ax[1],r),r*.24,cc,f,.3,L);stroke(add(add(o,ax[0],-r),ax[1],r),add(add(o,ax[0],r),ax[1],-r),r*.24,cc,f,.7,L)}
    }
    if(g>.02)brick(o,mul(h,.25+.75*g),ax,c,t>.4?k.num:0,k.num*7.7,L,g)});
}
/* anything small that flies */
function bit(p,v,s,c,life,glow,flat){table().bits.push({p:p,v:v,s:s,c:c,life:life,age:0,glow:glow,flat:flat,a:rnd(0,6.3),w:rnd(-9,9),seed:Math.random(),sway:rnd(0,6)})}
function bitsOn(dt){
  var b=bench.bits,i,q,top=DESK;
  if(b.length)B.boxes.forEach(function(o){if(o[10]>.99)top=Math.max(top,o[1]+o[4])});
  for(i=0;i<b.length;i++){q=b[i];q.age+=dt;if(q.age>q.life){b.splice(i--,1);continue}
    q.v[1]-=(q.flat?1.5:2.6)*dt;
    if(q.flat){var k=Math.exp(-dt*2.1);q.v[0]*=k;q.v[2]*=k;if(q.v[1]<-.30)q.v[1]=-.30;q.p[0]+=Math.sin(time*5+q.sway)*.10*dt}
    q.p=add(q.p,q.v,dt);q.a+=q.w*dt;
    var y=q.p[1]>top+.01?0:ground(q.p[0],q.p[2],q.p[1]+.02)+.0012;
    if(q.p[1]<y&&q.p[2]<EDGE){q.p[1]=y;if(q.flat){q.v=[0,0,0];q.w=0}else q.v=[q.v[0]*.5,-q.v[1]*.3,q.v[2]*.5]}
    if(q.p[2]<.006){q.p[2]=.006;q.v[2]=Math.abs(q.v[2])*.3}}
}
/* confetti is thin. with the lamp behind it, it glows, and with the lamp right on it, it keeps its colour */
function through(p,f,L){
  light_(p[0],p[1],p[2],f[0],f[1],f[2],L,E1);
  for(var i=0,m=0;i<3;i++){E2[i]=Math.max(E2[i],E1[i]*.85);m=Math.max(m,E2[i]*L.exp)}
  if(m>1.7)for(i=0;i<3;i++)E2[i]*=1.7/m;
}
function bitsIn(L){
  var r=L.cam.r,u=L.cam.u,f=L.cam.f;
  bench.bits.forEach(function(q){
    var p=q.p,v=q.v,x,y,k,c=q.c,a=Math.min(1,(q.life-q.age)/(q.glow?.12:.35));
    spot(p[0],p[1],p[2],L,P0);rake(p[0],p[1],p[2],L,RK);k=P0[2]*q.s;
    if(q.glow){var s=size(v)+1e-9;k*=(.5+1.6*s)/s;x=k*dot(v,r);y=-k*dot(v,u)}
    else{x=k*Math.cos(q.a);y=-k*Math.sin(q.a)*(q.flat?.35+.65*Math.abs(Math.sin(time*7+q.sway)):1);light_(p[0],p[1],p[2],-f[0],-f[1],-f[2],L,E2);if(q.flat)through(p,f,L);c=look(c[0],c[1],c[2],E2,L,TINT)}
    dab(P0[0],P0[1],x,y,c,a,q.s*(q.glow?.30:.46)*P0[2],q.seed,RK[0],RK[1])});
}
function lay_(L){                                           /* everything loose, for this frame */
  if(!bench)return;bench.n=0;if(bench.bricks)wall(L);bitsIn(L);
}

/* ------------------------------------------------------------------ into the picture
   its canvas is only as big as it is, and goes where it goes, so it can leave the painting */
var bands=null,box=null,sheets=[];
function stripes(n){
  var d=("00"+Math.min(999,n)).slice(-3);
  bands=[].concat(R.CODE[+d[0]],R.CODE[+d[1]],R.CODE[+d[2]],[.80,.56,.25]);
}
function shadows(c){                                        /* what is close enough underneath, or in front, to be shaded */
  var out=[],y=ground(c[0],c[2],c[1]),l=geo.bx[1],X=l.slice(6,9),Y=l.slice(9,12),Z=l.slice(12,15),d=sub(c,l.slice(0,3)),u=dot(d,X),v=dot(d,Y),n=dot(d,Z);
  if(c[1]-y<.13*S)out.push({c:[c[0],y+.0007,c[2]],x:[.115*S,0,0],y:[0,1,0],z:[0,0,.115*S]});
  if(Math.abs(u)<l[3]+.05&&n>-.03&&n<.10*S&&v<l[4]+.05){    /* the screen */
    var a=clamp(u,-l[3]+.02,l[3]-.02),b=clamp(v,-l[4]+.02,l[4]-.02),q=Math.min(.10*S,l[4]-Math.abs(b)+.02);
    out.push({c:add(add(add(l.slice(0,3),X,a),Y,b),Z,l[5]+.0008),x:mul(X,.09*S),y:Z,z:mul(Y,-q)})}
  if(Math.abs(u)<l[3]&&Math.abs(n)<.05&&v>l[4]&&v<l[4]+.12*S)
    out.push({c:add(add(add(l.slice(0,3),X,u),Y,l[4]+.0008),Z,0),x:mul(X,.05*S),y:Y,z:mul(Z,l[5])});
  return out;
}
function draw(){
  var L=room.light();if(!L||!pts)return;
  if(!shown){fig.draw({pts:null,view:{w:2,h:2},sharp:1});return}
  W=easel.clientWidth;H=W*L.h/L.w;
  var a=[1e9,1e9],b=[-1e9,-1e9],c=[0,0,0],i,q,r,big=0;
  for(i=0;i<N;i++){q=room.project(pts[i]);r=.022*S*q[2]*W;big=Math.max(big,q[2]*W);
    a[0]=Math.min(a[0],q[0]*W-r);b[0]=Math.max(b[0],q[0]*W+r);a[1]=Math.min(a[1],q[1]*H-r);b[1]=Math.max(b[1],q[1]*H+r);c=add(c,pts[i],1/N)}
  var w=Math.ceil(Math.max(.36*S*big,b[0]-a[0],b[1]-a[1],64)/16)*16,x=Math.round((a[0]+b[0]-w)/2),y=Math.round((a[1]+b[1]-w)/2);
  /* only take a new size when the old one is far off */
  var most=(window.devicePixelRatio||1)>1.25?760:620,need=Math.min(most,w*Math.max(2,window.devicePixelRatio||1))*(resting?1:able.q);
  if(!pix||need>pix*1.2||need<pix*.62)pix=Math.round(need/32)*32;
  cv.style.transform="translate("+x+"px,"+y+"px) scale("+w/256+")";
  var m=pts[NK],was=front;front=c[2]>L.lamp[2]-(front?.05:.01)||c[2]>.7;if(front!==was||!cv.style.zIndex)cv.style.zIndex=front?1:0;
  var glow=mul(led.c,led.now*.0035);
  if(opt.onplace)opt.onplace(a[0],a[1],b[0]-a[0],b[1]-a[1],resting);
  fig.draw({pts:pts,S:S,light:L,view:{W:W,H:H,x:x,y:y,w:w,h:w},sharp:pix/w,lit:mul(led.c,led.now),ledC:glow,bands:bands,
    floor:ground(c[0],c[2],c[1]),loose:loosely&&!B.weld[4],floors:shadows(c),see:[room.sunny(c),1,1,0],halo:.9});
  lay_(L);
  room.guest({rods:R.rods(pts,S),led:add(mul(pts[NK],.4),pts[TIP],.6),ledC:glow,dim:dim,steps:bench&&bench.steps,dabs:bench&&bench.dabs,ndabs:bench?bench.n:0,calm:resting&&!loosely});
}
stripes(opt.day||1);

/* ---------------------------------------------------------------------------- the story */
function say(t){if(opt.say)opt.say(t)}
function heading(p,q){return Math.atan2(q[0]-p[0],q[2]-p[2])}
function pad3(n){return ("00"+n).slice(-3)}

/* dead parts, tipped out on the desk */
function* arrive(){
  var c=geo.start,P=R.pose({hip:[c[0],1.5,c[1]],yaw:.2,arm:[],leg:[]},S);
  loosely=true;adrift=false;guide={};B.weld=[0,0,0,0,0];hold(0);
  [CHIP].concat(LIMB).forEach(function(g,i){
    var m=[0,0,0],an=rnd(-1.4,1.4),ca=Math.cos(an),sa=Math.sin(an),o=[c[0]+[0,-.05,.055,.02,-.03,.035][i],1.49+[0,.05,.02,.11,.09,.16][i],c[1]+[0,.02,-.01,.03,-.02,.01][i]];
    g.forEach(function(k){m=add(m,P[k],1/g.length)});
    g.forEach(function(k){var d=sub(P[k],m),p=add(o,[d[0]*ca-d[1]*sa,d[0]*sa+d[1]*ca,d[2]]),j=k*3;
      for(var a=0;a<3;a++){B.p[j+a]=p[a];B.v[j+a]=[rnd(-.12,.12),-1.0,rnd(-.06,.06)][a]}});
  });
  pts=B.points();prev=null;led.to=led.l=0;led.want=RED;shown=true;
  yield* wait(1.12);
}
function* wake(){
  say("reboot. made of dead parts.");
  yield* arrive();
  /* the lamp is on its way round the desk. its light is what does it */
  yield* until(function(){return size(sub(lampNow(),B.middle()))<.34},opt.touring&&opt.touring()?2.4:0);
  yield* catching(RED);
  yield* mend(.25);yield* up(.25);
  /* hands. feet. and then, up there, that */
  A.to({armL:[.10,-.10,.80],armR:[.10,-.10,.80],el:-.55},13,.6);yield* wait(.36);
  A.to(EASY);A.see=lampNow;led.want=AMBER;yield* wait(.62);
}
function* tryOne(){
  say("try 1.");lead(room.home.slice(),6);
  var h=A.get("hip"),yaw=1.15,to;
  yield* walk(h[0]+.052*S,h[2]+.012,{pace:.12,lean:.02});
  A.to({yaw:yaw});yield* wait(.12);
  yield* crouch(.36,{deep:.027,lean:.32});
  h=A.get("hip");to=[h[0]+.105,h[1],h[2]+.045];
  also((function*(){yield* wait(.20);slow=.45;yield* wait(.10);slow=1})());
  yield* hop(to,yaw,{up:.085,lean:-.05,arms:[.12,.98,.16],legs:[.08,-.99,-.12],limp:true,stop:.60});
  limp(3);B.shove([.02,0,.01],mul([Math.cos(yaw),0,-Math.sin(yaw)],5.5));
  yield* until(function(){return B.hit>.3},.8);hold(0);led.want=RED;led.l=.2;
  yield* settle(.7);fell++;
  led.to=.35;yield* wait(.42);led.to=1;
  yield* getup(.5);A.see=lampNow;yield* wait(.30);
}
/* the terminal's cursor is a perfectly good step, half the time */
function* cursorStep(){
  var c=room.light()&&geo.glass(.249,.851,.007),h=A.goal("hip"),r=A.goal("footR");
  room.cursor(1);A.to({el:-.6,az:-.25});yield* wait(.16);
  A.to({footL:[c[0],c[1]+.006*S,c[2]]},22,.9);yield* wait(.15);
  A.to({hip:[h[0]-.004,h[1]+.022*S,h[2]-.004],footR:[r[0],r[1]+.018*S,r[2]],el:.9,az:0},15,.8);yield* wait(.17);
  room.cursor(0);A.kick({hip:[0,-.5*S,0]});
  A.to({hip:[h[0],h[1]-.012*S,h[2]],footL:foot(0,h[0],h[2],geo.face),footR:foot(1,h[0],h[2],geo.face),lean:.42,el:-.45},24,.6);led.l=.3;yield* wait(.24);
  room.cursor(null);A.to({hip:h,lean:0,el:.2},14,.7);yield* wait(.14);
}
/* off the lid, at the lamp */
function* leap(o){
  var h=A.get("hip"),L=lampNow().slice(),d=unit([L[0]-h[0],0,L[2]-h[2]]),yaw=Math.atan2(d[0],d[2]);
  A.to({yaw:yaw});
  if(!o.now)yield* crouch(o.wait||.30,{deep:.026,lean:.45});
  var aim=o.aim?o.aim(d):add(add(L,d,-.052*S),[0,-.100*S,0]);
  also((function*(){yield* wait(.12);slow=.34;yield* wait(o.linger||.13);slow=1})());
  yield* hop(aim,yaw,{up:.004,lean:.32,arms:[.09,.90,.44],legs:[.10,-.90,-.42],limp:true});
  return d;
}
function* tryTwo(){
  say("try 2.");
  A.see=geo.lid(.27);yield* wait(.20);
  yield* walk(-.222,.395,{pace:.125});
  yield* onto(-.137,.365,2.2,{crouch:.10});
  yield* scale(.27,{cursor:cursorStep});
  yield* turnabout(.27,geo.out-.25);yield* wobble(.45);
  A.see=lampNow;lead(room.home.slice(),8);yield* wait(.25);
  var d=yield* leap({});
  /* so close. fingertips */
  limp(1.5);takeLamp();cord.v=[d[0]*1.20,0,d[2]*1.20];cord.drag=.05;struck(lampNow(),.6,true);led.l=2;
  for(var i=0;i<N;i++){var j=i*3;B.v[j]=d[0]*.20+rnd(-.04,.04);B.v[j+1]=.12;B.v[j+2]=d[2]*.20}
  B.shove([0,0,0],mul([d[2],0,-d[0]],-5));led.want=RED;
  yield* wait(.25);hold(0);
  yield* until(function(){return B.hit>.4},1.2);yield* settle(.9);fell++;
  led.to=.25;yield* wait(.40);led.to=1;
  yield* getup(-2.4,{rest:.2});
}
function* tryThree(){
  say("try 3.");
  A.see=lampNow;yield* wait(.22);led.want=AMBER;
  var h=A.get("hip");
  if(ground(h[0],h[2])<DESK+.004){yield* walk(-.222,.395,{pace:.10,lean:.30});yield* onto(-.137,.350,2.4,{crouch:.06,settle:.04})}
  yield* scale(.27,{fast:true});yield* turnabout(.27,geo.out-.25);A.see=lampNow;
  /* it has watched the lamp come and go, and this time it waits for it */
  h=A.get("hip");var w=Math.sqrt(14),d=unit([HOOK[0]-h[0],0,HOOK[2]-h[2]]);
  function along(v,o){return (v[0]-(o?HOOK[0]:0))*d[0]+(v[2]-(o?HOOK[2]:0))*d[2]}
  if(Math.hypot(along(cord.p,1),along(cord.v)/w)<.20)cord.v=mul(d,.85);
  yield* crouch(.2,{deep:.024,lean:.40});
  yield* until(function(){var a=Math.atan2(-along(cord.v)/w,along(cord.p,1))-(Math.PI-w*.30);return Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))<.09},2.6);
  yield* leap({now:true,linger:.10,aim:function(d){var r=Math.hypot(along(cord.p,1),along(cord.v)/w),l=[HOOK[0]-d[0]*r,0,HOOK[2]-d[2]*r];
    l[1]=HOOK[1]-Math.sqrt(LONG*LONG-r*r);return add(add(l,d,-.030*S),[0,.045-.103*S,0])}});
  /* got it */
  yield* ride();
}
var HOLD=[[-.014,.043,.006],[.014,.043,.006]];
function* ride(){
  limp(0);cord.down=.018;cord.drag=.02;cord.v=[1.02,0,1.02];led.want=AMBER;led.l=2;A.see=null;slow=1;
  var on=[1,1],t=0,ledge=ledgeAt(),back;
  grab=function(){B.pins={};[0,1].forEach(function(i){if(on[i])B.pins[AL+i*3+2]=add(cord.p,HOLD[i])});if(loosely)B.hit=0};
  A.set({legL:[.2,-.9,.3],legR:[.2,-.9,-.3],onL:0,onR:0,holdL:0,holdR:0,armL:[.1,.98,.1],armR:[.1,.98,.1],lean:0});
  while(t<1.80){t+=yield;                                   /* legs going nowhere, very fast */
    var k=Math.sin(t*17)*(.75-.2*t);A.to({legL:[.22,-.75,k],legR:[.22,-.75,-k]});hold(6,[LL+1,LL+2,LR+1,LR+2]);
    if(t>1.0)led.want=RED}
  on[1]=0;led.fl=.7;yield* wait(.27);                         /* one hand, and then */
  on[0]=0;yield;grab=null;B.pins={};led.fl=0;hold(0);
  B.floor=ledge.y;
  var c=B.middle(),T=.70,v=[(ledge.x-c[0])/T,(ledge.y+.03-c[1]+.5*G*T*T)/T,(ledge.z-c[2])/T],m=[0,0,0],i,j;
  for(i=0;i<N;i++)for(j=0;j<3;j++)m[j]+=B.v[i*3+j]/N;
  for(i=0;i<N;i++)for(j=0;j<3;j++)B.v[i*3+j]+=v[j]-m[j];
  B.shove([0,0,0],[4.5,rnd(-1,1),rnd(-2,2)]);cord.down=0;cord.drag=.16;
  slow=.42;yield* wait(.17);slow=1;
  yield* until(function(){return B.hit>.35},1.4);
  shatter(.95);fell++;dimTo=.45;
}
/* where the page is, under the picture. if there is none to be seen, the front of the desk will do */
function ledgeAt(){
  var z=.835,x=geo.tall?-.20:-.27,v=opt.ledge&&opt.ledge();
  if(!v)return {x:x,y:null,z:.66};
  return {x:x,z:z,y:room.unproject(.3,v,z)[1]};
}
function* dark(){
  yield* wait(.90);
  /* the lamp comes down, and round in front, to look */
  var c=B.middle(),out=c[2]>EDGE;lead([c[0]+(out?.155:.10),c[1]+(out?.225:.20),c[2]+(out?.13:.10)],2.9);yield* wait(.95);
  yield* catching(RED);dimTo=0;yield* wait(.15);
  yield* mend(.15);yield* up(.15);A.see=lampNow;yield* wait(.35);
  lead(room.home.slice(),4.2);yield* wait(.55);
}
function* idea(){
  /* all those crosses on the wall. one for every day somebody showed up */
  A.see=[.72,1.12,0];A.to({yaw:.75});yield* wait(.55);
  led.want=AMBER;led.l=2;led.to=1.2;A.kick({hip:[0,.35*S,0]});yield* wait(.40);
  say("one day at a time.");
  A.see=lampNow;yield* wait(.40);
  var h=A.get("hip");
  if(h[2]>EDGE)yield* onto(h[0]-.02,.685,Math.PI+.3,{up:.030,crouch:.14});
  B.floor=null;A.see=null;A.to({az:0,el:.12});led.to=1;
  var q=geo.x0+(geo.x1-geo.x0)/14;
  yield* walk(-.435,.50,{pace:.105,go:true});yield* walk(Math.max(-.575,q+.02),.365,{pace:.105,go:true});yield* walk(q,.250,{pace:.11});
}
function* build(){
  stairs(opt.days);
  var b=bench,q=b.cols,n=b.bricks.length,gap=clamp(2.8/n,.008,.16),jump=Math.max(1,Math.ceil(q.length/9)),j,yaw=1.12,slipAt=-1,T;
  b.onday=function(k){say("day "+pad3(k.num)+".")};
  A.see=[.6,1.1,0];A.to({yaw:.9});
  also((function*(){for(var i=0;i<n;i++){b.bricks[i].t=0;yield* wait(gap)}})());
  if(opt.hour)also(daysGoBy(n*gap+2.6));
  for(j=0;j<q.length;j++)if(j&&q[j].n===q[j-1].n)slipAt=j;
  if(slipAt<0||q.length-slipAt>jump*2)slipAt=q.length-1-jump;
  for(j=Math.min(jump,q.length)-1;;j=Math.min(j+jump,q.length-1)){
    yield* until(function(){return q[j].up>=q[j].n},4);yield* wait(.07);
    A.see=null;A.to({el:.35,az:0});
    var h=A.get("hip"),tired=j/q.length;
    yield* onto(q[j].x,b.z+(j>=slipAt&&!b.slipped?.016:.004),j===q.length-1?.5:yaw,{y:q[j].top,up:.020,crouch:.085+.10*tired,deep:.014+.008*tired,settle:.02+.12*tired,below:9});
    if(j>=slipAt&&!b.slipped&&j<q.length-1){b.slipped=true;yield* slipOff(q[j])}
    if(j===q.length-1)break;
  }
}
/* two days and nights go by outside while the days go up. slowly: nothing here flashes */
function* daysGoBy(T){
  var t=0;while(t<T){t+=yield;opt.hour(2880*ease(Math.min(1,t/T)))}
  opt.hour(null);room.lampOn(true);
}
/* a step too near the edge */
function* slipOff(c){
  var b=bench,edge=[c.x,c.top,b.z+b.deep],s,q,t=0;
  function at(x,down,out){return [edge[0]-x*S,edge[1]-down*S,edge[2]+out*S]}
  A.to({lean:-.20,roll:.42,armL:[.90,.75,.1],armR:[.95,.10,.1],yaw:.2,el:-.2},15,.6);yield* wait(.17);
  limp(3);B.shove([.03,.16,.26],[1.5,0,-2.0]);led.want=RED;led.l=1.6;yield* wait(.17);
  /* and one hand, somehow */
  var a=B.at(AL+2),e=at(-.019,-.001,.001),o=.019*S,y;
  yield* over(.10,function(k){B.pins={};B.pins[AL+2]=mix(a,e,ease(k))});
  led.fl=.55;struck(e,.35);
  /* it swings there, looking down, legs going */
  adrift=false;A.see=null;A.mood();A.set({twist:0,az:0,bow:0,onL:0,onR:0,armR:[.62,-.30,.30],handL:e,holdL:1});
  while(t<1.05){t+=yield;
    q=.50*Math.cos(t*6.4)*Math.exp(-t*1.7)-.07;s=Math.sin(t*15)*.8*(1-t*.45);
    A.to({hip:[e[0]+o*Math.cos(q)+.099*S*Math.sin(q),e[1]+o*Math.sin(q)-.099*S*Math.cos(q),e[2]+.024*S],yaw:-.15,lean:-.04,roll:-q},17,.85);
    A.to({legL:[.24,-.8,s],legR:[.24,-.8,-s],armR:[.62,-.30+s*.3,.30],el:t<.6?-.75:.9,az:t<.6?.2:-.3});hold(Math.min(30,5+t*55))}
  /* no. round to face it, about the hand that has hold, and the other one goes up */
  led.fl=0;led.want=AMBER;led.l=2;A.to({roll:0,lean:.04,az:0,el:.8,legL:[.12,-.95,0],legR:[.12,-.95,0],armR:[.20,.90,.30]});
  y=A.get("yaw");
  yield* over(.34,function(k){var w=y-(Math.PI+y)*ease(k);A.set({yaw:w,hip:[e[0]+Math.cos(w)*o,e[1]-.099*S,e[2]+.024*S-Math.sin(w)*o]});hold(34)});
  a=B.at(AR+2);y=at(.019,-.001,.001);
  yield* over(.12,function(k){B.pins[AR+2]=mix(a,y,ease(k))});
  A.set({handL:e,handR:y,holdL:1,holdR:1,footL:at(-.0143,.124,.0065),footR:at(.0143,.128,.0065)});
  A.to({hip:at(0,.083,.024),yaw:Math.PI,armL:[.1,.97,.2],armR:[.1,.97,.2],onL:1,onR:1,el:1.0},20,1);
  yield* over(.12,function(k){hold(34+k*10)});firm();
  yield* heave(at,Math.PI,[edge[0],edge[1],b.z+.006],{lean:.04,tries:4});
  yield* wait(.10);
}
function* summit(){
  var h=A.get("hip"),q=bench.cols[bench.cols.length-1],x=q.x,y=q.top,z=bench.z,i;
  A.see=lampNow;A.to({yaw:.35});yield* wait(.36);
  A.to({armL:[.16,.97,.14],armR:[.16,.97,.14],hip:[h[0],y+.0555*S,h[2]]},11,.7);yield* wait(.34);
  /* not quite. and then the light comes the rest of the way */
  lead([x+.006,y+(.0555+.040+.048)*S+.034,z+.012],4.2);yield* wait(.90);
  A.to({armL:[.05,.995,.05],armR:[.05,.995,.05]},24,.8);
  slow=.45;led.want=GREEN;led.c=GREEN.slice();led.l=3.2;led.to=1.15;room.lampOn(true);room.flash(2.1);struck(lampNow(),.6,true);
  confetti([x,y+.12*S,z+.03],110,1);yield* wait(.16);slow=1;
  say("fell "+fell+" times. got up "+(fell+1)+".");
  yield* wait(.45);
  /* the lamp backs off for a better look, and there it is on the wall, ten times the size */
  lead([x-.045,y+.052*S,.46],3.4);dimTo=room.light().day>.4?.72:.30;A.see=null;
  A.to({az:0,el:.12,yaw:0});
  yield* cheer(x,y,z,7);yield* wait(.30);
}
function* cheer(x,y,z,n){
  for(var i=0;i<n;i++){
    var spin=i===3,yaw=spin?A.get("yaw")+Math.PI*2:(i%2?.28:-.28);
    if(i%2===0)confetti([x+rnd(-.05,.05),y+.17*S,z+.03],34,.85);
    A.to({hip:[x,y+.0375*S,z],lean:.10,armL:[.62,.62,.20],armR:[.62,.62,.20]},26,.9);yield* wait(.085);
    if(spin){A.to({twist:0});also((function*(){var a=A.get("yaw");yield* over(.30,function(k){A.set({yaw:a+Math.PI*2*ease(k)})});A.set({yaw:a})})())}
    yield* hop([x,y+.0535*S,z],spin?A.get("yaw"):yaw,{y:y,up:spin?.052:.040,lean:0,arms:[.30,.95,.05],legs:i%2?[.42,-.70,-.12]:[.20,-.62,-.45],keep:true});
    led.l=1.9;yield* wait(.05);
  }
}
function confetti(p,n,k){
  var C=[[.80,.10,.05],[.92,.52,.07],[.10,.42,.40],[.90,.80,.50],[.20,.30,.62],[.85,.25,.30],[.25,.55,.18]];
  for(var i=0;i<n;i++)bit(add(p,[rnd(-.03,.03),rnd(-.02,.04),rnd(-.01,.03)]),[rnd(-.95,.95)*k,rnd(.35,1.45)*k,rnd(-.10,.75)*k],rnd(.0065,.0125),C[i%7],rnd(2.4,4.6),false,true);
}
/* down on to the laptop, by way of a somersault, and along to its seat */
function* descend(){
  A.see=null;led.to=1;
  var p=geo.lid(.16),yaw=1.45,t0;
  A.to({yaw:yaw});yield* wait(.10);yield* crouch(.20,{deep:.022,lean:.5});
  var l0=A.get("lean");
  also((function*(){yield* over(.52,function(k){A.set({lean:l0*(1-k)+Math.PI*2*ease(k)})});A.set({lean:0})})());
  yield* hop([p[0],p[1]+.0535*S,p[2]],yaw,{y:p[1],up:.070,lean:0,arms:[.45,.45,.55],legs:[.18,-.45,.42]});
  giveLamp();dimTo=0;
  A.to({armL:[.95,.15,0],armR:[.95,.15,0]});yield* wobble(.35);
  also(away());
  yield* tightrope(.16,geo.seat);yield* sit(geo.seat);
}
/* the days go back on the wall, where they are kept */
function* away(){
  var b=bench,k,i;if(!b||!b.bricks)return;
  b.onday=null;b.steps=null;B.boxes=geo.wall.slice();
  var l=b.bricks.slice().reverse(),gap=clamp(1.3/l.length,.004,.08);
  for(i=0;i<l.length;i++){l[i].back=1;l[i].down=false;l[i].t=1;yield* wait(gap)}
  yield* wait(FLY*1.1);b.bricks=null;
}
function* story(){
  yield* wake();yield* tryOne();yield* tryTwo();yield* tryThree();yield* dark();yield* idea();yield* build();yield* summit();yield* descend();
}

/* ------------------------------------------------------------------ once it is up there
   it sits on the laptop with its feet over the side and watches the light. bring the lamp near
   and it puts a hand out. click on it and it falls off, and gets back up, and that counts */
var reach=0,gaze=null,gazeT=0;
function watching(){
  if(gaze&&time<gazeT)return gaze;
  var L=room.light();return L.on>.3||cord?L.lamp:null;
}
function perch(){                                           /* there already, no fuss */
  var p=geo.lid(geo.seat),e=.030*S/(2*geo.bx[1][3]);
  if(bench){bench.bricks=null;bench.steps=null;bench.bits=[]}
  B.boxes=geo.wall.slice();B.floor=null;guide={};grab=null;B.pins={};slow=1;dimTo=0;sides=[];script=null;loosely=adrift=false;slip=null;slipT=0;prev=null;
  if(opt.hour)opt.hour(null);
  giveLamp();room.cursor(null);A.mood();
  A.set({hip:add(p,[Math.sin(geo.out)*.004,.0066*S,Math.cos(geo.out)*.004]),yaw:geo.out,lean:-.04,roll:0,twist:0,bow:0,armL:EASY.armL,armR:EASY.armR,az:0,el:.15,
    handL:geo.lid(geo.seat-e,.004),handR:geo.lid(geo.seat+e,.004),holdL:1,holdR:1,onL:0,onR:0,legL:[.20,-.58,.52],legR:[.20,-.58,.52]});
  led.want=GREEN;led.c=GREEN.slice();led.fl=0;led.to=.8;led.l=.8;
  pts=A.points();shown=true;resting=true;reach=0;A.see=watching;
}
/* little things, now and then. the rest of the time it sits still, and so does the graphics card */
function* fidget(){
  var k=Math.random(),t=0,e;
  if(k<.45)while(t<2.2){t+=yield;e=Math.min(1,t*3,(2.2-t)*3);A.to({legL:[.20,-.58+.10*Math.sin(t*6)*e,.52+.26*Math.sin(t*6)*e],legR:[.20,-.58-.10*Math.sin(t*6)*e,.52-.26*Math.sin(t*6)*e]})}
  else if(k<.70){gaze=room.light().cam.pos;gazeT=time+1.7;yield* wait(.7);A.to({el:-.25},16,.6);A.see=null;yield* wait(.16);A.see=watching;A.mood({el:[13,.72]});yield* wait(.9)}
  else if(k<.88){gaze=[rnd(-.5,.7),rnd(.8,1.3),.1];gazeT=time+1.3;yield* wait(1.3);gaze=null}
  else{                                                     /* still not over it */
    var u=geo.seat,p=geo.lid(u);A.see=null;
    A.to({holdL:0,holdR:0},20,1);A.to({hip:[p[0],p[1]+.030*S,p[2]],lean:.5,footL:foot(0,p[0],p[2],geo.out,.013,p[1]),footR:foot(1,p[0],p[2],geo.out,.013,p[1]),onL:1,onR:1},16,.85);yield* wait(.20);
    A.to({hip:[p[0],p[1]+.0535*S,p[2]],lean:0,armL:[.62,.62,.20],armR:[.62,.62,.20]},16,.7);yield* wait(.2);
    for(var i=0;i<2;i++){A.to({hip:[p[0],p[1]+.0385*S,p[2]]},26,.9);yield* wait(.09);yield* hop([p[0],p[1]+.0535*S,p[2]],geo.out,{y:p[1],up:.034,lean:0,arms:[.30,.95,.05],legs:[.30,-.70,-.2],keep:true});led.l=1.6}
    yield* wait(.15);yield* sit(u);A.see=watching;
  }
  A.mood();
}
function* fallOff(d){
  var brave=Math.random()<.34;
  resting=false;gaze=null;A.see=null;led.want=RED;led.l=1.8;
  takeLamp().to=room.light().lamp.slice();cord.k=8;cord.to=room.home.slice();
  limp(0);B.shove([d*rnd(.30,.50),rnd(.45,.65),rnd(.45,.70)],[rnd(3,6),rnd(-2,2),-d*rnd(2,5)]);
  yield* wait(.25);yield* until(function(){return B.hit>.5},1.4);
  if(brave)shatter(rnd(.5,.75));
  yield* settle(1.1);fell++;
  if(brave){yield* wait(.35);yield* catching(RED);yield* mend(-.1,true);yield* up(-.1)}
  else{led.to=.3;yield* wait(.40);led.to=1;yield* getup(undefined,{rest:.12})}
  say("fell "+fell+" times. got up "+(fell+1)+".");
  led.want=AMBER;
  /* back to the laptop, round whatever is in the way, and up */
  var h=A.get("hip"),u=clamp(.5+(h[0]+.0014)/(2*geo.bx[1][3])*.9,.22,.80);A.see=null;
  if(ground(h[0],h[2],h[1])<geo.bx[0][1]+geo.bx[0][4]-.002||h[2]>.46){
    var q=add(geo.lid(u),[0,0,.215]),x=q[0],z=q[2];
    if(h[2]>.50||Math.abs(h[0]-x)>.09){
      if(h[0]<-.235||h[0]>.19){x=h[0]<0?-.150:.115;z=.36}
      if(Math.hypot(h[0]-x,h[2]-z)>.13)yield* walk(x+(h[0]-x)*.13/Math.hypot(h[0]-x,h[2]-z),z+(h[2]-z)*.13/Math.hypot(h[0]-x,h[2]-z),{pace:.095,lean:.28})}
    u=clamp(.5+(x+.0014)/(2*geo.bx[1][3]),.18,.82);
    yield* onto(x,z,heading(A.get("hip"),[x,0,z]),{crouch:.06,settle:.04});
  }
  yield* scale(u,{fast:true});yield* turnabout(u,geo.out);
  led.want=GREEN;led.l=2;giveLamp();
  if(Math.abs(u-geo.seat)>.06)yield* tightrope(u,geo.seat,{pace:.11});
  yield* sit(geo.seat);
  resting=true;A.see=watching;led.to=.8;
}

/* ------------------------------------------------------------------ on with the show */
var state="off",cue=null,later=0,usual=16,stride=.05,stillness=!!opt.still,mark="";
function moving(){
  if(script||sides.length||cord||loosely||slipT>.002)return true;
  if(bench&&(bench.bits.length||bench.bricks))return true;
  if(Math.abs(dimTo-dim)>.01||Math.abs(led.l-led.to)>.02)return true;
  for(var i=0,m=0;i<NCH;i++)m=Math.max(m,Math.abs(A.y[i]));
  return m>.035;
}
function handOut(){                                         /* the lamp is within reach, nearly */
  var L=lampNow(),on=room.light().on>.3,c=pts&&pts[SL]&&mix(pts[SL],pts[SR],.5),d=c?size(sub(L,c)):9,e=.030*S/(2*geo.bx[1][3]);
  var want=on&&d<.27?(L[0]<c[0]?-1:1):0;
  if(want!==reach){reach=want;
    A.to({handL:geo.lid(geo.seat-e,.004),handR:geo.lid(geo.seat+e,.004)},16,.7)}
  if(reach){var o={};o[reach<0?"handL":"handR"]=L;A.to(o,14,.7)}
}
function tick(t){
  raf=0;
  if(!seen||document.hidden||stillness){last=0;return}
  var dt=last?(t-last)/1000:1/60;last=t;
  if(!fig.ready()){if(fig.lost)api.hide();else raf=requestAnimationFrame(tick);return}
  if(room.view()!==view){api.resize();return}
  if(!room.light()||!room.light().ready){raf=requestAnimationFrame(tick);return}
  if(state==="cue"){if(!cue||!cue()){last=0;later=setTimeout(kick,180);return}begin()}
  if(state==="off")return;
  if(!resting)tired(dt*1000,t);
  if(state!=="show"&&resting&&!script)handOut();
  dt=Math.min(stride,dt);var n=Math.max(1,Math.ceil(dt*60-.2));
  while(n>0){step(dt/Math.max(1,Math.ceil(dt*60-.2)));n--}
  draw();
  if(state==="show"&&!script)over_();
  if(moving()||(gaze&&time<gazeT)){if(!raf)raf=requestAnimationFrame(tick)}
  else{last=0;clearTimeout(later);later=setTimeout(function(){if(resting&&!script&&seen&&!document.hidden)script=fidget();kick()},rnd(3500,8000))}
}
function kick(){if(!raf&&state!=="off"&&!stillness){clearTimeout(later);raf=requestAnimationFrame(tick)}}
/* if this is more than the machine can do, it is drawn smaller and takes bigger strides, so that the story
   takes no longer than it does anywhere else. it is never cut short. however slow, it gets to the top */
function tired(ms,t){able.tell(ms,t);usual+=(Math.min(250,ms)-usual)*.12;stride=clamp(usual*.0013,.05,.25)}
function begin(){
  state="show";resting=false;fell=0;time=0;
  if(bench){bench.bricks=null;bench.steps=null;bench.bits=[]}
  B.floor=null;B.boxes=geo.wall.slice();loosely=false;sides=[];dim=dimTo=0;
  script=story();if(opt.onshow)opt.onshow(true);
}
function over_(){
  state="rest";resting=true;A.see=watching;led.to=.8;if(opt.onshow)opt.onshow(false,true);
}
function stop(){cancelAnimationFrame(raf);raf=0;clearTimeout(later);state="off";shown=false;giveLamp();if(opt.hour)opt.hour(null);room.guest(null);cv.style.visibility="hidden";if(opt.onplace)opt.onplace(null)}
function rest(){                                            /* sitting there, whatever was going on */
  var was=state==="show";
  perch();state="rest";cv.style.visibility="";
  if(was&&opt.onshow)opt.onshow(false);
  if(stillness)hush();else kick();
}
function hush(){                                            /* one picture of it, for those who asked for nothing to move */
  if(state!=="rest")return;
  if(!fig.ready()||!room.light()||!room.light().ready){clearTimeout(later);if(fig.lost)stop();else later=setTimeout(hush,120);return}
  A.see=null;pts=A.points();led.now=led.l;draw();
}
function hung(){                                            /* is this still the picture it knows its way about in? */
  if(room.view()===view)return true;
  if(!room.boxes()){state="rest";api.resize();return false}
  lay();return true;
}
/* tell the story as soon as when() says so */
api.play=function(when){
  if(stillness){rest();return}
  if(!hung())return;
  perch();shown=false;resting=false;cv.style.visibility="";cue=when||function(){return true};state="cue";kick();
};
api.rest=function(){if(hung())rest()};
api.finish=function(){if(state==="show"||state==="cue"){fell=Math.max(fell,3);rest()}};
api.hide=function(){if(state==="show"&&opt.onshow)opt.onshow(false);stop()};
api.knock=function(x){                                      /* x: where along it was touched, -1 to 1 */
  if(state!=="rest"||loosely||stillness)return false;
  if(fell<3)fell=3;sides=[];script=fallOff(x>0?-1:1);kick();return true;
};
api.look=function(u,v){                                     /* somebody is pointing at something */
  if(state!=="rest"||!resting||room.light().on>.3)return;
  var p=room.at(u,v);if(!p)return;gaze=add(p,sub(room.light().cam.pos,p),.12);gazeT=time+2.6;kick()};
api.relit=function(){                                       /* the light changed. it is standing in it */
  if(state==="off")return;
  if(room.view()!==view){api.resize();return}
  if(state!=="rest"||raf||!shown)return;
  var L=room.light();if(!L)return;
  var m=[L.lamp[0],L.lamp[1],L.lamp[2],L.on,L.day,L.out].map(function(q){return Math.round(q*300)}).join();
  if(m===mark)return;mark=m;if(stillness)hush();else kick()};
api.resize=function(){
  if(state==="off")return;
  if(room.view()===view){if(stillness)hush();else kick();return}
  /* a different picture. wait until it is hanging, then sit down in it */
  cancelAnimationFrame(raf);raf=0;clearTimeout(later);
  if(!room.boxes()){cv.style.visibility="hidden";later=setTimeout(api.resize,100);return}
  lay();if(state==="cue"){perch();shown=resting=false;cv.style.visibility="";kick()}else rest();
};
api.still=function(on){stillness=!!on;if(state!=="off")rest()};
api.state=function(){return state};
api.ready=function(){return fig.lost||fig.ready()};            /* does the card know how to draw it yet? */
/* for trying things out: every scene by itself, and everything that moves */
api.scenes={wake:wake,tryOne:tryOne,tryTwo:tryTwo,tryThree:tryThree,dark:dark,idea:idea,build:build,summit:summit,descend:descend,story:story,ride:ride,fallOff:fallOff,perch:perch};
new IntersectionObserver(function(e){seen=e[e.length-1].isIntersecting;last=0;if(seen)kick()},{rootMargin:"60px"}).observe(easel);
document.addEventListener("visibilitychange",function(){last=0;if(!document.hidden)kick()});

api.draw=draw;
api.debug=function(){return {show:function(v){shown=v},A:A,B:B,geo:geo,get pts(){return pts},step:step,get script(){return script},set script(g){script=g},get fell(){return fell},set fell(n){fell=n},S:S,get loosely(){return loosely},get cord(){return cord},walk:walk,onto:onto,scale:scale,turnabout:turnabout,wobble:wobble,shatter:shatter,catching:catching,mend:mend,up:up,takeLamp:takeLamp,giveLamp:giveLamp,lead:lead,lampNow:lampNow,stairs:stairs,bit:bit,rnd:rnd,get bench(){return bench},set slow(v){slow=v},guide:guide,hop:hop,crouch:crouch,getup:getup,limp:limp,hold:hold,firm:firm,stand:stand,settle:settle,wait:wait,over:over,ground:ground,led:led}};
lay();
return api;
};
window.DSClimb.body=body;
})();
