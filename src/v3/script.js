<script>
(function(){
  "use strict";
  const W = 1920, H = 1080;
  const $ = id => document.getElementById(id);
  const clamp = THREE.MathUtils.clamp;

  // ---------------------------------------------------------------
  // STAGE SCALING — fixed 1920x1080, scaled proportionally
  // ---------------------------------------------------------------
  // The 3D scene fills the whole window. The HUD keeps the fixed 1920×1080 stage, scaled to fit with a margin
  // and centred on top. VW/VH = the window's size in stage pixels, used to map 3D positions onto the HUD.
  const stage = $('stage'), viewportEl = $('viewport');
  let stageScale = 1, renderer = null, camRef = null, VW = W, VH = H;
  function fit(){
    const ww = window.innerWidth, wh = window.innerHeight;
    // presentation margin: the HUD never touches the window edges (≈2.5% of the width, 16–48px)
    const pad = Math.round(Math.min(48, Math.max(16, ww * 0.025)));
    stageScale = Math.min((ww - pad*2) / W, (wh - pad*2) / H);
    stage.style.setProperty('--s', stageScale);
    VW = ww / stageScale; VH = wh / stageScale;
    if (renderer){
      // full-window canvas; cap the pixel count (~3.7M) so very large / 4K windows stay smooth
      const dpr = window.devicePixelRatio || 1;
      renderer.setPixelRatio(Math.max(0.5, Math.min(2, dpr, Math.sqrt(3.7e6 / (ww * wh)))));
      renderer.setSize(ww, wh, false);
    }
    if (camRef){ camRef.aspect = ww / wh; camRef.updateProjectionMatrix(); }
  }
  // NDC (from Vector3.project) → stage pixels
  function ndcX(x){ return W/2 + x * VW/2; }
  function ndcY(y){ return H/2 - y * VH/2; }
  function inView(sx, sy){ return sx > W/2 - VW/2 + 40 && sx < W/2 + VW/2 - 40 && sy > H/2 - VH/2 + 40 && sy < H/2 + VH/2 - 40; }
  renderer = new THREE.WebGLRenderer({ canvas:$('scene'), antialias:true, alpha:false });
  renderer.setClearColor(0x01050a, 1);
  fit();
  window.addEventListener('resize', fit);

  // ---------------------------------------------------------------
  // SCENE — an open sector you can turn around in
  // ---------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x01060a, 0.0042);
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 1400);
  camRef = camera;
  camera.rotation.order = 'YXZ';

  // directional lights only, so rocks are lit the same wherever you fly
  scene.add(new THREE.AmbientLight(0x1a2a30, 1.15));
  const key = new THREE.DirectionalLight(0x9fd8e0, 0.7); key.position.set(20, 30, 10); scene.add(key);
  const rimA = new THREE.DirectionalLight(0x8ff3ff, 0.9); rimA.position.set(-1, 0.5, -0.6); scene.add(rimA);
  const rimB = new THREE.DirectionalLight(0x3a6b78, 0.6); rimB.position.set(1, -0.3, 0.5); scene.add(rimB);

  // backdrop that travels with the camera: distant stars all around + a landmark planet
  const sky = new THREE.Group(); scene.add(sky);
  function skyStars(n, rMin, rMax, size, opacity, color){
    const g = new THREE.BufferGeometry(), p = new Float32Array(n*3);
    for (let i=0;i<n;i++){
      const r = rMin + Math.random()*(rMax-rMin), th = Math.random()*Math.PI*2, ph = Math.acos(Math.random()*2-1);
      p[i*3] = r*Math.sin(ph)*Math.cos(th); p[i*3+1] = r*Math.cos(ph)*0.8; p[i*3+2] = r*Math.sin(ph)*Math.sin(th);
    }
    g.setAttribute('position', new THREE.BufferAttribute(p,3));
    sky.add(new THREE.Points(g, new THREE.PointsMaterial({ color, size, sizeAttenuation:false, transparent:true, opacity, fog:false, depthWrite:false })));
  }
  // NEBULA SKY (2026-12-16, Orlando: "atmospheric textures… scattered, so the background doesn't feel all black"):
  // a procedural skybox — no image files — baked once at start into a cube map and used as scene.background.
  // Scattered patches of faint gas (low-frequency mask), domain-warped clouds with ridged filaments at their edges,
  // tinted deep teal ↔ indigo with a little cyan where it's densest. Kept dark so the HUD and line art still pop.
  function bakeNebula(size, gain){
    const NEB_FS = `
      varying vec3 vD; uniform float uGain;
      float h(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x + p.y + p.z)); }
      float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0 - 2.0*f);
        return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++){ s += a*n(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vD);
        float mask = smoothstep(0.42, 0.72, fbm(d*1.7 + vec3(3.1, 1.7, 8.2)));            // where the gas is (scattered)
        mask = max(mask, 0.45*smoothstep(0.5, 0.78, fbm(d*3.1 + 11.0)));                   // smaller stray wisps elsewhere
        vec3 w = vec3(fbm(d*2.6 + 1.0), fbm(d*2.6 + 5.2), fbm(d*2.6 + 9.4));
        float c = fbm(d*4.2 + w*1.6);                                                      // billowing clouds
        float r = 1.0 - abs(fbm(d*5.5 + w*1.8)*2.0 - 1.0); r = pow(r, 7.0);                  // bright filaments
        float dens = mask*(smoothstep(0.3, 0.8, c)*0.85 + r*0.4);
        float hue = fbm(d*1.3 + 21.0);
        vec3 teal = vec3(0.03, 0.17, 0.22), indigo = vec3(0.07, 0.07, 0.24), cyan = vec3(0.10, 0.42, 0.50);
        vec3 col = mix(teal, indigo, smoothstep(0.38, 0.62, hue));
        col = mix(col, cyan, smoothstep(0.55, 1.0, dens)*0.6);
        vec3 base = vec3(0.004, 0.02, 0.039);
        gl_FragColor = vec4(base + col*dens*1.45*uGain, 1.0);
      }`;
    const ns = new THREE.Scene();
    ns.add(new THREE.Mesh(new THREE.SphereGeometry(100, 64, 32), new THREE.ShaderMaterial({ side:THREE.BackSide, depthWrite:false,
      vertexShader:'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      uniforms:{ uGain:{ value:gain } }, fragmentShader:NEB_FS })));
    const rt = new THREE.WebGLCubeRenderTarget(size, { generateMipmaps:true, minFilter:THREE.LinearMipmapLinearFilter });
    const cc = new THREE.CubeCamera(1, 500, rt);
    try { cc.update(renderer, ns); } catch(e){ return null; }
    ns.children[0].geometry.dispose(); ns.children[0].material.dispose();
    return rt.texture;
  }
  const nebulaTex = bakeNebula(1024, 1);
  const nebulaDim = bakeNebula(512, 0.4); // the wormhole: a faint glimpse through the tube walls (Orlando 2026-12-16)
  scene.background = nebulaTex;
  skyStars(2600, 900, 1200, 1.4, 0.55, 0xbfe9f2);
  skyStars(360, 900, 1200, 2.4, 0.9, 0xeafcff);
  // line-art planets (same vector style as the rocks): lat/long wire globe, optional rings, near-black fill
  // so stars and rings behind them are hidden. They sit in the backdrop, so they work as landmarks for 360° flying.
  function circlePts(out, r, y, seg, tilt){
    for (let i=0;i<seg;i++){
      const a0 = i/seg*Math.PI*2, a1 = (i+1)/seg*Math.PI*2;
      out.push(Math.cos(a0)*r, y, Math.sin(a0)*r, Math.cos(a1)*r, y, Math.sin(a1)*r);
    }
  }
  // Plexus planets (Orlando 2026-12-15, after a "network globe" reference): a dark glassy sphere with a fresnel glow
  // at the edge, an even field of glowing dots on the surface (no continents), and an outer shell of nodes joined by
  // thin lines (nearest neighbours) that turns the other way. Our cyan / ice colours, additive so it glows.
  // makeWirePlanet keeps its options (radius, color, opacity, axisTilt, pos, spinSpeed); lat/lon are no longer used.
  const _dotTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32,32,0, 32,32,32);
    g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(.35,'rgba(255,255,255,.85)'); g.addColorStop(1,'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0,0,64,64); return new THREE.CanvasTexture(c);
  })();
  const _haloTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const g = x.createRadialGradient(128,128,0, 128,128,128);
    g.addColorStop(0,'rgba(255,255,255,.0)'); g.addColorStop(.36,'rgba(255,255,255,.0)'); g.addColorStop(.42,'rgba(255,255,255,.55)');
    g.addColorStop(.6,'rgba(255,255,255,.14)'); g.addColorStop(1,'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0,0,256,256); return new THREE.CanvasTexture(c);
  })();
  function _rnd(seed){ let t = seed >>> 0; return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ t >>> 15, 1 | t); r ^= r + Math.imul(r ^ r >>> 7, 61 | r); return ((r ^ r >>> 14) >>> 0) / 4294967296; }; }
  function makeWirePlanet(o){
    const g = new THREE.Group(), R = o.radius, col = new THREE.Color(o.color), ice = new THREE.Color(0xd1faff);
    const rnd = _rnd(Math.round(R*977));
    const A = THREE.AdditiveBlending;
    // dark glass core (hides stars behind it), tinted toward the planet colour
    // (2026-12-23, no-hard-edges rule: the opaque core cut a hard dark disc out of the nebula) — the core is now solid in the
    // middle and fades to clear toward the limb, so the globe's edge melts into the sky. Drawn first among the see-through
    // things (renderOrder −1) and still writing depth, so the network's back half stays hidden.
    const fill = new THREE.Mesh(new THREE.SphereGeometry(R*0.995, 48, 32), new THREE.ShaderMaterial({
      vertexShader:'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader:'varying vec3 vN; varying vec3 vV; void main(){ float d = max(dot(vN, vV), 0.); gl_FragColor = vec4(vec3(0.004, 0.027, 0.043), smoothstep(0.0, 0.5, d)); }',
      transparent:true, depthWrite:true, fog:false, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 }));
    fill.renderOrder = -1;
    // fresnel glow: bright at the limb, clear in the middle
    const glow = new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), new THREE.ShaderMaterial({
      uniforms:{ c:{ value:col }, k:{ value:o.opacity } },
      vertexShader:'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader:'uniform vec3 c; uniform float k; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.-max(dot(vN,vV),0.); float l = max(dot(vN, normalize(vec3(-.55,.6,.55))), 0.); float a = pow(f,3.)*0.07 + l*l*0.03 + 0.01; gl_FragColor = vec4(c*a*k*1.6, 1.); }',
      transparent:true, depthWrite:false, blending:A, fog:false }));
    // surface dots: fibonacci lattice, lightly jittered, random brightness
    const nd = Math.round(Math.min(900, 0.035*R*R)), dp = new Float32Array(nd*3), dc = new Float32Array(nd*3);
    for (let i=0;i<nd;i++){
      const y = 1 - (i+0.5)/nd*2, r = Math.sqrt(1-y*y), th = i*2.399963 + (rnd()-0.5)*0.35;
      const v = new THREE.Vector3(Math.cos(th)*r, y + (rnd()-0.5)*0.012, Math.sin(th)*r).normalize().multiplyScalar(R*1.003);
      dp.set([v.x, v.y, v.z], i*3);
      const b = 0.4 + Math.pow(rnd(), 1.8)*0.9, cc = col.clone().lerp(ice, rnd()*0.55).multiplyScalar(b);
      dc.set([cc.r, cc.g, cc.b], i*3);
    }
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp,3)); dg.setAttribute('color', new THREE.BufferAttribute(dc,3));
    const dots = new THREE.Points(dg, new THREE.PointsMaterial({ size: R > 60 ? 2.5 : 1.8, sizeAttenuation:false, map:_dotTex, vertexColors:true,
      transparent:true, opacity:Math.min(1, o.opacity*1.1), depthWrite:false, blending:A, fog:false }));
    // Plexus (Orlando 2026-12-15, after the network-globe reference): two separate layers.
    //  1. surface mesh — an even lattice of nodes on the surface (R×1.005–1.02) linked to nearest neighbours into a loose
    //     triangulated globe; faint lines, so the polygons carry the shape without shouting. Turns with the core.
    //  2. outer shell — a looser cage well off the surface (R×1.18–1.32), linked only among itself, dimmer, turning the
    //     other way, so it reads as separate from the planet.
    function plexus(n, rMin, rMax, even, kMin, kExtra, reach, lineK, nodeK, nodeSize){
      const pts = [];
      for (let i=0;i<n;i++){
        let v;
        if (even){
          const y = 1 - (i+0.5)/n*2, r = Math.sqrt(1-y*y), th = i*2.399963;
          v = new THREE.Vector3(Math.cos(th)*r + (rnd()-0.5)*0.16, y + (rnd()-0.5)*0.16, Math.sin(th)*r + (rnd()-0.5)*0.16);
        } else { const u = rnd()*2-1, th = rnd()*Math.PI*2, r = Math.sqrt(1-u*u); v = new THREE.Vector3(Math.cos(th)*r, u, Math.sin(th)*r); }
        pts.push(v.normalize().multiplyScalar(R*(rMin + rnd()*(rMax-rMin))));
      }
      const maxD = R*Math.sqrt(4*Math.PI/n)*reach, lp = [], lc = [], seen = new Set();
      for (let i=0;i<n;i++){
        const near = [];
        for (let j=0;j<n;j++) if (j!==i){ const d = pts[i].distanceTo(pts[j]); if (d < maxD) near.push([d,j]); }
        near.sort((x,y) => x[0]-y[0]);
        for (const [d,j] of near.slice(0, kMin + (rnd()<kExtra?1:0))){
          const key = i<j ? i+'_'+j : j+'_'+i; if (seen.has(key)) continue; seen.add(key);
          const cc = col.clone().lerp(ice, 0.3).multiplyScalar(lineK*(0.6 + 0.4*rnd()));
          lp.push(pts[i].x,pts[i].y,pts[i].z, pts[j].x,pts[j].y,pts[j].z); lc.push(cc.r,cc.g,cc.b, cc.r,cc.g,cc.b);
        }
      }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp,3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(lc,3));
      const np = new Float32Array(n*3), nc = new Float32Array(n*3);
      pts.forEach((v,i) => { np.set([v.x,v.y,v.z], i*3); const cc = ice.clone().lerp(col, 0.25).multiplyScalar(nodeK*(0.7 + rnd()*0.3)); nc.set([cc.r,cc.g,cc.b], i*3); });
      const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.BufferAttribute(np,3)); ng.setAttribute('color', new THREE.BufferAttribute(nc,3));
      const grp = new THREE.Group();
      grp.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors:true, transparent:true, opacity:o.opacity, depthWrite:false, blending:A, fog:false })));
      grp.add(new THREE.Points(ng, new THREE.PointsMaterial({ vertexColors:true, size:nodeSize, sizeAttenuation:false, map:_dotTex,
        transparent:true, opacity:Math.min(1, o.opacity*2), depthWrite:false, blending:A, fog:false })));
      return grp;
    }
    const big = R > 60;
    const surface = plexus(big ? 150 : 46, 1.005, 1.02, true, 3, 0.5, 1.7, 0.5, 0.95, big ? 3.4 : 2.4);
    const shell = plexus(big ? 110 : 30, 1.18, 1.32, true, 3, 0.4, 1.6, 0.34, 0.6, big ? 2.8 : 2);
    // soft halo ring behind the limb
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map:_haloTex, color:col, transparent:true, opacity:o.opacity*0.9, depthWrite:false, blending:A, fog:false }));
    halo.scale.setScalar(R*2.75); halo.renderOrder = -1;
    const spin = new THREE.Group(); spin.add(fill); spin.add(dots); spin.add(glow); spin.add(surface);
    spin.rotation.z = o.axisTilt || 0;
    shell.rotation.z = (o.axisTilt || 0)*0.6 + 0.3;
    g.add(spin); g.add(shell); // halo sprite dropped (Orlando: the glow shouldn't define the shape)
    g.position.copy(o.pos);
    g.userData = { spin, shell, rim:null, speed:o.spinSpeed || 0.02 };
    sky.add(g);
    return g;
  }
  const planets = [
    // the landmark planet (rings removed per Orlando)
    makeWirePlanet({ radius:150, color:0x0bd5ed, opacity:0.55, axisTilt:0.25,
      pos:new THREE.Vector3(-520, 40, -880), spinSpeed:0.03 }),
    // its moon
    makeWirePlanet({ radius:26, color:0x7fe9f5, opacity:0.6, axisTilt:-0.4,
      pos:new THREE.Vector3(-250, 150, -900), spinSpeed:0.08 }),
    // a second, distant world behind your starting heading, so there's a landmark when you turn around
    makeWirePlanet({ radius:95, color:0x0bd5ed, opacity:0.45, axisTilt:-0.5,
      pos:new THREE.Vector3(620, -60, 760), spinSpeed:0.02 }),
  ];
  const extraPlanets = []; // Planetfall's sky (see PLANETFALL)
  function updatePlanets(dt){
    for (const p of planets.concat(extraPlanets)){
      p.userData.spin.rotation.y += p.userData.speed*dt;
      if (p.userData.shell) p.userData.shell.rotation.y -= p.userData.speed*0.6*dt; // network shell drifts the other way
      if (p.userData.rim) p.userData.rim.quaternion.copy(camera.quaternion).multiply(_rimFix);
    }
  }
  const _rimFix = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0), Math.PI/2);

  // near stars: a volume of points around the ship that wraps as you move, so it's endless in every direction
  const DUST = 1500, BOX = { x:260, y:130, z:260 };
  const dustGeo = new THREE.BufferGeometry(), dustPos = new Float32Array(DUST*3);
  for (let i=0;i<DUST;i++){
    dustPos[i*3] = (Math.random()*2-1)*BOX.x; dustPos[i*3+1] = (Math.random()*2-1)*BOX.y; dustPos[i*3+2] = (Math.random()*2-1)*BOX.z;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos,3));
  // crisp fixed-size points (2px): they still stream past for the sense of motion, but never swell into the big
  // soft blurred balls the old size-with-distance glow sprites made up close (Orlando, 2026-12-14)
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color:0xdff8ff, size:2, sizeAttenuation:false, transparent:true, opacity:0.85,
    depthWrite:false, fog:false, blending:THREE.AdditiveBlending }));
  dust.frustumCulled = false; scene.add(dust);
  // time trial: a layer of fine dust packed close around the ship. Close things passing fast is what reads as speed,
  // so this gives the race its sense of pace without streak lines. Same crisp 2px points as the far dust.
  const NEAR_DUST = 900, NBOX = { x:50, y:28, z:90 };
  const nearPos = new Float32Array(NEAR_DUST*3), nearGeo = new THREE.BufferGeometry();
  for (let i=0;i<NEAR_DUST;i++){ nearPos[i*3] = (Math.random()*2-1)*NBOX.x; nearPos[i*3+1] = (Math.random()*2-1)*NBOX.y; nearPos[i*3+2] = (Math.random()*2-1)*NBOX.z; }
  nearGeo.setAttribute('position', new THREE.BufferAttribute(nearPos, 3));
  const nearDust = new THREE.Points(nearGeo, new THREE.PointsMaterial({ color:0xc9f6ff, size:2, sizeAttenuation:false, transparent:true, opacity:0.55,
    depthWrite:false, fog:true, blending:THREE.AdditiveBlending }));
  nearDust.frustumCulled = false; nearDust.visible = false; scene.add(nearDust);
  function updateNearDust(c){
    nearDust.visible = gameMode === 'trial' || gameMode === 'wormhole' || gameMode === 'defender';
    if (!nearDust.visible) return;
    for (let i=0;i<NEAR_DUST;i++){
      nearPos[i*3]   = wrapNear(nearPos[i*3],   c.x, NBOX.x);
      nearPos[i*3+1] = wrapNear(nearPos[i*3+1], c.y, NBOX.y);
      nearPos[i*3+2] = wrapNear(nearPos[i*3+2], c.z, NBOX.z);
    }
    nearGeo.attributes.position.needsUpdate = true;
  }
  const streakPos = new Float32Array(DUST*6), streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos,3));
  const streakMat = new THREE.LineBasicMaterial({ color:0xbff4ff, transparent:true, opacity:0, depthWrite:false, fog:false, blending:THREE.AdditiveBlending });
  const streaks = new THREE.LineSegments(streakGeo, streakMat); streaks.visible = false; streaks.frustumCulled = false; scene.add(streaks);
  function wrapNear(v, c, half){ if (v - c > half) return v - 2*half; if (v - c < -half) return v + 2*half; return v; }
  function updateDust(c, vel, t){
    for (let i=0;i<DUST;i++){
      dustPos[i*3]   = wrapNear(dustPos[i*3],   c.x, BOX.x);
      dustPos[i*3+1] = wrapNear(dustPos[i*3+1], c.y, BOX.y);
      dustPos[i*3+2] = wrapNear(dustPos[i*3+2], c.z, BOX.z);
    }
    dustGeo.attributes.position.needsUpdate = true;
    streaks.visible = t > 0.03;
    if (!streaks.visible) return;
    const k = 0.18 * t; // trail points back the way the star "came from" relative to you
    for (let i=0;i<DUST;i++){
      const x = dustPos[i*3], y = dustPos[i*3+1], z = dustPos[i*3+2];
      streakPos[i*6] = x; streakPos[i*6+1] = y; streakPos[i*6+2] = z;
      streakPos[i*6+3] = x + vel.x*k; streakPos[i*6+4] = y + vel.y*k; streakPos[i*6+5] = z + vel.z*k;
    }
    streakGeo.attributes.position.needsUpdate = true;
    streakMat.opacity = 0.55 * t;
  }

  // ---------------------------------------------------------------
  // ASTEROIDS — classic sizes that split: large → 2 medium → 2 small → gone
  // ---------------------------------------------------------------
  function makeAsteroidGeometry(seed, detail){
    const geo = new THREE.IcosahedronGeometry(1, detail); // low-poly on purpose
    const pos = geo.attributes.position;
    for (let i=0;i<pos.count;i++){
      const n = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
      const n1 = 0.5*Math.sin(seed + n.x*2.2 + n.y*1.3) + 0.5*Math.cos(seed*1.7 + n.y*2.7 + n.z*1.9);
      const n2 = 0.5*Math.sin(seed*2.3 + n.x*6.1 + n.z*5.4) + 0.5*Math.cos(seed*3.1 + n.y*7.2 + n.x*4.8);
      n.multiplyScalar(Math.max(0.55, 1 + 0.28*n1 + 0.12*n2));
      pos.setXYZ(i, n.x, n.y, n.z);
    }
    geo.computeVertexNormals();
    return geo;
  }
  const rockGeos = Array.from({length:10}, (_, i) => makeAsteroidGeometry(i*1.7 + 0.3, 1));
  // line-art look (classic Asteroids vector style): chunkier 20-face rocks, every edge drawn, with a near-black
  // fill so the rock still hides the stars and lines behind it
  const lineGeos = Array.from({length:10}, (_, i) => makeAsteroidGeometry(i*2.3 + 0.9, 0));
  const lineEdges = lineGeos.map(g => new THREE.EdgesGeometry(g, 1));
  // see-through rocks (2026-12-16, Orlando: no black fill): the fill draws no colour, only depth, so the sky and stars show
  // through the rock while its back edges stay hidden. Render order: stars/sky (0) → fill (1) → edges (2).
  const lineFill = new THREE.MeshBasicMaterial({ colorWrite:false, transparent:true, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 });
  // a faded-out far rock swaps to this: no colour and no depth, so an invisible rock can't cut a dark shape out of what's behind it
  const lineFillOff = new THREE.MeshBasicMaterial({ colorWrite:false, depthWrite:false, transparent:true });
  const LINE_COLOR = 0xd1faff;
  let lineArt = true; // L toggles
  const ROCK_COLORS = [0x2a3338, 0x34474e, 0x3b342b];
  const SIZES = { 3:{ r:5.2, pts:20, dot:5.5 }, 2:{ r:2.7, pts:50, dot:4 }, 1:{ r:1.4, pts:100, dot:2.8 } };
  const SECTOR = 210;        // half-width of the wrapping sector (fly off one side, rocks come round the other)
  const ALT_BAND = 42;       // rocks drift within this height band, same as your vertical dodge range
  const POOL = 210, rocks = []; // asteroids mode uses up to ~70; the time-trial field uses ~190
  for (let i=0;i<POOL;i++){
    const mat = new THREE.MeshPhongMaterial({ color:ROCK_COLORS[i%3], flatShading:true, shininess:4, specular:0x0a1418, emissive:new THREE.Color(0x0b3a44), emissiveIntensity:0.1 });
    const mesh = new THREE.Mesh(rockGeos[i % rockGeos.length], mat); mesh.visible = false; mesh.renderOrder = 1; scene.add(mesh);
    // fog:false — the fog colour is near-black, so fogged edges read as black outlines against the nebula; far rocks fade out instead (below)
    const edgeMat = new THREE.LineBasicMaterial({ color:LINE_COLOR, transparent:true, opacity:0.95, fog:false });
    const edges = new THREE.LineSegments(lineEdges[i % lineEdges.length], edgeMat); edges.renderOrder = 2; mesh.add(edges);
    rocks.push({ mesh, edges, solidMat:mat, solidGeo:mesh.geometry, lineGeo:lineGeos[i % lineGeos.length],
      active:false, size:3, r:1, vel:new THREE.Vector3(), rot:new THREE.Vector3(), threat:false });
  }
  function applyRockStyle(){
    for (const k of rocks){
      k.mesh.geometry = lineArt ? k.lineGeo : k.solidGeo;
      k.mesh.material = lineArt ? lineFill : k.solidMat;
      k.edges.visible = lineArt;
    }
    for (const sh of shards) sh.mesh.material = shardMatFor(sh.hot);
  }
  function toggleRockStyle(){ lineArt = !lineArt; applyRockStyle(); }
  function spawnRock(size, pos, vel){
    const k = rocks.find(x => !x.active); if (!k) return null;
    k.active = true; k.size = size; k.r = SIZES[size].r;
    k.mesh.position.copy(pos); k.mesh.scale.setScalar(k.r); k.mesh.visible = true;
    k.mesh.rotation.set(Math.random()*6, Math.random()*6, Math.random()*6);
    k.vel.copy(vel);
    k.rot.set((Math.random()-0.5)*1.2, (Math.random()-0.5)*1.2, (Math.random()-0.5)*1.2);
    k.stun = 0; k.wh = null;
    k.aimOff = (Math.random()-0.5) * 0.6; // each rock comes at you from a slightly different line
    k.aimY = (Math.random()-0.5) * 16;
    k.lane = Math.random() * Math.PI * 2; // the side (world bearing from the ship) this rock attacks from
    return k;
  }
  function rocksAlive(){ let n = 0; for (const k of rocks) if (k.active) n++; return n; }
  // hits still needed to clear the wave (a large rock = itself + 2 medium + 4 small = 7 hits)
  function hitsLeft(){ let n = 0; for (const k of rocks) if (k.active) n += k.size === 3 ? 7 : k.size === 2 ? 3 : 1; return n; }

  // --- pooled shard debris ---
  const shardGeo = new THREE.TetrahedronGeometry(0.4, 0);
  const shardMatCyan = new THREE.MeshStandardMaterial({ color:0x232a2e, emissive:0x8ff3ff, emissiveIntensity:0.5, roughness:0.8 });
  const shardMatHot  = new THREE.MeshStandardMaterial({ color:0x2a1a12, emissive:0xff8a3a, emissiveIntensity:0.9, roughness:0.8 });
  const shardLineCyan = new THREE.MeshBasicMaterial({ color:0xd1faff, wireframe:true });
  const shardLineHot  = new THREE.MeshBasicMaterial({ color:0xff9a4a, wireframe:true });
  const shardLineRed  = new THREE.MeshBasicMaterial({ color:0xfc4340, wireframe:true });
  function shardMatFor(hot){
    if (hot === 'red') return shardLineRed;
    return lineArt ? (hot ? shardLineHot : shardLineCyan) : (hot ? shardMatHot : shardMatCyan);
  }
  const shards = [];
  for (let i=0;i<90;i++){
    const mesh = new THREE.Mesh(shardGeo, shardMatCyan); mesh.visible = false; scene.add(mesh);
    shards.push({ mesh, vel:new THREE.Vector3(), rot:new THREE.Vector3(), life:0, maxLife:1, active:false });
  }
  function spawnFracture(position, scale, count, hot, baseVel){
    let n = 0;
    for (const sh of shards){
      if (sh.active) continue;
      sh.active = true; sh.mesh.visible = true; sh.hot = hot;
      sh.mesh.material = shardMatFor(hot);
      sh.mesh.position.copy(position);
      sh.mesh.scale.setScalar(0.4 + Math.random()*0.5*Math.min(scale,3));
      const sp = hot ? 22 : 14;
      sh.vel.set((Math.random()-0.5)*sp, (Math.random()-0.5)*sp, (Math.random()-0.5)*sp);
      if (baseVel) sh.vel.add(baseVel);
      sh.rot.set((Math.random()-0.5)*6, (Math.random()-0.5)*6, (Math.random()-0.5)*6);
      sh.maxLife = sh.life = 0.5 + Math.random()*(hot ? 0.7 : 0.4);
      if (++n >= count) break;
    }
  }
  function updateShards(dt){
    for (const sh of shards){
      if (!sh.active) continue;
      sh.life -= dt;
      if (sh.life <= 0){ sh.active = false; sh.mesh.visible = false; continue; }
      sh.vel.multiplyScalar(1 - 2.4*dt);
      sh.mesh.position.addScaledVector(sh.vel, dt);
      sh.mesh.rotation.x += sh.rot.x*dt; sh.mesh.rotation.y += sh.rot.y*dt; sh.mesh.rotation.z += sh.rot.z*dt;
      sh.mesh.scale.multiplyScalar(0.985 + 0.015*Math.max(0, sh.life/sh.maxLife));
    }
  }

  // ---------------------------------------------------------------
  // PHASERS
  // ---------------------------------------------------------------
  function glowTexture(inner, outer){
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const ctx = c.getContext('2d'), g = ctx.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0, inner); g.addColorStop(0.25, outer); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0,0,128,128);
    return new THREE.CanvasTexture(c);
  }
  const impactTex = glowTexture('rgba(255,240,220,1)', 'rgba(255,138,58,0.55)');
  const beamCoreMat = new THREE.MeshBasicMaterial({ color:0xffe2c4, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, fog:false });
  const beamGlowMat = new THREE.MeshBasicMaterial({ color:0xff6a1f, transparent:true, opacity:0.45, blending:THREE.AdditiveBlending, depthWrite:false, fog:false });
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  const beams = [];
  for (let i=0;i<4;i++){
    const g = new THREE.Group();
    const core = new THREE.Mesh(beamGeo, beamCoreMat.clone()); core.scale.set(0.08, 1, 0.08);
    const glow = new THREE.Mesh(beamGeo, beamGlowMat.clone()); glow.scale.set(0.34, 1, 0.34);
    g.add(core); g.add(glow); g.visible = false; scene.add(g);
    beams.push({ g, core, glow, life:0, side:1, target:null, end:new THREE.Vector3() });
  }
  const impacts = [];
  for (let i=0;i<6;i++){
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:impactTex, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, fog:false }));
    sp.visible = false; scene.add(sp); impacts.push({ sp, life:0, size:6 });
  }
  function spawnImpact(pos, size){
    const im = impacts.find(i => i.life <= 0) || impacts[0];
    im.sp.position.copy(pos); im.size = size; im.life = 0.3; im.sp.visible = true;
  }
  const _up = new THREE.Vector3(0,1,0), _a = new THREE.Vector3(), _d = new THREE.Vector3();
  function placeBeam(b){
    _a.set(2.4*b.side, -2.1, -2.5).applyMatrix4(camera.matrixWorld); // emitters below/beside the viewscreen
    if (b.target && b.target.active) b.end.copy(b.target.mesh.position);
    _d.subVectors(b.end, _a);
    const len = _d.length();
    b.g.position.copy(_a).addScaledVector(_d, 0.5);
    b.g.quaternion.setFromUnitVectors(_up, _d.normalize());
    b.g.scale.set(1, len, 1);
  }

  // ---------------------------------------------------------------
  // HOSTILE SAUCERS — classic Asteroids flying saucers, red line art
  //   large: slow, wanders, fires roughly at you (200 pts)
  //   small: from wave 3, faster, leads its shots (1,000 pts)
  // ---------------------------------------------------------------
  const SAUCER_RED = 0xfc4340;
  function makeSaucer(){
    // side profile (radius, height), spun into rings + meridians, like the 1979 saucer drawn in 3D
    const prof = [[0.0,0.62],[0.22,0.6],[0.36,0.36],[1.0,0.06],[1.0,-0.02],[0.62,-0.3],[0.0,-0.32]];
    const pts = [], SEG = 40, MER = 8;
    for (let i=1;i<prof.length-1;i++){
      const [r, y] = prof[i];
      for (let k=0;k<SEG;k++){
        const a0 = k/SEG*Math.PI*2, a1 = (k+1)/SEG*Math.PI*2;
        pts.push(Math.cos(a0)*r, y, Math.sin(a0)*r, Math.cos(a1)*r, y, Math.sin(a1)*r);
      }
    }
    for (let m=0;m<MER;m++){
      const a = m/MER*Math.PI*2, c = Math.cos(a), sn = Math.sin(a);
      for (let i=0;i<prof.length-1;i++){
        const [r0,y0] = prof[i], [r1,y1] = prof[i+1];
        pts.push(c*r0, y0, sn*r0, c*r1, y1, sn*r1);
      }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const g = new THREE.Group();
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color:SAUCER_RED }));
    const fill = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r,y]) => new THREE.Vector2(r*0.98, y)), 24),
      new THREE.MeshBasicMaterial({ color:0x0a0203, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 }));
    g.add(fill); g.add(lines); g.visible = false; scene.add(g);
    return g;
  }
  const saucers = [makeSaucer(), makeSaucer(), makeSaucer(), makeSaucer()].map(mesh => ({ mesh, active:false, isSaucer:true, small:false, r:4,
    vel:new THREE.Vector3(), life:0, turnT:0, fireT:0, threat:true }));
  const boltTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,'rgba(255,235,230,1)'); g.addColorStop(0.3,'rgba(252,67,64,0.9)'); g.addColorStop(1,'rgba(252,67,64,0)');
    x.fillStyle = g; x.fillRect(0,0,64,64); return new THREE.CanvasTexture(c);
  })();
  const bolts = [];
  for (let i=0;i<16;i++){
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:boltTex, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, fog:false }));
    sp.scale.setScalar(2.6); sp.visible = false; scene.add(sp);
    bolts.push({ sp, vel:new THREE.Vector3(), life:0 });
  }
  const BOLT_SPEED = 70;
  let saucerTimer = 35, saucerAlert = 0, hostileBehind = Infinity;

  function spawnSaucer(){
    if (gameMode === 'wormhole'){ whSpawnSaucer(Math.random()*Math.PI*2, 0, 0.9, 22); return; }
    if (saucers.filter(x => x.active).length >= 2) return; // open space and time trial: two at most, as before
    const s = saucers.find(x => !x.active); if (!s) return;
    if (gameMode === 'trial'){
      // time trial: comes in from ahead and off to one side, then rides along in front of you, weaving and firing back.
      // Later in the course some are the small, sharp-shooting kind.
      s.small = trial.next >= 12 && Math.random() < 0.35;
      s.r = s.small ? 2.4 : 4.4; s.mesh.scale.setScalar(s.r);
      s.side = Math.random() < 0.5 ? -1 : 1; s.phase = Math.random() * 6;
      s.mesh.position.copy(ship.pos).addScaledVector(fwd, 230).addScaledVector(right, s.side * 90); s.mesh.position.y += 10;
      s.vel.set(0, 0, 0);
      s.life = 24; s.fireT = 2.5 + Math.random(); s.turnT = 0;
      s.active = true; s.mesh.visible = true;
      saucerAlert = 2.5;
      startWarble(s);
      return;
    }
    s.small = wave >= 3 && Math.random() < Math.min(0.75, 0.25 + (wave-3)*0.15);
    s.r = s.small ? 2.4 : 4.4;
    s.mesh.scale.setScalar(s.r);
    const a = Math.random()*Math.PI*2, d = 230;
    s.mesh.position.set(ship.pos.x + Math.cos(a)*d, (Math.random()*2-1)*ALT_BAND*0.6, ship.pos.z + Math.sin(a)*d);
    // head roughly across your area, passing somewhere near you
    _d.set(ship.pos.x + (Math.random()-0.5)*120 - s.mesh.position.x, 0, ship.pos.z + (Math.random()-0.5)*120 - s.mesh.position.z).normalize();
    s.vel.copy(_d).multiplyScalar(s.small ? 26 : 16);
    s.life = 26; s.turnT = 2 + Math.random()*2; s.fireT = 1.5 + Math.random();
    s.active = true; s.mesh.visible = true;
    saucerAlert = 2.5;
    startWarble(s);
  }
  function removeSaucer(s){
    s.active = false; s.mesh.visible = false; stopWarble(s);
    if (lockTarget === s) lockTarget = null;
  }
  function destroySaucer(s, byPhaser){
    if (byPhaser && gameMode === 'wormhole') whBurst(s.mesh.position, RED, true);
    spawnFracture(s.mesh.position, 3, 18, 'red', s.vel);
    spawnImpact(s.mesh.position, s.r * 3.5);
    if (byPhaser) score += (s.small ? 1000 : 200) * (thrustAmt > 0.5 ? 2 : 1);
    if (byPhaser && gameMode === 'trial'){ trial.left = Math.min(TRIAL_CAP, trial.left + 2); trial.killNote = 1.6; trial.passNote = 0; trial.boost = Math.min(1, trial.boost + BOOST_KILL); trial.boostGain = 0.6; } // +2 s for shooting one down
    sfxBoom(true);
    removeSaucer(s);
  }
  function saucerFire(s){
    const b = bolts.find(x => x.life <= 0); if (!b) return;
    const from = s.mesh.position;
    if (s.small){
      // lead the target: aim where you'll be when the bolt arrives
      const t = from.distanceTo(ship.pos) / BOLT_SPEED;
      _a.copy(ship.pos).addScaledVector(shipVel, t * 0.9);
    } else {
      _a.copy(ship.pos);
      _a.x += (Math.random()-0.5)*40; _a.y += (Math.random()-0.5)*14; _a.z += (Math.random()-0.5)*40;
    }
    b.vel.subVectors(_a, from).normalize().multiplyScalar(BOLT_SPEED);
    b.sp.position.copy(from); b.life = 3.6; b.sp.visible = true;
    sfxSaucerShot(from.distanceTo(ship.pos));
  }

  function updateSaucers(dt, flying, best, bestDist){
    hostileBehind = Infinity;
    if (flying && waveBreak <= 0){
      saucerTimer -= dt;
      if (saucerTimer <= 0){
        spawnSaucer();
        saucerTimer = gameMode === 'wormhole' ? 20 + Math.random()*8 : gameMode === 'trial' ? 10 + Math.random()*5 // time trial level 2: a steady stream, at most two at once
          : wave === 1 ? 999 : Math.max(9, 30 - wave*4) + Math.random()*10; // round 1: just the one
      }
    }
    if (saucerAlert > 0) saucerAlert -= dt;
    for (const s of saucers){
      if (!s.active) continue;
      const p = s.mesh.position;
      s.life -= dt;
      if (s.life <= 0){ removeSaucer(s); continue; }
      if (gameMode === 'wormhole'){
        s.phase += dt;
        const su = wh.u + 75 + s.back + 20*Math.sin(s.phase*0.7) + (s.life < 3 ? 600 : 0);
        const a = s.a0 + s.wob*Math.sin(s.phase*0.6), rr = 10 + 5*Math.sin(s.phase*1.3);
        whPoint(su, Math.cos(a)*rr, Math.sin(a)*rr, _d);
        _a.subVectors(_d, p).multiplyScalar(1.8); if (_a.length() > 220) _a.setLength(220);
        s.vel.lerp(_a, Math.min(1, 5*dt));
      }
      else if (gameMode === 'trial'){
        // pursuit: hold a weaving station 50–90 ahead of you and off to one side; peel away ahead when its time is up
        s.phase += dt;
        _d.copy(ship.pos).addScaledVector(fwd, 70 + 20*Math.sin(s.phase*0.7)).addScaledVector(right, s.side*(26 + 14*Math.sin(s.phase*1.1)));
        _d.y += 6 + 7*Math.sin(s.phase*1.3);
        if (s.life < 3) _d.addScaledVector(fwd, 500).y += 60;
        _a.subVectors(_d, p).multiplyScalar(1.8); if (_a.length() > 200) _a.setLength(200); // fast enough to keep station on a boost
        s.vel.lerp(_a, Math.min(1, 5*dt));
      }
      // classic zig-zag: change course every couple of seconds
      else if ((s.turnT -= dt) <= 0){
        s.turnT = 1.6 + Math.random()*1.8;
        const ang = (Math.random()-0.5) * 1.3, c = Math.cos(ang), sn = Math.sin(ang);
        const vx = s.vel.x*c - s.vel.z*sn, vz = s.vel.x*sn + s.vel.z*c; s.vel.x = vx; s.vel.z = vz;
        s.vel.y = (Math.random()-0.5) * 8;
      }
      p.addScaledVector(s.vel, dt);
      if (gameMode !== 'wormhole' && Math.abs(p.y) > ALT_BAND){ p.y = Math.sign(p.y)*ALT_BAND; s.vel.y *= -1; }
      if (gameMode === 'asteroids'){ p.x = wrapNear(p.x, ship.pos.x, SECTOR); p.z = wrapNear(p.z, ship.pos.z, SECTOR); }
      s.mesh.rotation.y += dt * 1.6;
      s.mesh.rotation.z = Math.sin(camT*2 + s.r) * 0.08;

      _rel.subVectors(p, ship.pos);
      const dist = _rel.length();
      updateWarble(s, dist);
      if (flying){
        s.fireT -= dt;
        if (s.fireT <= 0 && dist < 210){ saucerFire(s); s.fireT = s.small ? 1.1 + Math.random()*0.6 : 1.7 + Math.random()*0.9; }
        if (invuln <= 0 && dist < s.r + 2.4){ damageShip(70, p); destroySaucer(s, false); continue; }
      }
      if (_rel.dot(fwd) < 0 && dist < 140) hostileBehind = Math.min(hostileBehind, dist);

      _cam.copy(p).applyMatrix4(camera.matrixWorldInverse);
      let onScreen = false;
      if (_cam.z < -2){
        _proj.copy(p).project(camera);
        const sx = ndcX(_proj.x), sy = ndcY(_proj.y);
        onScreen = inView(sx, sy);
        // hostiles win the lock over rocks if they're inside the reticle at all
        if (!keys.rear && dist < LOCK_RANGE && Math.hypot(sx - RETICLE_CX, sy - RETICLE_CY) < RETICLE_R){
          if (!best || !best.isSaucer || dist < bestDist){ best = s; bestDist = dist; }
        }
      }
      if (!onScreen && dist < 200) edgeList.push({ x:_cam.x, y:_cam.y, d:Math.min(dist, 20), threat:true });
    }
    // bolts
    for (const b of bolts){
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0){ b.sp.visible = false; continue; }
      b.sp.position.addScaledVector(b.vel, dt);
      b.sp.scale.setScalar(2.2 + Math.sin(camT*40)*0.4);
      if (flying && invuln <= 0 && b.sp.position.distanceTo(ship.pos) < 2.8){
        b.life = 0; b.sp.visible = false; damageShip(45, b.sp.position); continue;
      }
      // saucer shots break any rock they hit, like the original
      for (const k of rocks){
        if (k.active && b.sp.position.distanceTo(k.mesh.position) < k.r){ splitRock(k, false); b.life = 0; b.sp.visible = false; break; }
      }
    }
    return { best, bestDist };
  }

  // ---------------------------------------------------------------
  // INPUT — mouse turns (pointer lock), keys dodge / thrust / fire
  // ---------------------------------------------------------------
  const keys = { turnL:false, turnR:false, strafeL:false, strafeR:false, up:false, down:false, thrust:false, brake:false, rear:false };
  const keyMap = { ArrowLeft:'turnL', ArrowRight:'turnR', ArrowUp:'up', ArrowDown:'down',
                   a:'strafeL', A:'strafeL', d:'strafeR', D:'strafeR', w:'up', W:'up', s:'down', S:'down',
                   Shift:'thrust', e:'thrust', E:'thrust', q:'brake', Q:'brake', c:'rear', C:'rear' };
  const codeMap = { KeyA:'strafeL', KeyD:'strafeR', KeyW:'up', KeyS:'down', KeyE:'thrust', KeyQ:'brake', KeyC:'rear',
                    ShiftLeft:'thrust', ShiftRight:'thrust', ArrowLeft:'turnL', ArrowRight:'turnR', ArrowUp:'up', ArrowDown:'down' };
  let mouseDX = 0, mouseDY = 0, hadLock = false;
  window.addEventListener('keydown', e => {
    const k = keyMap[e.key] || codeMap[e.code];
    if (paused && overlayKey(e)) return; // map / briefing / debrief keys (see CAMPAIGN)
    if (pf.outro >= 0 && !paused && (e.key === 'Enter' || e.code === 'Space')){ pf.skip = true; e.preventDefault(); return; } // skip the ending
    if (k){ keys[k] = true; e.preventDefault(); }
    if (e.code === 'Space'){ e.preventDefault(); if (!e.repeat){ firing = true; fireQueued = true; } }
    if (e.key === 'm' || e.key === 'M') toggleMute();
    if (e.key === 'f' || e.key === 'F') toggleWeight();
    if (e.key === 'l' || e.key === 'L') toggleRockStyle();
    if (e.key === 'Escape' && mission === 'flying' && !paused) pause();
  });
  window.addEventListener('keyup', e => {
    const k = keyMap[e.key] || codeMap[e.code];
    if (k){ keys[k] = false; e.preventDefault(); }
    if (e.code === 'Space') firing = false;
  });
  stage.addEventListener('mousemove', e => {
    if (document.pointerLockElement === stage){ mouseDX += e.movementX || 0; mouseDY += e.movementY || 0; }
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === stage) hadLock = true;
    else if (hadLock && mission === 'flying' && !paused) pause();
  });

  const engageEl = $('engage');
  let engageHideT = 0;
  const ov = { scoreLbl:$('ov-score-lbl'), score:$('ov-score'), title:$('ov-title'), sub:$('ov-sub'), btn:$('ov-btn-txt'), mode:$('ov-mode'),
    keys:$('ov-keys'), link:$('ov-link'), btnEl:$('ov-btn'), panel:$('ov-panel'), pLbl:$('ovp-lbl'), pName:$('ovp-name'), pMarks:$('ovp-marks') };
  // mode picker: click a mode (doesn't start the game) or press T
  ov.mode.addEventListener('pointerdown', e => {
    e.stopPropagation();
    const m = e.target.dataset && e.target.dataset.mode;
    setMode(m || (gameMode === 'trial' ? 'asteroids' : 'trial'));
  });
  function paintModes(){ for (const s of ov.mode.querySelectorAll('span')) s.classList.toggle('on', s.dataset.mode === gameMode); }
  function setMode(m){
    if (m === gameMode || (mission !== 'ready' && mission !== 'lost')) return;
    gameMode = m; trialLevel = 0;
    try { localStorage.setItem('stta.mode', m); } catch(e){}
    mission = 'ready'; resetMission(); showReady();
  }
  function showReady(){
    if (gameMode === 'trial'){
      const b = trialBest();
      showOverlay({ scoreLabel:'BEST TIME', scoreText: b ? fmtTime(b) : null, title:'TIME TRIAL',
        line1:TRIAL_LEVELS[trialLevel].name + ' &nbsp;•&nbsp; FLY THROUGH ' + GATE_N + ' GATES &nbsp;•&nbsp; FOLLOW THE ARROWS',
        line2:'CLEAN GATES ADD TIME &nbsp;•&nbsp; MISS ONE AND THE NEXT IS A MUST-PASS', button:'ENGAGE', modes:true });
    } else {
      showOverlay({ score:0, title:'ROUND ONE', line1:'THE ASTEROIDS ARE COMING FOR YOU',
        line2:'CLEAR THEM BEFORE THE CLOCK RUNS OUT &nbsp;•&nbsp; EACH ROUND GETS HARDER', button:'ENGAGE', modes:true });
    }
  }
  const NUM_WORDS = ['ZERO','ONE','TWO','THREE','FOUR','FIVE','SIX','SEVEN','EIGHT','NINE','TEN','ELEVEN','TWELVE',
    'THIRTEEN','FOURTEEN','FIFTEEN','SIXTEEN','SEVENTEEN','EIGHTEEN','NINETEEN','TWENTY'];
  function numWord(n){ return NUM_WORDS[n] || String(n); }
  let engaged = false, paused = true, mission = 'ready'; // ready | flying | lost
  let ovState = 'map'; // which overlay is up: map | brief | pause | done | failed | play
  // one layout for every screen (Figma "Gamescreen Overlay"): score, big title, two-line subtitle, pill button, key bar
  // ---- fixed-width digits: each digit gets a cell as wide as the widest digit in the current font ----
  const _mc = document.createElement('canvas').getContext('2d');
  const _monoW = new Map();
  function monoCell(elm){
    const cs = getComputedStyle(elm);
    const key = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    let w = _monoW.get(key);
    if (w === undefined){
      _mc.font = key; w = 0;
      for (let d = 0; d < 10; d++) w = Math.max(w, _mc.measureText(String(d)).width);
      w = { all: w, one: _mc.measureText('1').width };
      _monoW.set(key, w);
    }
    const ls = parseFloat(cs.letterSpacing) || 0;
    return { key, w: w.all + ls, w1: w.one + ls };
  }
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => _monoW.clear());
  // tightOne: a '1' keeps its own narrow width instead of a full cell (used for SCORE, which changes in steps,
  // so the occasional width change when a 1 appears is fine; the timer keeps full cells so it never shifts)
  function setMono(elm, str, tightOne){
    str = String(str);
    const c = monoCell(elm);
    if (elm._mono === str && elm._monoK === c.key && elm._monoW === c.w) return;
    elm._mono = str; elm._monoK = c.key; elm._monoW = c.w;
    let h = '';
    for (const ch of str){
      if (ch >= '0' && ch <= '9'){
        const w = (tightOne && ch === '1') ? c.w1 : c.w;
        h += '<span class="dg" style="width:' + w.toFixed(2) + 'px">' + ch + '</span>';
      } else h += '<span class="sp">' + ch + '</span>';
    }
    elm.innerHTML = h;
  }
  function showOverlay(o){
    const showScore = o.score != null || o.scoreText != null;
    ov.scoreLbl.hidden = !(showScore || o.scoreLabel);
    ov.score.hidden = !showScore;
    engageEl.classList.toggle('map', !!o.map);
    engageEl.classList.toggle('debrief', !!o.debrief);
    ov.keys.hidden = o.keys === false;
    ov.link.hidden = !o.link; if (o.link) ov.link.textContent = o.link;
    showPanel(o.panel);
    ov.scoreLbl.textContent = o.scoreLabel || 'SCORE';
    if (showScore) setMono(ov.score, o.scoreText != null ? o.scoreText : o.score.toLocaleString(), true);
    ov.mode.hidden = !o.modes; paintModes();
    ov.title.textContent = o.title;
    ov.title.classList.toggle('cyan', !o.red);
    ov.sub.innerHTML = '<div class="l1">' + (o.line1 || '') + '</div><div class="l2' + (o.white2 ? ' white' : '') + '">' + (o.line2 || '') + '</div>';
    ov.btn.textContent = o.button;
    clearTimeout(engageHideT);
    engageEl.hidden = false; void engageEl.offsetWidth; engageEl.classList.remove('out'); stage.classList.add('overlay-on'); viewportEl.classList.add('overlay-on');
  }
  function lockPointer(){
    try { const p = stage.requestPointerLock && stage.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch(e){}
  }
  function engage(){
    if (mission === 'lost') resetMission();
    mission = 'flying'; engaged = true; paused = false; ovState = 'play'; stage.classList.remove('overlay-on'); viewportEl.classList.remove('overlay-on');
    engageEl.classList.add('out'); clearTimeout(engageHideT); engageHideT = setTimeout(() => { if (!paused) engageEl.hidden = true; }, 460);
    try { window.focus(); stage.focus({ preventScroll:true }); } catch(e){}
    lockPointer(); audio(); clock.getDelta();
  }
  function pause(){
    paused = true; firing = false; for (const k in keys) keys[k] = false; ovState = 'pause';
    if (gameMode === 'trial'){
      const n = Math.min(trial.next + 1, GATE_N);
      showOverlay({ scoreLabel:'LAP TIME', scoreText:fmtTime(trial.lap + trial.penalty), title:'PAUSED',
        line1:TRIAL_LEVELS[trialLevel].name + ' &nbsp;•&nbsp; GATE ' + n + ' OF ' + GATE_N + ' &nbsp;•&nbsp; ' + fmtTime(Math.max(0, trial.left)) + ' LEFT',
        line2: trial.goBack ? 'FLY BACK THROUGH GATE ' + n : trial.mustPass ? 'GATE ' + n + ' IS A MUST-PASS' : 'CLEAN GATES ADD TIME',
        button:'RESUME', link:'ABORT · MISSION MAP' });
      if (document.pointerLockElement === stage) try { document.exitPointerLock(); } catch(e){}
      return;
    }
    if (gameMode === 'wormhole'){
      showOverlay({ score, title:'PAUSED', line1:missionTag() + ' &nbsp;•&nbsp; ' + fmtTime(waveTime) + ' LEFT',
        line2:'WORMHOLE EXIT ' + whLeft() + ' AHEAD', button:'RESUME', link:'ABORT · MISSION MAP' });
      if (document.pointerLockElement === stage) try { document.exitPointerLock(); } catch(e){}
      return;
    }
    if (gameMode === 'defender'){
      showOverlay({ score, title:'PAUSED', line1:missionTag() + ' &nbsp;•&nbsp; ' + fmtTime(waveTime) + ' LEFT',
        line2:dfLeft() + ' LANDERS LEFT &nbsp;•&nbsp; ' + dfAlive() + ' OF ' + DF_COLONISTS + ' COLONISTS SAFE', button:'RESUME', link:'ABORT · MISSION MAP' });
      if (document.pointerLockElement === stage) try { document.exitPointerLock(); } catch(e){}
      return;
    }
    const hl = hitsLeft();
    showOverlay({ score, title:'PAUSED', line1:missionTag() + ' &nbsp;•&nbsp; ' + fmtTime(waveTime) + ' LEFT',
      line2: waveBreak > 0 ? 'NEXT ROUND INCOMING' : hl + (hl === 1 ? ' HIT' : ' HITS') + ' TO CLEAR', button:'RESUME', link:'ABORT · MISSION MAP' });
    if (document.pointerLockElement === stage) try { document.exitPointerLock(); } catch(e){}
  }
  // no preventDefault: it would stop the frame from taking keyboard focus
  viewportEl.addEventListener('pointerdown', () => { // whole window, not just the HUD stage
    if (!engaged || paused){ if (ovState === 'brief' || ovState === 'pause') engage(); return; }
    if (pf.outro >= 0){ pf.skip = true; return; } // skip the Planetfall ending
    if (document.pointerLockElement !== stage) lockPointer();
    firing = true; fireQueued = true;
  });
  window.addEventListener('pointerup', () => { firing = false; });
  window.addEventListener('blur', () => { if (mission === 'flying' && !paused) pause(); });

  // ---------------------------------------------------------------
  // SOUND (Web Audio, synthesized)
  // ---------------------------------------------------------------
  let actx = null, muted = false, engine = null;
  const muteEl = $('mute');
  function audio(){
    if (!actx){ try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e){ actx = null; } }
    if (actx && actx.state === 'suspended') actx.resume();
    ensureEngine();
    return muted ? null : actx;
  }
  function ensureEngine(){
    if (engine || !actx) return;
    const len = actx.sampleRate * 2, buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i=0;i<len;i++){ last = (last + 0.02*(Math.random()*2-1)) / 1.02; d[i] = last * 3.5; }
    const src = actx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
    const g = actx.createGain(); g.gain.value = 0;
    src.connect(lp); lp.connect(g); g.connect(actx.destination); src.start();
    engine = { lp, g };
  }
  function updateEngine(t, speedFrac){
    if (!engine) return;
    const now = actx.currentTime, on = !muted && mission === 'flying' && !paused;
    engine.g.gain.setTargetAtTime(on ? 0.03 + speedFrac*0.06 + t*0.24 : 0, now, 0.12);
    engine.lp.frequency.setTargetAtTime(110 + speedFrac*80 + t*300, now, 0.15);
  }
  function toggleMute(){ muted = !muted; muteEl.textContent = muted ? 'SOUND OFF' : 'SOUND ON'; }
  // UI sounds (2026-12-15, Orlando): console-style blips for the overlay CTA and the mission cards.
  // CTA hover = a soft rising glass blip; CTA click = a bright two-step "engage" chirp with a small air whoosh.
  // Card hover = a short muted low tick; card select = a quick two-note console beep; locked card = a dull low buzz.
  // (Browsers only allow sound after the first click/key, so hovers are silent until then.)
  function uiTone(ac, t0, f0, f1, dur, vol, type, lp){
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur*0.8);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let out = g;
    if (lp){ const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; g.connect(f); out = f; }
    o.connect(g); out.connect(ac.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function uiAudio(){ return (actx && actx.state === 'running' && !muted) ? actx : null; } // hover never wakes audio by itself
  function sfxBtnHover(){
    const ac = uiAudio(); if (!ac) return; const t = ac.currentTime;
    uiTone(ac, t, 1180, 1760, 0.11, 0.035, 'sine');
    uiTone(ac, t + 0.02, 2360, 2640, 0.07, 0.012, 'triangle');
  }
  function sfxBtnClick(){
    const ac = audio(); if (!ac) return; const t = ac.currentTime;
    uiTone(ac, t, 880, 880, 0.09, 0.07, 'triangle');
    uiTone(ac, t + 0.07, 1320, 1760, 0.22, 0.08, 'triangle');
    uiTone(ac, t + 0.07, 660, 660, 0.2, 0.025, 'sine');
    const n = ac.sampleRate*0.3, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i=0;i<n;i++) d[i] = (Math.random()*2-1) * (1 - i/n);
    const src = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = b; bp.type = 'bandpass'; bp.Q.value = 0.8; bp.frequency.setValueAtTime(800, t); bp.frequency.exponentialRampToValueAtTime(4200, t+0.28);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t+0.05); g.gain.exponentialRampToValueAtTime(0.0001, t+0.3);
    src.connect(bp); bp.connect(g); g.connect(ac.destination); src.start(t);
  }
  function sfxCardHover(locked){
    const ac = uiAudio(); if (!ac) return; const t = ac.currentTime;
    if (locked) uiTone(ac, t, 220, 200, 0.06, 0.018, 'square', 700);
    else uiTone(ac, t, 620, 640, 0.07, 0.04, 'square', 1500);
  }
  function sfxCardSelect(){
    const ac = audio(); if (!ac) return; const t = ac.currentTime;
    uiTone(ac, t, 1046, 1046, 0.07, 0.045, 'square', 2600);
    uiTone(ac, t + 0.075, 784, 784, 0.1, 0.045, 'square', 2600);
  }
  function sfxCardLocked(){
    const ac = audio(); if (!ac) return; const t = ac.currentTime;
    uiTone(ac, t, 150, 120, 0.18, 0.05, 'sawtooth', 500);
  }
  function sfxPhaser(ramp = 0){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime, out = ac.createGain(), lp = ac.createBiquadFilter();
    const len = 0.32 - 0.16*ramp, vol = 0.09 - 0.03*ramp; // rapid fire: shorter, quieter blips so they don't stack into noise
    lp.type = 'lowpass'; lp.frequency.value = 2600; out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(vol, t+0.015); out.gain.exponentialRampToValueAtTime(0.0001, t+len);
    lp.connect(out); out.connect(ac.destination);
    [880, 886, 1320].forEach((f, i) => {
      const o = ac.createOscillator(); o.type = i === 2 ? 'square' : 'sawtooth';
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f*0.82, t+len);
      const g = ac.createGain(); g.gain.value = i === 2 ? 0.25 : 0.5;
      o.connect(g); g.connect(lp); o.start(t); o.stop(t+len+0.02);
    });
  }
  function sfxBoom(big){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime, len = big ? 0.9 : 0.5;
    const buf = ac.createBuffer(1, Math.floor(ac.sampleRate*len), ac.sampleRate), d = buf.getChannelData(0);
    for (let i=0;i<d.length;i++) d[i] = (Math.random()*2-1) * Math.pow(1 - i/d.length, 2);
    const src = ac.createBufferSource(); src.buffer = buf;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(big ? 900 : 1400, t);
    lp.frequency.exponentialRampToValueAtTime(120, t+len);
    const g = ac.createGain(); g.gain.value = big ? 0.5 : 0.32;
    src.connect(lp); lp.connect(g); g.connect(ac.destination); src.start(t);
  }
  // saucer warble: two-tone square wave, louder as it gets closer (large = low, small = high)
  function startWarble(s){
    const ac = audio(); if (!ac) return;
    const o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain(), g = ac.createGain(), lp = ac.createBiquadFilter();
    o.type = 'square'; o.frequency.value = s.small ? 880 : 440;
    lfo.type = 'square'; lfo.frequency.value = s.small ? 9 : 5; lg.gain.value = s.small ? 160 : 80;
    lfo.connect(lg); lg.connect(o.frequency);
    lp.type = 'lowpass'; lp.frequency.value = 1800; g.gain.value = 0;
    o.connect(lp); lp.connect(g); g.connect(ac.destination); o.start(); lfo.start();
    s.snd = { o, lfo, g };
  }
  function updateWarble(s, dist){
    if (!s.snd || !actx) return;
    const v = (muted || paused) ? 0 : 0.05 * clamp(1 - dist/260, 0, 1);
    s.snd.g.gain.setTargetAtTime(v, actx.currentTime, 0.1);
  }
  function stopWarble(s){
    if (!s.snd) return;
    try { s.snd.o.stop(); s.snd.lfo.stop(); } catch(e){}
    s.snd = null;
  }
  function sfxSaucerShot(dist){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(260, t+0.18);
    g.gain.setValueAtTime(0.06 * clamp(1 - dist/260, 0.15, 1), t); g.gain.exponentialRampToValueAtTime(0.0001, t+0.2);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t+0.22);
  }
  function sfxImpact(){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t+0.4);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t+0.45);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t+0.5);
    sfxBoom(false);
  }

  // ---------------------------------------------------------------
  // HUD ELEMENTS
  // ---------------------------------------------------------------
  const el = {
    velocity:$('velocity'), time:$('time'), range:$('range'), reticle:$('reticle'),
    warning:$('warning'), ptr:$('compass-ptr'), altL:$('alt-l'), altR:$('alt-r'), altLTxt:$('alt-l-txt'), altRTxt:$('alt-r-txt'),
    shipHit:$('ship-hit'), shieldNum:$('shield-num'), shieldWord:$('shield-word'), shieldStatus:$('shield-status'),
    score:$('score'), dist:$('dist'), energy:$('energy'), lock:$('lock'), hit:$('hit-flash'), pflash:$('phaser-flash'), rear:$('rear')
  };
  const shieldBlock = $('shield');
  shieldBlock.addEventListener('animationend', () => shieldBlock.classList.remove('hit'));
  const segL = Array.from(document.querySelectorAll('#meter-l path'));
  const segR = Array.from(document.querySelectorAll('#meter-r path'));
  const SEGS = segL.length;
  let litShown = -1;
  // 17 segments per side drain from the outside in. Lit = cyan (red once shields are critical);
  // spent segments drop to a faint trace so the remaining charge reads at a glance.
  let meterCrit = null;
  function setShieldMeter(frac){
    const lit = shield > 0 ? Math.max(1, Math.ceil(frac * SEGS - 0.001)) : 0;
    const crit = frac <= 1/3;
    if (lit === litShown && crit === meterCrit) return; litShown = lit; meterCrit = crit;
    for (let i=0;i<SEGS;i++){
      const on = i < lit, c = on ? (crit ? '#FC4340' : '#0BD5ED') : '#044760';
      for (const seg of [segL[i], segR[i]]){ seg.setAttribute('fill', c); seg.setAttribute('fill-opacity', on ? '1' : '0.35'); }
    }
    shieldBlock.classList.toggle('crit', crit);
  }
  const TAPE_ZERO = 542.5, TAPE_PX_PER_UNIT = 0.74;
  function tapeY(v){ return TAPE_ZERO - clamp(v, -200, 200) * TAPE_PX_PER_UNIT; }
  function fmtM(v){ const r = Math.round(v); return (r > 0 ? '+' : '') + r + 'M'; }

  // edge arrows for close rocks you can't see (behind you or off-screen)
  const edgeEls = [];
  for (let i=0;i<6;i++){ const d = document.createElement('div'); d.className = 'edge'; $('edges').appendChild(d); edgeEls.push(d); }

  // radar
  const radar = $('radar'), rctx = radar.getContext('2d');
  const RADAR_RANGE = 210, RC = 200, RR = 200, RS = 1.6; // canvas is 400px for the 112px scope inside the Figma ring; RS scales marks

  // Eurostile Extended (Adobe kit) when available, Michroma fallback otherwise
  const typetag = $('typetag');
  let euro = false, heavy = true;
  function showWeight(){
    document.documentElement.style.setProperty('--ext-w', heavy ? 900 : 400);
    typetag.textContent = 'F  EUROSTILE EXT ' + (heavy ? 'BLACK' : 'MEDIUM');
  }
  function toggleWeight(){ if (!euro) return; heavy = !heavy; showWeight(); }
  const fontLoads = document.fonts ? Promise.all(['400 12px "eurostile-extended"', '900 12px "eurostile-extended"']
    .map(f => document.fonts.load(f).catch(() => []))) : Promise.resolve([]);
  fontLoads.then(() => {
    euro = !!document.fonts && [...document.fonts].some(f => f.family.replace(/"/g,'') === 'eurostile-extended' && f.status === 'loaded');
    stage.classList.toggle('no-euro', !euro);
    if (euro){ typetag.hidden = false; showWeight(); }
  });

  // ---------------------------------------------------------------
  // GAME STATE
  // ---------------------------------------------------------------
  const SHIELD_MAX = 257, WAVE_TIME = 74.03; // 01:14:03 = 1 min 14.03 s per wave
  const THRUST_ACC = 40, MAX_SPEED = 75, DRIFT_DRAG = 0.16, BRAKE_DEC = 60;
  const TURN_RATE = 1.9, MOUSE_TURN = 0.0024;
  const STRAFE_ACC = 70, STRAFE_DRAG = 3.0, STRAFE_MAX = 34, ALT_MAX = 40;
  const ship = { pos:new THREE.Vector3(), vel:new THREE.Vector3(), yaw:0, yawRate:0, strafeV:0, vy:0 };
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), shipVel = new THREE.Vector3();
  let shield = SHIELD_MAX, flashTimer = 0, regenDelay = 0, impactNote = 0, invuln = 0;
  let score = 0, energy = 100, cooldown = 0, energyDelay = 0, firing = false, nextSide = 1;
  // Rapid fire: hold the trigger and the phasers spin up from a steady shot to a fast stream, and each shot costs less charge.
  // Tap or release and it drops back to the steady rate. Tune it here.
  const FIRE_GAP_SLOW = 0.24, FIRE_GAP_FAST = 0.09;   // seconds between shots (≈4/s → ≈11/s)
  const FIRE_COST_SLOW = 10,  FIRE_COST_FAST = 5;     // charge per shot (of 100)
  const FIRE_RAMP = 0.7;                              // seconds of holding to reach full rate
  const RECHARGE_RATE = 30, RECHARGE_DELAY = 0.25;    // charge per second, and the pause after the last shot
  let holdT = 0;
  let timeBump = 0, fireQueued = false;
  let wave = 1, waveTime = WAVE_TIME, waveBreak = 0, wavesCleared = 0;
  let curM = 0, hitsTaken = 0, missionDoneT = 0; // campaign: current mission, hits taken this mission, pause before the debrief
  let thrustAmt = 0, brakeAmt = 0, lockTarget = null, camT = 0;

  function fmtTime(s){
    const m = Math.floor(s/60), sec = Math.floor(s%60), cs = Math.floor((s%1)*100);
    return [m,sec,cs].map(v => String(v).padStart(2,'0')).join(':');
  }

  function startWave(n){
    // difficulty ramp (fixed clock every round, no time added):
        const count = 3 + n; // round 1 = 4 large rocks (28 hits); they now come to you, so less time is spent hunting
    const p = new THREE.Vector3(), v = new THREE.Vector3();
    // Rocks are spread evenly around you, each with its own attack side ("lane"), so they don't bunch up.
    // From round 3 they come as a pincer: 3 fronts (4 from round 5, 5 from round 7), evenly spaced and all
    // starting at the same range, so they arrive at about the same time from different sides.
    const pincer = n >= 3;
    const fronts = pincer ? Math.min(count, 1 + Math.ceil(n/2)) : count;
    const rot0 = Math.random() * Math.PI * 2;
    for (let i=0;i<count;i++){
      const base = rot0 + (i % fronts) * Math.PI * 2 / fronts;
      // extra rocks on the same front sit off to one side and a bit further out, so a front is a spread, not a queue
      const row = Math.floor(i / fronts), sideOff = row === 0 ? 0 : (row % 2 ? 1 : -1) * 0.4;
      const b = pincer ? base + sideOff + (Math.random()-0.5)*0.2 : base + (Math.random()-0.5) * (Math.PI*2/fronts) * 0.5;
      const dist = pincer ? 150 + Math.random()*15 + row * 22 : 95 + Math.random()*75;
      p.set(ship.pos.x + Math.cos(b)*dist, (Math.random()*2-1)*ALT_BAND*0.8, ship.pos.z + Math.sin(b)*dist);
      const sp = 6 + Math.random()*4; // gentle drift inward to start; homing takes over from there
      v.set(-Math.cos(b)*sp, (Math.random()-0.5)*2, -Math.sin(b)*sp);
      const k = spawnRock(3, p, v);
      if (k) k.lane = b;
    }
    waveTime = WAVE_TIME;
    // saucers: round 1 gets one late visitor; later rounds bring them sooner and more often
    saucerTimer = n === 1 ? 40 : Math.max(8, 22 - n*3) + Math.random()*6;
  }

  function splitRock(k, byPhaser){
    if (byPhaser && gameMode === 'wormhole') whBurst(k.mesh.position, ICE, k.size === 3); // the tube wall lights up round the kill
    const size = k.size, pos = k.mesh.position.clone(), vel = k.vel.clone(), lane = k.lane;
    k.active = false; k.mesh.visible = false;
    if (lockTarget === k) lockTarget = null;
    spawnFracture(pos, k.r, size === 3 ? 16 : size === 2 ? 10 : 7, byPhaser, vel);
    spawnImpact(pos, k.r * 3);
    if (byPhaser){
      score += SIZES[size].pts * (thrustAmt > 0.5 ? 2 : 1); // kills while thrusting count double
    }
    sfxBoom(size === 3);
    if (size > 1 && gameMode === 'asteroids'){
      // classic split: two smaller rocks peel off at right angles to the parent's path
      const side = new THREE.Vector3(-vel.z, 0, vel.x);
      if (side.lengthSq() < 0.01) side.set(1, 0, 0);
      side.normalize();
      for (const s of [1, -1]){
        const v = vel.clone().multiplyScalar(1.15).addScaledVector(side, s*(6 + Math.random()*7));
        v.y += (Math.random()-0.5)*4;
        const child = spawnRock(size - 1, pos.clone().addScaledVector(side, s*SIZES[size-1].r*1.2), v);
        if (child){
          child.stun = byPhaser ? 0.6 : 1.6; // scatter briefly before homing again
          // the pieces don't follow each other in: each swings out to its own flank (wider in later rounds)
          const fan = (wave >= 3 ? 1.1 : 0.7) + Math.random()*0.5;
          child.lane = lane + s * fan;
        }
      }
    }
  }

  // --- hull damage sections on the ship outline (see .dmg in the CSS)
  const DMG = { aft:$('dmg-aft'), bridge:$('dmg-bridge'), nose:$('dmg-nose'), pod:$('dmg-pod') };
  const dmgLevel = { aft:0, bridge:0, nose:0, pod:0 };
  const _hd = new THREE.Vector3();
  function paintDamage(){ for (const k in DMG) DMG[k].className = 'dmg' + (dmgLevel[k] ? ' l' + dmgLevel[k] : ''); }
  function hitSection(fromPos){
    // which part of the profile faces the hit: front → nose, behind → aft, below → lower pod, otherwise bridge
    _hd.subVectors(fromPos, ship.pos);
    const f = _hd.dot(fwd), sd = Math.abs(_hd.dot(right)), u = _hd.y;
    if (u < -2.5 && -u > Math.abs(f) * 0.6) return 'pod';
    if (Math.abs(f) > sd * 0.8) return f > 0 ? 'nose' : 'aft';
    return 'bridge';
  }
  function damageSection(fromPos){
    const k = hitSection(fromPos);
    dmgLevel[k] = Math.min(3, dmgLevel[k] + 1);
    paintDamage();
    DMG[k].classList.add('flash');
    setTimeout(() => DMG[k].classList.remove('flash'), 140);
  }
  function repairDamage(all){ for (const k in dmgLevel) dmgLevel[k] = all ? 0 : Math.max(0, dmgLevel[k] - 1); paintDamage(); }

  function damageShip(amount, fromPos){
    if (shield <= 0){ sfxImpact(); endMission('HULL BREACH'); return false; }
    shield = Math.max(0, shield - amount - Math.random()*10); hitsTaken++;
    flashTimer = 0.18; regenDelay = 2.5; impactNote = 1.2; invuln = 0.8;
    el.hit.classList.add('on'); el.shipHit.classList.add('on'); damageSection(fromPos);
    shieldBlock.classList.remove('hit'); void shieldBlock.offsetWidth; shieldBlock.classList.add('hit');
    setTimeout(() => { el.hit.classList.remove('on'); el.shipHit.classList.remove('on'); }, 160);
    sfxImpact();
    if (gameMode === 'wormhole') wh.spd = Math.max(WH_MIN, wh.spd * 0.6); // a hit knocks your speed down
    // bump: the impact shoves you away from whatever hit you
    _d.subVectors(ship.pos, fromPos).setY(0);
    if (_d.lengthSq() > 0.001) ship.vel.addScaledVector(_d.normalize(), 14);
    return true;
  }
  function registerHit(k){
    if (damageShip(k.size === 3 ? 60 : k.size === 2 ? 42 : 28, k.mesh.position)) splitRock(k, false);
  }

  function endMission(reason){
    mission = 'lost'; paused = true; firing = false;
    for (const k in keys) keys[k] = false;
    if (document.pointerLockElement === stage) try { document.exitPointerLock(); } catch(e){}
    // only mention rounds cleared when there were some, so a failure never reads like an achievement
    ovState = 'failed';
    let l2;
    if (gameMode === 'wormhole') l2 = 'THE EXIT WAS ' + whLeft() + ' AWAY';
    else if (gameMode === 'defender') l2 = missionTag() + ' &nbsp;•&nbsp; ' + dfLeft() + (dfLeft() === 1 ? ' LANDER' : ' LANDERS') + ' LEFT';
    else if (gameMode === 'trial') l2 = 'GATE ' + Math.min(trial.next + 1, GATE_N) + ' OF ' + GATE_N + ' &nbsp;•&nbsp; ' + trial.clean + ' CLEAN';
    else { const hl = hitsLeft(); l2 = hl + (hl === 1 ? ' HIT' : ' HITS') + ' LEFT TO CLEAR' + (wavesCleared > 0 ? ' &nbsp;•&nbsp; ' + wavesCleared + (wavesCleared === 1 ? ' ROUND' : ' ROUNDS') + ' CLEARED' : ''); }
    showOverlay({ scoreLabel:missionLabel(curM), title:'MISSION FAILED', red:true, line1:reason, line2:l2, button:'TRY AGAIN', link:'MISSION MAP', keys:false, debrief:true });
  }

  function resetMission(){
    for (const k of rocks){ k.active = false; k.mesh.visible = false; }
    for (const sh of shards){ sh.active = false; sh.mesh.visible = false; }
    ship.pos.set(0,0,0); ship.vel.set(0,0,0); ship.yaw = 0; ship.yawRate = 0; ship.strafeV = 0; ship.vy = 0;
    shield = SHIELD_MAX; score = 0; energy = 100; cooldown = 0; holdT = 0; regenDelay = 0; impactNote = 0; flashTimer = 0; invuln = 0;
    repairDamage(true);
    wave = 1; wavesCleared = 0; waveBreak = 0; lockTarget = null; litShown = -1;
    for (const sc of saucers) removeSaucer(sc);
    for (const b of bolts){ b.life = 0; b.sp.visible = false; }
    saucerAlert = 0; advText = ''; advPri = 99; advHold = 0;
    setTrialVisible(gameMode === 'trial');
    whGroup.visible = gameMode === 'wormhole'; stage.classList.toggle('mode-wormhole', gameMode === 'wormhole');
    const planetOn = pfWorld(); // the planet: terrain + its own sky; no open-space planets or near-star volume
    dfGroup.visible = gameMode === 'defender'; if (gameMode !== 'defender') dfClear();
    pfBeacon.visible = pfGlow.visible = gameMode !== 'defender'; // Part 2 is played at the colony: no beacon in your face
    pfFoothills.visible = gameMode === 'defender'; // the open basin gets a broken foothill skyline
    pfGroup.visible = planetOn; dust.visible = !planetOn; pf.agl = 99; pf.scrapeNote = 0; pf.ahead = Infinity;
    if (pf.outro >= 0){ pf.outro = -1; pfEndOutro(); }
    for (const r of [railGlow, railL, railR]) r.visible = !planetOn; // Planetfall: no leading arrows (Orlando 2026-12-15)
    for (const pl of extraPlanets) pl.visible = planetOn;
    for (const pl of planets) pl.visible = gameMode !== 'wormhole' && !planetOn; // inside the tube: just the tube and the stars
    scene.background = gameMode === 'wormhole' ? nebulaDim : nebulaTex; // the tube gets a faint version so the wire tunnel still reads
    scene.fog.density = gameMode === 'wormhole' ? WH_FOG : planetOn ? PF_FOG : 0.0042;
    scene.fog.color.setHex(planetOn ? PF_HAZE : 0x01060a); // the planet fades into its haze, not into black
    if (gameMode === 'trial'){ saucerTimer = Infinity; startTrial(); }
    else if (gameMode === 'wormhole'){ saucerTimer = 24; startWormhole(); }
    else if (gameMode === 'defender'){ saucerTimer = Infinity; dfStart(); }
    else { wave = MISSIONS[curM].start || 1; saucerTimer = 35; startWave(wave); }
    hitsTaken = 0; missionDoneT = 0;
  }

  function fire(){
    const ramp = Math.min(1, holdT / FIRE_RAMP), cost = FIRE_COST_SLOW + (FIRE_COST_FAST - FIRE_COST_SLOW) * ramp;
    if (cooldown > 0 || energy < cost || keys.rear) return;
    cooldown = FIRE_GAP_SLOW + (FIRE_GAP_FAST - FIRE_GAP_SLOW) * ramp; energy -= cost; energyDelay = RECHARGE_DELAY;
    const b = beams.find(x => x.life <= 0) || beams[0];
    b.side = nextSide; nextSide *= -1; b.life = 0.2; b.g.visible = true; b.target = lockTarget;
    if (lockTarget){
      b.end.copy(lockTarget.mesh.position);
      spawnImpact(lockTarget.mesh.position, 3 + lockTarget.r);
      if (lockTarget.isLander) dfKill(lockTarget, true); else if (lockTarget.isSaucer) destroySaucer(lockTarget, true); else splitRock(lockTarget, true);
      b.target = null;
    } else {
      b.end.set(0, 0, -260).applyMatrix4(camera.matrixWorld);
    }
    el.pflash.classList.add('on'); setTimeout(() => el.pflash.classList.remove('on'), 90);
    sfxPhaser(ramp);
  }

  // ---------------------------------------------------------------
  // TIME TRIAL — a fixed course of gates through the field, flown against the clock
  //   • the course is a spline; gates sit along it and two rails of arrows (Orlando's Arrow.svg) trace it
  //   • clean gate = time added. Miss one = time penalty, and the NEXT gate becomes a must-pass (amber).
  //     Miss a must-pass (or the finish) and you have to turn back and fly through it.
  //   • rocks don't hunt you here: they're a fixed obstacle field around the line, the same every run
  // ---------------------------------------------------------------
  let gameMode = 'asteroids';
  try { if (localStorage.getItem('stta.mode') === 'trial') gameMode = 'trial'; } catch(e){}
  const TEAL = new THREE.Color(0x0bd5ed), AMBER = new THREE.Color(0xffc04a), RED = new THREE.Color(0xfc4340), ICE = new THREE.Color(0xd1faff);
  const GATE_MAX = 20, GATE_R = 18; let GATE_N = GATE_MAX; // a level can use fewer gates (Planetfall: 9) // gate radius = the outer arcs of the HUD brackets = the pass-through radius
  // gates sit this far above the racing line, so the arrow rails (RAIL_Y below the line) run through their lower half
  // and you can fly anywhere from just above the arrows up through the middle and still make it
  const GATE_LIFT = 6;
  const TRIAL_START = 12, TRIAL_CAP = 40, MISS_PEN = 3, TRIAL_GRIP = 3.6;
  // time trial speed: a fast cruise plus a real boost. Each clean gate adds a bit less time than the gap takes at cruise
  // (PACE_SLACK), so cruising alone only just finishes and boosting is how you bank a margin.
  const TRIAL_MAX = 135, BOOST_ACC = 95, PACE_SLACK = 1.08;
  const BOOST_DRAIN = 0.3, BOOST_GATE = 0.3, BOOST_KILL = 0.25; // a full meter = ~3.3 s of boost; clean gates and kills refill it
  const RIDE_H = 5;       // you start (and the hints steer you) this far above the racing line: clear of the arrows, near gate centre
  const CRUISE = 80, CRUISE_ACC = 45, COAST_DEC = 30; // time trial: the ship cruises on its own; thrust boosts above it, brake slows below it
  // (a course can set its own cruise speed; course 2 runs a little faster)
  const ZERO = new THREE.Vector3(), _zAxis = new THREE.Vector3(0,0,1), _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3();
  const _cTan = new THREE.Vector3(), _cRight = new THREE.Vector3(), _cUp = new THREE.Vector3(), _col = new THREE.Color();
  const trialGroup = new THREE.Group(); scene.add(trialGroup);

  // ---------------------------------------------------------------
  // PLANETFALL (mission 7) — the time-trial engine on a planet: you start high in the sky, follow the gates down into a
  // line-art mountain valley, fly it into a narrowing canyon and finish over a colony (the lead-in to the Defender-style
  // colony mission). Same gates, rails, boost and clock rules as the time trials. The terrain is the hazard: touching
  // the ground or a canyon wall scrapes the shields. W / S climb and dive freely here (no ±40 band); the left tape reads
  // height above the ground.
  // ---------------------------------------------------------------
  const PF_L = 3400, PF_FOG = 0.0036, PF_CEIL = 190, PF_CLEAR = 2.4, PF_SCRAPE = 30;
  const pfStep = (a, b, x) => { const t = clamp((x - a)/(b - a), 0, 1); return t*t*(3 - 2*t); };
  // the valley: centre line (meanders), canyon stretch, half-width of the flat floor. s = distance down-course (= -z)
  const pfCx = s => 70*Math.sin(s*0.0019) + 35*Math.sin(s*0.0047 + 1.3);
  const pfCanyon = s => pfStep(1900, 2100, s) * (1 - pfStep(2750, 2950, s));
  const pfHalfW = s => { const b = 80 + 45*pfStep(3000, 3350, s); return b + (30 - b)*pfCanyon(s); };
  const pfN = (x, z) => Math.sin(x*0.045 + z*0.013)*Math.cos(z*0.037 - x*0.02) + 0.5*Math.sin(x*0.11 - z*0.09);
  // terrain in the way (2026-12-15, Orlando: "more terrain in the pathway"): spurs that reach out from one wall across
  // most of the valley floor (go round the open side or climb over), and a full-width ridge before the canyon (climb)
  const PF_SPURS = [[1000, -1], [1250, 1], [1500, -1], [1750, 1]]; // [s, the wall it grows from: -1 left, 1 right]
  const PF_RIDGE = 1890;
  function pfFeat(x, s){
    const cx = pfCx(s), w = pfHalfW(s); let add = 0;
    for (const [sc, sd] of PF_SPURS){
      const gz = Math.exp(-Math.pow((s - sc)/30, 2)); if (gz < 0.01) continue;
      const t = (x - cx)/w*sd; // 1 at the spur's own wall, -1 at the far wall
      add = Math.max(add, 52*gz*pfStep(-0.3, 0.1, t)*(0.85 + 0.15*pfN(x*1.7, s*1.7)));
    }
    const gr = Math.exp(-Math.pow((s - PF_RIDGE)/35, 2));
    if (gr > 0.01) add = Math.max(add, 30*gr*(0.9 + 0.1*pfN(x*2, s)));
    return add;
  }
  function pfH(x, s){ return pfBase(x, s) + pfFeat(x, s); } // ground height
  function pfBase(x, s){
    const d = Math.abs(x - pfCx(s)), w = pfHalfW(s), k = pfCanyon(s);
    const floor = 2 + 1.5*pfN(x*2, s*2);
    if (d < w) return floor + Math.pow(d/w, 3)*6;
    // (2026-12-23, no-hard-edges rule) mountains rise beside the valley, peak, then fall away into low ground — no height
    // cap (it sliced the tallest peaks into flat, ruler-straight tops) — and everything settles to ground level before the
    // edge of the terrain mesh, so there's never a cut wall at the edge of the world
    const e = d - w;
    const rise = 1 - Math.exp(-e/(28 - 12*k)), fall = Math.exp(-Math.max(0, e - 150)/110);
    const n1 = pfN(x*0.6, s*0.6), n2 = pfN(x*0.3 + 40, s*0.3);
    const m = ((70 + 55*k + 40*n2) + Math.max(0, n1)*42) * rise * fall;
    const edge = pfStep(400, 318, Math.abs(x)) * pfStep(-300, -210, s) * pfStep(PF_L + 600, PF_L + 510, s);
    return floor + (6 + m)*edge;
  }
  // the racing line: a long descent from the sky, a weave down the valley, then the canyon alternates low runs and
  // climbs over the rises
  // the line swings to the open side of each spur
  const pfLineX = s => pfCx(s) + PF_SPURS.reduce((a, [sc, sd]) => a - sd*0.62*pfHalfW(sc)*Math.exp(-Math.pow((s - sc)/110, 2)), 0);
  function pfCoursePts(){
    const pts = [];
    for (let s = 0; s <= PF_L; s += 50){
      const k = pfCanyon(s), x = pfLineX(s);
      let g = 0; for (let ds = -60; ds <= 60; ds += 15) g = Math.max(g, pfH(pfLineX(s + ds), s + ds)); // clear what's just ahead and behind
      const valley = g + 19;
      let y;
      if (s < 800) y = 135 + (valley - 135)*pfStep(0, 800, s);
      else if (k > 0.5) y = pfH(x, s) + (Math.floor(s/200) % 2 ? 14 : 34); // canyon: low under the big arches, high over the small one
      else y = valley;
      pts.push([x, y, -s]);
    }
    return pts;
  }
  const pfGroup = new THREE.Group(); pfGroup.visible = false; scene.add(pfGroup);
  // terrain: one displaced grid, drawn as a near-black fill with every triangle edge on top (dim teal on the valley
  // floor, cyan up the slopes, ice on the peaks). Fog fades it with distance like the rocks.
  // terrain mesh (2026-12-15, Orlando: triangles looked stretched): a 7-unit grid whose inner points are jittered and
  // whose cell diagonals alternate in a checkerboard, so it reads as an even low-poly surface, not a stretched grid
  (() => {
    const LEN = PF_L + 900, CELL = 7, NX = Math.round(800/CELL), NZ = Math.round(LEN/CELL), rnd = _rnd(7007);
    const pos = new Float32Array((NX+1)*(NZ+1)*3), idx = [];
    for (let j=0;j<=NZ;j++) for (let i=0;i<=NX;i++){
      const edge = i === 0 || j === 0 || i === NX || j === NZ;
      const x = -400 + i*CELL + (edge ? 0 : (rnd() - 0.5)*CELL*0.55);
      const z = 300 - j*CELL + (edge ? 0 : (rnd() - 0.5)*CELL*0.55);
      const v = (j*(NX+1) + i)*3; pos[v] = x; pos[v+1] = pfH(x, -z); pos[v+2] = z;
    }
    for (let j=0;j<NZ;j++) for (let i=0;i<NX;i++){
      const a = j*(NX+1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
      if ((i + j) % 2) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color:0x01070b, side:THREE.DoubleSide, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 }));
    const wg = new THREE.WireframeGeometry(geo), wp = wg.attributes.position, col = new Float32Array(wp.count*3);
    const lo = new THREE.Color(0x05313b), c = new THREE.Color();
    for (let i=0;i<wp.count;i++){
      const t = clamp((wp.getY(i) - 3)/120, 0, 1);
      c.copy(lo).lerp(TEAL, Math.min(1, t*1.6)); if (t > 0.6) c.lerp(ICE, (t - 0.6)/0.4);
      col[i*3] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b;
    }
    wg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    pfGroup.add(fill); pfGroup.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ vertexColors:true, transparent:true, opacity:0.85 })));
  })();
  // a dark ground disc under everything that follows you, so no stars show below the horizon past the terrain's edge
  const pfDisc = new THREE.Mesh(new THREE.CircleGeometry(1300, 48), new THREE.MeshBasicMaterial({ color:0x01060a }));
  pfDisc.rotation.x = -Math.PI/2; pfGroup.add(pfDisc);
  // horizon haze (2026-12-23, Orlando: the skyline was a hard cut-out against the nebula). On the planet the fog is a dark
  // teal haze (PF_HAZE) instead of near-black, and an inside-out dome that follows the camera carries it across the
  // horizon: solid haze below it, a faint glow band at it, fading into the sky by ~17° up. Terrain lines and the ground
  // fade into the same colour with distance, so the ground melts into the sky instead of ending in an edge.
  // v2 (same night, Orlando: "still hard-edged"): below the horizon the dome is exactly the fog colour, so the fogged
  // ground meets it with no seam (the old brighter band left a line where the ground ended); above it the haze thins out
  // exponentially (no smoothstep shoulder to read as an edge), the glow sits only above the horizon, and the output is
  // dithered so the long gradient doesn't band.
  const PF_HAZE = 0x061a22;
  const pfHaze = new THREE.Mesh(new THREE.SphereGeometry(950, 64, 32), new THREE.ShaderMaterial({
    uniforms:{ uC:{ value:new THREE.Color(PF_HAZE) } },
    vertexShader:'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:`uniform vec3 uC; varying vec3 vD;
      void main(){
        float e = vD.y, up = max(e, 0.0);
        float a = exp(-up*7.5);                                  // 1 at and below the horizon, ~0.5 at 5°, ~0.1 at 18°
        vec3 c = uC * (1.0 + 0.45*(1.0 - exp(-up*60.0))*exp(-up*9.0)); // a soft glow just above the horizon, none below
        float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)))*43758.5453) - 0.5;
        gl_FragColor = vec4(c + n/255.0, a);
      }`,
    side:THREE.BackSide, transparent:true, depthWrite:false, fog:false }));
  pfHaze.renderOrder = 5; pfGroup.add(pfHaze);
  // far ranges: rings of mountains out in the haze (follow the camera, like the sky), so the skyline is never a ruler-straight
  // line (Orlando 2026-12-23: "ruffle it up"). Atmospheric perspective: each is a pale silhouette only a shade off the haze —
  // nearer a touch darker, farther a touch lighter — fading to exactly the haze colour at the ground line (no base edge). Ridges are built from always-positive ripples, so they never flatten out. The low,
  // broken foothill ring sits closer in and only shows in Colony Defense, where the open basin needs it.
  const pfRidges = new THREE.Group(); pfGroup.add(pfRidges);
  const pfFoothills = new THREE.Group(); pfRidges.add(pfFoothills);
  [[520, 0.9, 0.22, 13, 0.45, pfFoothills], [690, 0.82, 0.3, 31, 1, pfRidges], [860, 1.18, 0.16, 57, 1.3, pfRidges]].forEach(([R, shade, lineOp, seed, sc, parent]) => {
    const rnd = _rnd(seed), N = 420, ph = Array.from({ length:6 }, () => rnd()*Math.PI*2);
    const w = (a, f, p) => 0.5 + 0.5*Math.sin(a*f + p);
    const hAt = a => sc*(10 + 44*Math.pow(1 - Math.abs(Math.sin(a*2.5 + ph[0])), 1.6) + 20*w(a, 6, ph[1]) + 11*w(a, 13, ph[2]) + 6*w(a, 29, ph[3]) + 3.5*w(a, 61, ph[4]) + 2*w(a, 127, ph[5]));
    const haze = new THREE.Color(PF_HAZE), top = haze.clone().multiplyScalar(shade), pos = [], col = [], idx = [], line = [];
    const rows = h => [[-60, 0], [4, 0], [4 + (h - 4)*0.45, 0.6], [h, 1]]; // [y, how much of the peak shade]
    for (let i=0;i<=N;i++){
      const a = i/N*Math.PI*2, x = Math.cos(a)*R, z = Math.sin(a)*R, h = hAt(a);
      for (const [y, k] of rows(h)){ const c = haze.clone().lerp(top, k); pos.push(x, y, z); col.push(c.r, c.g, c.b); }
      if (i < N){ const k = i*4; for (let r=0;r<3;r++) idx.push(k+r, k+r+1, k+r+4, k+r+1, k+r+5, k+r+4); }
      line.push(new THREE.Vector3(x, h, z));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    parent.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors:true, fog:false, side:THREE.DoubleSide })));
    // (no ridge outline — Orlando 2026-12-23: "no outlines"; the ranges are soft silhouettes only)
  });
  // the colony past the finish gate: line-art domes and a beacon (light column + glow, no fog, so it shows from far off)
  const PF_COL_S = PF_L + 110;
  let pfBeacon = null; // the colony's light column (Part 1 only)
  const pfGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map:glowTexture('rgba(255,255,255,1)', 'rgba(209,250,255,0.45)'), transparent:true,
    blending:THREE.AdditiveBlending, depthWrite:false, fog:false, opacity:0.85 }));
  (() => {
    const x0 = pfCx(PF_COL_S), yb = pfH(x0, PF_COL_S);
    const mat = new THREE.LineBasicMaterial({ color:ICE, transparent:true, opacity:0.95 });
    const dark = new THREE.MeshBasicMaterial({ color:0x01070b, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 });
    [[0,0,16],[30,12,10],[-28,8,11],[10,-26,8],[-10,28,7],[44,-14,6]].forEach(([dx, dz, r]) => {
      const g = new THREE.SphereGeometry(r, 16, 6, 0, Math.PI*2, 0, Math.PI/2), y = pfH(x0 + dx, PF_COL_S - dz) - 0.6;
      for (const m of [new THREE.Mesh(g, dark), new THREE.LineSegments(new THREE.WireframeGeometry(g), mat)]){ m.position.set(x0 + dx, y, -(PF_COL_S - dz)); pfGroup.add(m); }
    });
    const beam = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x0, yb, -PF_COL_S), new THREE.Vector3(x0, yb + 280, -PF_COL_S)]);
    pfBeacon = new THREE.Line(beam, new THREE.LineBasicMaterial({ color:ICE, transparent:true, opacity:0.6, blending:THREE.AdditiveBlending, depthWrite:false, fog:false })); pfGroup.add(pfBeacon);
    pfGlow.position.set(x0, yb + 26, -PF_COL_S); pfGroup.add(pfGlow);
  })();
  // the planet's own sky: a big plexus world and a moon over the mountains (the open-space planets are hidden here)
  extraPlanets.push(
    makeWirePlanet({ radius:230, color:0x0bd5ed, opacity:0.5, axisTilt:0.35, pos:new THREE.Vector3(-480, 330, -900), spinSpeed:0.015 }),
    makeWirePlanet({ radius:34, color:0x7fe9f5, opacity:0.6, axisTilt:-0.3, pos:new THREE.Vector3(280, 300, -950), spinSpeed:0.06 }));
  for (const p of extraPlanets) p.visible = false;
  // line-art helper: fill + every edge, coloured by height like the terrain
  function pfColorAt(y, c){ const t = clamp((y - 3)/120, 0, 1); c.copy(_pfLo).lerp(TEAL, Math.min(1, t*1.6)); if (t > 0.6) c.lerp(ICE, (t - 0.6)/0.4); return c; }
  const _pfLo = new THREE.Color(0x05313b), _pfDark = new THREE.MeshBasicMaterial({ color:0x01070b, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 });
  function pfRock(geo, x, y, z, ry, bright){
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry || 0;
    const wg = new THREE.WireframeGeometry(geo), wp = wg.attributes.position, col = new Float32Array(wp.count*3), c = new THREE.Color();
    for (let i=0;i<wp.count;i++){ pfColorAt(y + wp.getY(i) + (bright || 0), c); col[i*3] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b; }
    wg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.add(new THREE.Mesh(geo, _pfDark)); g.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ vertexColors:true, transparent:true, opacity:0.95 })));
    pfGroup.add(g); return g;
  }
  // spires: jagged five-sided needles. Some stand right on the line between spurs (pick a side), the rest line the valley
  const pfSpires = [];
  (() => {
    const rnd = _rnd(4711);
    const add = (s, x, r, h) => {
      const geo = new THREE.ConeGeometry(r, h, 5, 4); geo.translate(0, h/2, 0);
      const p = geo.attributes.position;
      for (let i=0;i<p.count;i++){ const k = 1 - p.getY(i)/h; p.setX(i, p.getX(i)*(0.8 + 0.4*rnd()) + (rnd()-0.5)*r*0.3*k); p.setZ(i, p.getZ(i)*(0.8 + 0.4*rnd())); }
      const y0 = pfH(x, s) - 1.5;
      pfRock(geo, x, y0, -s, rnd()*6);
      pfSpires.push({ x, z:-s, y0, r, h });
    };
    [[1090, 3, 6.5, 60], [1375, -4, 6, 54], [1625, 2, 6.5, 62], [3080, -6, 6, 48], [3200, 7, 5.5, 44]].forEach(([s, dx, r, h]) => add(s, pfLineX(s) + dx, r, h));
    for (let n = 0, tries = 0; n < 34 && tries < 600; tries++){ // scenery spires: off the line, on the valley floor
      const s = 850 + rnd()*1000 + (rnd() < 0.3 ? 2150 : 0); if (s > 3350) continue;
      const w = pfHalfW(s), x = pfCx(s) + (rnd() < 0.5 ? -1 : 1)*w*(0.45 + rnd()*0.5);
      if (Math.abs(x - pfLineX(s)) < 28 || pfFeat(x, s) > 4) continue;
      add(s, x, 3.5 + rnd()*4, 22 + rnd()*48); n++;
    }
  })();
  // arches across the canyon: two big ones you fly under, a low one you fly over
  const pfArches = [];
  [[2300, 36], [2500, 20], [2700, 36]].forEach(([s, R]) => {
    const x = pfCx(s), y0 = pfH(x, s) - 2, yaw = Math.atan2(-(pfCx(s + 1) - pfCx(s - 1))/2, 1), tube = 3.5;
    pfRock(new THREE.TorusGeometry(R, tube, 5, 22, Math.PI), x, y0, -s, yaw, 40);
    pfArches.push({ x, y0, z:-s, R, tube, n:new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), r:new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)) });
  });
  const pf = { agl:99, scrapeNote:0, ahead:Infinity, outro:-1, skip:false };
  // obstacle contact + look-ahead (for TERRAIN AHEAD): spires are cones, arches a half-ring of rock
  const _pfR = new THREE.Vector3();
  function pfObstacles(flying){
    pf.ahead = Infinity;
    let hit = null;
    for (const o of pfSpires){
      const dx = ship.pos.x - o.x, dz = ship.pos.z - o.z; if (dx*dx + dz*dz > 160*160) continue;
      const hy = ship.pos.y - o.y0, rr = o.r*(1 - clamp(hy/o.h, 0, 1)), d = Math.hypot(dx, dz);
      if (hy < o.h && d < rr + 1.8){ hit = hit || _pfR.set(o.x, ship.pos.y, o.z); if (d > 0.01){ ship.pos.x = o.x + dx/d*(rr + 2.2); ship.pos.z = o.z + dz/d*(rr + 2.2); } }
      _t1.set(-dx, 0, -dz); const f = _t1.dot(fwd), lat = Math.abs(_t1.dot(right));
      if (f > 0 && f < 120 && lat < o.r + 4 && hy < o.h) pf.ahead = Math.min(pf.ahead, f);
    }
    for (const a of pfArches){
      _t1.set(ship.pos.x - a.x, ship.pos.y - a.y0, ship.pos.z - a.z);
      const lz = _t1.dot(a.n); if (Math.abs(lz) > 130) continue;
      const lx = _t1.dot(a.r), ly = _t1.y, ring = Math.hypot(lx, ly) - a.R;
      if (Math.abs(lz) < a.tube + 1.8 && Math.abs(ring) < a.tube + 1.8 && ly > -a.tube){ hit = hit || _pfR.set(ship.pos.x, a.y0 + (ring > 0 ? a.R + a.tube : a.R - a.tube), ship.pos.z); ship.vy = ring > 0 ? 14 : -10; }
      if (lz < 0 && lz > -120 && Math.abs(ring) < a.tube + 3 && ly > 0) pf.ahead = Math.min(pf.ahead, -lz);
    }
    // ground rising across your path (spurs, the ridge)
    _t1.copy(ship.pos).addScaledVector(fwd, 55);
    if (pfH(_t1.x, -_t1.z) > ship.pos.y - 3) pf.ahead = Math.min(pf.ahead, 55);
    if (!hit || !flying || invuln > 0 || mission !== 'flying') return;
    spawnFracture(hit, 1.2, 8, true);
    pf.scrapeNote = 1.4; ship.vel.multiplyScalar(0.6);
    damageShip(PF_SCRAPE, hit);
  }

  // ---- the ending: the story bridge into the Defender mission ----
  // Clearing the last gate hands the camera over: it glides in over the colony while saucers drop out of the sky and
  // start lifting people from the domes, and the colony radios for help. Click / Enter / Space skips to the debrief.
  const PF_COMMS = [
    'SHUTTLE, THIS IS KEPLER COLONY. WE SEE YOU.',
    'HOSTILE SHIPS JUST DROPPED OUT OF ORBIT.',
    'THEY\'RE PULLING OUR PEOPLE UP INTO THEIR SHIPS.',
    'WE NEED YOU UP THERE. KEEP THEM OFF THE DOMES.',
  ];
  const PF_LINE_AT = 3.2, PF_LINE_GAP = 3.1, PF_OUTRO_END = PF_LINE_AT + PF_LINE_GAP*PF_COMMS.length + 1.6;
  const pfColX = pfCx(PF_COL_S), pfColY = pfH(pfColX, PF_COL_S);
  const pfInvaders = [[-34, 10, 0.2], [18, -24, 0.6], [40, 18, 1.0], [-8, 30, 1.4]].map(([dx, dz, delay], i) => {
    const mesh = makeSaucer(); mesh.scale.setScalar(5.5);
    const beamGeo = new THREE.CylinderGeometry(2.2, 9, 1, 10, 1, true); beamGeo.translate(0, -0.5, 0);
    const beam = new THREE.LineSegments(new THREE.EdgesGeometry(beamGeo, 1), new THREE.LineBasicMaterial({ color:SAUCER_RED, transparent:true, opacity:0,
      blending:THREE.AdditiveBlending, depthWrite:false }));
    beam.visible = false; scene.add(beam);
    const np = new Float32Array(6*3), people = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color:ICE, size:3, sizeAttenuation:false,
      transparent:true, opacity:0, depthWrite:false, blending:THREE.AdditiveBlending }));
    people.geometry.setAttribute('position', new THREE.BufferAttribute(np, 3)); people.visible = false; people.frustumCulled = false; scene.add(people);
    const gx = pfColX + dx, gz = -(PF_COL_S - dz);
    return { mesh, beam, people, np, gx, gz, gy:pfH(gx, -gz), hy:pfH(gx, -gz) + 30 + i*4, delay, small:false };
  });
  const commsEl = $('comms'), commsLines = $('comms-l');
  const _pfFrom = new THREE.Vector3(), _pfLook0 = new THREE.Vector3(), _pfLook = new THREE.Vector3(), _pfTo = new THREE.Vector3();
  const pfEase = t => t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3)/2;
  function pfStartOutro(){
    pf.outro = 0; pf.skip = false; pf.lineShown = -1;
    _pfFrom.copy(ship.pos); _pfLook0.copy(ship.pos).addScaledVector(fwd, 80);
    _pfTo.set(pfColX + 10, pfColY + 42, -(PF_COL_S - 150));
    invuln = 99; firing = false; for (const k in keys) keys[k] = false;
    commsLines.innerHTML = ''; commsEl.hidden = false; stage.classList.add('outro');
    for (const v of pfInvaders){ v.mesh.visible = true; v.mesh.position.set(v.gx, v.hy + 260, v.gz); }
    sfxGate(true);
  }
  function pfEndOutro(){
    commsEl.hidden = true; stage.classList.remove('outro');
    for (const v of pfInvaders){ v.mesh.visible = v.beam.visible = v.people.visible = false; if (v.snd) stopWarble(v); }
  }
  function sfxComms(){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime;
    [1320, 1760].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t0 = t + i*0.06;
      o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.025, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07); o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + 0.08); });
  }
  function pfOutro(dt){
    pf.outro += dt;
    const t = pf.outro;
    if (pf.skip || t >= PF_OUTRO_END){ pfEndOutro(); pf.outro = -1; finishTrial(); return; }
    // hold the ship still; the script flies the camera
    for (const k in keys) keys[k] = false;
    ship.vel.set(0, 0, 0); ship.strafeV = 0; ship.vy = 0;
    const k = pfEase(clamp(t/4, 0, 1));
    ship.pos.lerpVectors(_pfFrom, _pfTo, k);
    ship.pos.x += Math.sin(t*0.2)*6*k;
    _pfLook.set(pfColX, pfColY + 26, -PF_COL_S);
    _pfLook.lerpVectors(_pfLook0, _pfLook, pfEase(clamp(t/3, 0, 1)));
    camera.position.copy(ship.pos); camera.up.set(0, 1, 0); camera.lookAt(_pfLook);
    if (Math.abs(camera.fov - 58) > 0.01){ camera.fov += (58 - camera.fov)*Math.min(1, dt*3); camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    // invaders drop in, hover, and beam people up
    for (const v of pfInvaders){
      const td = t - 1.6 - v.delay, d = pfEase(clamp(td/3.2, 0, 1));
      v.mesh.position.set(v.gx + Math.sin(t*0.9 + v.delay*4)*2, v.hy + 260*(1 - d) + Math.sin(t*1.7 + v.delay)*0.8, v.gz);
      v.mesh.rotation.y += dt*1.4;
      if (td > 0 && !v.snd && v === pfInvaders[0]) startWarble(v);
      if (v.snd) updateWarble(v, ship.pos.distanceTo(v.mesh.position));
      const b = clamp((td - 3.6)/1.2, 0, 1);
      v.beam.visible = v.people.visible = b > 0;
      if (b > 0){
        const top = v.mesh.position.y - 1.5, len = top - v.gy;
        v.beam.position.set(v.mesh.position.x, top, v.gz); v.beam.scale.set(1, len, 1);
        v.beam.material.opacity = (0.35 + 0.15*Math.sin(t*9)) * b;
        for (let i=0;i<6;i++){ const f = ((t*0.22 + i/6) % 1); v.np[i*3] = v.beam.position.x + Math.sin(i*2.1 + t)*1.5; v.np[i*3+1] = v.gy + 2 + f*(len - 3); v.np[i*3+2] = v.gz + Math.cos(i*1.7 + t)*1.5; }
        v.people.geometry.attributes.position.needsUpdate = true; v.people.material.opacity = 0.9*b;
      }
    }
    // the colony's message, typed out a line at a time
    let html = '';
    PF_COMMS.forEach((line, i) => {
      const lt = t - PF_LINE_AT - i*PF_LINE_GAP; if (lt <= 0) return;
      const n = Math.min(line.length, Math.floor(lt*34));
      html += '<div' + (i < PF_COMMS.length - 1 && t - PF_LINE_AT - (i+1)*PF_LINE_GAP > 0 ? ' class="old"' : '') + '>' + line.slice(0, n) + '</div>';
      if (i > pf.lineShown){ pf.lineShown = i; sfxComms(); }
    });
    if (commsLines.innerHTML !== html) commsLines.innerHTML = html;
  }
  const pfOn = () => gameMode === 'trial' && !!TRIAL_LEVELS[trialLevel].planet;
  const pfWorld = () => pfOn() || gameMode === 'defender'; // the planet: Planetfall (Part 1) and Colony Defense (Part 2)
  // ground / wall contact: wall hits push you back toward the valley, floor hits bounce you up; either scrapes the shields
  function pfGround(dt, flying){
    const s = -ship.pos.z;
    if (pf.scrapeNote > 0) pf.scrapeNote -= dt;
    if (pf.outro >= 0) return;
    pfObstacles(flying);
    pf.agl = ship.pos.y - pfH(ship.pos.x, s);
    if (pf.agl >= PF_CLEAR) return;
    const cx = pfCx(s), wall = Math.abs(ship.pos.x - cx) > pfHalfW(s), sg = Math.sign(ship.pos.x - cx);
    if (wall){
      for (let i=0;i<24 && pfH(ship.pos.x, s) > ship.pos.y - PF_CLEAR; i++) ship.pos.x -= sg*0.5;
      if (ship.vel.x*sg > 0) ship.vel.x *= -0.4;
    }
    const g = pfH(ship.pos.x, s);
    if (g > ship.pos.y - PF_CLEAR){ ship.pos.y = g + PF_CLEAR; if (ship.vy < 0) ship.vy = 0; }
    pf.agl = ship.pos.y - g;
    if (!flying || invuln > 0 || mission !== 'flying') return;
    _t2.set(wall ? ship.pos.x + sg*4 : ship.pos.x, wall ? ship.pos.y : ship.pos.y - 4, ship.pos.z);
    spawnFracture(_t2, 1.2, 8, true);
    pf.scrapeNote = 1.4; ship.vy = Math.max(ship.vy, 16); ship.vel.multiplyScalar(0.7);
    damageShip(PF_SCRAPE, _t2);
  }
  function pfVisuals(t){
    pfDisc.position.set(camera.position.x, 0.3, camera.position.z); // just under the lowest ground, so the terrain's edge meets it level
    pfHaze.position.copy(camera.position);
    pfRidges.position.set(camera.position.x, 0, camera.position.z);
    pfGlow.scale.setScalar(60 + 8*Math.sin(t*2.4));
  }

  // the courses: each starts where the ship spawns, heading forward, and winds round the sector (altitude inside ±22).
  // Level 2 is a different path with hostile saucers that pursue you and shoot.
  const COURSE_SCALE = 1.6; // stretches the layouts below on the ground plane; gate spacing and time per gate scale with it
  const TRIAL_LEVELS = [
    { name:'COURSE 1', seed:1701, hostiles:false, pts:[
      [0,0,0],[0,0,-180],[60,6,-380],[220,14,-520],[420,8,-540],[580,-6,-420],[640,-18,-220],[560,-10,-20],
      [380,6,80],[200,20,40],[60,12,180],[-60,-4,360],[-260,-16,420],[-440,-8,300],[-500,8,80],[-420,18,-120],
      [-260,6,-200],[-180,0,-320] ] },
    { name:'COURSE 2', seed:4242, hostiles:true, cruise:90, pts:[
      // long sweeping left → climb to a crest → steep dive into a low run → long sweeping right → a short climb → dip to the finish
      [0,0,0],[0,2,-170],[-60,8,-350],[-200,12,-480],[-380,10,-540],[-560,4,-480],
      [-680,14,-330],[-720,26,-150],[-700,31,40],[-620,8,200],[-500,-24,320],[-340,-28,380],
      [-160,-18,380],[0,-4,320],[120,8,200],[180,18,40],[180,22,-140],[120,8,-300],[60,-10,-450],[40,-14,-640] ] },
    // Planetfall (mission 7): the course is generated from the valley above, in world units (scale 1)
    { name:'PLANETFALL', seed:7007, hostiles:false, cruise:62, planet:true, scale:1, gates:9, pts:pfCoursePts() },
  ];
  let trialLevel = 0, builtLevel = -1;
  let course = null, COURSE_L = 1, NS = 0, samples = new Float32Array(3);
  function buildCourse(L){
    const sc = L.scale || COURSE_SCALE;
    course = new THREE.CatmullRomCurve3(L.pts.map(q => new THREE.Vector3(q[0]*sc, q[1], q[2]*sc)), false, 'centripetal');
    COURSE_L = course.getLength();
    NS = Math.ceil(COURSE_L / 4); samples = new Float32Array((NS+1)*3);
    course.getSpacedPoints(NS).forEach((q, i) => { samples[i*3] = q.x; samples[i*3+1] = q.y; samples[i*3+2] = q.z; });
  }
  buildCourse(TRIAL_LEVELS[0]);
  function courseFrame(u, pos, tan, rt, up){
    const t = clamp(u / COURSE_L, 0, 1);
    course.getPointAt(t, pos); course.getTangentAt(t, tan).normalize();
    rt.crossVectors(tan, _up).normalize(); up.crossVectors(rt, tan).normalize();
  }
  function minCourseDist(p){
    let best = Infinity;
    for (let i=0;i<=NS;i+=2){
      const dx = samples[i*3]-p.x, dy = samples[i*3+1]-p.y, dz = samples[i*3+2]-p.z, d = dx*dx+dy*dy+dz*dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  // --- gates: Orlando's HUD_Circles.svg (1920×1080 artboard, centred on 960,539): outer top/bottom arcs with stub
  //     ends, plus outer and inner side brackets. Each stroke becomes a flat ribbon in the gate's plane, scaled so the
  //     outer arcs sit on GATE_R, with a soft glow ribbon behind it. Only the next gate is shown: when a gate becomes
  //     the next one its strokes draw on in sequence while it settles in (scale down + a little spin), as the gate you
  //     just flew through flashes out.
  const GATE_PATHS = [
    // [svg path d, draw-on delay (s), duration (s)] — top/bottom first, then the outer brackets, then the inner ones
    ['M903.7,487.2h5.4c13.1-12.8,31-20.8,50.8-20.8s37.7,7.9,50.8,20.8h5.4', 0.00, 0.42],
    ['M1016.2,591.1h-5.4c-13.1,12.8-31,20.8-50.8,20.8s-37.7-7.9-50.8-20.8h-5.4', 0.00, 0.42],
    ['M899.8,573.1h-3.8c-5.5-10.2-8.5-21.8-8.5-34.1s2.8-22.8,7.7-32.6h4.6', 0.12, 0.36],
    ['M1020.1,506.4h4.6c4.9,9.8,7.7,20.9,7.7,32.6s-3.1,24-8.5,34.1h-3.8', 0.12, 0.36],
    ['M913.1,565.8h-3c-4.2-7.9-6.6-17-6.6-26.6s2.2-17.8,6-25.4h3.6', 0.24, 0.36],
    ['M1006.8,513.7h3.6c3.9,7.6,6,16.3,6,25.4s-2.4,18.7-6.6,26.6h-3', 0.24, 0.36],
  ];
  const GATE_SPIN = 0.5; // rad/s — the gate keeps turning once it's drawn in
  const GATE_REVEAL = 0.62, GATE_LINE_W = 0.12, GATE_GLOW_W = 1.0; // starting widths; the next gate's are reset every frame (see gateWidth)
  const reduceMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch(e){ return false; } })();
  // sample each path with the browser's own SVG geometry, so the shapes match the file exactly
  const gatePolys = (() => {
    const SVGNS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
    document.body.appendChild(svg);
    const k = GATE_R / 72.6;
    const out = GATE_PATHS.map(([d]) => {
      const el = document.createElementNS(SVGNS, 'path'); el.setAttribute('d', d); svg.appendChild(el);
      const len = el.getTotalLength(), n = Math.max(2, Math.ceil(len / 1.5)), pts = [];
      for (let i=0;i<=n;i++){ const q = el.getPointAtLength(len * i / n); pts.push(new THREE.Vector2((q.x - 960) * k, -(q.y - 539.15) * k)); }
      return pts;
    });
    svg.remove();
    return out;
  })();
  // per-point offsets (mitred so the stroke keeps its width through the bends; no overlaps, so additive stays even)
  function strokeOffsets(pts, h){
    const N = pts.length, o = [];
    for (let i=0;i<N;i++){
      const a = pts[Math.max(0, i-1)], b = pts[Math.min(N-1, i+1)];
      let tx = b.x - a.x, ty = b.y - a.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      let m = 1;
      if (i > 0 && i < N-1){ const sx = pts[i].x - a.x, sy = pts[i].y - a.y, sl = Math.hypot(sx, sy) || 1; m = 1 / Math.max(0.6, (sx*tx + sy*ty) / sl); }
      o.push([-ty*h*m, tx*h*m]);
    }
    return o;
  }
  // A stroke is one or more polylines; geometry keeps them in order so a draw-on reveals them in sequence.
  const asPolys = list => list.map(pts => ({ pts, o:strokeOffsets(pts, 1) }));
  const segCount = polys => polys.reduce((n, q) => n + q.pts.length - 1, 0);
  function ribbonGeo(polys, w){ // solid stroke: 6 verts per segment
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(segCount(polys) * 18), 3));
    g.userData = { per:6, segs:segCount(polys), polys, glow:false }; setStrokeWidth(g, w); return g;
  }
  function glowGeo(polys, w){ // soft glow: bright along the centre line, fading to nothing at both edges (12 verts per segment)
    const n = segCount(polys), c = [];
    for (let i=0;i<n*2;i++) c.push(1,1,1, 0,0,0, 0,0,0,  1,1,1, 0,0,0, 1,1,1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 36), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.userData = { per:12, segs:n, polys, glow:true }; setStrokeWidth(g, w); return g;
  }
  // (re)write a stroke's width in place
  function setStrokeWidth(geo, w){
    const { polys, glow } = geo.userData, h = w/2, arr = geo.attributes.position.array;
    let j = 0;
    const put = (x, y) => { arr[j++] = x; arr[j++] = y; arr[j++] = 0; };
    for (const { pts, o } of polys) for (let i=0;i<pts.length-1;i++){
      const a = pts[i], b = pts[i+1], ax = o[i][0]*h, ay = o[i][1]*h, bx = o[i+1][0]*h, by = o[i+1][1]*h;
      if (!glow){ put(a.x+ax,a.y+ay); put(a.x-ax,a.y-ay); put(b.x-bx,b.y-by); put(a.x+ax,a.y+ay); put(b.x-bx,b.y-by); put(b.x+bx,b.y+by); }
      else for (const sd of [1, -1]){ put(a.x,a.y); put(a.x+ax*sd,a.y+ay*sd); put(b.x+bx*sd,b.y+by*sd); put(a.x,a.y); put(b.x+bx*sd,b.y+by*sd); put(b.x,b.y); }
    }
    geo.attributes.position.needsUpdate = true;
  }
  // hairline look: hold the stroke at a constant fraction of a pixel at any range (thin world-space lines would shimmer away)
  function gateWidth(g, dist){
    const lw = clamp(dist * 0.00038, 0.014, 0.18); // ≈0.35px — about as fine as WebGL draws a line without breaking it up
    if (g.lw && Math.abs(lw - g.lw) / g.lw < 0.03) return;
    g.lw = lw;
    for (const st of g.strokes){ setStrokeWidth(st.line.geometry, st.glow ? lw : lw * 1.7); if (st.glow) setStrokeWidth(st.glow.geometry, Math.max(0.4, lw * 8)); } // detail strokes (no glow) a touch heavier so they read
  }

  // --- fine HUD detail around the brackets (after Orlando's reference): kept as hairlines with no glow so it stays light
  const V2 = (x, y) => new THREE.Vector2(x, y), R_ = GATE_R, DEG = Math.PI / 180;
  const polar = (r, a) => V2(Math.cos(a*DEG) * r, Math.sin(a*DEG) * r);
  const arcPts = (r, a0, a1) => { const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 1.5)), q = []; for (let i=0;i<=n;i++) q.push(polar(r, a0 + (a1 - a0) * i / n)); return q; };
  const radial = (a, r0, r1) => [polar(r0, a), polar(r1, a)];
  // top dial: arc above the gate with ticks every 4°, longer ones every 20° (drawn left → right)
  const dialTop = [arcPts(R_*1.14, 118, 62)];
  for (let a = 118; a >= 62; a -= 4) dialTop.push(radial(a, R_*1.14, R_*(1.14 + ((a - 70) % 20 === 0 ? 0.08 : 0.035))));
  // bottom notch arc: ticks pointing in, a longer centre notch
  const dialBot = [arcPts(R_*1.1, 245, 295)];
  for (let a = 245; a <= 295; a += 5) dialBot.push(radial(a, R_*1.1, R_*(1.1 - (a === 270 ? 0.07 : 0.03))));
  const GATE_DETAIL = [ // [polylines, layer, delay, duration]
    [dialTop, 'dial', 0.34, 0.42], [dialBot, 'dial', 0.4, 0.34], // (centre pip + side ladders removed 2026-12-23: read as an ugly crosshair)
  ].map(([list, layer, delay, dur]) => ({ geo:ribbonGeo(asPolys(list), GATE_LINE_W), layer, delay, dur }));
  const DIAL_SPIN = 0.22; // rad/s, the opposite way to the brackets (passed / missed gates only)
  // --- gate motion (2026-12-23, Orlando: "make each line independent… elevate the animation"). Every stroke — the
  //     six bracket strokes, both dials and the four radial lines — has its own turner: it holds, then turns to a new angle
  //     on a quintic ease, then holds again, each on its own rhythm and direction, with a slow drift while it waits, so
  //     nothing moves in step. On reveal each stroke flies in from its own angle, staggered. As you close in (gateLock) every
  //     stroke eases to its home angle and the gate brightens: it locks on. [step °, hold s, move s, dir (0 = either)]
  const GATE_TURN = [
    [[70, 150], [1.3, 2.6], [0.75, 1.15], -1], // top arc
    [[70, 150], [1.6, 3.0], [0.75, 1.15],  1], // bottom arc
    [[25, 70],  [0.9, 2.1], [0.55, 0.85],  1], // outer bracket, left
    [[25, 70],  [1.1, 2.4], [0.55, 0.85], -1], // outer bracket, right
    [[40, 110], [0.8, 1.9], [0.5, 0.8],   -1], // inner bracket, left
    [[40, 110], [1.0, 2.2], [0.5, 0.8],    1], // inner bracket, right
  ];
  const DIAL_TURN = [[[15, 45], [2.0, 3.6], [1.0, 1.6], 1], [[15, 45], [2.3, 3.9], [1.0, 1.6], -1]];
  const LINE_TURN = [[20, 80], [0.7, 2.4], [0.5, 0.95], 0];
  const rr = ([a, b]) => a + Math.random()*(b - a);
  const easeIO5 = k => k < 0.5 ? 16*k*k*k*k*k : 1 - Math.pow(-2*k + 2, 5)/2;
  const makeTurner = (c, base) => ({ c, base, ang:base, from:base, to:base, t:0, dur:0, mv:0, wait:rr(c[1])*0.6, drift:(Math.random() < 0.5 ? -1 : 1)*(1.5 + Math.random()*3) });
  function turn(tr, dt, calm){
    if (tr.dur > 0){ // mid-move: finish it, even when locking on
      tr.t += dt; const k = Math.min(1, tr.t / tr.dur);
      tr.ang = tr.from + (tr.to - tr.from)*easeIO5(k); tr.mv = Math.sin(Math.PI*k);
      if (k >= 1){ tr.dur = 0; tr.mv = 0; tr.wait = rr(tr.c[1]); }
      return;
    }
    if (calm) return;
    tr.ang += tr.drift*dt;
    if ((tr.wait -= dt) <= 0){
      tr.from = tr.ang; tr.to = tr.ang + (tr.c[3] || (Math.random() < 0.5 ? -1 : 1))*rr(tr.c[0]);
      tr.t = 0; tr.dur = rr(tr.c[2]);
    }
  }
  // where a turner sits once the gate locks on: the nearest half-turn of its home (the strokes come in mirrored pairs,
  // and the radial lines run through the centre, so a half-turn looks the same); measured from where it's heading
  const lockAngle = (tr, lockK) => { const a = tr.dur > 0 ? tr.to : tr.ang, home = tr.base + Math.round((a - tr.base)/180)*180, s = lockK*lockK*(3 - 2*lockK); return tr.ang + (home - tr.ang)*s; };
  const gateLock = d => clamp((150 - d) / 80, 0, 1); // starts locking on 150 out, fully locked at 70

  // --- gate core (2026-12-16, Orlando's updated HUD_Circles.svg + radar-scope reference: "less flat, not a plain
  //     drawing"): drawn by a shader on three planes inside each gate, in the SVG's own units (main circle r63 = 63 here):
  //       ring  (z 0)    — the thick ice main ring (st4, 2.3px) with a soft inner glow and haze, the r67 hairline (st1),
  //                        and the bright highlight arc 34°–58° (st0) that rides the ring as the brackets turn
  //       sweep (z +2.5, behind) — the two translucent scope wedges (st6, 34–58° and 139–163°) brightening toward the
  //                        rim, and the dim teal radial lines (st5) through the centre, kept inside the main ring; wedges and lines turn independently
  //       marks (z −1.5, in front) — the 12 paired tick marks on the r29 inner circle (st7), turning and flickering
  //     The layers sit at different depths, so they slide against each other as you fly in. Widths never go under ~1px.
  const GK = GATE_R / 72.6; // world units per SVG unit (the outer arcs at r72.6 sit on GATE_R)
  const coreGeo = new THREE.PlaneGeometry(2*92*GK, 2*92*GK);
  const CORE_VS = 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const CORE_FS = `
    uniform vec3 uC; uniform float uOp, uRev, uFlash, uLayer, uHi, uK, uT, uWR; uniform vec4 uLA, uLI, uLP;
    varying vec2 vP;
    const float PI = 3.14159265;
    float ln(float d, float hw, float aa){ float w = max(hw, aa*0.75); return (1.0 - smoothstep(w, w + aa, abs(d))) * min(1.0, hw / w + 0.25); }
    float angDeg(vec2 q){ float a = degrees(atan(q.y, q.x)); return a < 0.0 ? a + 360.0 : a; }
    float inArc(float a, float a0, float a1, float soft){ return smoothstep(a0 - soft, a0 + soft, a) * (1.0 - smoothstep(a1 - soft, a1 + soft, a)); }
    void main(){
      vec2 q = vP / uK; float r = length(q), aa = fwidth(r), a = angDeg(q);
      vec3 ice = vec3(0.89, 1.0, 1.0), col = vec3(0.0); float al = 0.0;
      if (uLayer < 0.5){
        // ring draws on clockwise from the top
        float from = mod(90.0 - a + 360.0, 360.0), rev = 1.0 - smoothstep(uRev*372.0 - 12.0, uRev*372.0, from);
        float ring = ln(r - 63.0, 1.15, aa);
        float glowIn = r < 63.0 ? exp(-(63.0 - r)/6.5)*0.5 + exp(-(63.0 - r)/24.0)*0.1 : 0.0;
        float glowOut = r >= 63.0 ? exp(-(r - 63.0)/3.2)*0.35 : 0.0;
        float hair = ln(r - 67.0, 0.2, aa)*0.55;
        float ha = mod(a - uHi + 720.0, 360.0);
        float hi = ln(r - 63.0, 2.4, aa) * inArc(ha, 34.0, 58.0, 0.8);
        col = mix(uC, ice, 0.75)*ring*rev + uC*(glowIn + glowOut)*rev + uC*hair*rev + mix(uC, ice, 0.5)*hi*1.2*rev + uC*uFlash*exp(-abs(r-63.0)/9.0)*0.6;
      } else if (uLayer < 1.5){
        // wedges and lines turn independently (uWR / uLR, degrees); the lines stay inside the main ring
        float aw = mod(a - uWR + 720.0, 360.0);
        float w1 = inArc(aw, 34.5, 58.1, 0.4), w2 = inArc(aw, 139.1, 162.8, 0.4);
        float wedge = (w1 + w2) * (1.0 - smoothstep(61.0, 64.0, r)) * (0.02 + 0.13*pow(r/63.0, 2.2));
        // four radial hairlines (Orlando 2026-12-23: four, animating independently): each turns at its own speed and direction
        // (uLA, degrees), breathes on its own beat (uLI), brightens toward the rim, and carries a small bright pulse that runs
        // out from the centre (uLP, 0 → 1)
        float edges = 0.0;
        for (int i = 0; i < 4; i++){
          float th = radians(uLA[i]); vec2 d = vec2(cos(th), sin(th));
          float off = abs(dot(q, vec2(-d.y, d.x))), along = abs(dot(q, d));
          float fadeEnd = (1.0 - smoothstep(74.0, 88.0, along)) * smoothstep(4.0, 26.0, along);
          float body = ln(off, 0.12, aa) * fadeEnd * (0.1 + 0.32*smoothstep(0.0, 70.0, along));
          float pulse = exp(-pow((along - uLP[i]*84.0) / 3.5, 2.0)) * ln(off, 0.2, aa) * fadeEnd;
          edges += (body + pulse*0.9) * uLI[i];
        }
        col = uC*(wedge*uRev + edges*uRev);
      } else {
        float m = 0.0;
        for (int i = 0; i < 12; i++){
          // the tick pairs turn slowly round the centre and flicker, each on its own beat, with the odd bright blip
          float fi = float(i), th = radians(16.4 + 30.0*fi - uT*18.0); vec2 d = vec2(cos(th), sin(th)), t = vec2(-d.y, d.x);
          float f = 0.5 + 0.5*sin(uT*(2.2 + 0.37*fi) + fi*2.3);
          float blip = step(0.86, fract(sin(fi*12.989 + floor(uT*7.0)*78.233)*43758.5453));
          float k = 0.22 + 0.78*f*f + blip*0.6;
          vec2 rel = q - d*29.0;
          for (int j = -1; j <= 1; j += 2){ vec2 c = rel - t*(0.6*float(j)); m += k*(1.0 - smoothstep(0.32, 0.32 + aa*1.2, length(c))); }
        }
        col = mix(uC, ice, 0.6)*m*0.9*uRev;
      }
      gl_FragColor = vec4(col*uOp, 1.0);
    }`;
  function coreMat(layer){
    return new THREE.ShaderMaterial({ vertexShader:CORE_VS, fragmentShader:CORE_FS, extensions:{ derivatives:true },
      uniforms:{ uC:{ value:new THREE.Color(0x0bd5ed) }, uOp:{ value:1 }, uRev:{ value:0 }, uFlash:{ value:0 }, uLayer:{ value:layer }, uHi:{ value:0 }, uK:{ value:GK }, uT:{ value:0 }, uWR:{ value:0 }, uLA:{ value:new THREE.Vector4() }, uLI:{ value:new THREE.Vector4(1,1,1,1) }, uLP:{ value:new THREE.Vector4() } },
      transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, depthTest:false, fog:false, side:THREE.DoubleSide });
  }
  // the four radial lines: start angle, turn speed (°/s, sign = direction), wander, breathing and pulse rates
  const GATE_LINES = [
    { base:34,  speed: 11, wob:9,  wf:0.31, bf:0.9,  pf:0.42 },
    { base:112, speed:-7,  wob:6,  wf:0.23, bf:1.25, pf:0.31 },
    { base:198, speed: 17, wob:11, wf:0.41, bf:0.7,  pf:0.55 },
    { base:281, speed:-13, wob:7,  wf:0.27, bf:1.6,  pf:0.37 },
  ];
  function setCore(g, c, op, flash){
    const t = reduceMotion ? 0 : performance.now() / 1000;
    for (const m of g.coreMats){ m.uniforms.uC.value.copy(c); m.uniforms.uOp.value = op; m.uniforms.uFlash.value = flash || 0; m.uniforms.uT.value = t; }
    // scope wedges sweep round like a radar (≈20°/s); the four radial lines follow their own turners (see GATE_TURN)
    const u = g.coreMats[1].uniforms, lk = g.lockK || 0;
    u.uWR.value = (t * 20) % 360;
    const LA = u.uLA.value, LI = u.uLI.value, LP = u.uLP.value;
    for (let i = 0; i < 4; i++){
      const L = GATE_LINES[i], tr = g.lineTurners[i];
      LA.setComponent(i, lockAngle(tr, lk) % 360);
      const br = 0.5 + 0.5*Math.sin(t*L.bf + i*1.7);
      LI.setComponent(i, 0.3 + 0.45*br*br + 0.75*tr.mv + 0.35*lk);                            // breathe; flare while turning; brighter locked
      LP.setComponent(i, (t*L.pf + L.base/360) % 1);                                           // pulse running out past the ring
    }
  }

  const gateLineGeos = gatePolys.map(p => ribbonGeo(asPolys([p]), GATE_LINE_W)), gateGlowGeos = gatePolys.map(p => glowGeo(asPolys([p]), GATE_GLOW_W));
  // one gate's meshes and materials (used by the time trial, and as scenery in the wormhole)
  function makeGateVisual(parent){
    // gates are holographic markers: drawn over everything (no depth test, late render order), so a hill, the haze or a far
    // range between you and the gate can't bite a piece out of it (Orlando 2026-12-23: gates cut off at the start of Planetfall)
    const add = { transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, depthTest:false, fog:false, side:THREE.DoubleSide }; // range fade is done by hand
    const lineMat = new THREE.MeshBasicMaterial(Object.assign({ color:TEAL }, add));
    const glowMat = new THREE.MeshBasicMaterial(Object.assign({ color:TEAL, vertexColors:true, opacity:0.35 }, add));
    const dimMat = new THREE.MeshBasicMaterial(Object.assign({ color:TEAL }, add)); // the fine detail sits a step back
    const spin = new THREE.Group(), dial = new THREE.Group(), still = new THREE.Group(), strokes = [];
    const cloneGeo = src => { const g2 = src.clone(); g2.userData = src.userData; return g2; };
    const pivots = []; // every stroke turns on its own pivot (see GATE_TURN)
    GATE_PATHS.forEach((pd, j) => {
      const line = new THREE.Mesh(cloneGeo(gateLineGeos[j]), lineMat), glow = new THREE.Mesh(cloneGeo(gateGlowGeos[j]), glowMat);
      const piv = new THREE.Group(); piv.add(glow); piv.add(line); spin.add(piv);
      pivots.push({ obj:piv, tr:makeTurner(GATE_TURN[j], 0), delay:pd[1], revOff:0 });
      strokes.push({ line, glow, delay:pd[1], dur:pd[2] });
    });
    GATE_DETAIL.forEach((d, j) => {
      const line = new THREE.Mesh(cloneGeo(d.geo), dimMat);
      const piv = new THREE.Group(); piv.add(line); (d.layer === 'dial' ? dial : still).add(piv);
      pivots.push({ obj:piv, tr:makeTurner(DIAL_TURN[j % DIAL_TURN.length], 0), delay:d.delay, revOff:0 });
      strokes.push({ line, glow:null, delay:d.delay, dur:d.dur });
    });
    const lineTurners = GATE_LINES.map(L => makeTurner(LINE_TURN, L.base));
    const core = new THREE.Group(), sweep = new THREE.Group(), coreMats = [coreMat(0), coreMat(1), coreMat(2)];
    const ringM = new THREE.Mesh(coreGeo, coreMats[0]), sweepM = new THREE.Mesh(coreGeo, coreMats[1]), marksM = new THREE.Mesh(coreGeo, coreMats[2]);
    sweepM.position.z = 2.5; marksM.position.z = -1.5; ringM.renderOrder = sweepM.renderOrder = marksM.renderOrder = 1;
    core.add(ringM); core.add(marksM); sweep.add(sweepM);
    const grp = new THREE.Group(); grp.add(sweep); grp.add(core); grp.add(spin); grp.add(dial); grp.add(still);
    grp.visible = false;
    grp.traverse(o => { if (o.isMesh) o.renderOrder = 20; }); // after the haze (5) and everything else
    parent.add(grp);
    return { grp, spin, dial, still, core, sweep, coreMats, strokes, pivots, lineTurners, lockK:0, lineMat, glowMat, dimMat, revealT:-1, state:'ahead', fade:0 };
  }
  const gates = [];
  for (let i=0;i<GATE_MAX;i++){
    const u = COURSE_L * (i+1) / GATE_MAX;
    const aim = new THREE.Vector3(), n = new THREE.Vector3(), pos = new THREE.Vector3();
    courseFrame(u, aim, n, _cRight, _cUp);
    pos.copy(aim).addScaledVector(_cUp, GATE_LIFT); // lifted off the racing line; 'aim' (on the line) is what steering hints use
    const g = makeGateVisual(trialGroup);
    g.grp.position.copy(pos); g.grp.quaternion.setFromUnitVectors(_zAxis, n);
    gates.push(Object.assign(g, { u, pos, aim, n, len:COURSE_L / GATE_N, finish:i === GATE_N-1 }));
  }
  // put the gates on the current course (called when a level's course is built)
  function placeGates(){
    gates.forEach((g, i) => {
      g.finish = i === GATE_N - 1; if (i >= GATE_N){ g.grp.visible = false; return; }
      g.u = COURSE_L * (i+1) / GATE_N; g.len = COURSE_L / GATE_N;
      courseFrame(g.u, g.aim, g.n, _cRight, _cUp);
      g.pos.copy(g.aim).addScaledVector(_cUp, GATE_LIFT);
      g.grp.position.copy(g.pos); g.grp.quaternion.setFromUnitVectors(_zAxis, g.n);
    });
  }
  // draw-on: each stroke grows along its own path (top sweeps one way, bottom the other, brackets follow, then the detail)
  function drawGate(g, t){
    g.coreMats[0].uniforms.uRev.value = clamp((t - 0.02) / 0.5, 0, 1);
    g.coreMats[1].uniforms.uRev.value = clamp((t - 0.3) / 0.45, 0, 1);
    g.coreMats[2].uniforms.uRev.value = clamp((t - 0.42) / 0.3, 0, 1);
    for (const s of g.strokes){
      const k = clamp((t - s.delay) / s.dur, 0, 1), e = 1 - Math.pow(1 - k, 2);
      const lu = s.line.geometry.userData;
      s.line.geometry.setDrawRange(0, Math.round(e * lu.segs) * lu.per);
      if (s.glow){ const gu = s.glow.geometry.userData; s.glow.geometry.setDrawRange(0, Math.round(e * gu.segs) * gu.per); }
    }
  }
  // a fresh reveal: every stroke back home, each with its own fly-in angle
  function resetGateAnim(g){
    for (const p of g.pivots){ Object.assign(p.tr, { ang:0, from:0, to:0, dur:0, mv:0, wait:0.4 + rr(p.tr.c[1])*0.6 }); p.revOff = (Math.random() < 0.5 ? -1 : 1)*(45 + Math.random()*75); }
    for (const tr of g.lineTurners) Object.assign(tr, { ang:tr.base + (Math.random() - 0.5)*60, dur:0, mv:0, wait:rr(tr.c[1])*0.5 });
    g.lockK = 0;
  }
  // one frame of a gate's motion: the whole gate settles in from 1.22×, each stroke flies in on its own (staggered by its
  // draw-on delay), turns on its own turner, and eases home as lockK rises
  function animGate(g, dt, rt, lockK){
    const k = 1 - Math.pow(1 - clamp(rt / GATE_REVEAL, 0, 1), 3);
    for (const l of [g.spin, g.dial, g.still, g.core, g.sweep]) l.scale.setScalar(1.22 - 0.22*k);
    const calm = reduceMotion || lockK > 0.01;
    for (const p of g.pivots){
      turn(p.tr, dt, calm);
      const re = 1 - Math.pow(1 - clamp((rt - p.delay) / 0.75, 0, 1), 4);
      p.obj.rotation.z = (lockAngle(p.tr, lockK) + p.revOff*(1 - re)) * DEG;
      p.obj.scale.setScalar(1 + 0.16*(1 - re));
    }
    for (const tr of g.lineTurners) turn(tr, dt, calm);
    g.lockK = lockK;
    g.coreMats[0].uniforms.uHi.value = g.pivots[0].obj.rotation.z / DEG;   // the highlight arc rides round with the top arc
  }
  function sfxGateReveal(){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(1240, t + 0.22);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.32);
  }

  // --- arrow rails, built from Orlando's Arrow.svg (viewBox 164.6 × 152.2): the triangle plus the accent stroke
  //     that runs parallel to its left edge. They lie flat just below the racing line, tip pointing down-course,
  //     and the right rail is mirrored so the accent stroke is always on the outside.
  const ARROW_GAP = 5.5, RAIL_X = 19, RAIL_Y = 4.5, ARROW_LEN = 3.3; // lanes about 1.5× wider; perspective still pulls them together
  function arrowGeometry(mirror){
    const s = ARROW_LEN / 152.2, cx = 88.3, cy = 76.1, m = mirror ? -1 : 1;
    const P = (x, y) => new THREE.Vector2((x - cx) * s * m, (cy - y) * s);
    const tri = new THREE.Shape([P(88.3,0), P(164.6,152.2), P(12,152.2)]);
    const acc = new THREE.Shape([P(0,152.2), P(76.3,0), P(81.3,0), P(5,152.2)]); // the 1px stroke, given a width that reads in 3D
    const g = new THREE.ShapeGeometry([tri, acc]);
    g.rotateX(-Math.PI/2); // lie flat: tip → -Z (forward), face → +Y
    return g;
  }
  const arrowGlowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), g = x.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,'rgba(255,255,255,0.9)'); g.addColorStop(0.4,'rgba(255,255,255,0.3)'); g.addColorStop(1,'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0,0,64,64); return new THREE.CanvasTexture(c);
  })();
  const RAIL_MAX = 1300; // arrows per side, enough for the longest course
  let railU = [], RN = 0;
  const arrowMat = new THREE.MeshBasicMaterial({ color:0xffffff, side:THREE.DoubleSide, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false });
  const railL = new THREE.InstancedMesh(arrowGeometry(false), arrowMat, RAIL_MAX);
  const railR = new THREE.InstancedMesh(arrowGeometry(true), arrowMat, RAIL_MAX);
  const haloGeo = new THREE.PlaneGeometry(ARROW_LEN*2.4, ARROW_LEN*3.4); haloGeo.rotateX(-Math.PI/2);
  const railGlow = new THREE.InstancedMesh(haloGeo, new THREE.MeshBasicMaterial({ map:arrowGlowTex, color:0xffffff, transparent:true, opacity:0.5,
    blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide }), RAIL_MAX*2);
  for (let i=0;i<RAIL_MAX;i++){ railL.setColorAt(i, TEAL); railR.setColorAt(i, TEAL); railGlow.setColorAt(i*2, TEAL); railGlow.setColorAt(i*2+1, TEAL); }
  function placeRails(){
    railU = [];
    for (let u = ARROW_GAP*0.5; u < COURSE_L && railU.length < RAIL_MAX; u += ARROW_GAP) railU.push(u);
    RN = railU.length;
    const m = new THREE.Matrix4(), q = new THREE.Vector3(), back = new THREE.Vector3();
    railU.forEach((u, i) => {
      courseFrame(u, q, _cTan, _cRight, _cUp);
      back.copy(_cTan).negate();
      m.makeBasis(_cRight, _cUp, back);
      for (const side of [-1, 1]){
        _t1.copy(q).addScaledVector(_cRight, side*RAIL_X).addScaledVector(_cUp, -RAIL_Y);
        m.setPosition(_t1);
        (side < 0 ? railL : railR).setMatrixAt(i, m);
        railGlow.setMatrixAt(i*2 + (side < 0 ? 0 : 1), m);
      }
    });
    railL.count = railR.count = RN; railGlow.count = RN * 2;
    railL.instanceMatrix.needsUpdate = railR.instanceMatrix.needsUpdate = railGlow.instanceMatrix.needsUpdate = true;
  }
  // switch the course, gates and rails to a level
  function setLevel(i){
    trialLevel = i; GATE_N = TRIAL_LEVELS[i].gates || GATE_MAX; buildCourse(TRIAL_LEVELS[i]); placeGates(); placeRails(); builtLevel = i;
  }
  placeRails(); builtLevel = 0;
  for (const r of [railGlow, railL, railR]){ r.frustumCulled = false; trialGroup.add(r); }

  // --- trial state
  const trial = { next:0, mustPass:false, goBack:false, left:TRIAL_START, lap:0, penalty:0, clean:0, missed:0,
    passNote:0, missNote:0, lastBonus:0, lastGate:0, prevS:[0,0], shipU:0, shipIdx:0, offCourse:false };
  const bestKey = () => trialLevel === 0 ? 'stta.trial.best' : 'stta.trial.best.' + (trialLevel + 1);
  function trialBest(){ try { const v = parseFloat(localStorage.getItem(bestKey())); return v > 0 ? v : null; } catch(e){ return null; } }
  function saveBest(v){ try { localStorage.setItem(bestKey(), String(v)); } catch(e){} }
  function mulberry32(a){ return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function placeTrialRocks(){
    if (TRIAL_LEVELS[trialLevel].planet) return; // Planetfall: the terrain is the obstacle course
    const rng = mulberry32(TRIAL_LEVELS[trialLevel].seed); // fixed layout per level, so best times compare fairly
    const p = new THREE.Vector3(), placed = [];
    const clear = (q, r) => placed.every(k => k.mesh.position.distanceTo(q) > k.r + r + 3);
    const nearGate = q => gates.some(g => g.pos.distanceTo(q) < GATE_R + 16);
    // scenery: big rocks lining the course, always outside the gate radius
    for (let tries = 0, n = 0; n < 150 && tries < 5000; tries++){
      const size = rng() < 0.55 ? 3 : 2, r = SIZES[size].r;
      const u = rng() * COURSE_L, d = GATE_R + r + 5 + rng()*55, a = rng() * Math.PI * 2;
      courseFrame(u, p, _cTan, _cRight, _cUp);
      p.addScaledVector(_cRight, Math.cos(a)*d).addScaledVector(_cUp, Math.sin(a)*d*0.6);
      if (Math.abs(p.y) > ALT_BAND || minCourseDist(p) < GATE_R + r + 3 || !clear(p, r)) continue;
      const k = spawnRock(size, p, ZERO); if (k){ placed.push(k); n++; }
    }
    // hazards: smaller rocks sitting on the racing line between gates (not in the first stretch) — dodge or shoot
    for (let tries = 0, n = 0; n < 40 && tries < 3000; tries++){
      const size = rng() < 0.6 ? 1 : 2, r = SIZES[size].r;
      const u = COURSE_L / GATE_N + rng() * COURSE_L * (GATE_N - 1) / GATE_N, d = rng()*7, a = rng() * Math.PI * 2;
      courseFrame(u, p, _cTan, _cRight, _cUp);
      p.addScaledVector(_cRight, Math.cos(a)*d).addScaledVector(_cUp, Math.sin(a)*d);
      if (nearGate(p) || !clear(p, r + 6)) continue;
      const k = spawnRock(size, p, ZERO); if (k){ placed.push(k); n++; }
    }
    for (const k of rocks) if (k.active) k.rot.multiplyScalar(0.5); // slower tumble, they're scenery
  }

  function startTrial(){
    if (builtLevel !== trialLevel) setLevel(trialLevel);
    waveBreak = 0; trial.killNote = 0;
    saucerTimer = TRIAL_LEVELS[trialLevel].hostiles ? 7 : Infinity; // level 2: the first saucer shows up a few seconds in
    Object.assign(trial, { boost:1, boostGain:0, boostEmpty:0 });
    Object.assign(trial, { next:0, mustPass:false, goBack:false, left:TRIAL_START, lap:0, penalty:0, clean:0, missed:0,
      passNote:0, missNote:0, lastBonus:0, lastGate:0, shipU:0, shipIdx:0, offCourse:false });
    for (const g of gates){ g.state = 'ahead'; g.fade = 0; g.revealT = -1; g.grp.visible = false; g.grp.scale.setScalar(1); resetGateAnim(g); animGate(g, 0, 99, 0); }
    courseFrame(0, ship.pos, _cTan, _cRight, _cUp);
    ship.pos.addScaledVector(_cUp, RIDE_H);
    ship.yaw = Math.atan2(-_cTan.x, -_cTan.z);
    placeTrialRocks();
    resetGateSides();
  }
  function setTrialVisible(on){ trialGroup.visible = on; stage.classList.toggle('mode-trial', on); }

  function gateSide(i){ return _t1.subVectors(ship.pos, gates[i].pos).dot(gates[i].n); }
  function gateRadial(i){ const g = gates[i]; _t1.subVectors(ship.pos, g.pos); _t1.addScaledVector(g.n, -_t1.dot(g.n)); return _t1.length(); }
  function resetGateSides(){
    trial.prevS[0] = trial.next < GATE_N ? gateSide(trial.next) : 0;
    trial.prevS[1] = trial.next + 1 < GATE_N ? gateSide(trial.next + 1) : 0;
  }
  function passGate(i){
    const g = gates[i];
    g.state = 'passed'; g.fade = 0.6;
    trial.clean++; trial.lastGate = i + 1;
    trial.mustPass = false; trial.goBack = false;
    trial.next = i + 1;
    if (trial.next >= GATE_N){ if (pfOn()){ pfStartOutro(); return; } finishTrial(); return; }
    const bonus = g.len / ((TRIAL_LEVELS[trialLevel].cruise || CRUISE) * PACE_SLACK);
    trial.boost = Math.min(1, trial.boost + BOOST_GATE); trial.boostGain = 0.6;
    trial.left = Math.min(TRIAL_CAP, trial.left + bonus); trial.lastBonus = bonus; trial.passNote = 1.6; trial.missNote = 0;
    timeBump = 0.5;
    sfxGate(false);
  }
  function missGate(i){
    const g = gates[i];
    if (trial.mustPass || g.finish){
      // a must-pass can't be skipped: turn back and fly through it
      trial.goBack = true; trial.missNote = 0; trial.passNote = 0;
      sfxMiss();
      return;
    }
    g.state = 'missed'; g.fade = 0.9;
    trial.missed++; trial.left -= MISS_PEN; trial.penalty += MISS_PEN; trial.missNote = 2.2; trial.passNote = 0;
    trial.next = i + 1; trial.mustPass = true;
    sfxMiss();
  }
  function checkGates(){
    for (let c = 0; c < 2; c++){
      const i = trial.next + c;
      if (i >= GATE_N || (c === 1 && trial.mustPass)) break;
      const s = gateSide(i), prev = trial.prevS[c];
      trial.prevS[c] = s;
      if (prev < 0 && s >= 0){
        const r = gateRadial(i);
        if (r > 120) continue; // crossed the gate's plane somewhere else on the map — ignore
        if (c === 1) missGate(trial.next); // flew past the next gate and through the one after it
        if (mission !== 'flying') return;
        if (r <= GATE_R) passGate(i);
        else if (c === 0) missGate(i);
        if (mission === 'flying') resetGateSides();
        return;
      }
    }
  }
  function trackShip(){
    const p = ship.pos;
    let best = Infinity, bi = trial.shipIdx;
    const scan = (lo, hi) => {
      for (let i=lo;i<=hi;i++){
        const dx = samples[i*3]-p.x, dy = samples[i*3+1]-p.y, dz = samples[i*3+2]-p.z, d = dx*dx+dy*dy+dz*dz;
        if (d < best){ best = d; bi = i; }
      }
    };
    scan(Math.max(0, trial.shipIdx - 50), Math.min(NS, trial.shipIdx + 50));
    if (best > 80*80) scan(0, NS);
    trial.shipIdx = bi; trial.shipU = bi * COURSE_L / NS; trial.offCourse = best > 45*45;
  }
  function updateTrial(dt){
    if (pf.outro >= 0) return; // Planetfall ending: the clock has stopped
    trial.lap += dt; trial.left -= dt;
    if (trial.passNote > 0) trial.passNote -= dt;
    if (trial.missNote > 0) trial.missNote -= dt;
    if (trial.killNote > 0) trial.killNote -= dt;
    if (trial.boostEmpty > 0) trial.boostEmpty -= dt;
    if (trial.boostGain > 0) trial.boostGain -= dt;
    checkGates();
    if (mission !== 'flying') return;
    if (trial.left <= 0){ trial.left = 0; endMission('OUT OF TIME'); }
  }

  // rails: the stretch from you to the next gate is lit, with light pulses chasing down-course;
  // the next couple of gaps glow faintly, the rest of the course is barely there. Amber while a must-pass is up.
  function railPulse(u, t){ return Math.pow(Math.max(0, Math.sin(u*0.045 - t*12)), 10); } // pulses run ~270/s, ahead of you even on boost
  function updateTrialVisuals(rawDt, t){
    const next = Math.min(trial.next, GATE_N - 1), gU = gates[next].u, sU = trial.shipU;
    const base = (trial.mustPass || trial.goBack) ? AMBER : TEAL;
    for (let i=0;i<RN;i++){
      const u = railU[i];
      let b;
      if (trial.goBack) b = (u > gU - 30 && u < sU + 20) ? 0.35 + 0.65*railPulse(-u, t) : 0.04; // pulses run back to the gate
      else if (u < sU - 6) b = 0.03;
      else if (u <= gU + 4) b = 0.4 + 0.6*railPulse(u, t);
      else if (u <= gU + 2*COURSE_L/GATE_N) b = 0.16;
      else b = 0.07;
      b *= clamp((u - sU + 4) / 34, 0.18, 1); // the arrows right under you fade out, like the reference render
      _col.copy(base).multiplyScalar(b);
      railL.setColorAt(i, _col); railR.setColorAt(i, _col);
      _col.multiplyScalar(0.6);
      railGlow.setColorAt(i*2, _col); railGlow.setColorAt(i*2+1, _col);
    }
    railL.instanceColor.needsUpdate = railR.instanceColor.needsUpdate = railGlow.instanceColor.needsUpdate = true;

    for (let i=0;i<GATE_N;i++){
      const g = gates[i];
      if (g.state !== 'ahead'){
        // passed (ice flash, swells out) or missed (red, fades)
        if (g.fade <= 0){ g.grp.visible = false; continue; }
        g.fade -= rawDt;
        const k = Math.max(0, g.fade / (g.state === 'missed' ? 0.9 : 0.6));
        const c = g.state === 'missed' ? RED : ICE;
        drawGate(g, 99); animGate(g, rawDt, 99, 1);
        g.lineMat.color.copy(c); g.glowMat.color.copy(c); g.dimMat.color.copy(c);
        g.lineMat.opacity = k; g.glowMat.opacity = 0.6*k; g.dimMat.opacity = k;
        setCore(g, c, k, g.state === 'passed' ? 1 - k : 0);
        g.grp.scale.setScalar(1 + (1-k)*(g.state === 'missed' ? 0.1 : 0.4));
        continue;
      }
      if (i !== trial.next){ g.grp.visible = false; g.revealT = -1; continue; } // only the next gate is shown
      if (g.revealT < 0){
        if (mission !== 'flying'){ g.grp.visible = false; continue; } // first gate reveals once you engage
        g.revealT = reduceMotion ? GATE_REVEAL + 1 : 0; resetGateAnim(g);
        if (!reduceMotion) sfxGateReveal();
      }
      g.grp.visible = true;
      g.revealT += rawDt;
      const rt = g.revealT, k = 1 - Math.pow(1 - clamp(rt / GATE_REVEAL, 0, 1), 3);
      const gd = ship.pos.distanceTo(g.pos), far = clamp(1.25 - gd / 520, 0.12, 1);
      drawGate(g, rt);
      animGate(g, rawDt, rt, gateLock(gd));
      gateWidth(g, gd);
      const c = trial.mustPass || trial.goBack ? AMBER : g.finish ? ICE : TEAL;
      const pulse = 0.75 + 0.25*Math.sin(t*6), flash = Math.max(0, 1 - Math.abs(rt - GATE_REVEAL) / 0.3); // brief glow as it locks in
      g.lineMat.color.copy(c); g.glowMat.color.copy(c); g.dimMat.color.copy(c);
      g.lineMat.opacity = 0.5 + 0.5*k; // full strength: the stroke is so fine it needs it at any range
      g.dimMat.opacity = 0.5 + 0.5*k;
      g.glowMat.opacity = 0.35*pulse + 0.45*flash + 0.3*g.lockK;
      setCore(g, c, (0.8 + 0.2*pulse) * (0.55 + 0.45*far) + 0.25*g.lockK, flash);
    }
  }

  function steerHint(){
    const g = gates[Math.min(trial.next, GATE_N-1)];
    _t1.copy(g.aim).addScaledVector(_up, RIDE_H).sub(ship.pos); // steer for ride height over the racing line
    const lx = _t1.dot(right), lf = _t1.dot(fwd), dy = _t1.y, ang = Math.atan2(lx, lf), a = Math.abs(ang);
    const lr = ang > 0 ? 'RIGHT' : 'LEFT';
    let h = a < 0.1 ? 'STRAIGHT AHEAD' : a < 0.55 ? 'BEAR ' + lr : a < 1.7 ? 'HARD ' + lr : 'TURN AROUND';
    const tol = Math.max(4, Math.hypot(lx, lf) * 0.08);
    if (dy > tol) h += ' · CLIMB'; else if (dy < -tol) h += ' · DIVE';
    return h;
  }
  let trialAdvT = 0, advSteer = false;
  function updateTrialAdvice(dt){
    if (pf.outro >= 0){ if (advText){ advText = ''; adviceEl.textContent = ''; adviceEl.className = 'abs trim'; } return; }
    let text, tone = '', steer = false;
    const n = Math.min(trial.next + 1, GATE_N);
    const hostile = saucers.some(sc => sc.active && sc.life > 3);
    if (trial.killNote > 0) { text = '+2 SEC · HOSTILE DOWN'; tone = 'good'; }
    else if (trial.passNote > 0) { text = '+' + trial.lastBonus.toFixed(1) + ' SEC · GATE ' + trial.lastGate + ' CLEAR'; tone = 'good'; }
    else if (trial.goBack) { text = 'TURN AROUND · FLY BACK THROUGH GATE ' + n; tone = 'amber'; }
    else if (trial.missNote > 0) { text = '−' + MISS_PEN + ' SEC · GATE ' + n + ' IS A MUST-PASS'; tone = 'warn'; }
    else if (pfOn() && pf.scrapeNote > 0) { text = 'TERRAIN CONTACT · EVERY SCRAPE COSTS SHIELD'; tone = 'warn'; }
    else if (pfOn() && pf.agl < 9) { text = 'PULL UP · CLIMB WITH W'; tone = 'warn'; }
    else if (pfOn() && pf.ahead < 90) { text = 'TERRAIN AHEAD · GO ROUND IT OR CLIMB OVER'; tone = 'amber'; }
    else if (pfOn() && pfCanyon(-ship.pos.z + 240) > 0.3 && pfCanyon(-ship.pos.z) < 0.3) { text = 'CANYON AHEAD · THE WALLS CLOSE IN · EASE OFF THE BOOST'; tone = 'amber'; }
    else if (threats.ahead < 35) text = 'DODGE WITH WASD · OR FIRE';
    else if (trial.boostEmpty > 0) { text = 'BOOST EMPTY · CLEAN GATES REFILL IT'; tone = 'amber'; }
    else if (saucerAlert > 0 && hostile) { text = 'HOSTILE AHEAD · SHOOT IT DOWN FOR +2 SEC'; tone = 'warn'; }
    else if (trial.offCourse) text = pfOn() ? 'OFF COURSE · HEAD FOR GATE ' + n + ' · CHECK YOUR RADAR' : 'OFF COURSE · FOLLOW THE ARROWS';
    else { text = (gates[n-1].finish ? 'FINISH' : 'GATE ' + n + '/' + GATE_N) + ' · ' + steerHint(); steer = true; tone = trial.mustPass ? 'amber' : ''; }
    trialAdvT -= dt;
    if (text === advText) return;
    if (steer && advSteer && trialAdvT > 0) return; // don't flicker between steering calls
    advText = text; advSteer = steer; trialAdvT = 0.4;
    adviceEl.textContent = text; adviceEl.className = 'abs trim on ' + tone;
  }

  // gate tag (number + range above the next gate) and a cyan edge pointer when it's off-screen
  const gateTag = $('gate-tag');
  const gateEdge = document.createElement('div'); gateEdge.className = 'edge gate'; $('edges').appendChild(gateEdge);
  function updateGateMarker(){
    if (gameMode !== 'trial' || trial.next >= GATE_N){ gateTag.className = 'abs'; gateEdge.style.opacity = 0; return; }
    const g = gates[trial.next], amber = trial.mustPass || trial.goBack;
    const dist = ship.pos.distanceTo(g.pos);
    _t2.copy(g.pos).addScaledVector(_up, GATE_R + 3);
    _cam.copy(_t2).applyMatrix4(camera.matrixWorldInverse);
    let on = false;
    if (_cam.z < -2){
      _proj.copy(_t2).project(camera);
      const sx = ndcX(_proj.x), sy = ndcY(_proj.y);
      on = inView(sx, sy);
      if (on){
        gateTag.innerHTML = (g.finish ? 'FINISH' : 'GATE ' + String(trial.next + 1).padStart(2, '0')) + '<span>' + Math.round(dist) + 'M</span>';
        gateTag.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%,-100%)';
      }
    }
    gateTag.className = 'abs' + (on ? ' on' : '') + (amber ? ' amber' : g.finish ? ' finish' : '');
    gateEdge.className = 'edge gate' + (amber ? ' amber' : '');
    if (on){ gateEdge.style.opacity = 0; return; }
    _cam.copy(g.pos).applyMatrix4(camera.matrixWorldInverse);
    let ang = Math.atan2(_cam.y, _cam.x);
    if (_cam.z > 0 && Math.abs(_cam.x) < 0.5 && Math.abs(_cam.y) < 0.5) ang = -Math.PI/2;
    const ex = 960 + Math.cos(ang)*850, ey = 540 - Math.sin(ang)*440;
    gateEdge.style.transform = 'translate(' + (ex - 10).toFixed(1) + 'px,' + (ey - 8.5).toFixed(1) + 'px) rotate(' + (90 - ang*180/Math.PI).toFixed(1) + 'deg)';
    gateEdge.style.opacity = 1;
  }

  function sfxGate(finish){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime;
    (finish ? [660, 880, 1320, 1760] : [990, 1480]).forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t0 = t + i*0.07;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.12, t0+0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0+0.28);
      o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0+0.32);
    });
  }
  function sfxMiss(){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(196, t); o.frequency.exponentialRampToValueAtTime(98, t+0.35);
    g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.0001, t+0.4);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t+0.42);
  }

  function finishTrial(){
    const total = trial.lap + trial.penalty, prev = trialBest(), isBest = !prev || total < prev, planet = pfOn();
    if (isBest) saveBest(total);
    gates[GATE_N-1].state = 'passed'; gates[GATE_N-1].fade = 0.6;
    sfxGate(true);
    missionComplete({ stars:starsFor('trial', trial.missed),
      line1:'TIME ' + fmtTime(total) + ' &nbsp;•&nbsp; ' + trial.clean + ' OF ' + GATE_N + ' GATES CLEAN &nbsp;•&nbsp; ' + hitsWord(),
      note: prev && isBest ? 'NEW BEST TIME, ' + (prev - total).toFixed(2) + 'S FASTER' : !prev ? '' : 'BEST ' + fmtTime(prev),
      title: planet ? 'PART 1 COMPLETE' : null, next: planet ? 'NEXT: PART 2 · COLONY DEFENSE' : null });
  }

  // ---------------------------------------------------------------
  // WORMHOLE (mission 6) — after Bobby Roe's fly-through wireframe wormhole: a long glowing tube you ride down.
  //   • the ship travels down the tube on its own (cruise); E boosts, Q brakes. WASD / arrows / mouse move you
  //     around the tube's cross-section to dodge. The walls scrape your shields.
  //   • fixed clock (01:14:03), nothing adds time: cruise alone doesn't reach the exit, so you have to boost,
  //     and every hit knocks your speed down.
  //   • rocks sit, drift, orbit the tube or come straight at you; debris rings (centre open) and plugs (a big
  //     rock in the middle) block parts of it; saucers ride ahead of you and fire back.
  //   • the frame along the tube uses world up (the path never climbs steeply), so the view never rolls on its own.
  // ---------------------------------------------------------------
  // speeds raised 2026-12-16 (Orlando: "speed up the default state"): cruise 55 → 78, boost 100 → 135. The tube grew from
  // 4,700 to 6,400 so cruise alone still falls short of the exit (needs ~86 average); set pieces scale with it (WH_K).
  const WH_R = 22, WH_EDGE = WH_R - 2.4, WH_CRUISE = 78, WH_MAX = 135, WH_MIN = 40;
  const WH_ACC = 55, WH_BRAKE = 60, WH_EASE = 28, WH_EXIT = 6400, WH_STEP = 2, WH_LOOK = 32, WH_FOG = 0.0062;
  const WH_K = WH_EXIT / 4700; // set-piece positions were laid out on the original 4,700 tube
  const whGroup = new THREE.Group(); whGroup.visible = false; scene.add(whGroup);
  const _wP = new THREE.Vector3(), _wR = new THREE.Vector3(), _wU = new THREE.Vector3(), _wT = new THREE.Vector3();
  const _wUp = new THREE.Vector3(0,1,0), _wLook = new THREE.Vector3(), _wM = new THREE.Matrix4();
  const whCurve = (() => {
    const pts = [];
    for (let i=0;i<62;i++){
      const k = Math.min(1, i/3); // straight for the first stretch, then long sweeping bends and gentle climbs
      pts.push(new THREE.Vector3(k*(150*Math.sin(i*0.38) + 60*Math.sin(i*0.91 + 1)), k*(24*Math.sin(i*0.27 + 0.5) + 9*Math.sin(i*0.8)), -i*125));
    }
    const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); c.arcLengthDivisions = 6000; return c;
  })();
  // sample the path every WH_STEP units once (position + frame), then interpolate: cheap enough for every rock every frame
  const WH_N = Math.floor(Math.min(whCurve.getLength(), WH_EXIT + 260) / WH_STEP);
  const whS = { p:new Float32Array((WH_N+1)*3), t:new Float32Array((WH_N+1)*3), r:new Float32Array((WH_N+1)*3), u:new Float32Array((WH_N+1)*3) };
  (() => {
    const L = whCurve.getLength(), p = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3();
    for (let i=0;i<=WH_N;i++){
      const f = i*WH_STEP / L;
      whCurve.getPointAt(f, p); whCurve.getTangentAt(f, t).normalize();
      r.crossVectors(t, _wUp).normalize(); u.crossVectors(r, t).normalize();
      [[whS.p,p],[whS.t,t],[whS.r,r],[whS.u,u]].forEach(([a, v]) => { a[i*3] = v.x; a[i*3+1] = v.y; a[i*3+2] = v.z; });
    }
  })();
  function whLerp(arr, a, s, out){ return out.set(arr[a] + (arr[a+3]-arr[a])*s, arr[a+1] + (arr[a+4]-arr[a+1])*s, arr[a+2] + (arr[a+5]-arr[a+2])*s); }
  function whFrame(u, pos, tan, rt, up){
    const f = clamp(u / WH_STEP, 0, WH_N - 0.0001), i = Math.floor(f), s = f - i, a = i*3;
    whLerp(whS.p, a, s, pos);
    if (tan) whLerp(whS.t, a, s, tan).normalize();
    if (rt) whLerp(whS.r, a, s, rt).normalize();
    if (up) whLerp(whS.u, a, s, up).normalize();
  }
  // a point in the tube: distance along it + offset across it (ox right, oy up)
  function whPoint(u, ox, oy, out){ whFrame(u, out, null, _wR, _wU); return out.addScaledVector(_wR, ox).addScaledVector(_wU, oy); }

  // the tube: rings every 8 (every 5th brighter) + 16 lines along it. Cyan, warming to ice over the last 900.
  (() => {
    const pos = [], col = [], c = new THREE.Color(), p = new THREE.Vector3(), q = new THREE.Vector3(), rt = new THREE.Vector3(), up = new THREE.Vector3();
    const SEG = 32, LONG = 16, END = WH_EXIT + 150;
    const colAt = (u, b) => c.copy(TEAL).lerp(ICE, clamp((u - (WH_EXIT - 900)) / 900, 0, 1)).multiplyScalar(b);
    const at = (u, a, out) => { whFrame(u, out, null, rt, up); return out.addScaledVector(rt, Math.cos(a)*WH_R).addScaledVector(up, Math.sin(a)*WH_R); };
    const seg = (b) => { pos.push(p.x,p.y,p.z, q.x,q.y,q.z); col.push(c.r,c.g,c.b, c.r,c.g,c.b); };
    for (let u = 0, n = 0; u <= END; u += 8, n++){
      colAt(u, n % 5 === 0 ? 0.95 : 0.4);
      for (let j=0;j<SEG;j++){ at(u, j/SEG*Math.PI*2, p); at(u, (j+1)/SEG*Math.PI*2, q); seg(); }
    }
    for (let j=0;j<LONG;j++){
      const a = (j + 0.5)/LONG*Math.PI*2;
      for (let u = 0; u < END; u += 4){ colAt(u, 0.5); at(u, a, p); at(u + 4, a, q); seg(); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const tube = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors:true }));
    tube.frustumCulled = false; whGroup.add(tube);
  })();
  // --- panel fills (2026-12-16, Orlando: "randomly fill the polygons… subtle… maybe where you shoot something"):
  //   the cells between the tube's rings (every 8) and its 16 lines along light up softly and fade.
  //   • sparkle: single cells flicker on at random 30–500 ahead
  //   • runners: a line of cells lights in sequence down the tube, faster than you fly, now and then stepping
  //     round a sector — they lead you on down the path
  //   • bursts: a kill lights a ripple of cells on the wall nearest it (ice for rocks, red for saucers); a wall
  //     scrape leaves a small amber one
  //   A fixed pool of cells, additive and fogged, rewritten in place; an unused cell is black (invisible).
  // 2026-12-16 "make it pop" pass (Orlando: the faint teal felt underwhelming): borrowed from the gates —
  //   • each lit cell's four borders flare as white hairlines (the fill alone read as haze)
  //   • the fill is a glass panel: bright at its edges, clear in the middle (fan from a dim centre point)
  //   • colour runs white-hot → ice → teal as a cell fades (heat), like a gate flashing as you pass
  //   • runners have a white-hot head and a cooler teal tail; kills flash white at the centre of the ripple,
  //     with a soft glow sprite on the wall
  const WH_CELL = 8, WH_SECT = 16, FILL_N = 240, FILL_V = 18, EDGE_V = 12;
  const fillPos = new Float32Array(FILL_N * FILL_V * 3), fillCol = new Float32Array(FILL_N * FILL_V * 3);
  const edgePos = new Float32Array(FILL_N * EDGE_V * 3), edgeCol = new Float32Array(FILL_N * EDGE_V * 3);
  const fillGeo = new THREE.BufferGeometry(), edgeGeo = new THREE.BufferGeometry();
  fillGeo.setAttribute('position', new THREE.BufferAttribute(fillPos, 3)); fillGeo.setAttribute('color', new THREE.BufferAttribute(fillCol, 3));
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3)); edgeGeo.setAttribute('color', new THREE.BufferAttribute(edgeCol, 3));
  const fillAdd = { vertexColors:true, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false };
  const fillMesh = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial(Object.assign({ side:THREE.DoubleSide }, fillAdd)));
  const edgeMesh = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial(fillAdd));
  fillMesh.frustumCulled = edgeMesh.frustumCulled = false; whGroup.add(fillMesh); whGroup.add(edgeMesh);
  const fills = Array.from({ length:FILL_N }, () => ({ on:false, key:-1, t:0, delay:0, life:1, peak:0, heat:0.6, edge:1, col:new THREE.Color() }));
  const _fc = [0,1,2,3,4,5,6].map(() => new THREE.Vector3()), _fr = new THREE.Vector3(), _fu = new THREE.Vector3(), _fb = new THREE.Vector3();
  // border loop: near arc (0,1,2), far arc back (5,4,3); 6 = the cell's centre
  const LOOP = [0, 1, 2, 5, 4, 3];
  function writeCell(slot, ring, sect){
    const u0 = ring*WH_CELL, a0 = (sect + 0.5) / WH_SECT * Math.PI*2, da = Math.PI / WH_SECT, rr = WH_R * 0.985;
    for (let e=0;e<2;e++){
      whFrame(u0 + e*WH_CELL, _wP, null, _fr, _fu);
      for (let m=0;m<3;m++){ const a = a0 + m*da; _fc[e*3+m].copy(_wP).addScaledVector(_fr, Math.cos(a)*rr).addScaledVector(_fu, Math.sin(a)*rr); }
    }
    _fc[6].copy(_fc[1]).add(_fc[4]).multiplyScalar(0.5);
    let j = slot * FILL_V * 3, k = slot * EDGE_V * 3;
    const put = (arr, v, i) => { arr[i] = v.x; arr[i+1] = v.y; arr[i+2] = v.z; };
    for (let e=0;e<6;e++){
      const a = _fc[LOOP[e]], b = _fc[LOOP[(e+1) % 6]];
      put(fillPos, _fc[6], j); put(fillPos, a, j+3); put(fillPos, b, j+6); j += 9;   // fan triangle: centre, edge, edge
      put(edgePos, a, k); put(edgePos, b, k+3); k += 6;                              // border hairline
    }
  }
  function whFill(ring, sect, peak, life, delay, col, heat, edge){
    if (ring < 0 || ring*WH_CELL > WH_EXIT + 140) return;
    sect = ((sect % WH_SECT) + WH_SECT) % WH_SECT;
    heat = heat == null ? 0.6 : heat; edge = edge == null ? 1 : edge;
    const key = ring * WH_SECT + sect;
    let f = fills.find(x => x.on && x.key === key);
    if (f){ if (f.delay <= 0 && peak > f.peak * envFill(f)) Object.assign(f, { t:0, peak, life, heat:Math.max(heat, f.heat), edge:Math.max(edge, f.edge) }), f.col.copy(col); return; }
    f = fills.find(x => !x.on);
    if (!f){ f = fills.reduce((a, b) => (b.t / b.life > a.t / a.life ? b : a)); } // all busy: take the one furthest through its fade
    const slot = fills.indexOf(f);
    Object.assign(f, { on:true, key, t:0, delay, life, peak, heat, edge }); f.col.copy(col);
    writeCell(slot, ring, sect);
    fillGeo.attributes.position.needsUpdate = edgeGeo.attributes.position.needsUpdate = true;
  }
  // quick rise, long soft fade
  function envFill(f){ const x = f.t / f.life; return x < 0.12 ? x / 0.12 : Math.pow(1 - (x - 0.12) / 0.88, 1.6); }
  const _W = new THREE.Color(1, 1, 1), _hot = new THREE.Color();
  // white-hot at the start of its life (scaled by how hot it started), through ice, settling to its own colour
  function heatCol(f, out){
    const h = f.heat * (1 - Math.min(1, f.t / (f.life * 0.7)));
    if (h > 0.55) return out.copy(ICE).lerp(_W, (h - 0.55) / 0.45);
    return out.copy(f.col).lerp(ICE, h / 0.55);
  }
  const ringOf = u => Math.floor(u / WH_CELL), sectOf = a => Math.floor(a / (Math.PI*2) * WH_SECT - 0.5);
  // soft glow sprites for kill flashes
  const burstTex = glowTexture('rgba(255,255,255,1)', 'rgba(209,250,255,0.35)');
  const bursts = [0,1,2,3].map(() => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:burstTex, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false }));
    sp.visible = false; whGroup.add(sp); return { sp, t:1, big:false };
  });
  // a ripple of cells on the wall nearest a world point: white-hot at the centre, cooling outward
  function whBurst(pos, col, big){
    if (gameMode !== 'wormhole') return;
    const u = wh.u + _fb.subVectors(pos, ship.pos).dot(fwd);
    whFrame(u, _wP, null, _fr, _fu); _fb.subVectors(pos, _wP);
    const a = Math.atan2(_fb.dot(_fu), _fb.dot(_fr)), r0 = ringOf(u), s0 = sectOf(a < 0 ? a + Math.PI*2 : a);
    const R = big ? 3.6 : 2.6, amber = col === AMBER;
    for (let di = -4; di <= 4; di++) for (let dj = -3; dj <= 3; dj++){
      const d = Math.hypot(di, dj*1.3); if (d > R) continue;
      const k = 1 - d / (R + 0.8);
      whFill(r0 + di, s0 + dj, (big ? 1.0 : 0.8) * k, 0.8 + 0.3*Math.random(), d * 0.06, col, amber ? 0.4 : 0.35 + 0.65*k, 1.6);
    }
    if (amber) return;
    // the flash on the wall itself
    const b = bursts.reduce((x, y) => (y.t > x.t ? y : x));
    b.t = 0; b.big = big; b.sp.visible = true; b.sp.material.color.copy(col === RED ? RED : ICE);
    b.sp.position.copy(_wP).addScaledVector(_fr, Math.cos(a)*WH_R*0.95).addScaledVector(_fu, Math.sin(a)*WH_R*0.95);
  }
  let fillSpark = 0, fillRunT = 1.5;
  const _fcol = new THREE.Color();
  function updateWormholeFills(rawDt){
    if (!wh.done && mission === 'flying'){
      // sparkle: quiet, a little warmth on the edges
      fillSpark += rawDt * 16;
      while (fillSpark >= 1){
        fillSpark--;
        const ring = ringOf(wh.u + 30 + Math.random()*470);
        _fcol.copy(TEAL).lerp(ICE, Math.random()*0.35);
        whFill(ring, Math.floor(Math.random()*WH_SECT), 0.08 + Math.random()*0.12, 0.9 + Math.random()*1.1, 0, _fcol, 0.15 + Math.random()*0.35, 0.55);
      }
      // runners: white-hot head, cooling teal tail
      fillRunT -= rawDt;
      if (fillRunT <= 0){
        fillRunT = 0.9 + Math.random()*1.3;
        let ring = ringOf(wh.u + 50 + Math.random()*90), sect = Math.floor(Math.random()*WH_SECT);
        const n = 10 + Math.floor(Math.random()*10), turn = Math.random() < 0.5 ? -1 : 1, step = 2 + Math.floor(Math.random()*3);
        for (let k=0;k<n;k++){
          // each cell is the head when it lights, so it flashes hot and cools as the next one takes over
          whFill(ring + k, sect, 0.42 * (1 - k/(n+6)), 0.7, k * 0.042, TEAL, 0.95, 1.3); // 8 per 0.042 s ≈ 190/s: outruns you even at full boost
          if (k % step === step - 1) sect += turn; // spiral a step round now and then
        }
      }
    }
    for (let i=0;i<FILL_N;i++){
      const f = fills[i]; if (!f.on) continue;
      if (f.delay > 0) f.delay -= rawDt; else f.t += rawDt;
      let b = 0;
      if (f.t >= f.life){ f.on = false; f.key = -1; }
      else if (f.delay <= 0){ b = f.peak * envFill(f); heatCol(f, _hot); }
      // glass panel: edge vertices bright, the centre point dim
      const er = _hot.r*b, eg = _hot.g*b, eb = _hot.b*b, c = 0.1;
      for (let v=0, j=i*FILL_V*3; v<FILL_V; v++){
        const m = v % 3 === 0 ? c : 0.55; // vertex 0 of each fan triangle is the centre
        fillCol[j++] = er*m; fillCol[j++] = eg*m; fillCol[j++] = eb*m;
      }
      const ek = Math.min(1, b * f.edge * 2.2);
      for (let v=0, j=i*EDGE_V*3; v<EDGE_V; v++){ edgeCol[j++] = _hot.r*ek; edgeCol[j++] = _hot.g*ek; edgeCol[j++] = _hot.b*ek; }
    }
    fillGeo.attributes.color.needsUpdate = edgeGeo.attributes.color.needsUpdate = true;
    for (const bu of bursts){
      if (!bu.sp.visible) continue;
      bu.t += rawDt / 0.45;
      if (bu.t >= 1){ bu.sp.visible = false; continue; }
      const k = 1 - bu.t;
      bu.sp.material.opacity = k * k * (bu.big ? 1 : 0.8);
      bu.sp.scale.setScalar((bu.big ? 26 : 18) * (0.6 + 0.6*bu.t));
    }
  }
  function resetWormholeFills(){
    for (const f of fills){ f.on = false; f.key = -1; }
    fillCol.fill(0); edgeCol.fill(0); fillGeo.attributes.color.needsUpdate = edgeGeo.attributes.color.needsUpdate = true;
    for (const bu of bursts){ bu.sp.visible = false; bu.t = 1; }
    fillSpark = 0; fillRunT = 1.2;
  }

  // light pulses that race down the tube ahead of you, and the exit portal (a beacon: no fog, so it shows from far off)
  const ringGeo = (() => { const p = []; circlePts(p, 1, 0, 64); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g; })();
  const addMat = (color, opacity, fog) => new THREE.LineBasicMaterial({ color, transparent:true, opacity, blending:THREE.AdditiveBlending, depthWrite:false, fog });
  const whPulses = [0,1,2,3].map(() => { const l = new THREE.LineSegments(ringGeo, addMat(ICE, 0, true)); l.frustumCulled = false; whGroup.add(l); return l; });
  const whPortal = new THREE.Group(), whPortalSpin = new THREE.Group();
  [[1, 1], [0.78, 0.8], [0.56, 0.6]].forEach(([r, o]) => { const l = new THREE.LineSegments(ringGeo, addMat(ICE, o, false)); l.scale.setScalar(WH_R*r); whPortalSpin.add(l); });
  (() => {
    const p = [];
    for (let i=0;i<24;i++){ const a = i/24*Math.PI*2, r0 = WH_R*(i % 6 === 0 ? 1.05 : 1.1), r1 = WH_R*1.22; p.push(Math.cos(a)*r0, 0, Math.sin(a)*r0, Math.cos(a)*r1, 0, Math.sin(a)*r1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    whPortalSpin.add(new THREE.LineSegments(g, addMat(ICE, 0.7, false)));
  })();
  const whGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map:glowTexture('rgba(255,255,255,1)', 'rgba(209,250,255,0.45)'), transparent:true,
    blending:THREE.AdditiveBlending, depthWrite:false, fog:false, opacity:0.9 }));
  whGlow.scale.setScalar(70);
  whPortal.add(whPortalSpin); whPortal.add(whGlow); whGroup.add(whPortal);
  whFrame(WH_EXIT, whPortal.position, _wT, _wR, _wU);
  whPortal.quaternion.setFromRotationMatrix(_wM.makeBasis(_wR, _wT, _wU)); // portal rings lie across the tube

  // gates as scenery (Orlando 2026-12-16: "purely aesthetics"): the time-trial gates, scaled to sit inside the tube,
  // facing down it. Each draws on as it comes into view, keeps turning, and flashes ice and swells out as you pass
  // through it. They score nothing and nothing checks whether you went through. Kept clear of squadrons and plugs.
  const WH_GATE_U = [480, 1250, 2000, 2780, 3520, 4300].map(u => Math.round(u*WH_K)).concat(WH_EXIT - 60), WH_GATE_S = 0.8, WH_GATE_SHOW = 620;
  const whGates = WH_GATE_U.map((u, i) => {
    const g = makeGateVisual(whGroup);
    whFrame(u, g.grp.position, _wT, _wR, _wU);
    g.grp.quaternion.setFromRotationMatrix(_wM.makeBasis(_wR.clone().negate(), _wU, _wT)); // +z down the tube, as in the trial: scope wedges behind, ticks in front
    g.grp.scale.setScalar(WH_GATE_S);
    return Object.assign(g, { u, pos:g.grp.position, finish:i === WH_GATE_U.length - 1 });
  });
  function resetWormholeGates(){ for (const g of whGates){ g.state = 'ahead'; g.revealT = -1; g.fade = 0; g.grp.visible = false; g.grp.scale.setScalar(WH_GATE_S); } }
  function updateWormholeGates(rawDt, t){
    for (const g of whGates){
      const d = g.u - wh.u;
      if (g.state === 'ahead' && d < 0){ g.state = 'passed'; g.fade = 0.6; }
      if (g.state === 'passed'){
        // ice flash, swelling out behind you
        if (g.fade <= 0){ g.grp.visible = false; continue; }
        g.fade -= rawDt;
        const k = Math.max(0, g.fade / 0.6);
        drawGate(g, 99); animGate(g, rawDt, 99, 1);
        g.lineMat.color.copy(ICE); g.glowMat.color.copy(ICE); g.dimMat.color.copy(ICE);
        g.lineMat.opacity = k; g.glowMat.opacity = 0.6*k; g.dimMat.opacity = k;
        setCore(g, ICE, k, 1 - k);
        g.grp.scale.setScalar(WH_GATE_S * (1 + (1-k)*0.4));
        continue;
      }
      if (d > WH_GATE_SHOW){ g.grp.visible = false; continue; }
      if (g.revealT < 0){ g.revealT = reduceMotion ? GATE_REVEAL + 1 : 0; resetGateAnim(g); }
      g.grp.visible = true;
      g.revealT += rawDt;
      const rt = g.revealT, k = 1 - Math.pow(1 - clamp(rt / GATE_REVEAL, 0, 1), 3);
      const gd = ship.pos.distanceTo(g.pos), far = clamp(1.25 - gd / 520, 0.12, 1);
      drawGate(g, rt);
      animGate(g, rawDt, rt, gateLock(gd / WH_GATE_S));
      gateWidth(g, gd / WH_GATE_S); // widths are in the gate's own (unscaled) units
      const c = g.finish ? ICE : TEAL, pulse = 0.75 + 0.25*Math.sin(t*6), flash = Math.max(0, 1 - Math.abs(rt - GATE_REVEAL) / 0.3);
      const fadeIn = clamp((WH_GATE_SHOW - d) / 120, 0, 1); // no pop when it comes into range
      g.lineMat.color.copy(c); g.glowMat.color.copy(c); g.dimMat.color.copy(c);
      g.lineMat.opacity = g.dimMat.opacity = (0.5 + 0.5*k) * fadeIn;
      g.glowMat.opacity = (0.35*pulse + 0.45*flash) * fadeIn;
      setCore(g, c, (0.8 + 0.2*pulse) * (0.55 + 0.45*far) * fadeIn, flash);
    }
  }

  const wh = { u:0, spd:WH_CRUISE, ox:0, oy:0, vx:0, vy:0, wall:0, scrapeNote:0, done:false, up:new THREE.Vector3(0,1,0) };
  function placeWormholeRocks(){
    const rng = mulberry32(6006); // same layout every run
    const add = (size, u, a, rr, du, da) => {
      rr = Math.min(rr, WH_R - SIZES[size].r - 0.6);
      const k = spawnRock(size, whPoint(u, Math.cos(a)*rr, Math.sin(a)*rr, _t1), ZERO); if (!k) return;
      k.wh = { u, a, rr, du, da }; k.rot.multiplyScalar(0.6);
    };
    // set pieces: debris rings (rocks round the wall, only the centre open) and plugs (a big rock in the middle, edges open)
    const SETS = [900, 1650, 2400, 3150, 3900].map(u => Math.round(u*WH_K));
    // 900 / 2,400 / 3,900 are saucer squadrons (see WH_SQUADS); the stretch around them is kept clear of rocks
    SETS.forEach((u, i) => {
      if (i % 2 === 1){ add(3, u, 0, 0, 0, 0); for (let j=0;j<4;j++) add(1, u + 12, j*Math.PI/2 + rng(), 13, 0, 0.6); }
    });
    // the field: denser further in. A third of the rocks sit near the middle, right on your line.
    let u = 260;
    while (u < WH_EXIT - 80){
      const f = u / WH_EXIT;
      u += (58 - 30*f + rng()*30) * 1.2; // a little sparser than before: you cover it faster
      if (SETS.some((s, i) => Math.abs(s - u) < (i % 2 ? 60 : 160))) continue;
      const roll = rng(), size = rng() < 0.18 + 0.1*f ? 3 : rng() < 0.55 ? 2 : 1;
      const a = rng()*Math.PI*2, rr = rng() < 0.35 ? rng()*5 : rng()*(WH_R - 3);
      if (roll < 0.22 && u > 700) add(size, u + 260, a, rr, -(14 + rng()*16), 0);                     // oncoming
      else if (roll < 0.45) add(size, u, a, Math.max(8, rr), 0, (rng() < 0.5 ? -1 : 1) * (0.4 + rng()*0.6)); // orbiting the tube
      else add(size, u, a, rr, 0, (rng()-0.5)*0.3);                                                      // drifting
    }
  }
  // a saucer in the tube: shows up down the tube ahead, then rides 55–95 in front of you (squad members a little
  // further back each), weaving round the tube and firing back
  function whSpawnSaucer(a0, back, wob, life, fireDelay){
    const s = saucers.find(x => !x.active); if (!s) return;
    s.small = wh.u > 3000*WH_K && Math.random() < 0.4;
    s.r = s.small ? 2.4 : 4.4; s.mesh.scale.setScalar(s.r);
    s.a0 = a0; s.back = back; s.wob = wob; s.phase = Math.random()*6;
    whPoint(wh.u + 300 + back, Math.cos(a0)*10, Math.sin(a0)*10, s.mesh.position);
    s.vel.set(0, 0, 0); s.life = life; s.fireT = 2.5 + (fireDelay || Math.random()); s.turnT = 0;
    s.active = true; s.mesh.visible = true; saucerAlert = 2.5;
    startWarble(s);
  }
  // squadrons (in place of the old rock rings): they arrive spread round the tube, take turns firing, stay ~20 s
  const WH_SQUADS = [[900, 2], [2400, 3], [3900, 3]].map(([u, n]) => [Math.round(u*WH_K), n]);
  function whSquads(){
    const q = WH_SQUADS[wh.squad]; if (!q || wh.u < q[0] - 320) return;
    wh.squad++; wh.squadNote = 3.5;
    for (const s of saucers) if (s.active && s.life > 3) s.life = 3; // a stray peels off so the squad has room
    const a0 = Math.random()*Math.PI*2;
    for (let j=0;j<q[1];j++) whSpawnSaucer(a0 + j*Math.PI*2/q[1], j*14, 0.45, 20, j*0.8);
    saucerTimer = Math.max(saucerTimer, 14); // no extra stray right after a squadron
  }
  function startWormhole(){
    Object.assign(wh, { u:0, spd:WH_CRUISE, ox:0, oy:0, vx:0, vy:0, wall:0, scrapeNote:0, done:false, squad:0, squadNote:0 }); whAdvKey = ''; whAdvT = 0;
    waveTime = WAVE_TIME; waveBreak = 0;
    whFrame(0, ship.pos, fwd, right, wh.up);
    placeWormholeRocks(); resetWormholeGates(); resetWormholeFills();
  }
  // rocks live in tube coordinates; their world velocity is worked out so the collision-course check still works
  function whMoveRock(k, dt){
    const w = k.wh; if (!w) return;
    if (dt > 0){ w.u += w.du*dt; w.a += w.da*dt; }
    _t2.copy(k.mesh.position);
    whPoint(w.u, Math.cos(w.a)*w.rr, Math.sin(w.a)*w.rr, k.mesh.position);
    if (dt > 0) k.vel.subVectors(k.mesh.position, _t2).divideScalar(dt);
  }

  // flight + camera in the tube (replaces turning / inertia / dodge in the loop). Returns the compass "turn feel".
  function whFly(dt, flying){
    if (mission === 'flying' && !wh.done){
      if (keys.thrust) wh.spd += WH_ACC*dt;
      else if (keys.brake) wh.spd -= WH_BRAKE*dt;
      else wh.spd += clamp(WH_CRUISE - wh.spd, -WH_EASE*dt, WH_EASE*dt); // ease back to cruise
      wh.spd = clamp(wh.spd, WH_MIN, WH_MAX);
    }
    thrustAmt += ((keys.thrust ? 1 : 0) - thrustAmt) * Math.min(1, 5*dt);
    brakeAmt  += ((keys.brake  ? 1 : 0) - brakeAmt)  * Math.min(1, 4*dt);
    // steering across the tube: same quick, heavily damped slides as the dodge everywhere else
    const sx = (keys.strafeR || keys.turnR ? 1 : 0) - (keys.strafeL || keys.turnL ? 1 : 0), sy = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    wh.vx += sx*STRAFE_ACC*dt + (flying ? mouseDX*0.09 : 0);
    wh.vy += sy*STRAFE_ACC*dt - (flying ? mouseDY*0.09 : 0);
    mouseDX = mouseDY = 0;
    wh.vx = clamp(wh.vx - wh.vx*STRAFE_DRAG*dt, -STRAFE_MAX, STRAFE_MAX);
    wh.vy = clamp(wh.vy - wh.vy*STRAFE_DRAG*dt, -STRAFE_MAX, STRAFE_MAX);
    wh.ox += wh.vx*dt; wh.oy += wh.vy*dt;
    // the wall: bounce off it; a hard hit scrapes the shields
    const rad = Math.hypot(wh.ox, wh.oy);
    if (rad > WH_EDGE){
      const nx = wh.ox/rad, ny = wh.oy/rad, vn = wh.vx*nx + wh.vy*ny;
      wh.ox = nx*WH_EDGE; wh.oy = ny*WH_EDGE;
      if (vn > 0){
        if (flying && vn > 9 && invuln <= 0 && !wh.done){
          whPoint(wh.u, nx*WH_R, ny*WH_R, _wLook);
          spawnFracture(_wLook, 1.2, 8, true); whBurst(_wLook, AMBER, false);
          wh.scrapeNote = 1.4;
          damageShip(22, _wLook);
          if (mission !== 'flying') return 0;
        }
        wh.vx -= 1.7*vn*nx; wh.vy -= 1.7*vn*ny;
      }
    }
    wh.wall = Math.min(rad, WH_EDGE) / WH_EDGE;
    if (wh.scrapeNote > 0) wh.scrapeNote -= dt;
    if (wh.squadNote > 0) wh.squadNote -= dt;
    if (flying && !wh.done) whSquads();

    wh.u += wh.spd*dt;
    whFrame(wh.u, _wP, fwd, right, wh.up);
    ship.pos.copy(_wP).addScaledVector(right, wh.ox).addScaledVector(wh.up, wh.oy);
    shipVel.copy(fwd).multiplyScalar(wh.spd).addScaledVector(right, wh.vx).addScaledVector(wh.up, wh.vy);
    ship.vel.copy(shipVel); ship.strafeV = wh.vx; ship.vy = wh.vy;
    if (flying && !wh.done && wh.u >= WH_EXIT) whExit();

    // camera: sits in the ship, looks a little way down the tube (like the original demo), banks into the slide
    let shakeX = 0, shakeY = 0;
    if (dt > 0){ const rumble = 0.2*thrustAmt + 0.06*wh.spd/WH_MAX; shakeX = (Math.random()-0.5)*rumble; shakeY = (Math.random()-0.5)*rumble; }
    if (flashTimer > 0){ flashTimer -= dt; shakeX += (Math.random()-0.5)*1.4; shakeY += (Math.random()-0.5)*1.4; }
    camera.position.copy(ship.pos).addScaledVector(right, shakeX).addScaledVector(wh.up, shakeY);
    whPoint(wh.u + (keys.rear ? -WH_LOOK : WH_LOOK), wh.ox*0.85, wh.oy*0.85, _wLook);
    _wLook.addScaledVector(right, Math.sin(camT*0.3)*6*idleAmt).addScaledVector(wh.up, Math.sin(camT*0.21)*3*idleAmt); // look-around behind overlays
    camera.up.copy(wh.up); camera.lookAt(_wLook);
    camera.rotateZ(-wh.vx*0.006 + Math.sin(camT*0.18)*0.012);
    const fov = 60 + thrustAmt*12 - brakeAmt*4;
    if (Math.abs(camera.fov - fov) > 0.01){ camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    return 0;
  }
  function whVisuals(t){
    whPulses.forEach((pl, i) => {
      const d = (t*150 + i*100) % 400, u = wh.u + 20 + d; // race ahead of you toward the exit
      pl.visible = u < WH_EXIT;
      whFrame(u, pl.position, _wT, _wR, _wU);
      pl.quaternion.setFromRotationMatrix(_wM.makeBasis(_wR, _wT, _wU)); pl.scale.setScalar(WH_R*0.985);
      pl.material.opacity = 0.65 * Math.sin(Math.PI * d/400);
    });
    whPortalSpin.rotation.y = t*0.4;
    const near = clamp(1 - (WH_EXIT - wh.u) / 1500, 0, 1);
    whGlow.scale.setScalar(50 + 50*near + 6*Math.sin(t*3));
  }
  function whExit(){
    wh.done = true; invuln = 99;
    score += Math.floor(waveTime * 100); // leftover time becomes points
    sfxGate(true);
    missionDoneT = 1.4;
  }
  function finishWormhole(){
    missionComplete({ stars:starsFor('asteroids'),
      line1:'EXIT REACHED WITH ' + fmtTime(waveTime) + ' TO SPARE &nbsp;•&nbsp; SCORE ' + score.toLocaleString() + ' &nbsp;•&nbsp; ' + hitsWord() });
  }
  const whLeft = () => Math.max(0, Math.round(WH_EXIT - wh.u)).toLocaleString() + 'M';
  // advice: what to do right now. Pace = the speed you need from here to make the exit (VELOCITY reads speed × 1.2).
  let whAdvT = 0, whAdvKey = '';
  function updateWormholeAdvice(dt){
    const need = (WH_EXIT - wh.u) / Math.max(0.5, waveTime);
    let key, text, tone = '';
    if (wh.done){ key = 'done'; text = 'WORMHOLE CLEARED · ' + fmtTime(waveTime) + ' TO SPARE'; tone = 'good'; }
    else if (threats.ahead < 35){ key = 'dodge'; text = 'DODGE WITH WASD · OR FIRE'; }
    else if (wh.scrapeNote > 0){ key = 'scrape'; text = 'STAY OFF THE WALLS · EVERY SCRAPE COSTS SHIELD'; tone = 'warn'; }
    else if (wh.wall > 0.82){ key = 'wall'; text = 'TOO CLOSE TO THE WALL · STEER TO THE CENTRE'; tone = 'amber'; }
    else if (shield <= 0){ key = 'last'; text = 'ONE MORE HIT ENDS THE MISSION'; tone = 'warn'; }
    else if (wh.squadNote > 0){ key = 'squad'; text = 'SQUADRON AHEAD · DODGE THEIR FIRE · ONE HIT DESTROYS EACH'; tone = 'warn'; }
    else if (saucerAlert > 0){ key = 'saucer'; text = 'HOSTILE AHEAD · DODGE ITS FIRE · ONE HIT DESTROYS IT'; }
    else if (need > WH_MAX){ key = 'late'; text = 'FULL BOOST · YOU\'RE FALLING BEHIND'; tone = 'warn'; }
    else if (need > wh.spd + 2){ key = 'pace'; text = 'BEHIND PACE · BOOST (E) · NEED VELOCITY ' + Math.ceil(need*1.2); tone = 'amber'; }
    else if (WH_EXIT - wh.u < 600){ key = 'exit'; text = 'EXIT AHEAD · HOLD YOUR LINE'; tone = 'good'; }
    else { key = 'ok'; text = 'ON PACE · EXIT IN ' + whLeft(); }
    whAdvT -= dt;
    if (key === whAdvKey && whAdvT > 0) return; // same kind of hint: refresh its numbers a few times a second
    whAdvKey = key; whAdvT = 0.3;
    if (text === advText) return;
    advText = text; adviceEl.textContent = text; adviceEl.className = 'abs trim on ' + tone;
  }
  // radar in the tube: a scope looking down it. The ring is the wall; rocks ahead show where they sit across the tube,
  // far ones small and faint, near ones big and bright, red if they're on your line. You're the cyan chevron.
  const WH_SCOPE = 240;
  function drawRadarTube(c){
    const S = RR*0.86 / WH_R, X = ox => RC + ox*S, Y = oy => RC - oy*S;
    c.lineWidth = 4; c.strokeStyle = wh.wall > 0.82 ? 'rgba(255,192,74,0.9)' : 'rgba(11,213,237,0.6)';
    c.shadowColor = c.strokeStyle; c.shadowBlur = 10;
    c.beginPath(); c.arc(RC, RC, WH_R*S, 0, Math.PI*2); c.stroke(); c.shadowBlur = 0;
    c.lineWidth = 2; c.strokeStyle = 'rgba(11,213,237,0.18)';
    for (const f of [1/3, 2/3]){ c.beginPath(); c.arc(RC, RC, WH_R*S*f, 0, Math.PI*2); c.stroke(); }
    const list = [];
    for (const k of rocks){
      if (!k.active || !k.wh) continue;
      const du = k.wh.u - wh.u; if (du < -4 || du > WH_SCOPE) continue;
      list.push([du, k]);
    }
    list.sort((a, b) => b[0] - a[0]); // far first, near on top
    for (const [du, k] of list){
      const ox = Math.cos(k.wh.a)*k.wh.rr, oy = Math.sin(k.wh.a)*k.wh.rr, near = 1 - Math.max(0, du)/WH_SCOPE;
      const onLine = du < 130 && Math.hypot(ox - wh.ox, oy - wh.oy) < k.r + 2.6;
      c.globalAlpha = 0.2 + 0.8*near*near;
      c.fillStyle = onLine ? '#fc4340' : '#d1faff'; c.shadowColor = onLine ? '#fc4340' : '#0bd5ed'; c.shadowBlur = onLine ? 14 : 6;
      c.beginPath(); c.arc(X(ox), Y(oy), Math.max(3, k.r*S*(0.35 + 0.65*near)), 0, Math.PI*2); c.fill();
    }
    c.globalAlpha = 1;
    for (const sc of saucers){
      if (!sc.active) continue;
      _rel.subVectors(sc.mesh.position, ship.pos); if (_rel.dot(fwd) < -10) continue;
      let lx = wh.ox + _rel.dot(right), ly = wh.oy + _rel.dot(wh.up); const d = Math.hypot(lx, ly), lim = WH_R*0.95;
      if (d > lim){ lx *= lim/d; ly *= lim/d; }
      const x = X(lx), y = Y(ly), z = (sc.small ? 6 : 8) * RS;
      c.fillStyle = '#fc4340'; c.shadowColor = '#fc4340'; c.shadowBlur = 10;
      c.beginPath(); c.moveTo(x, y-z); c.lineTo(x+z, y); c.lineTo(x, y+z); c.lineTo(x-z, y); c.closePath(); c.fill();
    }
    const x = X(wh.ox), y = Y(wh.oy);
    c.fillStyle = '#0bd5ed'; c.shadowColor = '#0bd5ed'; c.shadowBlur = 10;
    c.beginPath(); c.moveTo(x, y-11*RS); c.lineTo(x+8*RS, y+8*RS); c.lineTo(x, y+4*RS); c.lineTo(x-8*RS, y+8*RS); c.closePath(); c.fill();
    c.shadowBlur = 0;
  }

  // ---------------------------------------------------------------
  // COLONY DEFENSE (mission 8, Part 2 of Colony Defense) — first-person Defender over Kepler Colony, straight after
  // Planetfall. Same planet, terrain and sky as Part 1, open-space flight (turn, thrust, drift) with free altitude.
  //   • landers drop out of the sky, each goes for a colonist, hovers, beams them up and lifts them away.
  //     Shoot the lander and the colonist falls: fly into them to catch them (+500), or they land safely if dropped
  //     low enough (+250); dropped from too high they're lost. A lander that gets its colonist to the top turns into
  //     a fast orange mutant that hunts you and fires.
  //   • two rounds, each on the fixed clock (01:14:03). A round is cleared when every lander and mutant is down.
  //     Lose every colonist = COLONY LOST. Stay within range of the colony (a soft edge pushes you back).
  // ---------------------------------------------------------------
  const DF_R = 320, DF_CEIL = 230, DF_TOP = 95, DF_SAFE_DROP = 40, DF_COLONISTS = 12;
  const DF_ROUNDS = [
    { landers:8,  every:7,   batch:2, speed:21, lift:5, fire:4.2, mutant:30 },
    { landers:12, every:5.5, batch:3, speed:25, lift:6, fire:3.2, mutant:36 },
  ];
  const dfC = new THREE.Vector3(pfColX, pfColY, -PF_COL_S); // colony centre
  const dfGroup = new THREE.Group(); dfGroup.visible = false; scene.add(dfGroup);
  const dfGround = (x, z) => pfH(x, -z);
  // colonists (2026-12-15, Orlando's reference): little wireframe aliens — big domed head tapering to a narrow chin,
  // glowing almond eyes, thin ribbed body, long arms — in the same line-art as the terrain (ice edges over a dark fill).
  // Built from a few low-poly parts; the line material turns red while one is being taken.
  const dfDark = new THREE.MeshBasicMaterial({ color:0x01070b, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1 });
  const dfAlienParts = (() => {
    const parts = [];
    const add = (geo, x, y, z, rz, eye) => { geo.rotateZ(rz || 0); geo.translate(x, y, z); parts.push({ geo, wire:eye ? null : new THREE.WireframeGeometry(geo), eye }); };
    // head: a tall dome that narrows to a small chin
    const head = new THREE.SphereGeometry(0.44, 10, 8), hp = head.attributes.position;
    for (let i=0;i<hp.count;i++){
      const y = hp.getY(i), k = y < 0 ? 1 + (y/0.44)*0.6 : 1;
      hp.setX(i, hp.getX(i)*k); hp.setZ(i, hp.getZ(i)*k*0.92); hp.setY(i, y*(y > 0 ? 1.15 : 1.25));
    }
    add(head, 0, 2.36, 0);
    // eyes: big, slanted, glowing
    for (const sd of [-1, 1]){ const e = new THREE.SphereGeometry(0.1, 8, 5); e.scale(1.7, 0.75, 0.6); add(e, sd*0.15, 2.26, 0.3, sd*0.4, true); }
    add(new THREE.CylinderGeometry(0.06, 0.075, 0.22, 5), 0, 1.93, 0);                 // neck
    add(new THREE.CylinderGeometry(0.26, 0.12, 0.78, 7, 3), 0, 1.45, 0);              // ribcage, tapering to a thin waist
    const pel = new THREE.SphereGeometry(0.19, 7, 4); pel.scale(1.15, 0.7, 0.8); add(pel, 0, 1.03, 0); // pelvis
    for (const sd of [-1, 1]){
      add(new THREE.CylinderGeometry(0.06, 0.05, 0.62, 5, 2), sd*0.33, 1.5, 0, sd*0.12);   // upper arm
      add(new THREE.CylinderGeometry(0.05, 0.035, 0.66, 5, 2), sd*0.4, 0.88, 0, sd*0.05);  // forearm
      const hand = new THREE.SphereGeometry(0.075, 5, 3); hand.scale(0.8, 1.7, 0.6); add(hand, sd*0.42, 0.47, 0);
      add(new THREE.CylinderGeometry(0.085, 0.065, 0.52, 5, 2), sd*0.13, 0.74, 0);         // thigh
      add(new THREE.CylinderGeometry(0.06, 0.05, 0.5, 5, 2), sd*0.14, 0.27, 0);            // shin
      const foot = new THREE.SphereGeometry(0.08, 5, 3); foot.scale(0.9, 0.45, 1.6); add(foot, sd*0.14, 0.03, 0.06);
    }
    return parts;
  })();
  function makeAlien(){
    const g = new THREE.Group();
    const line = new THREE.LineBasicMaterial({ color:ICE, transparent:true, opacity:0.95 });
    const eyeMat = new THREE.MeshBasicMaterial({ color:0x5ff0ff });
    for (const p of dfAlienParts){
      if (p.eye){ g.add(new THREE.Mesh(p.geo, eyeMat)); continue; }
      g.add(new THREE.Mesh(p.geo, dfDark)); g.add(new THREE.LineSegments(p.wire, line));
    }
    // a soft glow at the eyes so they read from far off
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map:_dotTex, color:0xd1faff, transparent:true, opacity:0.55, blending:THREE.AdditiveBlending, depthWrite:false }));
    glow.position.set(0, 2.3, 0.2); glow.scale.setScalar(1.6); g.add(glow);
    return { g, line, eyeMat, glow };
  }
  const dfColonists = [];
  for (let i=0;i<DF_COLONISTS;i++){
    const { g, line, eyeMat, glow } = makeAlien();
    g.scale.setScalar(1.7); dfGroup.add(g);
    const a = i/DF_COLONISTS*Math.PI*2 + 0.2, r = 54 + (i % 3)*8;
    const home = new THREE.Vector3(dfC.x + Math.cos(a)*r, 0, dfC.z + Math.sin(a)*r); home.y = dfGround(home.x, home.z);
    dfColonists.push({ g, head:glow, line, eyeMat, home, state:'home', vy:0, dropH:0 });
  }
  // landers: the red saucers from Part 1's ending, each with a tractor beam
  const dfLanders = [];
  for (let i=0;i<8;i++){
    const mesh = makeSaucer();
    const bg = new THREE.CylinderGeometry(2.2, 9, 1, 10, 1, true); bg.translate(0, -0.5, 0);
    const beam = new THREE.LineSegments(new THREE.EdgesGeometry(bg, 1), new THREE.LineBasicMaterial({ color:SAUCER_RED, transparent:true, opacity:0,
      blending:THREE.AdditiveBlending, depthWrite:false }));
    beam.visible = false; dfGroup.add(beam);
    dfLanders.push({ mesh, beam, active:false, isLander:true, small:false, mutant:false, r:4.4, vel:new THREE.Vector3(),
      state:'', target:null, carry:null, t:0, fireT:0, roamTo:new THREE.Vector3(), roamT:0 });
  }
  const df = { toSpawn:0, spawnT:0, age:0, note:0, noteCls:'', noteText:'', inbound:0, edge:false, lifting:null, falling:null,
    mutantNear:Infinity, mutantPos:null, alarmT:0 };
  const dfAlive = () => dfColonists.reduce((n, c) => n + (c.state === 'home' || c.state === 'lifted' || c.state === 'falling' ? 1 : 0), 0);
  const dfLeft = () => df.toSpawn + dfLanders.reduce((n, l) => n + (l.active ? 1 : 0), 0);
  function dfNote(cls, text){ df.note = 2.2; df.noteCls = cls; df.noteText = text; }
  function dfTint(L, hex){ L.mesh.children[1].material.color.setHex(hex); }
  function dfClear(){
    for (const L of dfLanders){ L.active = false; L.mesh.visible = false; L.beam.visible = false; L.target = L.carry = null; }
  }
  function dfRound(){
    const R = DF_ROUNDS[Math.min(wave, DF_ROUNDS.length) - 1];
    df.toSpawn = R.landers; df.spawnT = 3; df.age = 0; waveTime = WAVE_TIME; waveBreak = 0;
  }
  function dfStart(){
    dfClear();
    for (const c of dfColonists){ c.state = 'home'; c.g.visible = true; c.g.position.copy(c.home); c.vy = 0; }
    Object.assign(df, { note:0, inbound:0, edge:false, lifting:null, falling:null, mutantNear:Infinity, mutantPos:null, alarmT:0 });
    dfAdvKey = ''; dfAdvT = 0;
    wave = 1; wavesCleared = 0; dfRound();
    ship.pos.set(dfC.x, dfC.y + 48, dfC.z + 150); ship.yaw = 0; // over the basin, facing the colony
  }
  function dfSpawn(){
    const L = dfLanders.find(l => !l.active); if (!L) return false;
    const a = Math.random()*Math.PI*2, R = 200 + Math.random()*50, p = L.mesh.position;
    p.set(dfC.x + Math.cos(a)*R, 0, dfC.z + Math.sin(a)*R); p.y = dfGround(p.x, p.z) + 120 + Math.random()*40;
    Object.assign(L, { active:true, mutant:false, small:false, carry:null, t:0, r:4.4, state:'approach', roamT:0 });
    L.vel.set(0, 0, 0); L.mesh.visible = true; L.mesh.scale.setScalar(4.4); dfTint(L, SAUCER_RED);
    L.fireT = 2 + Math.random()*2;
    const free = dfColonists.filter(c => c.state === 'home' && !dfLanders.some(o => o !== L && o.active && o.target === c));
    L.target = free.length ? free[Math.floor(Math.random()*free.length)] : null;
    if (!L.target) L.state = 'roam';
    df.inbound = 2.5;
    return true;
  }
  function dfMutate(L){
    Object.assign(L, { mutant:true, small:true, state:'mutant', r:3, fireT:1.5, target:null });
    L.mesh.scale.setScalar(3); dfTint(L, 0xff8a3a); L.beam.visible = false;
  }
  function dfKill(L, byPhaser){
    spawnFracture(L.mesh.position, 3, 18, 'red', L.vel);
    spawnImpact(L.mesh.position, L.r*3.5);
    sfxBoom(true);
    if (byPhaser) score += 150 * (thrustAmt > 0.5 ? 2 : 1);
    if (L.carry){ const c = L.carry; c.state = 'falling'; c.vy = 0; c.dropH = c.g.position.y - dfGround(c.g.position.x, c.g.position.z); }
    L.active = false; L.mesh.visible = false; L.beam.visible = false; L.target = L.carry = null;
  }
  function sfxAbduct(){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime;
    [740, 520].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t0 = t + i*0.16;
      o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15); o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + 0.17); });
  }
  // landers, colonists, rounds, the colony's edge, lock + edge arrows. Returns the lock candidate (mutants and landers
  // in the reticle win over anything else).
  function dfUpdate(dt, flying, best, bestDist){
    const R = DF_ROUNDS[Math.min(wave, DF_ROUNDS.length) - 1];
    if (df.note > 0) df.note -= dt;
    if (df.inbound > 0) df.inbound -= dt;
    df.age += dt;
    for (const c of dfColonists) if (c.g.visible) c.g.rotation.y = Math.atan2(camera.position.x - c.g.position.x, camera.position.z - c.g.position.z);

    // rounds: fixed clock; spawn in batches; cleared when every lander and mutant is down
    if (flying){
      if (waveBreak > 0){ waveBreak -= dt; if (waveBreak <= 0){ wave++; dfRound(); } }
      else if (missionDoneT <= 0){
        waveTime = Math.max(0, waveTime - dt);
        df.spawnT -= dt;
        if (df.spawnT <= 0 && df.toSpawn > 0){ for (let i=0;i<R.batch && df.toSpawn > 0;i++) if (dfSpawn()) df.toSpawn--; df.spawnT = R.every; }
        if (df.toSpawn === 0 && !dfLanders.some(l => l.active)){
          const bonus = Math.floor(waveTime*100) + dfAlive()*100;
          score += bonus; wavesCleared++; banner = 3; lastBonus = bonus;
          shield = Math.min(SHIELD_MAX, shield + 60); repairDamage(false);
          if (wavesCleared >= (MISSIONS[curM].rounds || 1)){ waveBreak = Infinity; missionDoneT = 1.6; } else waveBreak = 3;
        } else if (waveTime <= 0){ endMission('OUT OF TIME'); return { best, bestDist }; }
      }
      // the colony's edge: past DF_R you're pushed back
      _t1.subVectors(ship.pos, dfC); _t1.y = 0;
      const off = _t1.length(); df.edge = off > DF_R;
      if (df.edge){ _t1.normalize(); ship.vel.addScaledVector(_t1, -Math.min(60, (off - DF_R)*1.2)*dt); if (off > DF_R + 70){ ship.pos.x = dfC.x + _t1.x*(DF_R + 70); ship.pos.z = dfC.z + _t1.z*(DF_R + 70); } }
    }

    df.lifting = null; df.mutantNear = Infinity; df.mutantPos = null;
    for (const L of dfLanders){
      if (!L.active) continue;
      const p = L.mesh.position, gy = dfGround(p.x, p.z);
      L.t += dt;
      if (L.state === 'approach'){
        const c = L.target;
        if (!c || c.state !== 'home'){ L.target = null; L.state = 'roam'; }
        else {
          _a.set(c.g.position.x, c.g.position.y + 22, c.g.position.z).sub(p);
          const d = _a.length();
          if (d < 2.5){ L.state = 'beam'; L.t = 0; L.vel.set(0, 0, 0); }
          else L.vel.lerp(_a.setLength(Math.min(R.speed, d*1.6)), Math.min(1, 2*dt));
        }
      } else if (L.state === 'beam'){
        L.vel.multiplyScalar(Math.max(0, 1 - 4*dt));
        if (!L.target || L.target.state !== 'home'){ L.state = 'roam'; L.target = null; }
        else if (L.t > 2.2){ L.carry = L.target; L.carry.state = 'lifted'; L.state = 'lift'; L.t = 0; }
      } else if (L.state === 'lift'){
        L.vel.set(Math.sin(L.t*1.3)*1.5, R.lift, Math.cos(L.t*1.1)*1.5);
        L.carry.g.position.set(p.x, p.y - 7, p.z);
        if (p.y - gy >= DF_TOP){ // got away: the colonist is lost and the lander turns into a mutant
          L.carry.state = 'lost'; L.carry.g.visible = false; L.carry = null;
          dfMutate(L); dfNote('lost', 'COLONIST TAKEN · A MUTANT IS COMING FOR YOU'); sfxMiss();
        } else if (!df.lifting || p.y > df.lifting.mesh.position.y) df.lifting = L;
      } else if (L.state === 'mutant'){
        _a.subVectors(ship.pos, p); _a.y += 3;
        _a.setLength(R.mutant).add(_d.set(Math.sin(L.t*3)*8, Math.sin(L.t*2.3)*4, Math.cos(L.t*3)*8));
        L.vel.lerp(_a, Math.min(1, 1.6*dt));
      } else { // roam: drift between points over the colony, firing at you
        if ((L.roamT -= dt) <= 0 || L.roamTo.distanceTo(p) < 6){
          const a = Math.random()*Math.PI*2, r = Math.random()*200;
          L.roamTo.set(dfC.x + Math.cos(a)*r, 0, dfC.z + Math.sin(a)*r); L.roamTo.y = dfGround(L.roamTo.x, L.roamTo.z) + 30 + Math.random()*40;
          L.roamT = 5 + Math.random()*3;
        }
        _a.subVectors(L.roamTo, p).setLength(R.speed*0.8); L.vel.lerp(_a, Math.min(1, 1.5*dt));
      }
      p.addScaledVector(L.vel, dt);
      const minY = dfGround(p.x, p.z) + (L.state === 'beam' || L.state === 'lift' ? 14 : 8);
      if (p.y < minY){ p.y = minY; if (L.vel.y < 0) L.vel.y = 0; }
      L.mesh.rotation.y += dt*(L.mutant ? 4.5 : 1.6);
      L.mesh.rotation.z = Math.sin(camT*2 + L.r*3)*0.08;

      // tractor beam while it's beaming or lifting
      const on = L.state === 'beam' || L.state === 'lift';
      L.beam.visible = on;
      if (on){
        const low = L.carry ? L.carry.g.position.y : L.target.g.position.y, top = p.y - 1.5;
        L.beam.position.set(p.x, top, p.z); L.beam.scale.set(1, Math.max(1, top - low), 1);
        L.beam.material.opacity = 0.4 + 0.15*Math.sin(camT*9);
      }

      _rel.subVectors(p, ship.pos);
      const dist = _rel.length();
      if (L.mutant && dist < df.mutantNear){ df.mutantNear = dist; df.mutantPos = p; }
      if (flying){
        if ((L.fireT -= dt) <= 0){
          if (dist < 200 && L.state !== 'lift') saucerFire(L);
          L.fireT = L.mutant ? 1.4 + Math.random()*0.6 : R.fire + Math.random()*1.5;
        }
        if (invuln <= 0 && dist < L.r + 2.4){ damageShip(L.mutant ? 70 : 60, p); dfKill(L, false); continue; }
      }
      // lock + off-screen arrows
      _cam.copy(p).applyMatrix4(camera.matrixWorldInverse);
      let onScreen = false;
      if (_cam.z < -2){
        _proj.copy(p).project(camera);
        const sx = ndcX(_proj.x), sy = ndcY(_proj.y);
        onScreen = inView(sx, sy);
        if (!keys.rear && dist < LOCK_RANGE && Math.hypot(sx - RETICLE_CX, sy - RETICLE_CY) < RETICLE_R && (!best || !best.isLander || dist < bestDist)){ best = L; bestDist = dist; }
      }
      if (!onScreen && dist < 260) edgeList.push({ x:_cam.x, y:_cam.y, d:Math.min(dist, 20), threat:true });
    }
    if (df.lifting && flying){ if ((df.alarmT -= dt) <= 0){ sfxAbduct(); df.alarmT = 1.1; } } else df.alarmT = 0;

    // falling colonists: catch them, or they land (safely only from a low drop)
    df.falling = null;
    for (const c of dfColonists){
      if (c.state !== 'falling') continue;
      c.vy = Math.max(-16, c.vy - 9*dt); c.g.position.y += c.vy*dt;
      if (flying && c.g.position.distanceTo(ship.pos) < 8){
        c.state = 'home'; c.g.position.copy(c.home); score += 500; dfNote('saved', 'COLONIST CAUGHT · +500'); sfxGate(false); continue;
      }
      const gyc = dfGround(c.g.position.x, c.g.position.z);
      if (c.g.position.y <= gyc){
        if (c.dropH <= DF_SAFE_DROP){ c.state = 'home'; c.g.position.y = gyc; c.home.copy(c.g.position); score += 250; dfNote('saved', 'COLONIST LANDED SAFELY · +250'); }
        else { c.state = 'dead'; c.g.visible = false; dfNote('lost', 'COLONIST LOST · DROPPED FROM TOO HIGH'); sfxMiss(); }
        continue;
      }
      if (!df.falling || c.g.position.y < df.falling.g.position.y) df.falling = c;
    }
    // colonists being beamed glow red
    for (const c of dfColonists){
      const hot = c.state === 'lifted' || dfLanders.some(l => l.active && l.state === 'beam' && l.target === c);
      const hex = hot ? 0xfc4340 : c.state === 'falling' ? 0xffffff : 0xd1faff;
      c.head.material.color.setHex(hex); c.line.color.setHex(hex); c.eyeMat.color.setHex(hot ? 0xfc4340 : 0x5ff0ff);
    }
    if (flying && mission === 'flying' && dfAlive() === 0) endMission('COLONY LOST');
    return { best, bestDist };
  }
  function dfStars(){
    const lost = DF_COLONISTS - dfAlive();
    if (hitsTaken <= 1 && lost === 0) return 3;
    if (hitsTaken <= 3 && lost <= 2) return 2;
    return 1;
  }
  function finishDefender(){
    missionComplete({ stars:dfStars(), title:'COLONY SAVED',
      line1:'SCORE ' + score.toLocaleString() + ' &nbsp;•&nbsp; ' + dfAlive() + ' OF ' + DF_COLONISTS + ' COLONISTS SAVED &nbsp;•&nbsp; ' + hitsWord() });
  }
  // advice: what to do right now, with a bearing to the thing that matters
  let dfAdvT = 0, dfAdvKey = '';
  function dfBear(p){
    _t1.subVectors(p, ship.pos); const a = Math.atan2(_t1.dot(right), _t1.dot(fwd));
    return Math.abs(a) < 0.3 ? 'DEAD AHEAD' : Math.abs(a) > 2.5 ? 'BEHIND YOU' : a > 0 ? 'TO YOUR RIGHT' : 'TO YOUR LEFT';
  }
  function updateDefenderAdvice(dt){
    let key, text, tone = '';
    if (banner > 0){ key = 'clear'; text = 'ROUND CLEARED · +60 SHIELD · ' + dfAlive() + ' COLONISTS SAFE'; tone = 'good'; }
    else if (df.note > 0){ key = 'note' + df.noteText; text = df.noteText; tone = df.noteCls === 'saved' ? 'good' : 'warn'; }
    else if (df.falling){ key = 'fall'; text = 'CATCH THE FALLING COLONIST · FLY INTO THEM · ' + dfBear(df.falling.g.position); tone = 'amber'; }
    else if (df.lifting){ key = 'lift'; text = 'SHOOT THE LANDER TAKING A COLONIST · ' + dfBear(df.lifting.mesh.position); tone = 'warn'; }
    else if (pf.agl < 7){ key = 'pull'; text = 'PULL UP · CLIMB WITH W'; tone = 'warn'; }
    else if (df.mutantNear < 120){ key = 'mut'; text = 'MUTANT ON YOU · TURN AND FIRE · ' + dfBear(df.mutantPos); tone = 'warn'; }
    else if (df.edge){ key = 'edge'; text = 'TURN BACK · THE COLONY IS ' + dfBear(dfC); tone = 'amber'; }
    else if (shield <= 0){ key = 'last'; text = 'ONE MORE HIT ENDS THE MISSION'; tone = 'warn'; }
    else if (df.age < 6){ key = 'start' + wave; text = wave === 1 ? 'LANDERS ARE COMING FOR THE COLONISTS · STOP THEM' : 'MORE LANDERS · FASTER THIS TIME'; }
    else { key = 'ok'; text = dfLeft() + (dfLeft() === 1 ? ' LANDER' : ' LANDERS') + ' LEFT · WATCH THE RADAR'; }
    dfAdvT -= dt;
    if (key === dfAdvKey && dfAdvT > 0) return;
    dfAdvKey = key; dfAdvT = 0.3;
    if (text === advText) return;
    advText = text; adviceEl.textContent = text; adviceEl.className = 'abs trim on ' + tone;
  }
  // radar: Defender's scanner. Heading up, range 330: the colony's edge (amber when you're past it), the colony,
  // colonists (red while being taken, white while falling), landers as red diamonds, mutants orange (pinned to the rim).
  function drawRadarDefender(c){
    const RG = 330, toX = lx => RC + lx/RG*RR, toY = lf => RC - lf/RG*RR;
    const loc = (x, z) => { _rel.set(x - ship.pos.x, 0, z - ship.pos.z); return [_rel.dot(right), _rel.dot(fwd)]; };
    c.lineWidth = 3; c.strokeStyle = df.edge ? 'rgba(255,192,74,0.8)' : 'rgba(11,213,237,0.35)';
    c.beginPath();
    for (let i=0;i<=72;i++){ const a = i/72*Math.PI*2, [lx, lf] = loc(dfC.x + Math.cos(a)*DF_R, dfC.z + Math.sin(a)*DF_R); i ? c.lineTo(toX(lx), toY(lf)) : c.moveTo(toX(lx), toY(lf)); }
    c.stroke();
    let [lx, lf] = loc(dfC.x, dfC.z);
    c.strokeStyle = '#d1faff'; c.lineWidth = 4; c.strokeRect(toX(lx) - 10, toY(lf) - 10, 20, 20);
    const blink = Math.sin(camT*10) > 0;
    for (const col of dfColonists){
      if (!col.g.visible) continue;
      [lx, lf] = loc(col.g.position.x, col.g.position.z);
      const hot = col.head.material.color.getHex() === 0xfc4340, fall = col.state === 'falling';
      c.fillStyle = hot ? '#fc4340' : fall ? '#ffffff' : 'rgba(209,250,255,0.85)';
      c.shadowColor = c.fillStyle; c.shadowBlur = hot || fall ? 12 : 0;
      if (fall && !blink) continue;
      c.beginPath(); c.arc(toX(lx), toY(lf), fall ? 9 : 5, 0, Math.PI*2); c.fill();
    }
    for (const L of dfLanders){
      if (!L.active) continue;
      [lx, lf] = loc(L.mesh.position.x, L.mesh.position.z);
      const d = Math.hypot(lx, lf), lim = RG*0.92; if (d > lim){ lx *= lim/d; lf *= lim/d; }
      const x = toX(lx), y = toY(lf), z = (L.mutant ? 7 : 9)*RS, col = L.mutant ? '#ff8a3a' : '#fc4340';
      c.fillStyle = col; c.shadowColor = col; c.shadowBlur = 10;
      c.beginPath(); c.moveTo(x, y - z); c.lineTo(x + z, y); c.lineTo(x, y + z); c.lineTo(x - z, y); c.closePath(); c.fill();
    }
    c.shadowBlur = 0;
  }

  // ---------------------------------------------------------------
  // LOOP
  // ---------------------------------------------------------------
  const clock = new THREE.Clock();
  const _proj = new THREE.Vector3(), _rel = new THREE.Vector3(), _rv = new THREE.Vector3(), _cam = new THREE.Vector3();
  const RETICLE_CX = 960, RETICLE_CY = 539.5, RETICLE_R = 175, LOCK_RANGE = 230;
  let hudTick = 0, jitterV = 0, jitterG = 0, banner = 0, lastBonus = 0;
  // --- advice line: one short hint telling you what to do about what's happening right now.
  // Most urgent wins; a hint stays up at least 2 s so it can be read, unless something more urgent replaces it.
  // When nothing is going on, a few one-time tips are shown (once per session each).
  const adviceEl = document.getElementById('advice');
  let advText = '', advPri = 99, advHold = 0, calmFor = 0, roundAge = 0;
  const TIPS = [
    'HOLD SPACE · PHASERS SPIN UP TO RAPID FIRE',
    'KILLS WHILE THRUSTING SCORE DOUBLE',
    'SHIELDS ONLY RECHARGE WHEN YOU CLEAR A ROUND',
    'SMALL ROCKS ARE THE FASTEST · TAKE THEM OUT FIRST',
    'HOLD C TO LOOK BEHIND YOU',
    'LEFTOVER TIME BECOMES BONUS POINTS',
  ];
  let tipIdx = 0;
  function pickAdvice(hl){
    const sh = shield / SHIELD_MAX;
    if (banner > 0) return [0, '+60 SHIELD · TIME BONUS +' + lastBonus.toLocaleString(), 'good'];
    if (threats.ahead < 35) return [1, 'DODGE WITH WASD · OR FIRE', ''];
    if (hostileBehind < 140) return [2, 'TURN AROUND · ONE HIT DESTROYS IT', ''];
    if (threats.behind < 60) return [3, 'HOLD C TO LOOK BACK · CHECK YOUR RADAR', ''];
    if (shield <= 0) return [4, 'ONE MORE HIT ENDS THE MISSION', 'warn'];
    if (sh <= 1/3) return [5, 'AVOID CONTACT · CLEAR THE ROUND FOR +60 SHIELD', 'warn'];
    if (energy < 15) return [6, 'PHASERS RECHARGING · EASE OFF THE TRIGGER', ''];
    if (waveBreak <= 0 && waveTime < 15) return [7, 'TIME RUNNING OUT · ' + hl + (hl === 1 ? ' HIT' : ' HITS') + ' LEFT', 'warn'];
    if (saucerAlert > 0) return [8, 'HOSTILE SAUCER · DODGE ITS FIRE', ''];
    if (waveBreak <= 0 && roundAge < 5) return [9, wave >= 3 ? 'INCOMING FROM MULTIPLE SIDES · WATCH THE RADAR' : wave === 1 ? 'ROCKS ARE CLOSING IN · WATCH THE RADAR' : 'MORE ROCKS · FASTER THIS TIME', ''];
    if (waveBreak <= 0 && hl > 0 && hl <= 3) return [10, 'FINAL ROCKS · CHECK YOUR RADAR', ''];
    if (calmFor > 4 && tipIdx < TIPS.length) return [11, TIPS[tipIdx], ''];
    return [99, '', ''];
  }
  function updateAdvice(dt, hl){
    roundAge = (waveBreak > 0 || waveTime >= WAVE_TIME - 0.001) ? 0 : roundAge + dt;
    if (advHold > 0) advHold -= dt;
    const [pri, text, tone] = pickAdvice(hl);
    calmFor = pri >= 10 ? calmFor + dt : 0;
    if (text === advText) { if (text) advHold = Math.max(advHold, 0.3); return; }
    if (advHold > 0 && pri >= advPri) return; // keep the current one readable
    if (advPri === 11 && text !== advText) { tipIdx++; calmFor = 0; } // a tip was shown — move on to the next one later
    advText = text; advPri = pri; advHold = text ? (pri === 11 ? 4 : 2) : 0;
    if (text){ adviceEl.textContent = text; adviceEl.className = 'abs trim on ' + tone; }
    else adviceEl.className = 'abs trim';
  }
  const threats = { ahead:Infinity, behind:Infinity };
  const edgeList = [];
  const lockLabel = document.querySelector('#lock em');

  applyRockStyle();

  // ---------------------------------------------------------------
  // CAMPAIGN — one pilot career across both games: time-trial missions first, then asteroids.
  // Each mission is a small settings bundle; the map unlocks them in order, progress is saved in the browser.
  // ---------------------------------------------------------------
  const MISSIONS = [
    { name:'FLIGHT CHECK', game:'trial', level:0, type:'TIME TRIAL · COURSE 1',
      obj:'FLY THROUGH ALL ' + GATE_N + ' GATES BEFORE THE CLOCK RUNS OUT',
      tip:'FOLLOW THE ARROWS &nbsp;•&nbsp; BOOST (E) RUNS ON A METER, CLEAN GATES REFILL IT &nbsp;•&nbsp; MISS ONE AND THE NEXT IS A MUST-PASS' },
    { name:'HOSTILE RUN', game:'trial', level:1, type:'TIME TRIAL · COURSE 2',
      obj:'FINISH A NEW COURSE WITH HOSTILE SHIPS ON YOUR TAIL',
      tip:'SHOOT A SAUCER DOWN FOR +2 S &nbsp;•&nbsp; DODGE THEIR FIRE &nbsp;•&nbsp; PHASERS: SPACE' },
    { name:'THE BELT', game:'asteroids', start:1, rounds:1, type:'ASTEROIDS · 1 ROUND',
      obj:'CLEAR EVERY ROCK BEFORE THE CLOCK RUNS OUT',
      tip:'YOU CAN TURN 360° NOW &nbsp;•&nbsp; ROCKS SPLIT WHEN HIT &nbsp;•&nbsp; WATCH THE RADAR' },
    { name:'PINCER', game:'asteroids', start:3, rounds:1, type:'ASTEROIDS · 1 ROUND',
      obj:'CLEAR A PINCER ATTACK COMING FROM THREE SIDES',
      tip:'TURN TO MEET EACH FRONT &nbsp;•&nbsp; DON\'T LET THEM BOX YOU IN' },
    { name:'HOSTILE CONTACT', game:'asteroids', start:4, rounds:2, type:'ASTEROIDS · 2 ROUNDS',
      obj:'CLEAR TWO ROUNDS WITH HOSTILE SAUCERS IN THE FIELD',
      tip:'SHIELDS ONLY RECHARGE BETWEEN ROUNDS &nbsp;•&nbsp; ONE HIT DESTROYS A SAUCER' },
    { name:'WORMHOLE', game:'wormhole', type:'WORMHOLE RUN',
      obj:'REACH THE FAR END OF THE WORMHOLE BEFORE THE CLOCK RUNS OUT',
      tip:'STEER WITH WASD &nbsp;•&nbsp; STAY OFF THE WALLS &nbsp;•&nbsp; CRUISE WON\'T GET YOU THERE: BOOST (E) &nbsp;•&nbsp; HITS SLOW YOU DOWN' },
    { name:'PLANETFALL', part:'PART 1 OF 2', game:'trial', level:2, type:'COLONY DEFENSE · PART 1',
      obj:'DESCEND TO THE SURFACE AND FOLLOW THE VALLEY TO THE COLONY',
      tip:'W CLIMBS, S DIVES &nbsp;•&nbsp; GO ROUND OR OVER THE ROCK &nbsp;•&nbsp; ANY CONTACT SCRAPES YOUR SHIELDS &nbsp;•&nbsp; RADAR SHOWS THE NEXT GATE' },
    { name:'COLONY DEFENSE', part:'PART 2 OF 2', game:'defender', rounds:2, type:'COLONY DEFENSE · PART 2',
      obj:'STOP THE LANDERS TAKING THE COLONISTS · TWO ROUNDS',
      tip:'SHOOT A LANDER AND ITS COLONIST FALLS: FLY INTO THEM TO CATCH THEM &nbsp;•&nbsp; A LANDER THAT GETS AWAY BECOMES A MUTANT &nbsp;•&nbsp; WATCH THE RADAR' },
  ];
  const PLAYABLE = MISSIONS.filter(m => !m.soon).length;
  const RANKS = [[0,'CADET'],[3,'ENSIGN'],[6,'LIEUTENANT JG'],[9,'LIEUTENANT'],[12,'LT COMMANDER'],[15,'COMMANDER']];
  const pad2 = n => String(n).padStart(2, '0');
  function loadProg(){
    try { const p = JSON.parse(localStorage.getItem('stta.campaign')); if (p && Array.isArray(p.stars)) return p; } catch(e){}
    return { unlocked:1, stars:[] };
  }
  let prog = loadProg();
  function saveProg(){ try { localStorage.setItem('stta.campaign', JSON.stringify(prog)); } catch(e){} }
  const totalStars = () => prog.stars.reduce((a, b) => a + (b || 0), 0);
  function rankFor(st){ let r = RANKS[0][1]; for (const [n, name] of RANKS) if (st >= n) r = name; return r; }
  const missionLabel = i => 'MISSION ' + pad2(i + 1) + ' · ' + MISSIONS[i].name;
  function missionTag(){ const M = MISSIONS[curM]; return 'MISSION ' + (curM + 1) + (M.rounds > 1 ? ' · ROUND ' + Math.min(wavesCleared + 1, M.rounds) + '/' + M.rounds : ''); }
  const hitsWord = () => hitsTaken === 0 ? 'NO HITS TAKEN' : hitsTaken + (hitsTaken === 1 ? ' HIT' : ' HITS') + ' TAKEN';
  // stars: finish = 1; few hits (and few missed gates) = 2; a clean run = 3
  function starsFor(kind, missed){
    if (kind === 'trial'){ if (missed === 0 && hitsTaken <= 1) return 3; if (missed <= 2 && hitsTaken <= 3) return 2; return 1; }
    if (hitsTaken <= 1) return 3; if (hitsTaken <= 3) return 2; return 1;
  }
  // rating markers (from Orlando's reference). Debrief: a ring split into 4 arcs, ice → cyan, earned = lit + solid core.
  // Mission cards: a thin solid ring, earned = solid core inside. Each SVG gets its own gradient id: a shared id breaks
  // when the first copy sits in a hidden element (the browser then paints those rings with no stroke at all).
  let mkN = 0;
  function markerSVG(on, mini){
    const id = 'mkg' + (++mkN);
    return '<svg class="star' + (mini ? ' mini' : '') + (on ? ' on' : '') + '" viewBox="0 0 40 40"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">'
      + '<stop offset="0" stop-color="#d1faff"/><stop offset="1" stop-color="#0bd5ed"/></linearGradient></defs>'
      + '<circle class="ring" cx="20" cy="20" r="' + (mini ? 17 : 15) + '" stroke="url(#' + id + ')"/>'
      + '<circle class="core" cx="20" cy="20" r="' + (mini ? 8 : 5.5) + '"/></svg>';
  }
  // mission panel at the top of the briefing / debrief screens (Orlando's reference): a framed bar in the key-bar style,
  // MISSION N: + name on the left, divider, three detailed rating markers on the right
  function panelMarker(on){
    const id = 'pmk' + (++mkN);
    return '<svg class="pmark' + (on ? ' on' : '') + '" viewBox="0 0 48 48"><defs>'
      + '<linearGradient id="' + id + 'r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6fdff"/><stop offset=".55" stop-color="#7fe6f2"/><stop offset="1" stop-color="#0bd5ed"/></linearGradient>'
      + '<radialGradient id="' + id + 'f"><stop offset="0" stop-color="#000"/><stop offset=".62" stop-color="#000"/><stop offset="1" stop-color="#0bd5ed" stop-opacity=".32"/></radialGradient>'
      + '</defs><circle class="well" cx="24" cy="24" r="17.5" fill="url(#' + id + 'f)"/>'
      + '<circle class="ring" cx="24" cy="24" r="19" stroke="url(#' + id + 'r)"/>'
      + '<circle class="core" cx="24" cy="24" r="7"/></svg>';
  }
  let starTimers = [];
  function showPanel(p){
    for (const t of starTimers) clearTimeout(t); starTimers = [];
    ov.panel.hidden = !p; if (!p) return;
    ov.pLbl.textContent = 'MISSION ' + (p.i + 1) + ':';
    ov.pName.textContent = MISSIONS[p.i].name;
    ov.pMarks.innerHTML = [0,1,2].map(s => panelMarker(s < p.stars)).join('');
    const els = ov.pMarks.querySelectorAll('.pmark');
    if (!p.anim){ els.forEach(e => e.classList.add('in')); return; }
    // debrief: markers arrive one by one, the earned ones light up with a chime
    els.forEach((e, k) => starTimers.push(setTimeout(() => { e.classList.add('in'); if (k < p.stars) sfxStar(k); }, 450 + k * 320)));
  }
  function sfxStar(i){
    const ac = audio(); if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = [880, 1175, 1568][i];
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t+0.01); g.gain.exponentialRampToValueAtTime(0.0001, t+0.4);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t+0.45);
  }
  function paintKeys(M){
    const k = M.game === 'defender' ? [['TURN','MOUSE'], ['DODGE','A / D'], ['CLIMB · DIVE','W / S'], ['THRUST','E'], ['FIRE','SPACE'], ['PAUSE','ESC']]
      : M.level === 2 && M.game === 'trial' ? [['TURN','MOUSE'], ['DODGE','A / D'], ['CLIMB · DIVE','W / S'], ['BOOST','E'], ['BRAKE','Q'], ['PAUSE','ESC']]
      : M.game === 'wormhole' ? [['STEER','WASD'], ['LOOK BACK','C'], ['BOOST','E'], ['BRAKE','Q'], ['FIRE','SPACE'], ['PAUSE','ESC']] : [['DODGE','WASD'], ['TURN','L / R'], [M.game === 'trial' ? 'BOOST' : 'THRUST','E'], ['BRAKE','Q'], ['FIRE','SPACE'], ['PAUSE','ESC']];
    ov.keys.innerHTML = k.map(([a, b]) => '<div class="k"><i>' + a + '</i><b>' + b + '</b></div>').join('<div class="div"></div>');
  }

  // --- screens
  let selM = 0, cardHover = -1;
  function loadMission(i){
    curM = i; const M = MISSIONS[i];
    gameMode = M.game; if (M.game === 'trial') trialLevel = M.level;
    mission = 'ready'; paused = true; resetMission();
  }
  function btnLabel(){ return prog.stars[selM] ? 'REPLAY' : 'LAUNCH'; }
  function renderMap(){
    const cards = $('map-cards');
    for (const c of cards.querySelectorAll('.mcard')) c.remove();
    MISSIONS.forEach((M, i) => {
      const locked = M.soon || i >= prog.unlocked, done = !!prog.stars[i];
      const c = document.createElement('div');
      c.className = 'mcard' + (locked ? ' locked' : '') + (done ? ' done' : '') + (M.soon ? ' soon' : '') + (i === selM && !locked ? ' sel' : '');
      c.innerHTML = '<div class="num">' + (M.soon ? 'NEXT' : 'MISSION ' + pad2(i + 1)) + '</div>'
        + '<div class="name">' + M.name + '</div><div class="type">' + M.type + '</div>'
        + '<div class="foot"><div class="stars">' + (M.soon ? '' : [0,1,2].map(s => markerSVG(s < (prog.stars[i] || 0), true)).join('')) + '</div>'
        + '<div class="state">' + (M.soon ? 'SOON' : locked ? 'LOCKED' : done ? 'COMPLETE' : 'READY') + '</div></div>';
      // hover tick once per card (cards are rebuilt on select, so remember which one the pointer is on)
      c.addEventListener('pointerenter', () => { if (cardHover !== i){ cardHover = i; sfxCardHover(locked); } });
      c.addEventListener('pointerleave', () => { if (cardHover === i) cardHover = -1; });
      if (locked && !M.soon) c.addEventListener('pointerdown', e => { e.stopPropagation(); sfxCardLocked(); });
      if (!locked){
        c.addEventListener('pointerdown', e => { e.stopPropagation(); sfxCardSelect(); if (selM !== i){ selM = i; loadMission(i); renderMap(); ov.btn.textContent = btnLabel(); } });
        c.addEventListener('dblclick', e => { e.stopPropagation(); showBrief(i); });
      }
      cards.appendChild(c);
    });
    keepSelInView();
    const done = prog.stars.filter(Boolean).length;
    $('map-sub').innerHTML = '<b>' + totalStars() + '</b> / ' + PLAYABLE * 3 + ' STARS &nbsp;•&nbsp; <b>' + done + '</b> OF ' + PLAYABLE + ' MISSIONS COMPLETE';
  }
  // carousel: scroll the row so the selected card is fully in view (runs again once the map is showing, so it can measure)
  function keepSelInView(){
    const cards = $('map-cards'), selEl = cards.querySelector('.mcard.sel'); if (!selEl) return;
    const l = selEl.offsetLeft - 40, r = selEl.offsetLeft + selEl.offsetWidth - cards.clientWidth + 40;
    if (cards.scrollLeft > l) cards.scrollLeft = l; else if (cards.scrollLeft < r) cards.scrollLeft = r;
  }
  function showMap(){
    ovState = 'map';
    if (curM !== selM || mission !== 'ready') loadMission(selM); // the selected mission's scene sits behind the map
    renderMap();
    showOverlay({ map:true, scoreLabel:'PILOT RANK', scoreText:rankFor(totalStars()), title:'', button:btnLabel(), keys:false });
    resetArm = false; $('map-reset').textContent = 'RESET PROGRESS';
    requestAnimationFrame(keepSelInView);
  }
  function showBrief(i){
    ovState = 'brief';
    if (curM !== i || mission !== 'ready') loadMission(i);
    const M = MISSIONS[i];
    paintKeys(M);
    showOverlay({ scoreLabel:'MISSION ' + pad2(i + 1) + ' OF ' + pad2(PLAYABLE) + (M.part ? ' · ' + M.part : ''), title:M.brief || M.name, line1:M.obj, line2:M.tip,
      button:'ENGAGE', link:'MISSION MAP' });
  }
  function missionComplete(r){
    mission = 'lost'; paused = true; firing = false; ovState = 'done';
    for (const k in keys) keys[k] = false;
    if (document.pointerLockElement === stage) try { document.exitPointerLock(); } catch(e){}
    const i = curM, before = rankFor(totalStars());
    prog.stars[i] = Math.max(prog.stars[i] || 0, r.stars);
    prog.unlocked = Math.max(prog.unlocked, Math.min(i + 2, PLAYABLE));
    saveProg();
    const rank = rankFor(totalStars()), promoted = rank !== before;
    const next = i + 1 < PLAYABLE ? i + 1 : -1;
    selM = next >= 0 ? next : i;
    let l2 = promoted ? 'PROMOTED TO ' + rank : r.note ? r.note : '';
    if (!promoted) l2 += (l2 ? ' &nbsp;•&nbsp; ' : '') + (r.next || (next >= 0 ? 'NEXT: ' + MISSIONS[next].name : 'ALL MISSIONS COMPLETE &nbsp;•&nbsp; NEW GAME COMING SOON'));
    showOverlay({ panel:{ i, stars:r.stars, anim:true }, title:r.title || 'MISSION COMPLETE', line1:r.line1, line2:l2, white2:promoted,
      button: next >= 0 ? 'NEXT MISSION' : 'MISSION MAP', link: next >= 0 ? 'MISSION MAP' : 'REPLAY MISSION', keys:false, debrief:true });
  }
  function finishAsteroids(){
    missionComplete({ stars:starsFor('asteroids'),
      line1:'SCORE ' + score.toLocaleString() + ' &nbsp;•&nbsp; ' + hitsWord() + ' &nbsp;•&nbsp; ' + fmtTime(waveTime) + ' LEFT ON THE CLOCK' });
  }
  function primaryAction(){
    if (ovState === 'map') showBrief(selM);
    else if (ovState === 'brief' || ovState === 'pause') engage();
    else if (ovState === 'done'){ if (selM !== curM) showBrief(selM); else showMap(); }
    else if (ovState === 'failed'){ loadMission(curM); engage(); }
  }
  function linkAction(){
    if (ovState === 'done' && selM === curM && !(curM + 1 < PLAYABLE)) showBrief(curM); // REPLAY MISSION after the last one
    else showMap();
  }
  ov.btnEl.addEventListener('pointerdown', e => { e.stopPropagation(); sfxBtnClick(); primaryAction(); });
  ov.btnEl.addEventListener('pointerenter', sfxBtnHover);
  ov.link.addEventListener('pointerdown', e => { e.stopPropagation(); linkAction(); });
  // carousel: the mouse wheel scrolls the row sideways
  // one card per wheel notch / trackpad swipe, so the row always rests on whole cards
  let wheelAcc = 0, wheelLock = 0;
  $('map-cards').addEventListener('wheel', e => {
    const c = e.currentTarget, d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    e.preventDefault();
    const now = performance.now(); if (now < wheelLock) return;
    wheelAcc += d;
    if (Math.abs(wheelAcc) >= 40){
      const card = c.querySelector('.mcard'), step = card ? card.offsetWidth + 24 : 304;
      c.scrollBy({ left: Math.sign(wheelAcc) * step });
      wheelAcc = 0; wheelLock = now + 220;
    }
  }, { passive:false });
  // reset progress: two clicks, no browser dialog
  let resetArm = false;
  $('map-reset').addEventListener('pointerdown', e => {
    e.stopPropagation();
    if (!resetArm){ resetArm = true; e.target.textContent = 'CLICK AGAIN TO RESET ALL PROGRESS'; return; }
    prog = { unlocked:1, stars:[] }; saveProg(); selM = 0; showMap();
  });
  function overlayKey(e){
    if (e.key === 'm' || e.key === 'M' || e.key === 'f' || e.key === 'F' || e.key === 'l' || e.key === 'L') return false;
    if (ovState === 'map'){
      if (e.key === 'Enter' || e.code === 'Space'){ e.preventDefault(); showBrief(selM); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft'){
        const n = selM + (e.key === 'ArrowRight' ? 1 : -1);
        if (n >= 0 && n < Math.min(prog.unlocked, PLAYABLE)){ selM = n; loadMission(n); renderMap(); ov.btn.textContent = btnLabel(); }
      }
      return true;
    }
    if (ovState === 'brief'){ if (e.key === 'Escape'){ showMap(); return true; } engage(); return false; }
    if (ovState === 'pause'){ if (e.key === 'Escape') return true; engage(); return false; }
    if (ovState === 'done' || ovState === 'failed'){
      if (e.key === 'Enter' || e.code === 'Space'){ e.preventDefault(); primaryAction(); }
      else if (e.key === 'Escape') showMap();
      return true;
    }
    return false;
  }
  function campaignInit(){
    // a pilot who finished the old last mission (when the list was shorter) gets the next one unlocked
    prog.stars.forEach((st, i) => { if (st) prog.unlocked = Math.max(prog.unlocked, Math.min(i + 2, PLAYABLE)); });
    // test link: ?mission=6 opens that mission's card unlocked (for this visit only, until it's completed)
    const q = parseInt(new URLSearchParams(location.search).get('mission'), 10);
    if (q >= 1 && q <= PLAYABLE){ prog.unlocked = Math.max(prog.unlocked, q); selM = q - 1; loadMission(selM); showMap(); return; }
    selM = Math.min(prog.unlocked, PLAYABLE) - 1;
    loadMission(selM);
    showMap();
  }
  campaignInit();

  let idleAmt = 1;
  function animate(){
    requestAnimationFrame(animate);
    // rawDt keeps running behind the start / pause screens so the scene stays alive (planet spin, star drift,
    // rock tumble, camera sway); gameplay uses dt, which is 0 while paused. Nothing jumps when you resume.
    const rawDt = Math.min(clock.getDelta(), 0.1);
    let dt = paused ? 0 : rawDt;
    camT += rawDt;
    idleAmt += ((paused ? 1 : 0) - idleAmt) * Math.min(1, rawDt * 1.4); // eases in behind overlays, out on resume
    const flying = mission === 'flying' && !paused;

    let turnFeel = 0;
    if (gameMode === 'wormhole') turnFeel = whFly(dt, flying);
    else {
    // --- turning: mouse (pointer lock) or ← → keys
    const turnTarget = ((keys.turnL ? 1 : 0) - (keys.turnR ? 1 : 0)) * TURN_RATE;
    ship.yawRate += (turnTarget - ship.yawRate) * Math.min(1, 8*dt);
    const mouseTurn = flying ? -mouseDX * MOUSE_TURN : 0; mouseDX = 0; mouseDY = 0;
    ship.yaw += ship.yawRate*dt + mouseTurn;
    turnFeel = dt > 0 ? ship.yawRate + mouseTurn/dt*0.15 : 0;
    fwd.set(-Math.sin(ship.yaw), 0, -Math.cos(ship.yaw));
    right.set(Math.cos(ship.yaw), 0, -Math.sin(ship.yaw));

    // --- thrust / brake / drift (classic inertia: you keep sliding until you brake or thrust elsewhere)
    // time trial: thrust is a boost that runs off the boost meter
    const trialRace = gameMode === 'trial';
    const boosting = keys.thrust && (!trialRace || trial.boost > 0);
    if (trialRace && mission === 'flying'){
      if (boosting) trial.boost = Math.max(0, trial.boost - BOOST_DRAIN*dt);
      if (keys.thrust && trial.boost <= 0) trial.boostEmpty = 1.2;
    }
    if (boosting) ship.vel.addScaledVector(fwd, (trialRace ? BOOST_ACC : THRUST_ACC)*dt);
    const sp = ship.vel.length(), maxSp = trialRace ? TRIAL_MAX : MAX_SPEED;
    if (keys.brake && sp > 0) ship.vel.multiplyScalar(Math.max(0, sp - BRAKE_DEC*dt) / sp);
    ship.vel.multiplyScalar(1 - DRIFT_DRAG*dt);
    if (ship.vel.length() > maxSp) ship.vel.setLength(maxSp);
    if (gameMode === 'trial' && mission === 'flying'){ // cruise: keep moving without holding thrust; ease back down to cruise after a boost
      const vf = ship.vel.dot(fwd), cruise = TRIAL_LEVELS[trialLevel].cruise || CRUISE;
      if (!keys.brake && vf < cruise) ship.vel.addScaledVector(fwd, Math.min(cruise - vf, CRUISE_ACC*dt));
      else if (!boosting && vf > cruise) ship.vel.addScaledVector(fwd, -Math.min(vf - cruise, COAST_DEC*dt));
    }
    if (gameMode === 'trial'){ // racing grip: sideways slide bleeds off so the ship follows its nose through turns
      _a.copy(fwd).multiplyScalar(ship.vel.dot(fwd));
      ship.vel.lerp(_a, Math.min(1, TRIAL_GRIP*dt));
    }
    thrustAmt += ((boosting ? 1 : 0) - thrustAmt) * Math.min(1, (trialRace ? 6 : 4)*dt);
    brakeAmt  += ((keys.brake  ? 1 : 0) - brakeAmt)  * Math.min(1, 4*dt);

    // --- dodge: quick sideways and up/down slides with heavy damping (same feel as v2)
    ship.strafeV += ((keys.strafeR ? 1 : 0) - (keys.strafeL ? 1 : 0)) * STRAFE_ACC*dt;
    ship.strafeV -= ship.strafeV*STRAFE_DRAG*dt;
    ship.strafeV = clamp(ship.strafeV, -STRAFE_MAX, STRAFE_MAX);
    ship.vy += ((keys.up ? 1 : 0) - (keys.down ? 1 : 0)) * STRAFE_ACC*dt;
    ship.vy -= ship.vy*STRAFE_DRAG*dt;
    ship.vy = clamp(ship.vy, -STRAFE_MAX, STRAFE_MAX);
    ship.pos.addScaledVector(ship.vel, dt);
    ship.pos.addScaledVector(right, ship.strafeV*dt);
    if (pfWorld()){ // the planet: climb and dive freely up to a ceiling; the ground and walls push back
      const ceil = gameMode === 'defender' ? DF_CEIL : PF_CEIL;
      ship.pos.y = Math.min(ceil, ship.pos.y + ship.vy*dt);
      if (ship.pos.y >= ceil) ship.vy = Math.min(0, ship.vy);
      pfGround(dt, flying);
    } else {
      ship.pos.y = clamp(ship.pos.y + ship.vy*dt, -ALT_MAX, ALT_MAX);
      if (Math.abs(ship.pos.y) >= ALT_MAX) ship.vy = 0;
    }
    shipVel.copy(ship.vel).addScaledVector(right, ship.strafeV); shipVel.y = ship.vy;

    // --- camera
    let shakeX = 0, shakeY = 0;
    if (dt > 0){
      const rumble = 0.25*thrustAmt + (gameMode === 'trial' ? 0.08 * clamp(ship.vel.length() / TRIAL_MAX, 0, 1) : 0); // a faint hum at racing speed
      shakeX = (Math.random()-0.5)*rumble; shakeY = (Math.random()-0.5)*rumble;
    }
    if (flashTimer > 0){ flashTimer -= dt; shakeX += (Math.random()-0.5)*1.4; shakeY += (Math.random()-0.5)*1.4; }
    camera.position.copy(ship.pos);
    camera.position.y += Math.cos(camT*0.22)*0.8 + shakeY;
    camera.position.addScaledVector(right, Math.sin(camT*0.3)*0.8 + shakeX);
    camera.rotation.set((pfWorld() ? ship.vy*0.006 - 0.04 : -ship.vy*0.004) + Math.sin(camT*0.09)*0.025*idleAmt,
      ship.yaw + (keys.rear ? Math.PI : 0) + Math.sin(camT*0.06)*0.09*idleAmt, // slow look-around behind overlays
      Math.sin(camT*0.18)*0.015 - ship.strafeV*0.008 - clamp(turnFeel, -2.5, 2.5)*0.05);
    const fov = 58 + thrustAmt*(gameMode === 'trial' ? 9 : 8) - brakeAmt*3; // boost widens the view
    if (Math.abs(camera.fov - fov) > 0.01){ camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    } // end of the open-space flight model (the wormhole has its own, in whFly)
    if (pf.outro >= 0) pfOutro(dt); // Planetfall ending: the script takes the camera
    sky.position.copy(camera.position);
    sky.rotation.y += rawDt * 0.0035; // distant stars wheel very slowly, always
    updatePlanets(rawDt);
    updateDust(camera.position, shipVel, gameMode !== 'asteroids' ? 0 : clamp((shipVel.length() - 30) / 40, 0, 1) * (0.4 + 0.6*thrustAmt)); // no streak lines in time trial
    updateNearDust(camera.position);

    // --- rocks
    let best = null, bestDist = Infinity;
    threats.ahead = threats.behind = Infinity;
    edgeList.length = 0;
    if (invuln > 0) invuln -= dt;
    for (const k of rocks){
      if (!k.active) continue;
      const p = k.mesh.position;
      if (gameMode === 'wormhole' && k.wh && wh.u - k.wh.u > 90){ k.active = false; k.mesh.visible = false; continue; } // long gone behind you
      // rocks home in on you: steer their drift toward the ship. Smaller pieces are faster and turn harder,
      // and every round makes them all quicker and more aggressive.
      if (k.stun > 0) k.stun -= dt;
      else if (flying && gameMode === 'asteroids'){
        const r1 = wave - 1;
        const top  = k.size === 3 ? 12 + r1*2.2 : k.size === 2 ? 14 + r1*2.6 : 18 + r1*3;
        const turn = (k.size === 3 ? 0.22 : k.size === 2 ? 0.38 : 0.55) * (1 + r1*0.18);
        _d.subVectors(ship.pos, p); _d.y += k.aimY;
        // lane: if the rock isn't on its attack side yet, it arcs around you (staying out at range) until it is,
        // then comes straight in. Arcing, not cutting across, so it never just passes through you on the way.
        const rx = -_d.x, rz = -_d.z, rd = Math.hypot(rx, rz) || 1;
        let off = k.lane - Math.atan2(rz, rx);
        off = Math.atan2(Math.sin(off), Math.cos(off));
        if (Math.abs(off) > 0.45 && rd > 28){
          const nb = Math.atan2(rz, rx) + Math.max(-0.9, Math.min(0.9, off)), R = Math.max(40, rd * 0.92);
          _d.x = ship.pos.x + Math.cos(nb)*R - p.x; _d.z = ship.pos.z + Math.sin(nb)*R - p.z;
        } else {
          const c = Math.cos(k.aimOff), sn = Math.sin(k.aimOff), dx = _d.x*c - _d.z*sn, dz = _d.x*sn + _d.z*c;
          _d.x = dx; _d.z = dz;
        }
        _a.copy(_d).normalize().multiplyScalar(top);
        k.vel.lerp(_a, Math.min(1, turn*dt));
      }
      if (gameMode === 'wormhole') whMoveRock(k, dt);
      else p.addScaledVector(k.vel, dt);
      if (gameMode !== 'wormhole' && Math.abs(p.y) > ALT_BAND){ p.y = Math.sign(p.y)*ALT_BAND; k.vel.y *= -1; }
      if (gameMode === 'asteroids'){ p.x = wrapNear(p.x, ship.pos.x, SECTOR); p.z = wrapNear(p.z, ship.pos.z, SECTOR); }
      k.mesh.rotation.x += k.rot.x*rawDt; k.mesh.rotation.y += k.rot.y*rawDt; k.mesh.rotation.z += k.rot.z*rawDt; // tumble never stops

      _rel.subVectors(p, ship.pos);
      const dist = _rel.length();
      // distance fade (Orlando: NO black asteroid outlines from afar): same falloff the fog used, but toward transparent,
      // so a far rock thins away into the sky instead of darkening into a black silhouette
      if (lineArt){
        const fd = dist * scene.fog.density, fo = Math.exp(-fd*fd);
        k.edges.material.opacity = 0.95 * fo;
        k.mesh.material = fo > 0.12 ? lineFill : lineFillOff;
      }

      if (flying && invuln <= 0 && dist < k.r + 2.2){ registerHit(k); if (mission !== 'flying') break; continue; }

      // collision course? closest approach within the next 4 s
      _rv.subVectors(k.vel, shipVel);
      const rv2 = _rv.lengthSq();
      k.threat = false;
      if (rv2 > 0.01 && dist < 140){
        const t = -_rel.dot(_rv) / rv2;
        if (t > 0 && t < 4){
          const miss = _proj.copy(_rel).addScaledVector(_rv, t).length();
          if (miss < k.r + 4){
            k.threat = true;
            if (_rel.dot(fwd) >= 0) threats.ahead = Math.min(threats.ahead, dist); else threats.behind = Math.min(threats.behind, dist);
          }
        }
      }
      if (_rel.dot(fwd) < 0 && dist < 28 + k.r) threats.behind = Math.min(threats.behind, dist); // something right on your tail

      // screen position (also used for lock + edge arrows)
      _cam.copy(p).applyMatrix4(camera.matrixWorldInverse);
      const inFront = _cam.z < -2;
      let onScreen = false, sx = 0, sy = 0;
      if (inFront){
        _proj.copy(p).project(camera);
        sx = ndcX(_proj.x); sy = ndcY(_proj.y);
        onScreen = inView(sx, sy);
        if (!keys.rear && dist < LOCK_RANGE && Math.hypot(sx - RETICLE_CX, sy - RETICLE_CY) < RETICLE_R && dist < bestDist){ best = k; bestDist = dist; }
      }
      if (!onScreen && dist < 80 && (gameMode === 'asteroids' || k.threat)) edgeList.push({ x:_cam.x, y:_cam.y, d:dist, threat:k.threat });

    }
    if (mission === 'flying' || paused){ const sr = updateSaucers(dt, flying, best, bestDist); best = sr.best; bestDist = sr.bestDist; }
    if (gameMode === 'defender'){ const dr = dfUpdate(dt, flying, best, bestDist); best = dr.best; bestDist = dr.bestDist; pfVisuals(camT); }
    lockTarget = best;
    updateShards(dt);

    // --- phasers
    cooldown = Math.max(0, cooldown - dt);
    holdT = (firing && flying) ? holdT + dt : 0;
    if ((firing || fireQueued) && flying) fire(); // a quick tap still fires even if released before the next frame
    fireQueued = false;
    if (energyDelay > 0) energyDelay -= dt; else energy = Math.min(100, energy + RECHARGE_RATE*dt);
    for (const b of beams){
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0){ b.g.visible = false; continue; }
      placeBeam(b);
      const k = b.life / 0.2;
      b.core.material.opacity = Math.min(1, k*1.6);
      b.glow.material.opacity = 0.45 * k;
      const w = 0.6 + 0.4*Math.sin(camT*90);
      b.glow.scale.set(0.34*w, 1, 0.34*w);
    }
    for (const im of impacts){
      if (im.life <= 0) continue;
      im.life -= dt;
      if (im.life <= 0){ im.sp.visible = false; continue; }
      const k = im.life / 0.3;
      im.sp.material.opacity = k; im.sp.scale.setScalar(im.size * (1.3 - 0.5*k));
    }

    // --- shields
    // shields don't recharge during a round any more — damage sticks until the round is cleared
    if (regenDelay > 0) regenDelay -= dt;
    if (impactNote > 0) impactNote -= dt;

    // --- time trial
    if (gameMode === 'trial'){
      trackShip();
      if (flying) updateTrial(dt);
      updateTrialVisuals(rawDt, camT);
      if (pfOn()) pfVisuals(camT);
    }

    // --- wormhole: the clock (stops once you're through the exit)
    if (gameMode === 'wormhole'){
      whVisuals(camT); updateWormholeGates(rawDt, camT); updateWormholeFills(rawDt);
      if (flying && !wh.done){ waveTime = Math.max(0, waveTime - dt); if (waveTime <= 0) endMission('OUT OF TIME'); }
    }

    // --- waves
    if (flying && gameMode === 'asteroids'){
      if (waveBreak > 0){
        waveBreak -= dt;
        if (waveBreak <= 0){ wave++; startWave(wave); }
      } else {
        waveTime = Math.max(0, waveTime - dt);
        if (rocksAlive() === 0){
          const bonus = Math.floor(waveTime * 100);
          score += bonus; wavesCleared++; waveBreak = 3; banner = 3; lastBonus = bonus;
          shield = Math.min(SHIELD_MAX, shield + 60); repairDamage(false);
          if (wavesCleared >= (MISSIONS[curM].rounds || 1)){ waveBreak = Infinity; missionDoneT = 1.6; } // last round: debrief shortly
        } else if (waveTime <= 0) endMission('OUT OF TIME');
      }
    }
    if (banner > 0) banner -= dt;
    if (missionDoneT > 0){ missionDoneT -= dt; if (missionDoneT <= 0){ if (gameMode === 'wormhole') finishWormhole(); else if (gameMode === 'defender') finishDefender(); else finishAsteroids(); } }

    if (actx) updateEngine(thrustAmt, gameMode === 'wormhole' ? wh.spd / WH_MAX : ship.vel.length() / (gameMode === 'trial' ? TRIAL_MAX : MAX_SPEED));
    updateHud(dt, bestDist, turnFeel);
    drawRadar();
    renderer.render(scene, camera);
  }

  // boost meter (time trial): 10 segments under VELOCITY; amber when low, a flash when gates/kills refill it
  const boostEl = $('boost'), boostSegs = [];
  for (let i=0;i<10;i++){ const d = document.createElement('i'); $('boost-bar').appendChild(d); boostSegs.push(d); }
  let boostShown = -1;
  function paintBoost(){
    const n = Math.round(trial.boost * 10), cls = (n <= 2 ? ' low' : '') + (trial.boostGain > 0 ? ' gain' : '') + (thrustAmt > 0.5 ? ' live' : '');
    const key = n + cls;
    if (key === boostShown) return; boostShown = key;
    boostSegs.forEach((d, i) => { d.className = i < n ? 'on' : ''; });
    boostEl.className = 'abs' + cls;
  }
  function updateHud(dt, lockDist, turnFeel){
    const trialOn = gameMode === 'trial';
    setMono(el.time, fmtTime(trialOn ? Math.max(0, trial.left) : waveTime));
    hudTick += dt;
    if (hudTick > 0.12){ hudTick = 0; jitterV = Math.round(Math.random()*2 - 1); jitterG = Math.round((Math.random()-0.5)*8); }
    const speed = gameMode === 'wormhole' ? wh.spd : Math.hypot(shipVel.x, shipVel.z);
    setMono(el.velocity, Math.max(0, Math.round(speed*1.2) + (speed > 1 ? jitterV : 0)));
    if (trialOn) paintBoost();
    const left = rocksAlive();
    const hl = hitsLeft();
    el.dist.textContent = trialOn ? 'MISSION ' + (curM + 1) + ' · GATE ' + Math.min(trial.next + 1, GATE_N) + '/' + GATE_N + ' · LAP ' + fmtTime(trial.lap + trial.penalty)
      : gameMode === 'wormhole' ? (wh.done ? 'WORMHOLE CLEARED' : missionTag() + ' · EXIT ' + whLeft())
      : gameMode === 'defender' ? (missionDoneT > 0 ? 'MISSION COMPLETE' : waveBreak > 0 ? 'NEXT ROUND INCOMING' : missionTag() + ' · ' + dfLeft() + ' LANDERS · ' + dfAlive() + ' COLONISTS')
      : missionDoneT > 0 ? 'MISSION COMPLETE' : waveBreak > 0 ? 'NEXT ROUND INCOMING' : missionTag() + ' · ' + hl + (hl === 1 ? ' HIT' : ' HITS') + ' TO CLEAR';
    if (timeBump > 0){ timeBump -= dt; }
    el.time.style.filter = timeBump > 0 ? 'drop-shadow(0 0 8px #0bd5ed) brightness(1.4)' : '';

    // compass pointer rides the arc with turning + sideways dodge
    const heading = clamp(turnFeel*9 + ship.strafeV*0.35, -22, 22);
    const th = THREE.MathUtils.degToRad(heading), RP = 226;
    el.ptr.style.transform = 'translate(' + (114 + RP*Math.sin(th) - 4.5).toFixed(1) + 'px,' + (235.5 - RP*Math.cos(th) - 2.5).toFixed(1) + 'px) rotate(' + heading.toFixed(1) + 'deg)';

    // alert slot — most urgent wins
    let alert = '', cls = '';
    if (trialOn){
      if (pf.outro >= 0) { alert = pf.outro < 1.6 ? 'COLONY IN SIGHT' : pf.outro < 6 ? 'VESSELS DETECTED' : 'COLONY UNDER ATTACK'; cls = pf.outro < 1.6 ? 'steady info' : 'urgent'; }
      else if (threats.ahead < 35) { alert = 'EVASIVE ACTION'; cls = 'urgent'; }
      else if (pfOn() && pf.scrapeNote > 0) { alert = 'TERRAIN IMPACT'; cls = 'urgent'; }
      else if (pfOn() && pf.agl < 9) { alert = 'PULL UP'; cls = 'urgent'; }
      else if (pfOn() && pf.ahead < 90) { alert = 'TERRAIN AHEAD'; cls = 'urgent amber'; }
      else if (trial.goBack) { alert = 'GO BACK'; cls = 'urgent amber'; }
      else if (trial.missNote > 0) { alert = 'GATE MISSED'; cls = 'urgent'; }
      else if (saucerAlert > 0) { alert = 'VESSEL DETECTED'; }
      else if (shield <= 0) { alert = 'SHIELDS DOWN'; cls = 'steady'; }
      else if (trial.left < 5) { alert = 'TIME CRITICAL'; cls = 'urgent'; }
      else if (trial.mustPass) { alert = 'MUST PASS'; cls = 'steady amber'; }
      else if (trial.next === GATE_N - 1) { alert = pfOn() ? 'COLONY AHEAD' : 'FINAL GATE'; cls = 'steady info'; }
      else if (pfOn() && pfCanyon(-ship.pos.z + 240) > 0.3 && pfCanyon(-ship.pos.z) < 0.3) { alert = 'CANYON AHEAD'; cls = 'steady amber'; }
      else if (threats.ahead < 90) alert = 'DEBRIS AHEAD';
    }
    else if (gameMode === 'wormhole'){
      if (threats.ahead < 35) { alert = 'EVASIVE ACTION'; cls = 'urgent'; }
      else if (wh.scrapeNote > 0) { alert = 'HULL SCRAPE'; cls = 'urgent'; }
      else if (wh.wall > 0.82) { alert = 'WALL PROXIMITY'; cls = 'urgent amber'; }
      else if (wh.squadNote > 0) { alert = 'HOSTILE SQUADRON'; cls = 'urgent'; }
      else if (saucerAlert > 0) { alert = 'VESSEL DETECTED'; }
      else if (shield <= 0) { alert = 'SHIELDS DOWN'; cls = 'steady'; }
      else if (wh.done) { alert = 'WORMHOLE CLEARED'; cls = 'steady info'; }
      else if (waveTime < 10) { alert = 'TIME CRITICAL'; cls = 'urgent'; }
      else if (WH_EXIT - wh.u < 600) { alert = 'EXIT AHEAD'; cls = 'steady info'; }
      else if (threats.ahead < 90) alert = 'DEBRIS AHEAD';
      else if (shield / SHIELD_MAX <= 1/3) { alert = 'SHIELDS CRITICAL'; }
    }
    else if (gameMode === 'defender'){
      if (df.note > 0 && df.noteCls === 'lost') { alert = 'COLONIST LOST'; cls = 'urgent'; }
      else if (pf.scrapeNote > 0) { alert = 'TERRAIN IMPACT'; cls = 'urgent'; }
      else if (pf.agl < 7) { alert = 'PULL UP'; cls = 'urgent'; }
      else if (df.falling) { alert = 'COLONIST FALLING'; cls = 'urgent amber'; }
      else if (df.lifting) { alert = 'ABDUCTION IN PROGRESS'; cls = 'urgent'; }
      else if (df.mutantNear < 120) { alert = 'MUTANT INBOUND'; cls = 'urgent'; }
      else if (df.note > 0) { alert = 'COLONIST RESCUED'; cls = 'steady info'; }
      else if (banner > 0) { alert = 'ROUND CLEARED'; cls = 'steady info'; }
      else if (df.edge) { alert = 'LEAVING THE COLONY'; cls = 'urgent amber'; }
      else if (df.inbound > 0) { alert = 'LANDERS INBOUND'; }
      else if (shield <= 0) { alert = 'SHIELDS DOWN'; cls = 'steady'; }
      else if (shield / SHIELD_MAX <= 1/3) { alert = 'SHIELDS CRITICAL'; }
    }
    else if (threats.ahead < 35) { alert = 'EVASIVE ACTION'; cls = 'urgent'; }
    else if (hostileBehind < 140) { alert = 'HOSTILE BEHIND'; cls = 'urgent'; }
    else if (threats.behind < 60) { alert = 'DEBRIS BEHIND'; cls = 'urgent'; }
    else if (saucerAlert > 0) { alert = 'VESSEL DETECTED'; }
    else if (threats.ahead < 90) alert = 'DEBRIS AHEAD';
    else if (banner > 0) { alert = 'ROUND CLEARED'; cls = 'steady info'; }
    else if (shield <= 0) { alert = 'SHIELDS DOWN'; cls = 'steady'; }
    else if (shield / SHIELD_MAX <= 1/3) { alert = 'SHIELDS CRITICAL'; }
    if (alert && el.warning.textContent !== alert) el.warning.textContent = alert;
    if (trialOn) updateTrialAdvice(dt); else if (gameMode === 'wormhole') updateWormholeAdvice(dt); else if (gameMode === 'defender') updateDefenderAdvice(dt); else updateAdvice(dt, hl);
    updateGateMarker();
    el.warning.className = 'abs' + (alert ? ' on ' + cls : '');

    el.rear.hidden = !keys.rear;

    // reticle + lock
    if (lockTarget){
      el.reticle.classList.add('locked');
      el.range.textContent = Math.max(1, Math.round(lockDist)) + 'm';
      _proj.copy(lockTarget.mesh.position).project(camera);
      const sx = ndcX(_proj.x), sy = ndcY(_proj.y);
      const pxPerUnit = (VH/2) / Math.tan(THREE.MathUtils.degToRad(camera.fov/2)) / Math.max(1, lockDist);
      const size = clamp(lockTarget.r * 2.4 * pxPerUnit, 34, 220);
      el.lock.style.width = el.lock.style.height = size + 'px';
      el.lock.style.transform = 'translate(' + (sx - size/2).toFixed(1) + 'px,' + (sy - size/2).toFixed(1) + 'px)';
      el.lock.classList.add('on');
      lockLabel.textContent = lockTarget.isLander ? (lockTarget.mutant ? 'MUTANT' : 'LANDER') : lockTarget.isSaucer ? 'HOSTILE' : 'LOCK';
    } else {
      el.reticle.classList.remove('locked'); el.range.textContent = '---'; el.lock.classList.remove('on');
    }

    // edge arrows: nearest off-screen rocks
    edgeList.sort((a, b) => a.d - b.d);
    for (let i=0;i<edgeEls.length;i++){
      const e = edgeEls[i], t = edgeList[i];
      if (!t){ e.style.opacity = 0; continue; }
      let ang = Math.atan2(t.y, t.x);
      if (Math.abs(t.x) < 0.5 && Math.abs(t.y) < 0.5) ang = -Math.PI/2; // dead behind: show at the bottom
      const ex = 960 + Math.cos(ang)*850, ey = 540 - Math.sin(ang)*440;
      e.style.transform = 'translate(' + (ex - 10).toFixed(1) + 'px,' + (ey - 8.5).toFixed(1) + 'px) rotate(' + (90 - ang*180/Math.PI).toFixed(1) + 'deg)';
      e.style.opacity = (t.threat ? 1 : 0.45) * clamp(1.4 - t.d/80, 0.25, 1);
    }

    // side tapes: left = altitude (vertical dodge), right = sideways drift
    const wormOn = gameMode === 'wormhole'; // in the tube the tapes show where you sit across it
    const alt = wormOn ? wh.oy * 8 : pfWorld() ? clamp(pf.agl, 0, 200) : ship.pos.y * 5, lat = wormOn ? wh.ox * 8 : clamp((shipVel.dot(right)) * 5, -200, 200);
    el.altL.style.top = (tapeY(alt) - 29.35).toFixed(1) + 'px';
    el.altR.style.top = (tapeY(lat) - 28.35).toFixed(1) + 'px';
    el.altLTxt.textContent = fmtM(alt);
    el.altRTxt.textContent = fmtM(lat);

    // shields
    setMono(el.shieldNum, Math.round(shield));
    setShieldMeter(shield / SHIELD_MAX);
    const f = shield / SHIELD_MAX;
    let word, crit = false;
    if (shield <= 0){ word = ' CRITICAL, REROUTING POWER'; crit = true; }
    else if (impactNote > 0){ word = ' IMPACT DETECTED'; crit = f < 0.25; }
    else if (f > 2/3) word = ' PRIMARY SYSTEM ACTIVE';
    else if (f > 1/3) word = ' SECONDARY SYSTEM ACTIVE';
    else { word = ' CRITICAL'; crit = true; }
    if (el.shieldWord.textContent !== word) el.shieldWord.textContent = word;
    el.shieldStatus.classList.toggle('crit', crit);

    setMono(el.score, score, true);
    setMono(el.energy, Math.floor(energy));
  }

  // time trial: the radar works like a racing minimap — zoomed out, the route ahead drawn thick and bright,
  // the part you've flown dimmed, upcoming gates as rings (next one biggest). Rocks only show when they're a threat.
  const RADAR_RANGE_TRIAL = 330;
  function drawRadarCourse(c){
    const R = RADAR_RANGE_TRIAL, toX = lx => RC + lx / R * RR, toY = lf => RC - lf / R * RR;
    const split = Math.min(trial.shipIdx, NS);
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (pfOn()){ // Planetfall: the valley walls (edge of the flat floor) and the colony
      const s0 = -ship.pos.z;
      c.lineWidth = 3; c.strokeStyle = 'rgba(209,250,255,0.3)';
      for (const sd of [-1, 1]){
        c.beginPath();
        for (let s = s0 - 420, pen = false; s < s0 + 520; s += 12){
          _rel.set(pfCx(s) + sd*pfHalfW(s) - ship.pos.x, 0, -s - ship.pos.z);
          const lx = _rel.dot(right), lf = _rel.dot(fwd);
          if (pen) c.lineTo(toX(lx), toY(lf)); else { c.moveTo(toX(lx), toY(lf)); pen = true; }
        }
        c.stroke();
      }
      _rel.set(pfCx(PF_COL_S) - ship.pos.x, 0, -PF_COL_S - ship.pos.z);
      const lx = _rel.dot(right), lf = _rel.dot(fwd);
      if (Math.hypot(lx, lf) < R){ c.strokeStyle = '#d1faff'; c.lineWidth = 5; c.strokeRect(toX(lx) - 14, toY(lf) - 14, 28, 28); }
      c.fillStyle = 'rgba(209,250,255,0.75)';
      for (const o of pfSpires){ _rel.set(o.x - ship.pos.x, 0, o.z - ship.pos.z); const ox = _rel.dot(right), of = _rel.dot(fwd);
        if (Math.hypot(ox, of) < R){ c.beginPath(); c.arc(toX(ox), toY(of), Math.max(4, o.r*1.2), 0, Math.PI*2); c.fill(); } }
      c.strokeStyle = 'rgba(209,250,255,0.85)'; c.lineWidth = 6;
      for (const a of pfArches){ c.beginPath();
        for (const sd of [-1, 1]){ _rel.set(a.x + a.r.x*a.R*sd - ship.pos.x, 0, a.z + a.r.z*a.R*sd - ship.pos.z); const ox = _rel.dot(right), of = _rel.dot(fwd); sd < 0 ? c.moveTo(toX(ox), toY(of)) : c.lineTo(toX(ox), toY(of)); }
        c.stroke(); }
    }
    const path = (from, to) => {
      c.beginPath(); let pen = false;
      for (let i = from; i <= to; i += 2){
        _rel.set(samples[i*3] - ship.pos.x, 0, samples[i*3+2] - ship.pos.z);
        const lx = _rel.dot(right), lf = _rel.dot(fwd);
        if (Math.hypot(lx, lf) > R * 1.3){ pen = false; continue; }
        if (pen) c.lineTo(toX(lx), toY(lf)); else { c.moveTo(toX(lx), toY(lf)); pen = true; }
      }
      c.stroke();
    };
    // flown: thin and dim
    c.lineWidth = 5; c.strokeStyle = 'rgba(11,213,237,0.22)'; c.shadowBlur = 0;
    path(0, split);
    // ahead: thick glowing route (amber while a must-pass is up)
    const amber = trial.mustPass || trial.goBack, col = amber ? '255,192,74' : '11,213,237';
    c.lineWidth = 22; c.strokeStyle = 'rgba(' + col + ',0.18)'; path(split, NS);       // soft outer band
    c.lineWidth = 9; c.strokeStyle = 'rgba(' + col + ',0.9)'; c.shadowColor = 'rgb(' + col + ')'; c.shadowBlur = 14;
    path(split, NS);
    c.shadowBlur = 0;
    // gates: next one big (pinned to the rim if out of range), the two after it smaller
    for (let j = 2; j >= 0; j--){
      const i = trial.next + j; if (i >= GATE_N) continue;
      _rel.subVectors(gates[i].pos, ship.pos);
      let lx = _rel.dot(right), lf = _rel.dot(fwd);
      const d = Math.hypot(lx, lf), lim = R * 0.9;
      if (d > lim){ if (j > 0) continue; lx *= lim/d; lf *= lim/d; }
      const gc = j === 0 && amber ? '#ffc04a' : j === 0 ? '#ffffff' : '#d1faff';
      c.globalAlpha = j === 0 ? 1 : 0.55;
      c.lineWidth = j === 0 ? 7 : 4; c.strokeStyle = gc; c.fillStyle = '#01070b'; c.shadowColor = gc; c.shadowBlur = j === 0 ? 14 : 0;
      c.beginPath(); c.arc(toX(lx), toY(lf), j === 0 ? 16 : 10, 0, Math.PI*2); c.fill(); c.stroke();
    }
    c.globalAlpha = 1; c.shadowBlur = 0;
    // rocks: only the ones on a collision course
    for (const k of rocks){
      if (!k.active || !k.threat) continue;
      _rel.subVectors(k.mesh.position, ship.pos);
      const lx = _rel.dot(right), lf = _rel.dot(fwd);
      if (Math.hypot(lx, lf) > R) continue;
      c.fillStyle = '#fc4340'; c.shadowColor = '#fc4340'; c.shadowBlur = 12;
      c.beginPath(); c.arc(toX(lx), toY(lf), SIZES[k.size].dot * RS, 0, Math.PI*2); c.fill();
    }
    c.shadowBlur = 0;
  }

  function drawRadar(){
    const c = rctx;
    c.clearRect(0, 0, 400, 400);
    c.save();
    // the Figma ring frames the scope, so no outer circle here — just faint range rings and crosshair
    c.beginPath(); c.arc(RC, RC, RR, 0, Math.PI*2); c.fillStyle = 'rgba(0,8,14,0.5)'; c.fill();
    if (gameMode === 'wormhole'){ c.clip(); drawRadarTube(c); c.restore(); return; }
    c.lineWidth = 2; c.strokeStyle = 'rgba(11,213,237,0.22)';
    for (const f of [1/3, 2/3]){ c.beginPath(); c.arc(RC, RC, RR*f, 0, Math.PI*2); c.stroke(); }
    c.beginPath(); c.moveTo(RC, RC-RR); c.lineTo(RC, RC+RR); c.moveTo(RC-RR, RC); c.lineTo(RC+RR, RC); c.stroke();
    // view cone (flips when looking back)
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov/2)) * camera.aspect);
    const dir = keys.rear ? Math.PI/2 : -Math.PI/2;
    c.beginPath(); c.moveTo(RC, RC); c.arc(RC, RC, RR, dir - half, dir + half); c.closePath();
    c.fillStyle = 'rgba(11,213,237,0.08)'; c.fill();
    c.beginPath(); c.arc(RC, RC, RR, 0, Math.PI*2); c.clip();
    if (gameMode === 'trial') drawRadarCourse(c);
    if (gameMode === 'defender') drawRadarDefender(c);
    // rocks, rotated so your heading points up (time trial draws its own, threats only)
    for (const k of (gameMode === 'trial' ? [] : rocks)){
      if (!k.active) continue;
      _rel.subVectors(k.mesh.position, ship.pos);
      const lx = _rel.dot(right), lf = _rel.dot(fwd);
      const d = Math.hypot(lx, lf);
      if (d > RADAR_RANGE * 1.05) continue;
      const x = RC + lx / RADAR_RANGE * RR, y = RC - lf / RADAR_RANGE * RR;
      const altFade = Math.abs(_rel.y) > 18 ? 0.5 : 1;
      c.globalAlpha = altFade;
      c.fillStyle = k.threat ? '#fc4340' : '#d1faff';
      c.shadowColor = k.threat ? '#fc4340' : '#0bd5ed'; c.shadowBlur = 12;
      c.beginPath(); c.arc(x, y, SIZES[k.size].dot * RS, 0, Math.PI*2); c.fill();
    }
    c.globalAlpha = 1;
    // hostile saucers: red diamonds
    for (const sc of saucers){
      if (!sc.active) continue;
      _rel.subVectors(sc.mesh.position, ship.pos);
      let lx = _rel.dot(right), lf = _rel.dot(fwd);
      const d = Math.hypot(lx, lf), RG = gameMode === 'trial' ? RADAR_RANGE_TRIAL : RADAR_RANGE;
      if (d > RG){ lx *= RG/d; lf *= RG/d; } // pin to the rim when out of range
      const x = RC + lx / RG * RR * 0.9, y = RC - lf / RG * RR * 0.9, z = (sc.small ? 6 : 8) * RS;
      c.fillStyle = '#fc4340'; c.shadowColor = '#fc4340'; c.shadowBlur = 10;
      c.beginPath(); c.moveTo(x, y-z); c.lineTo(x+z, y); c.lineTo(x, y+z); c.lineTo(x-z, y); c.closePath(); c.fill();
    }
    c.shadowBlur = 0;
    // you
    c.fillStyle = '#0bd5ed'; c.shadowColor = '#0bd5ed'; c.shadowBlur = 10;
    c.beginPath(); c.moveTo(RC, RC-11*RS); c.lineTo(RC+8*RS, RC+8*RS); c.lineTo(RC, RC+4*RS); c.lineTo(RC-8*RS, RC+8*RS); c.closePath(); c.fill();
    c.restore();
  }

  animate();
})();
</script>
