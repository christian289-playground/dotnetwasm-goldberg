import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSwitch } from '../silk/switch.js';
import { model, part } from './lab.js';
import { parts as scripts } from './parts.js';

const WALL = -1.13, CABINET = 3, BUCKET = 3.6, HAMMER = 4.3, BALL = .18 / .021356;
const HOOK = [-.57, 2.36], BAIL = .83, WHEEL = .3;
const deg = Math.PI / 180;

export async function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const output = createSwitch(renderer);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#14161f');
  const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, .03).texture;
  scene.environmentIntensity = .42;
  room.dispose(); pmrem.dispose();

  // ── 작업대 ───────────────────────────────────────────────
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshStandardMaterial({ map: pegboard(), roughness: .82, metalness: .1 }));
  wall.position.set(7, 10, WALL);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(40, .5, 12), new THREE.MeshStandardMaterial({ color: '#23202b', roughness: .38, metalness: .25 }));
  floor.position.set(7, -.25, WALL + 6);
  wall.receiveShadow = floor.receiveShadow = true;
  scene.add(wall, floor);

  const key = new THREE.DirectionalLight('#fff0dc', 3);
  key.position.set(1.5, 13, 11); key.target.position.set(7, 3, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 1, far: 32 });
  key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.radius = 5;
  const rim = new THREE.PointLight('#8d6bff', 26, 14); rim.position.set(-1, 7.5, 2.5);
  const warm = new THREE.PointLight('#ff9d5c', 34, 9); warm.position.set(13.6, 5.6, 2.6);
  const prize = new THREE.PointLight('#ffd489', 0, 4);
  scene.add(key, key.target, rim, warm, prize);

  // ── 부품 원형 ─────────────────────────────────────────────
  const shade = root => root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }) ?? root;
  const [golf, bucketModel, boxModel, malletModel, cabinetModel] = (await Promise.all(
    ['misc_golfBall_a01', 'bucket_utility_red_a01', 'box_cardboard_a01', 'handTool_hammer_rubberMallet_a01', 'cabinet_file_d04'].map(model))).map(shade);

  const wrap = (object, scale, x = 0, y = 0, z = 0) => {
    const holder = new THREE.Group();
    object.position.set(x, y, z);
    holder.add(object); holder.scale.setScalar(scale);
    const out = new THREE.Group();
    out.add(holder);
    return out;
  };
  const drawerNode = cabinetModel.getObjectByName('drawer_01_obj_01');
  drawerNode.removeFromParent();
  const proto = {
    ball: wrap(golf, BALL, 0, -.021356),
    bucket: wrap(bucketModel, BUCKET),
    cabinet: wrap(cabinetModel, CABINET),
    drawer: new THREE.Group(),
    hammer: wrap(malletModel, HAMMER, -.183, -.0355)
  };
  proto.bucket.children[0].rotation.y = Math.PI / 2;
  proto.cabinet.children[0].rotation.y = Math.PI;
  const drawerHolder = new THREE.Group();
  drawerHolder.add(drawerNode); drawerHolder.scale.setScalar(CABINET); drawerHolder.rotation.y = Math.PI;
  proto.drawer.add(drawerHolder);
  const star = (await part(scripts.star())).children[0];
  star.position.set(-.05, 1.72, 0);
  star.name = 'star';
  proto.drawer.add(shade(star));
  // 모형의 손잡이 축(x)을 위로, 머리 축(z)을 작업대 평면으로 돌린다.
  proto.hammer.children[0].quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));

  const made = new Map();
  function shape(kind, size = 0) {
    const id = `${kind}:${size}`;
    if (!made.has(id)) made.set(id, part(scripts[kind](size)).then(shade));
    return made.get(id);
  }

  async function visual(role, size) {
    const g = new THREE.Group();
    if (role === 'box') g.add(wrap(boxModel.clone(), size / .6994, 0, -.25496));
    else if (proto[role]) g.add(proto[role].clone());
    else g.add((await shape(role, size)).clone());
    return g;
  }

  // ── 조립된 장치 ───────────────────────────────────────────
  const machine = new THREE.Group();
  scene.add(machine);
  let bodies = [], extras = [], ropes = [], poses = [], serial = 0;
  const strand = new THREE.CylinderGeometry(.017, .017, 1, 8);
  const cord = new THREE.MeshStandardMaterial({ color: '#efe2c4', roughness: .85 });
  const line = () => { const m = new THREE.Mesh(strand, cord); m.castShadow = true; return m; };
  const up = new THREE.Vector3(0, 1, 0), v0 = new THREE.Vector3(), v1 = new THREE.Vector3();
  function stretch(mesh, a, b) {
    v0.subVectors(b, a);
    const l = Math.max(.001, v0.length());
    mesh.position.addVectors(a, b).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(up, v0.divideScalar(l));
    mesh.scale.set(1, l, 1);
  }

  /** C#이 조립한 물체 목록대로 화면을 다시 만든다. 늦게 끝난 이전 요청은 버린다. */
  async function assemble(setup) {
    const turn = ++serial, { design } = setup, list = [design.ball, design.cabinet, ...design.parts];
    const next = await Promise.all(setup.bodies.map(async ({ part: index, role }) => {
      const node = await visual(role, list[index].s);
      node.userData.part = index;
      return { part: index, role, node };
    }));
    const fixed = await Promise.all(list.map(async (p, index) => {
      if (p.k === 'cabinet') return p.y >= .15 ? { part: index, node: (await shape('shelf')).clone() } : null;
      return ['lever', 'pulley', 'hammer'].includes(p.k) ? { part: index, node: (await shape('mount')).clone() } : null;
    }));
    if (turn !== serial) return false;
    machine.clear();
    bodies = next; extras = fixed.filter(Boolean); ropes = [];
    for (const e of extras) {
      e.node.position.set(list[e.part].x, list[e.part].y, 0);
      e.node.userData.part = e.part;
      machine.add(e.node);
    }
    machine.add(...bodies.map(b => b.node));
    const loose = new Set(setup.issues.filter(i => i.kind === 'rope').map(i => i.part));
    list.forEach((p, index) => {
      if (p.k !== 'pulley' || loose.has(index)) return;
      const rope = { part: index, bucket: bodies.find(b => b.part === index && b.role === 'bucket'), wheel: bodies.find(b => b.part === index && b.role === 'wheel'), lines: Array.from({ length: 5 }, line), arc: new THREE.Mesh(undefined, cord) };
      ropes.push(rope);
      machine.add(...rope.lines, rope.arc);
    });
    pose(setup.poses);
    return true;
  }

  function pose(values, offset = 0) {
    poses = values;
    bodies.forEach(({ node }, i) => {
      node.position.set(values[offset + 3 * i], values[offset + 3 * i + 1], 0);
      node.rotation.z = values[offset + 3 * i + 2];
    });
    string();
  }

  function string() {
    const drawer = bodies.find(b => b.role === 'drawer').node;
    const hook = new THREE.Vector3(drawer.position.x + HOOK[0], drawer.position.y + HOOK[1], 0);
    for (const r of ropes) {
      const w = r.wheel.node.position, dx = hook.x - w.x, dy = hook.y - w.y;
      const a = Math.atan2(dy, dx) + Math.acos(Math.min(1, WHEEL / Math.hypot(dx, dy)));
      const tangent = new THREE.Vector3(w.x + WHEEL * Math.cos(a), w.y + WHEEL * Math.sin(a), 0);
      const left = new THREE.Vector3(w.x - WHEEL, w.y, 0);
      if (r.angle === undefined || Math.abs(r.angle - a) > .01) {
        r.angle = a;
        r.arc.geometry.dispose();
        r.arc.geometry = new THREE.TorusGeometry(WHEEL, .017, 6, 24, Math.PI - a);
      }
      r.arc.position.copy(w); r.arc.rotation.z = a;
      stretch(r.lines[0], hook, tangent);
      const b = r.bucket.node;
      b.updateMatrixWorld();
      const front = b.localToWorld(new THREE.Vector3(0, BAIL, .61)), back = b.localToWorld(new THREE.Vector3(0, BAIL, -.61));
      const knot = left.clone().lerp(front.clone().add(back).multiplyScalar(.5), .25);
      stretch(r.lines[1], left, knot); stretch(r.lines[2], knot, front); stretch(r.lines[3], knot, back);
      stretch(r.lines[4], hook.clone().setZ(-.12), hook.clone().setZ(.12));
    }
  }

  /** 끌고 있는 동안 물리 조립 없이 부품만 따라 움직인다. */
  function nudge(index, dx, dy) {
    for (const o of [...bodies, ...extras]) if (o.part === index) { o.node.position.x += dx; o.node.position.y += dy; }
    string();
  }

  // ── 선택 표시, 작동 신호, 궤적 ──────────────────────────────
  const boxes = new THREE.Group();
  scene.add(boxes);
  const bounds = index => {
    const box = new THREE.Box3();
    for (const b of bodies) if (b.part === index) box.expandByObject(b.node);
    return box.expandByScalar(.05);
  };
  function mark(selected, faulty) {
    for (const helper of boxes.children) { helper.geometry.dispose(); helper.material.dispose(); }
    boxes.clear();
    for (const index of new Set([...faulty, ...(selected == null ? [] : [selected])])) {
      const helper = new THREE.Box3Helper(bounds(index), faulty.includes(index) ? '#ff8f89' : '#c3b0ff');
      helper.material.toneMapped = false;
      boxes.add(helper);
    }
  }

  const ringShape = new THREE.TorusGeometry(1, .035, 8, 48);
  const pulses = [];
  function pulse(index) {
    const at = bounds(index).getCenter(new THREE.Vector3());
    const ring = new THREE.Mesh(ringShape, new THREE.MeshBasicMaterial({ color: index === 1 ? '#63dfba' : '#ffd489', transparent: true, depthTest: false }));
    ring.position.set(at.x, at.y, .6);
    scene.add(ring);
    pulses.push({ ring, age: 0 });
    return at;
  }

  const trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: '#ffd489', dashSize: .1, gapSize: .08, transparent: true, opacity: .7 }));
  trail.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 1500), 3));
  trail.geometry.setDrawRange(0, 0);
  trail.frustumCulled = false;
  scene.add(trail);
  function trace(clear) {
    const g = trail.geometry, n = clear ? 0 : g.drawRange.count;
    if (n >= 1500) return;
    const p = bodies[0].node.position;
    if (n && Math.hypot(p.x - g.attributes.position.getX(n - 1), p.y - g.attributes.position.getY(n - 1)) < .04) return;
    g.attributes.position.setXYZ(n, p.x, p.y, .5);
    g.attributes.position.needsUpdate = true;
    g.setDrawRange(0, n + 1);
    trail.computeLineDistances();
  }

  // ── 시점 ────────────────────────────────────────────────
  const camera = new THREE.PerspectiveCamera(26, 1, .5, 120);
  const HOME = { yaw: -.16, pitch: .13, zoom: 1, x: 7, y: 4.05 };
  const view = { ...HOME };
  let goal = null, dirty = true;
  function aim() {
    const tall = Math.tan(camera.fov * deg / 2), distance = Math.max(8.4 / 2 / tall, 14.2 / 2 / (tall * camera.aspect)) / view.zoom + .6;
    const c = Math.cos(view.pitch);
    camera.position.set(view.x + distance * Math.sin(view.yaw) * c, view.y + distance * Math.sin(view.pitch), distance * Math.cos(view.yaw) * c);
    camera.lookAt(view.x, view.y, 0);
    dirty = true;
  }
  function change(values) {
    Object.assign(view, values);
    view.yaw = THREE.MathUtils.clamp(view.yaw, -.8, .8); view.pitch = THREE.MathUtils.clamp(view.pitch, .02, .7);
    view.zoom = THREE.MathUtils.clamp(view.zoom, .8, 5);
    view.x = THREE.MathUtils.clamp(view.x, 0, 14); view.y = THREE.MathUtils.clamp(view.y, .5, 7.5);
    aim();
  }
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas.parentElement;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    aim();
  };
  output.mount(document.querySelector('.intro'), () => { dirty = true; });
  new ResizeObserver(resize).observe(canvas.parentElement);
  resize();

  const ray = new THREE.Raycaster(), pointer = new THREE.Vector2(), bench = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  function cast(x, y) {
    const r = canvas.getBoundingClientRect();
    pointer.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2);
    ray.setFromCamera(pointer, camera);
    return ray.ray.intersectPlane(bench, new THREE.Vector3());
  }
  function pick(x, y, reach) {
    const at = cast(x, y);
    for (const hit of ray.intersectObject(machine, true))
      for (let o = hit.object; o; o = o.parent) if (o.userData.part !== undefined) return { part: o.userData.part, at };
    // 손가락으로 얇은 부품도 잡을 수 있게 가까운 부품을 고른다.
    let best = null, near = reach;
    if (at) for (const b of bodies) {
      const d = bounds(b.part).distanceToPoint(at.clone().setZ(0));
      if (d < near) { near = d; best = b.part; }
    }
    return { part: best, at };
  }

  /** 부품 목록 그림: 실제 형상을 같은 렌더러로 찍는다. */
  async function thumbnail(kind, size) {
    const g = await visual(kind === 'pulley' ? 'bucket' : kind, size);
    if (kind === 'pulley') {
      const wheel = await visual('wheel');
      wheel.position.set(.3, 1.75, 0); wheel.scale.setScalar(1.3); g.add(wheel);
    }
    if (kind === 'hammer') g.rotation.z = -.7;
    const stage = new THREE.Scene(), light = new THREE.DirectionalLight('#fff0dc', 3);
    stage.environment = scene.environment; stage.environmentIntensity = .8;
    light.position.set(-3, 5, 6);
    stage.add(g, light);
    const ball = new THREE.Box3().setFromObject(g).getBoundingSphere(new THREE.Sphere());
    const eye = new THREE.PerspectiveCamera(24, 4 / 3, .1, 50), far = ball.radius / Math.sin(13 * deg);
    eye.position.copy(ball.center).add(new THREE.Vector3(-.5, .42, .8).normalize().multiplyScalar(far));
    eye.lookAt(ball.center);
    const target = new THREE.WebGLRenderTarget(208, 156, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const pixels = new Uint8Array(208 * 156 * 4);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0); renderer.clear();
    renderer.render(stage, eye);
    renderer.readRenderTargetPixels(target, 0, 0, 208, 156, pixels);
    renderer.setRenderTarget(null);
    target.dispose();
    const out = Object.assign(document.createElement('canvas'), { width: 208, height: 156 }), ctx = out.getContext('2d'), image = ctx.createImageData(208, 156);
    for (let y = 0; y < 156; y++) image.data.set(pixels.subarray((155 - y) * 832, (156 - y) * 832), y * 832);
    ctx.putImageData(image, 0, 0);
    return out.toDataURL();
  }

  function frame(dt) {
    if (goal) {
      const k = 1 - Math.exp(-dt * 3);
      change({ x: view.x + (goal.x - view.x) * k, y: view.y + (goal.y - view.y) * k, zoom: view.zoom + (goal.zoom - view.zoom) * k });
      if (Math.abs(goal.x - view.x) + Math.abs(goal.y - view.y) + Math.abs(goal.zoom - view.zoom) < .01) goal = null;
    }
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      p.age += dt * 1.6; dirty = true;
      p.ring.scale.setScalar(.15 + .75 * Math.sqrt(Math.min(1, p.age)));
      p.ring.material.opacity = 1 - p.age;
      if (p.age >= 1) { scene.remove(p.ring); p.ring.material.dispose(); pulses.splice(i, 1); }
    }
    if (!dirty) return;
    dirty = false;
    output.render(scene, camera);
  }

  return {
    assemble, nudge, mark, pulse, trace, pick, cast, thumbnail, frame, change,
    view: () => ({ ...view }),
    pose(values, offset) { pose(values, offset); dirty = true; },
    draw() { dirty = true; },
    look(x, y, zoom) { goal = { x, y, zoom }; },
    stay() { goal = null; },
    home() { goal = null; change(HOME); },
    /** 서랍이 열린 만큼 불이 켜지고, 성공하면 안에 든 별이 떠오른다. */
    reward(open, lift = 0) {
      const drawer = bodies.find(b => b.role === 'drawer').node, d = drawer.position, star = drawer.getObjectByName('star');
      star.position.set(-.05 - .22 * open, 1.72 + 1.5 * lift, 0); star.rotation.y = lift * Math.PI * 2;
      prize.position.set(d.x - .5, d.y + 2.8, .9); prize.intensity = 16 * open; dirty = true;
    },
    position: index => bodies.find(b => b.part === index).node.position
  };
}

function pegboard() {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d');
  g.fillStyle = '#272b3d'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1d202e';
  g.fillRect(0, 0, 128, 1); g.fillRect(0, 0, 1, 128);
  g.beginPath(); g.arc(64, 64, 7, 0, 7); g.fillStyle = '#0f111a'; g.fill();
  g.beginPath(); g.arc(64, 65, 7.5, .3, 2.8); g.strokeStyle = '#454c6c'; g.lineWidth = 1.5; g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(80, 40); t.anisotropy = 8;
  return t;
}
