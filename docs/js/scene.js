// A small 3D lab: machines on two rows along an aisle, a plate store at one end and a shelf for finished plates at
// the other, and two robot arms on rails along the aisle. LabView.update(t) puts every plate, carrier and machine light where the recorded
// schedule says it is at minute t. The layout is for looks only: in the lab model every arm move takes 3 minutes.
import * as THREE from 'three';
import { OrbitControls } from './../vendor/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from './../vendor/CSS2DRenderer.js';
import { cssVar, ASSAY_VAR } from './lab.js';

const LAYOUT = {
  lh1: [-3.6, -1], lh2: [-1.7, -1], cf1: [-0.1, -1], se1: [0.95, -1], tc1: [2.1, -1], tc2: [3.4, -1],
  inc1: [-3.4, 1], inc2: [-1.9, 1], inc3: [-0.4, 1], wash1: [1.05, 1], rd1: [2.45, 1],
  store: [-5.4, 0], done: [5.2, 0],
};
const CENTER_X = -0.1, FLOOR_W = 13.4, FLOOR_D = 7.0;
const ROW_Z = 1.95;      // distance of each machine row from the aisle's center line
const SIZE = {           // width, height, depth
  lh: [1.5, 0.9, 1.0], cf: [0.9, 0.6, 0.9], se: [0.8, 0.55, 0.7], tc: [1.0, 0.55, 0.85], inc: [1.2, 1.15, 1.0],
  wash: [1.1, 0.65, 0.9], rd: [0.95, 0.55, 0.9],
};
const PLATE = [0.42, 0.07, 0.3];
// short machine names for the 3D labels (the Gantt charts and tables keep the full names)
const SHORT = { lh: 'Handler', cf: 'Centrifuge', se: 'Sealer', tc: 'Cycler', inc: 'Incubator', wash: 'Washer', rd: 'Reader', c: 'Arm' };
const short = (m, all) => SHORT[m.kind] + (all.filter((x) => x.kind === m.kind).length > 1 ? ' ' + m.id.replace(/^[a-z]+/, '') : '');
const RAIL_Z = 0.3;                  // the two rails, either side of the aisle's center line
const RAIL_X = [-4.4, 4.2];          // where a carriage can go
const REST = { ext: 0.4, y: 1.15 };  // boom drawn in and raised, for travel

