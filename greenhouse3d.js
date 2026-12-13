/* 3D view of the greenhouse shown on kasvihuone.html.
   Built from the same data as the 2D map (LAYOUT, TABLES, GEOM, sections),
   so it always matches it. Heights are estimates from kata's photos and notes
   (winter 2026): tables ~80 cm, kukkakourut above the tables, two below,
   stacked levels on the walls and shelves, amppelit hanging from the roof grid.
   Units: 1 map unit ≈ 1.2 cm; the scene uses map units / 100. */
const THREE_URL = "https://esm.sh/three@0.160.0";
const ORBIT_URL = "https://esm.sh/three@0.160.0/examples/jsm/controls/OrbitControls.js";

const S = 0.01;                        // map units → scene units
const H_TABLE = 75, H_FLOOR = 6;       // table top / floor table height (map units)
const H_UPPER = 150, H_UNDER = 28;     // kukkakourut above / below the tables
const H_WALL = 170, H_RISE = 270;      // low side walls and the tall round roof (photos of Kasvihuone 3)

let ready = null, view = null;

function heightOfLane(id, g) {
  let m;
  if (g.under) return H_UNDER;
  if ((m = /^KT-(\d)/.exec(id))) return 200 - (m[1] - 1) * 28;               // back wall, 3 levels
  if ((m = /^(?:KE|HY|KA)(?:-(\d))?$/.exec(id))) return 165 - ((m[1] || 1) - 1) * 32;   // shelves, top first
  if (/^KR-[LR]2$/.test(id)) return 115;                                       // side walls, lower
  if (/^KR-[LR]$/.test(id)) return 165;                                        // side walls, upper
  if (id === "YK") return 110;
  return H_UPPER;                                                              // the table's own lines
}
// stacked lanes (shelves, back wall) stand on top of each other: put them all
// at the middle of their group instead of side by side like on the 2D map
function stackedCentre(id) {
  const m = /^(KT|KE|HY|KA)(?:-\d)?$/.exec(id);
  if (!m) return null;
  const ids = Object.keys(GEOM).filter(k => new RegExp(`^${m[1]}(-\\d)?$`).test(k) && GEOM[k].rect);
  const ys = ids.map(k => GEOM[k].rect[1] + GEOM[k].rect[3] / 2);
  return (Math.min(...ys) + Math.max(...ys)) / 2;
}

function labelSprite(THREE, text, size = 0.22) {
  const c = document.createElement("canvas"); c.width = 128; c.height = 64;
  const x = c.getContext("2d");
  x.fillStyle = "#24442f"; x.beginPath(); x.roundRect(4, 4, 120, 56, 26); x.fill();
  x.fillStyle = "#fff"; x.font = "bold 34px system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(text, 64, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  sp.scale.set(size * 2, size, 1);
  sp.renderOrder = 10;
  return sp;
}

