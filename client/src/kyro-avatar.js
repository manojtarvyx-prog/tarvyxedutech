import {
  WebGLRenderer, Scene, OrthographicCamera, AnimationMixer, DirectionalLight,
  HemisphereLight, MathUtils, Vector3, Quaternion, Euler, TextureLoader
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const { clamp, damp } = MathUtils;
const sin = Math.sin;
const TAU = 2 * Math.PI;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const url = "/static/models/Fox_Character.glb?v=1";

// Shoulder opening, elbow bend, outward sweep, wrist roll and finger extension.
// The off hand rests or supports the lead hand instead of mirroring every beat.
const speechPoses = {
  greet:     [[.94,1.8,.1,.36,1], [.08,.28,.18,.08,.12]],
  present:   [[.52,1.05,.85,.1,.8], [.04,.56,.05,.04,.15]],
  explain:   [[.12,1.08,.04,-.18,.6], [.31,.78,.55,.16,.7]],
  compare:   [[.44,.89,.62,.12,.85], [.42,.89,.62,.12,.85]],
  emphasize: [[.31,1.34,.24,-.18,.4], [.06,.31,.12,.08,.15]],
  question:  [[.54,1.13,.52,.18,1], [.53,1.08,.54,.18,1]],
  praise:    [[.78,1.5,.15,.06,.2], [.73,1.42,.2,.14,.2]]
};

export async function mountAvatar(stage, read, signal) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText="display:block;width:100%;height:100%";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", {alpha:true, antialias:true, powerPreference:"low-power"});
  if (!gl) throw Error("WebGL2 unavailable");
  const response = await fetch(url,{signal, cache:"force-cache"});
  if (!response.ok) throw Error("Fox asset unavailable");
  // Load embedded textures as images, covered by the portal's img-src policy.
  const loader = new GLTFLoader().register(parser=>{
    parser.textureLoader = new TextureLoader(parser.options.manager);
    return {name:"KyroImageLoader"};
  });
  const asset = await loader.parseAsync(await response.arrayBuffer(), "");
  const fox = asset.scene;
  const scene = new Scene();
  const camera = new OrthographicCamera(-4.5,4.5,4.5,-4.5,.1,60);
  camera.position.set(0,.6,20);
  camera.lookAt(0,0,0);
  const renderer = new WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
  renderer.setClearColor(0,0);
  renderer.setPixelRatio(Math.min(2,Math.max(1.4,devicePixelRatio)));
  const light = (colour, intensity,x,y,z) => {
    const l = new DirectionalLight(colour,intensity);
    l.position.set(x,y,z);
    scene.add(l);
  };
  scene.add(fox,new HemisphereLight(0xfff8ed,0xb9c1fc,1.65));
  light(0xffedd9,2.05,4,7,6);
  light(0xd2e7ff,1.1,-5,1,5);
  light(0xb7faff,3,-3,5,-4);
  const mixer = new AnimationMixer(fox);
  const clip = name => mixer.clipAction(asset.animations.find(a=>a.name===name)).play();
  const idle=clip("Idle"), stride=clip("Stride and wrist test"), speech=clip("Speech");
  const bones = {}, faces = [], resources = new Set();
  fox.traverse(obj=>{
    if(obj.isBone) bones[obj.name]=obj;
    if(!obj.isMesh) return;
    obj.frustumCulled=false;
    resources.add(obj.geometry);
    resources.add(obj.material);
    if(obj.skeleton) resources.add(obj.skeleton);
    for(const map of Object.values(obj.material)) if(map?.isTexture) resources.add(map);
    if(obj.morphTargetDictionary) faces.push(obj);
  });
  const saved = Object.values(bones).map(b=>[b,b.quaternion.clone(),b.position.clone()]);
  const morph = (key,value,blend=1) => {
    for(const mesh of faces) {
      const i=mesh.morphTargetDictionary[key];
      if(i!==undefined) mesh.morphTargetInfluences[i]=mesh.morphTargetInfluences[i]*(1-blend)+value*blend;
    }
  };
  const rot = new Quaternion(), euler = new Euler();
  function pose(name,x,y,z) {
    bones[name].quaternion.multiply(rot.setFromEuler(euler.set(x,y,z)));
  }
  // Apply arm gestures in the fox's coordinate frame, independent of bone roll.
  const axis = new Vector3(), parent = new Quaternion();
  function gesture(name,x,y,z,angle) {
    const b=bones[name];
    b.parent.getWorldQuaternion(parent).invert().multiply(fox.quaternion);
    axis.set(x,y,z).normalize().applyQuaternion(parent);
    b.quaternion.premultiply(rot.setFromAxisAngle(axis,angle));
  }
  let frame,last=0,t=0,walk=0,tilt=0,think=0,talk=0,joy=0,wave=0,volume=0;
  const arms={L:[0,0,0,0,0],R:[0,0,0,0,0]};
  let ask=0, praise=0, turn=0, nod=0, accent=0, flutter=0, lastAccent=-1;
  let gx=0,gy=0,lookX=0,lookY=0,lastPointer=0,dirty=true;
  let blinkAt=2.1, blinkStart=-1;
  let hero=null, mirror=null, inView=false, hoverUntil=0;
  const resize=()=>{
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h) return;
    // Render once at the size of the largest visible view. The dashboard
    // copies this frame before WebGL clears its drawing buffer.
    const scale=inView && hero ? Math.max(1,hero.clientWidth/w,hero.clientHeight/h):1;
    renderer.setSize(Math.round(w*scale),Math.round(h*scale),false);
    if(mirror && inView){
      mirror.canvas.width=canvas.width;
      mirror.canvas.height=canvas.height;
    }
    const halfHeight=Math.max(4.22,3.45*h/w);
    camera.top=halfHeight;camera.bottom=-halfHeight;
    camera.right=halfHeight*w/h;camera.left=-camera.right;
    camera.updateProjectionMatrix();
    dirty=true;
  };
  const observer=new ResizeObserver(resize);
  const visibility=new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.target===hero){
      inView=entry.isIntersecting && entry.intersectionRatio>=.4;
      stage.toggleAttribute("data-mirrored",inView);
      resize();
    }
  },{threshold:[0,.4]});
  function greet(){ hoverUntil=t+1.6; }
  function attachHero(){
    if(hero){
      observer.unobserve(hero);
      visibility.unobserve(hero);
      hero.removeEventListener("pointerenter",greet);
    }
    hero=document.querySelector("kyro-hero");
    mirror=hero?.canvas?.getContext("2d");
    inView=!!mirror;
    stage.toggleAttribute("data-mirrored",inView);
    if(mirror){
      observer.observe(hero);
      visibility.observe(hero);
      hero.addEventListener("pointerenter",greet);
      greet();
    }
    resize();
  }
  document.addEventListener("kyro-hero-change",attachHero,{signal});
  const pointer=e=>{
    if(e.pointerType!=="mouse"||reduced.matches)return;
    const r=(inView && hero && !stage.closest("header")?hero:stage).getBoundingClientRect();
    gx=clamp((e.clientX-r.left-r.width*.5)/300,-1,1);
    gy=clamp((e.clientY-r.top-r.height*.45)/300,-1,1);
    lastPointer=t;
  };
  let lastMode="", wasStill=false;
  function draw(now) {
    if(signal.aborted) return;
    frame=requestAnimationFrame(draw);
    const s=read(now);
    const still=reduced.matches||s.paused;
    if(document.hidden || (!dirty && (still && wasStill || now-last < (s.mode==="ready"?48:30))))return;
    dirty=false;
    wasStill=still;
    lastMode=s.mode;
    const dt=Math.min(.08,(now-last)/1000);
    last=now;
    t+=dt;
    const smooth=(v,on,k=7)=>still ? 0 : damp(v,Number(on),k,dt);
    walk=smooth(walk,s.mode==="walk");
    joy=smooth(joy,s.mode==="celebrate");
    wave=smooth(wave,s.mode==="wave" || (inView && t<hoverUntil && s.mode==="ready"),9);
    tilt=smooth(tilt,s.mode==="listen");
    think=smooth(think,s.mode==="think");
    talk=smooth(talk,s.mode==="speak",12);
    const energy=s.mode==="speak" && !still ? s.energy : 0;
    // Pick up syllable attacks but space out the body accents. The jaw can
    // follow faster changes than the shoulders, head and ears.
    if(energy-volume>.2 && t-lastAccent>.36) {
      lastAccent=t;
      accent=clamp(energy,0,1);
    }
    volume=still ? 0 : damp(volume,energy,energy>volume?33:16,dt);
    accent=still ? 0 : damp(accent,0,6,dt);
    const cue=s.cue || {kind:"present",side:1,phase:.45};
    const u=cue.phase;
    const sweep=MathUtils.smoothstep(u,0,.22)*(1-MathUtils.smoothstep(u,.69,1));
    const reach=talk*(.13+.87*sweep);
    const sideLead=cue.kind==="greet"?1:cue.side;
    ask=smooth(ask,cue.kind==="question"?reach:0);
    praise=smooth(praise,cue.kind==="praise"?reach:0);
    turn=smooth(turn,sideLead*reach*(cue.kind==="compare"?Math.cos(u*Math.PI):1),6);
    nod=smooth(nod,reach*(cue.kind==="emphasize" ? .15 : .06)*sin(u*TAU-.6)+accent*.065,12);
    flutter=smooth(flutter,cue.kind==="greet"?reach*sin(u*TAU*2.4):0,16);
    if(still) lookX=lookY=0;
    lookX=damp(lookX,!still&&t-lastPointer<2?gx:0,5,dt);
    lookY=damp(lookY,!still&&t-lastPointer<2?gy:0,5,dt);
    idle.setEffectiveWeight(1-walk);
    stride.setEffectiveWeight(walk);
    stride.timeScale=1.17;
    speech.setEffectiveWeight(volume*.8);
    mixer.update(still?0:dt);
    // Preserve the full authored pose before layering expressions. The mixer can
    // skip constant tracks, so never accumulate a procedural offset on a bone.
    for(const [b,q,p] of saved){q.copy(b.quaternion);p.copy(b.position);}
    const phase=TAU*stride.time/stride.getClip().duration;
    const bounce=Math.max(0,sin(8*t))*joy;
    const breath=sin(2.1*t);
    const beat=sin(4.3*t)*talk;
    fox.rotation.y=-.12 + walk*s.direction*1.07 + .05*breath + .08*lookX + .105*turn;
    fox.position.set(.07+walk*(s.travel||0)*.98,-.04+bounce*.35+walk*.065*Math.abs(sin(phase)),0);
    pose("Spine",-.02*breath-.05*tilt+.04*ask,.07*walk*sin(phase),-.025*beat-.046*turn);
    pose("Chest",.03*tilt+.02*breath-.055*praise,.045*beat+.055*turn,-.055*wave);
    pose("Neck",-.12*think+.08*tilt,.08*lookX,.07*tilt);
    pose("Head",.11*lookY+nod+.04*breath-.09*think-.055*ask,
      .22*lookX+.22*think+.06*sin(t*1.1)-.105*turn,.18*tilt-.13*think+.05*wave+.15*ask-.08*praise+.038*beat);
    pose("Jaw",volume*.13,0,0);
    for(let j=0;j<6;j++)pose("Tail"+j,.028*sin(2*t-j*.35),
      (.046+.052*joy+.022*talk+.044*praise)*sin(t*2.7-j*.48),.018*breath+.024*turn);
    if(t>=blinkAt){blinkStart=t;blinkAt=t+2.3+Math.random()*3.6;}
    const blink=Math.max(0,1-Math.abs(t-blinkStart-.085)/.085);
    for(const [side,sign] of [["L",1],["R",-1]]){
      const lift=side==="L"?wave:0;
      const flick=Math.pow(Math.max(0,sin(t*1.7+sign)),20);
      pose(side+"Ear",.09*tilt+.045*beat+.08*accent,0,sign*(.11*tilt+.15*flick-.085*think+.14*ask-.1*praise));
      pose(side+"Brow",.05*think,0,.06*sign*tilt+.1*ask);
      pose(side+"Eye",.07*lookY,0,-.1*lookX);
      pose(side+"Lid",blink*.04,0,0);
      morph("Blink_"+side,blink);
      const lead=sign===sideLead;
      const target=speechPoses[cue.kind][lead?0:1];
      const arm=arms[side];
      for(let i=0;i<arm.length;i++) arm[i]=smooth(arm[i],reach*target[i],(lead?11:8)-i);
      const [spread,bend,out,roll,open]=arm;
      const pulse=(lead ? .12 : .05)*accent+.065*beat*sign;
      pose(side+"Clavicle",.018*breath,.025*beat,sign*(.07*joy+.04*lift+.055*ask));
      gesture(side+"Arm",0,0,1,sign*(.98*lift+.45*joy+spread+.045*beat));
      gesture(side+"Forearm",0,1,0,sign*out);
      gesture(side+"Forearm",1,0,0,-1.75*lift-.34*joy-bend-pulse);
      gesture(side+"Hand",0,0,1,sign*(.36*lift+roll+pulse));
      gesture(side+"Hand",0,1,0,sign*(open*.52+.5*lift));
      gesture(side+"Hand",1,0,0,-open*.74-.97*lift);
      const waveAngle=.39*lift*sin(t*10)+.48*flutter;
      if(side==="L") gesture("LHand",0,0,1,waveAngle);
      for(let finger=0;finger<5;finger++)for(let joint=0;joint<3;joint++){
        const curl=lead && finger>1 ? .17*(bend-open) : .035*talk;
        pose(side+"Finger"+finger+"_"+joint,.028*sin(2*t+finger*.5+joint*.2)+curl,
          joint===0?(finger-2)*.043*open:0,.025*sign*lift);
      }
      pose(side+"Foot",.07*walk*sin(phase)*sign,0,0);
      pose(side+"Shin",-.07*joy*(1-bounce),0,0);
      pose(side+"Thigh",.035*joy*(1-bounce),0,0);
    }
    morph("Smile",.2+.43*wave+.52*joy+.19*talk+.35*praise,.75);
    morph("BrowsUp",.12+.4*tilt+.32*think+.24*volume+.31*ask+.14*accent);
    morph("Surprised",.14*ask+.09*accent);
    morph("MouthOpen",volume*.86,.8);
    renderer.render(scene,camera);
    if(mirror && inView){
      mirror.clearRect(0,0,canvas.width,canvas.height);
      mirror.drawImage(canvas,0,0);
      if(hero.dataset.mode!==s.mode) hero.dataset.mode=s.mode;
    }
    for(const [b,q,p] of saved){b.quaternion.copy(q);b.position.copy(p);}
    stage.dataset.ready="true";
  }
  function dispose(){
    cancelAnimationFrame(frame);
    observer.disconnect();
    visibility.disconnect();
    hero?.removeEventListener("pointerenter",greet);
    mixer.stopAllAction();
    mixer.uncacheRoot(fox);
    for(const r of resources){if(r.isTexture) r.image?.close?.();r.dispose();}
    renderer.dispose();
    canvas.remove();
  }
  if(signal.aborted){dispose();return;}
  signal.addEventListener("abort",dispose,{once:true});
  window.addEventListener("pointermove",pointer,{passive:true,signal});
  canvas.addEventListener("webglcontextlost",()=>{delete stage.dataset.ready;},{signal});
  canvas.addEventListener("webglcontextrestored",()=>{dirty=true;},{signal});
  stage.append(canvas);
  observer.observe(stage);
  attachHero();
  draw(performance.now());
}