export class LabView {
  constructor(container, lab, timeline, opts = {}) {
    this.el = container;
    this.lab = lab;
    this.tl = timeline;
    this.colors = {
      PCR: new THREE.Color(cssVar(ASSAY_VAR.PCR)), ELISA: new THREE.Color(cssVar(ASSAY_VAR.ELISA)),
      CELL: new THREE.Color(cssVar(ASSAY_VAR.CELL)), neutral: new THREE.Color(cssVar('--neutral')),
    };
    const surface = new THREE.Color(cssVar('--surface-1'));
    const dark = surface.getHSL({}).l < 0.5;

    this.scene = new THREE.Scene();
    this.scene.background = surface;
    this.camera = new THREE.PerspectiveCamera(36, 16 / 10, 0.1, 200);
    this.userMoved = false;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute('role', 'img');
    this.renderer.domElement.setAttribute('aria-label', opts.label || 'Lab floor');
    container.appendChild(this.renderer.domElement);
    this.labels = new CSS2DRenderer();
    Object.assign(this.labels.domElement.style, { position: 'absolute', top: '0', left: '0', pointerEvents: 'none', zIndex: '1' });
    container.appendChild(this.labels.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(CENTER_X, 0, 0.25);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.45;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 45;
    this.controls.addEventListener('start', () => { this.userMoved = true; });

    this.scene.add(new THREE.HemisphereLight(0xffffff, dark ? 0x222222 : 0xbbbbbb, dark ? 1.6 : 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, dark ? 1.4 : 1.8);
    sun.position.set(-4, 12, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 8, bottom: -8 });
    this.scene.add(sun);

    const body = new THREE.MeshStandardMaterial({ color: dark ? 0x5a5a5a : 0xe9e9e6, roughness: 0.65 });
    const trim = new THREE.MeshStandardMaterial({ color: dark ? 0x3a3a3a : 0xb9b9b4, roughness: 0.6 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR_W, FLOOR_D),
      new THREE.MeshStandardMaterial({ color: dark ? 0x262626 : 0xf1f1ee, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(CENTER_X, 0, 0);
    floor.receiveShadow = true;
    this.scene.add(floor);
    const aisle = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR_W - 3.0, 1.3),
      new THREE.MeshStandardMaterial({ color: dark ? 0x303030 : 0xe4e4df, roughness: 0.95 }));
    aisle.rotation.x = -Math.PI / 2;
    aisle.position.set(CENTER_X, 0.002, 0);
    aisle.receiveShadow = true;
    this.scene.add(aisle);

    // machines
    this.machines = new Map();
    for (const m of lab.machines) {
      const [x, side] = LAYOUT[m.id] || [6 + this.machines.size, 1];
      const [w, h, d] = SIZE[m.kind];
      const g = new THREE.Group();
      g.position.set(x, 0, side * ROW_Z);
      let shell;
      if (m.kind === 'cf') shell = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, h, 32), body);
      else shell = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), body);
      shell.position.y = h / 2;
      shell.castShadow = shell.receiveShadow = true;
      g.add(shell);
      if (m.kind === 'lh') {   // a gantry over the deck
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.95, 0.08, 0.12), trim);
        bar.position.set(0, h + 0.35, 0); g.add(bar);
        for (const sx of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.08), trim);
          post.position.set(sx * w * 0.45, h + 0.17, 0); g.add(post);
        }
      }
      if (m.kind === 'inc') {  // door seam
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.02, h * 0.85, 0.01), trim);
        seam.position.set(0, h / 2, -side * (d / 2 + 0.006)); g.add(seam);
      }
      if (m.kind === 'tc' || m.kind === 'rd' || m.kind === 'se' || m.kind === 'wash') {
        const lid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.05, d * 0.6), trim);
        lid.position.set(0, h + 0.025, side * 0.08); g.add(lid);
      }
      // status light: a strip on top, along the edge facing the aisle, that takes the color of the job being done
      const lightMat = new THREE.MeshStandardMaterial({ color: dark ? 0x444444 : 0xd0d0cc, emissive: 0x000000, roughness: 0.4 });
      const strip = m.kind === 'cf'
        ? new THREE.Mesh(new THREE.TorusGeometry(w / 2 - 0.05, 0.05, 8, 40), lightMat)
        : new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.04, 0.16), lightMat);
      if (m.kind === 'cf') { strip.rotation.x = Math.PI / 2; strip.position.set(0, h + 0.02, 0); }
      else strip.position.set(0, h + 0.02, -side * (d / 2 - 0.1));
      g.add(strip);
      m.short = short(m, lab.machines);
      const label = makeLabel(m.short);
      if (side > 0) label.position.set(0, 0.05, d / 2 + 0.45);   // the near row: label on the floor in front
      else label.position.set(0, h + (m.kind === 'lh' ? 0.75 : 0.35), 0);
      g.add(label);
      this.scene.add(g);
      this.machines.set(m.id, { def: m, group: g, light: lightMat, idle: lightMat.color.clone(), label, h, side, top: h + (m.kind === 'lh' ? 0.02 : 0.06), text: '' });
    }
    // plate store and finished shelf
    for (const [id, name] of [['store', 'Store'], ['done', 'Done']]) {
      const [x] = LAYOUT[id];
      const g = new THREE.Group();
      g.position.set(x, 0, 0);
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 1.6), trim);
      base.position.y = 0.25; base.castShadow = base.receiveShadow = true;
      g.add(base);
      const label = makeLabel(name);
      label.position.set(0, 0.95, 0);
      g.add(label);
      this.scene.add(g);
      this.machines.set(id, { group: g, top: 0.5, side: 0, label, store: true });
    }

    // robot arms: each rides its own rail along the aisle (so the two never have to pass through each other) and has
    // a turning, lifting and extending boom with a gripper
    this.carriers = new Map();
    const steel = new THREE.MeshStandardMaterial({ color: dark ? 0xb0b0b0 : 0x5b5b5b, roughness: 0.4, metalness: 0.3 });
    const railMat = new THREE.MeshStandardMaterial({ color: dark ? 0x777777 : 0x9a9a96, roughness: 0.5, metalness: 0.4 });
    const accent = new THREE.MeshStandardMaterial({ color: dark ? 0xdadada : 0x2f2f2f, roughness: 0.5 });
    lab.carriers.forEach((c, k) => {
      const railZ = (k === 0 ? -1 : 1) * RAIL_Z;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(RAIL_X[1] - RAIL_X[0] + 0.8, 0.08, 0.16), railMat);
      rail.position.set((RAIL_X[0] + RAIL_X[1]) / 2, 0.04, railZ);
      rail.receiveShadow = true;
      this.scene.add(rail);
      const g = new THREE.Group();
      const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.36), steel);
      carriage.position.y = 0.16; carriage.castShadow = true;
      g.add(carriage);
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.35, 16), steel);
      column.position.y = 0.24 + 0.675; column.castShadow = true;
      g.add(column);
      const turret = new THREE.Group();
      const hub = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.2), accent);
      turret.add(hub);
      const boom = new THREE.Mesh(new THREE.BoxGeometry(1, 0.07, 0.09), steel);
      boom.castShadow = true;
      turret.add(boom);
      const grip = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.32), accent);
      grip.add(palm);
      for (const sz of [-1, 1]) {
        const finger = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.03), accent);
        finger.position.set(0.08, -0.06, sz * 0.15); grip.add(finger);
      }
      turret.add(grip);
      g.add(turret);
      const label = makeLabel(short(c, lab.carriers), true);
      label.position.set(0, 1.75, 0);
      g.add(label);
      g.position.set(RAIL_X[0], 0, railZ);
      this.scene.add(g);
      this.carriers.set(c.id, { group: g, turret, boom, grip, railZ, yaw: 0 });
    });

    // plates
    this.plates = new Map();
    for (const j of lab.jobs) {
      const mat = new THREE.MeshStandardMaterial({ color: this.colors[j.type], roughness: 0.45 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...PLATE), mat);
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.plates.set(j.plate, { mesh, type: j.type, index: this.plates.size });
    }

    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
  }

  resize() {
    const w = Math.max(1, this.el.clientWidth), h = Math.max(1, this.el.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this.userMoved) this.fit();
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.labels.setSize(w, h);
  }

  // frame the whole floor: seen from the front at about 52 degrees above the floor
  fit() {
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const elev = THREE.MathUtils.degToRad(50);
    const byW = (FLOOR_W * 0.5 + 0.2) / Math.tan(hfov / 2);
    const byD = (FLOOR_D * Math.sin(elev) * 0.5 + 0.6) / Math.tan(vfov / 2);
    const dist = Math.max(byW, byD) * 0.93;
    const tgt = this.controls.target;
    this.camera.position.set(tgt.x, tgt.y + dist * Math.sin(elev), tgt.z + dist * Math.cos(elev));
    this.camera.lookAt(tgt);
    this.controls.update();
  }

  // where an arm puts a plate down at a place, and where its carriage stands on the rail to reach it
  reach(place) {
    const m = this.machines.get(place);
    if (!m) return { x: 0, tx: 0, ty: 1, tz: 0 };
    const p = m.group.position;
    if (m.store) {
      const x = Math.max(RAIL_X[0], Math.min(RAIL_X[1], p.x + (place === 'store' ? 1.05 : -1.05)));
      return { x, tx: p.x, ty: 0.62, tz: 0 };
    }
    const d = SIZE[m.def.kind][2];
    return { x: p.x, tx: p.x, ty: m.top + 0.12, tz: m.side * (ROW_Z - d / 2 + 0.28) };
  }

  // the arm's pose (carriage x, boom turn, reach and height) to grip at a place from its rail
  grasp(arm, place) {
    const r = this.reach(place);
    const dx = r.tx - r.x, dz = r.tz - arm.railZ;
    return { x: r.x, yaw: Math.atan2(-dz, dx), ext: Math.max(0.3, Math.hypot(dx, dz) - 0.08), y: r.ty };
  }

  pose(arm, p) {
    arm.group.position.x = p.x;
    arm.turret.position.y = p.y + 0.06;
    arm.turret.rotation.y = p.yaw;
    arm.boom.scale.x = p.ext;
    arm.boom.position.x = p.ext / 2;
    arm.grip.position.x = p.ext;
    arm.yaw = p.yaw;
  }

  update(t) {
    const tl = this.tl;
    // machines: light and label
    for (const [id, m] of this.machines) {
      if (m.store) continue;
      const job = tl.activeJob(id, t);
      let color = null, line = '';
      if (job) {
        if (job.kind === 'step') {
          const plates = job.plates || [job.plate];
          color = this.colors[tl.type.get(plates[0])];
          line = plates.map((p) => p.toUpperCase()).join(' + ');
        } else if (job.kind === 'prep') {
          color = this.colors.neutral; line = 'reagent';
        } else if (job.kind === 'temp') {
          color = this.colors.neutral; line = `${job.temp_from} → ${job.temp_to} °C`;
        }
      }
      if (m.def.kind === 'inc' && !(job && job.kind === 'temp')) {
        const temp = tl.temperature(id, t).temp;
        line = line ? `${temp} °C · ${line}` : `${temp} °C`;
      }
      const pulse = job && job.kind === 'temp' ? 0.55 + 0.45 * Math.sin(t * 2.2) : 1;
      if (color) { m.light.emissive.copy(color).multiplyScalar(0.9 * pulse); m.light.color.copy(color); }
      else { m.light.emissive.setRGB(0, 0, 0); m.light.color.copy(m.idle); }
      const text = line;
      if (text !== m.text) { setLabel(m.label, m.def.short, text); m.text = text; }
    }
    // arms: a move picks the plate up, draws the boom in, rides the rail while turning, and puts the plate down
    const carrierPos = new Map();
    for (const [id, arm] of this.carriers) {
      const s = tl.carrier(id, t);
      const A = this.grasp(arm, s.from), B = this.grasp(arm, s.to);
      let p;
      if (s.move) {
        const f = s.f;
        if (f < 0.15) p = A;
        else if (f < 0.3) p = mix(A, { ...A, ...REST }, (f - 0.15) / 0.15);
        else if (f < 0.7) p = mix({ ...A, ...REST }, { ...B, ...REST }, (f - 0.3) / 0.4);
        else if (f < 0.85) p = mix({ ...B, ...REST }, B, (f - 0.7) / 0.15);
        else p = B;
      } else if (s.from !== s.to && s.f > 0) {
        p = mix({ ...A, ...REST }, { ...B, ...REST }, s.f);   // driving empty to the next pick-up
      } else {
        p = { ...A, ...REST };                                  // parked, boom drawn in
      }
      this.pose(arm, p);
      arm.group.updateMatrixWorld(true);
      const gp = new THREE.Vector3();
      arm.grip.getWorldPosition(gp);
      carrierPos.set(id, gp);
    }
    // plates: on a carrier, on a machine (first come first on the deck; the rest wait beside it), in the store or done
    const at = new Map();
    for (const [p, pl] of this.plates) {
      const s = tl.plate(p, t);
      if (s.mode === 'carried') {
        const cp = carrierPos.get(s.carrier);
        pl.mesh.position.set(cp.x, cp.y - 0.1, cp.z);
        continue;
      }
      const place = s.mode === 'done' ? 'done' : s.mode === 'store' ? 'store' : s.place;
      if (!at.has(place)) at.set(place, []);
      at.get(place).push({ pl, since: s.since ?? -1 });
    }
    for (const [place, list] of at) {
      const m = this.machines.get(place);
      if (!m) continue;
      list.sort((a, b) => a.since - b.since || a.pl.index - b.pl.index);
      const base = m.group.position;
      list.forEach(({ pl }, k) => {
        if (m.store) {
          const col = k % 2, row = Math.floor(k / 2) % 4, layer = Math.floor(k / 8);
          pl.mesh.position.set(base.x - 0.24 + col * 0.48, 0.54 + layer * 0.09, base.z - 0.54 + row * 0.36);
        } else if (k === 0 || (place === 'cf1' && k === 1)) {
          pl.mesh.position.set(base.x + (place === 'cf1' ? (k ? 0.2 : -0.2) : 0), m.top + PLATE[1] / 2, base.z);
        } else {        // waiting beside the machine, toward the aisle
          const q = place === 'cf1' ? k - 2 : k - 1;
          pl.mesh.position.set(base.x - 0.45 + (q % 3) * 0.45, 0.04 + Math.floor(q / 3) * 0.09, base.z - m.side * 0.85);
        }
      });
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }

  syncFrom(other) {
    this.camera.position.copy(other.camera.position);
    this.controls.target.copy(other.controls.target);
  }

  dispose() {
    this.ro.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    this.renderer.dispose();
    this.el.replaceChildren();
  }
}

function ease(f) {
  f = Math.max(0, Math.min(1, f));
  return f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
}

function mix(a, b, f) {
  const e = ease(f);
  let dy = b.yaw - a.yaw;
  while (dy > Math.PI) dy -= 2 * Math.PI;
  while (dy < -Math.PI) dy += 2 * Math.PI;
  return { x: a.x + (b.x - a.x) * e, yaw: a.yaw + dy * e, ext: a.ext + (b.ext - a.ext) * e, y: a.y + (b.y - a.y) * e };
}

function makeLabel(name, small) {
  const div = document.createElement('div');
  div.className = 'lbl';
  if (small) div.style.fontSize = '10px';
  setLabel({ element: div }, name, '');
  return new CSS2DObject(div);
}

function setLabel(obj, name, line) {
  const div = obj.element;
  div.replaceChildren();
  const b = document.createElement('b');
  b.textContent = name;
  div.appendChild(b);
  for (const part of line ? line.split('\n') : []) {
    div.appendChild(document.createElement('br'));
    div.appendChild(document.createTextNode(part));
  }
}