function build(THREE, OrbitControls) {
  const wrap = document.getElementById("view3d");
  const canvasBox = wrap.querySelector(".v3-canvas");
  const tip = wrap.querySelector(".v3-tip");
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  canvasBox.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(getComputedStyle(document.body).getPropertyValue("--bg").trim() || "#eef3ea");
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa695, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.set(4, 10, 6); scene.add(sun);

  const groups = {};
  const group = name => (groups[name] ||= (() => { const g = new THREE.Group(); scene.add(g); return g; })());
  const pick = [];                       // meshes you can hover / tap
  const mat = c => new THREE.MeshLambertMaterial({ color: c });
  const at = (mesh, x, y, z) => { mesh.position.set(x * S, y * S, z * S); return mesh; };
  const box = (w, h, d, c) => new THREE.Mesh(new THREE.BoxGeometry(w * S, h * S, d * S), mat(c));

  // floor and walls (the walls as a see-through film like the real plastic)
  const floor = at(box(W, 2, H, 0xd8dccf), W / 2, -1, H / 2); scene.add(floor);
  const film = new THREE.MeshLambertMaterial({ color: 0xdfe9f2, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const rib = new THREE.LineBasicMaterial({ color: 0x7d8a86 });
  const prof = [];
  for (let i = 0; i <= 24; i++) {       // the house's cross-section: straight walls + a round roof
    const a = Math.PI * i / 24;
    prof.push([W / 2 - Math.cos(a) * W / 2, H_WALL + Math.sin(a) * H_RISE]);
  }
  const fullProf = [[0, 0], ...prof, [W, 0]];
  const ribs = group("roof");
  for (let z = 0; z <= H + 1; z += Math.max(60, H / 14)) {
    const pts = fullProf.map(([x, y]) => new THREE.Vector3(x * S, y * S, z * S));
    ribs.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), rib));
  }
  // film over the roof and side walls
  {
    const pos = [], idx = [];
    fullProf.forEach(([x, y]) => { pos.push(x * S, y * S, 0, x * S, y * S, H * S); });
    for (let i = 0; i < fullProf.length - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    ribs.add(new THREE.Mesh(g, film));
    // back wall (full) and front wall with the door gap
    const end = (z, door) => {
      const shape = new THREE.Shape(fullProf.map(([x, y]) => new THREE.Vector2(x * S, y * S)));
      if (door) { const h = new THREE.Path(); const [d0, d1] = door; h.moveTo(d0 * S, 0.001); h.lineTo(d1 * S, 0.001); h.lineTo(d1 * S, 200 * S); h.lineTo(d0 * S, 200 * S); shape.holes.push(h); }
      const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), film); m.position.z = z * S; ribs.add(m);
    };
    end(0, null); end(H, DOOR);
  }
  // door frame
  const doorM = mat(0x6b7a6a);
  for (const x of DOOR) scene.add(at(box(6, 200, 6, 0x6b7a6a), x, 100, H));
  scene.add(at(box(DOOR[1] - DOOR[0], 6, 6, 0x6b7a6a), (DOOR[0] + DOOR[1]) / 2, 200, H));

  // tables: legs + one top per section, coloured by what is planted
  const C_EMPTY = 0xeee6d3, C_TABLE = 0xd9c59a, C_LANE = 0xb9c2b4;
  const legs = group("tables");
  for (const t of TABLES) {
    const [x, y, w, h] = t.rect;
    if (t.floor) continue;
    for (const lx of [x + 4, x + w - 4]) for (const lz of [y + 4, y + h / 2, y + h - 4]) legs.add(at(box(4, H_TABLE, 4, 0x8b8f86), lx, H_TABLE / 2, lz));
    const sp = labelSprite(THREE, t.id); at(sp, x + w / 2, H_TABLE + 40, t.dir === "v" ? y - 10 : y + h / 2); group("labels").add(sp);
  }
  const spotColor = s => { const c = s.species && colorOf(s.species); return c ? new THREE.Color(c) : null; };

  for (const s of sections) {
    const g = GEOM[s.id];
    if (!g) continue;
    let mesh;
    if (s.kind === "table") {
      const [x, y, w, h] = g.rect;
      const top = s.floor ? H_FLOOR : H_TABLE - (s.part === "side" ? 3 : 0);
      mesh = at(box(w - 1, 5, h - 1, s.species ? C_TABLE : C_EMPTY), x + w / 2, top, y + h / 2);
      group("tables").add(mesh);
    } else if (s.kind === "lane") {
      const [x, y, w, h] = g.rect;
      const z = heightOfLane(s.id, g), sy = stackedCentre(s.id);
      const cy = sy ?? y + h / 2;
      mesh = at(box(Math.max(w, 8), 8, Math.max(h, 8), C_LANE), x + w / 2, z, cy);
      group(g.under ? "under" : "lanes").add(mesh);
      // supports for the kourut above the tables
      if (!g.under && z === H_UPPER) for (const pz of [y + 20, y + h - 20]) group("lanes").add(at(box(2, H_UPPER - H_TABLE, 2, 0x9aa695), x + w / 2, (H_UPPER + H_TABLE) / 2, pz));
    } else {
      const [x, y] = g.pt;
      const hang = /^R\d/.test(s.id) ? 250 : 225;
      const r = (g.r || 12) * 0.9;
      mesh = new THREE.Mesh(new THREE.SphereGeometry(r * S, 16, 12), mat(s.species ? 0x2f6b3a : 0xf3f1ea));
      at(mesh, x, hang, y);
      group("amps").add(mesh);
      const str = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x * S, (hang + r) * S, y * S), new THREE.Vector3(x * S, 290 * S, y * S)]), rib);
      group("amps").add(str);
    }
    const c = spotColor(s);
    if (c && mesh) mesh.material.color = c;
    mesh.userData.id = s.id;
    pick.push(mesh);
  }
  // roof grid bars
  for (const [x1, y1, x2, y2] of LAYOUT.bars || []) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const b = at(box(x1 === x2 ? 3 : len, 3, x1 === x2 ? len : 3, 0x7d8a86), (x1 + x2) / 2, 290, (y1 + y2) / 2);
    group("amps").add(b);
  }

  // hover / tap: show what the spot is
  const ray = new THREE.Raycaster(), p = new THREE.Vector2();
  const where = e => { const r = renderer.domElement.getBoundingClientRect(); p.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); return r; };
  let lit = null;
  renderer.domElement.addEventListener("pointermove", e => {
    const r = where(e); ray.setFromCamera(p, camera);
    const hit = ray.intersectObjects(pick.filter(m => m.visible && m.parent.visible), false)[0];
    if (lit) { lit.material.emissive?.setHex(0); lit = null; }
    if (!hit) { tip.hidden = true; return; }
    lit = hit.object; lit.material.emissive?.setHex(0x553300);
    const s = byId(lit.userData.id);
    tip.textContent = `${s.id} · ${s.name}${s.species ? " — " + s.species : ""}`;
    tip.style.left = (e.clientX - r.left + 14) + "px"; tip.style.top = (e.clientY - r.top + 14) + "px"; tip.hidden = false;
  });
  renderer.domElement.addEventListener("pointerleave", () => { tip.hidden = true; });

  // layer switches
  wrap.querySelectorAll("[data-layer]").forEach(cb => {
    cb.onchange = () => { (groups[cb.dataset.layer] || {}).visible = cb.checked; if (cb.dataset.layer === "amps") groups.roof && (groups.roof.visible = wrap.querySelector('[data-layer="roof"]').checked); };
  });

  const resize = () => {
    const w = canvasBox.clientWidth, h = canvasBox.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvasBox);
  const home = () => {
    controls.target.set(W / 2 * S, 90 * S, H / 2 * S);
    camera.position.set(W * 0.85 * S, 420 * S, (H + 480) * S);   // just outside the door, a little to the right
    controls.update();
  };
  home();
  wrap.querySelector(".v3-home").onclick = home;
  let running = false;
  const loop = () => { if (!running) return; controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop); };
  return {
    start() { running = true; resize(); loop(); },
    stop() { running = false; },
    refresh() {   // colours after new markings
      for (const m of pick) {
        const s = byId(m.userData.id); if (!s) continue;
        const c = spotColor(s);
        m.material.color = c || new THREE.Color(s.kind === "plants" ? (s.species ? 0x2f6b3a : 0xf3f1ea) : s.kind === "lane" ? C_LANE : (s.species ? C_TABLE : C_EMPTY));
      }
    },
  };
}

export async function open3D() {
  const wrap = document.getElementById("view3d");
  wrap.hidden = false;
  document.body.classList.add("v3-open");
  try {
    if (!view) {
      wrap.querySelector(".v3-status").textContent = "Ladataan 3D-näkymää…";
      ready ||= Promise.all([import(THREE_URL), import(ORBIT_URL)]);
      const [THREE, { OrbitControls }] = await ready;
      view = build(THREE, OrbitControls);
      wrap.querySelector(".v3-status").textContent = "";
    }
    view.refresh(); view.start();
  } catch (e) {
    wrap.querySelector(".v3-status").textContent = "3D-näkymää ei voitu ladata (tarvitaan verkkoyhteys).";
    console.error(e);
  }
}
export function close3D() {
  document.getElementById("view3d").hidden = true;
  document.body.classList.remove("v3-open");
  view?.stop();
}
