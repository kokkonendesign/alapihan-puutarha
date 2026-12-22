/* 3D view of the greenhouse shown on kasvihuone.html.
   Built from the same data as the 2D map (LAYOUT, TABLES, GEOM, sections),
   so it always matches it. Heights are estimates from kata's photos and notes
   (winter 2026): tables ~80 cm, kukkakourut above the tables, two below,
   stacked levels on the walls and shelves, amppelit hanging from the roof grid.
   Units: 1 map unit ≈ 1.2 cm; the scene uses map units / 100. */
const THREE_URL = "https://esm.sh/three@0.160.0";
const ORBIT_URL = "https://esm.sh/three@0.160.0/examples/jsm/controls/OrbitControls.js";

const S = 0.01;                        // map units → scene units
const H_TABLE = HOUSE_NO === "3" ? 28 : 75, H_FLOOR = 6;   // table top / floor table height (map units); Kasvihuone 2 has low tables, ~30 cm (kata)
const HANGING = HOUSE_NO === "2";
const H_UPPER = HANGING ? 159 : 150, H_UNDER = HANGING ? 131 : HOUSE_NO === "3" ? 12 : 28;   // Kasvihuone 3: the 4 upper and 2 lower kourut hang above the tables
// roof grid: in Kasvihuone 3 the amppelit hang about 1 m above a person's head (~2.75 m)
// and about 1 m above the top kourut (kata's photos)
const GRID_H = HANGING ? 282 : 290, AMP_HANG = HANGING ? 243 : 250;
const H_WALL = 180, H_RISE = 330;      // low side walls and the tall pointed roof (photos of Kasvihuone 3)

let ready = null, view = null;
// roof height above a point across the house (same curve as the ribs)
// the Tilaushuoneet (A = talo 1, B = talo 5) are low round tunnels (kata's photos),
// the greenhouses have low walls and a tall pointed roof
const BARE = HOUSE_NO === "6";        // Kasvihuone 4: a bare arched frame, no plastic on it
const TUNNEL = HOUSE_NO === "1" || HOUSE_NO === "5" || BARE;
const ROUND = HOUSE_NO === "4" || HOUSE_NO === "3";   // Kasvihuone 1 and 2 have round roofs too (kata, photos)
const roofY = x => {
  const u = Math.min(1, Math.abs(x - W / 2) / (W / 2));
  if (TUNNEL) return 30 + 185 * Math.sqrt(1 - u * u);            // ≈2.3 m at the top
  if (ROUND) return 30 + (HOUSE_NO === "3" ? 440 : 240) * Math.sqrt(1 - u * u);   // Kasvihuone 1 ≈2.9 m, Kasvihuone 2 ≈5 m at the top (a steep arch, kata)
  const t = 1 - u; return H_WALL + H_RISE * (0.55 * Math.sin(Math.PI / 2 * t) + 0.45 * t);
};
// keep something of height h (its top at y) under the roof at x
const under = (x, y, gap) => Math.min(y, roofY(x) - gap);

function heightOfLane(id, g) {
  let m;
  if (g.under) return H_UNDER;
  if ((m = /^KT-(\d)/.exec(id))) return 175 - (m[1] - 1) * 32;               // back wall, 3 levels on brackets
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
  // maker's mark carved into the underside of the floor (seen when the house is
  // turned upside down): a small "Kokkonen Design"
  {
    const c = document.createElement("canvas"); c.width = 1024; c.height = 160;
    const g = c.getContext("2d");
    g.font = "600 92px Georgia, 'Times New Roman', serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "rgba(20,24,20,0.6)"; g.fillText("Kokkonen Design", 515, 85);       // shadow inside the cut
    g.fillStyle = "rgba(214,218,204,0.85)"; g.fillText("Kokkonen Design", 510, 80);   // the cut, lighter than the dark underside
    const tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
    const mw = Math.min(W * 0.5, 320), mark = new THREE.Mesh(new THREE.PlaneGeometry(mw * S, mw * 160 / 1024 * S),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    mark.rotation.x = Math.PI / 2;                       // facing down
    mark.position.set(W / 2 * S, -2.05 * S, H / 2 * S);
    mark.userData.label = "Kokkonen Design"; scene.add(mark);
  }
  const film = new THREE.MeshLambertMaterial({ color: 0xdfe9f2, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const rib = new THREE.LineBasicMaterial({ color: 0x7d8a86 });
  const DH = Math.min(200, roofY(DOOR[0]) - 8, roofY(DOOR[1]) - 8);   // door height, lower in the small tunnels
  const prof = [];
  // the house's cross-section: low straight walls, then a gothic roof whose two
  // curved halves meet in a pointed ridge, like Kasvihuone 3 in the photos
  for (let i = 0; i <= 24; i++) {
    const x = W * i / 24, t = 1 - Math.abs(x - W / 2) / (W / 2);    // 0 at the walls, 1 at the ridge
    prof.push([x, roofY(x)]);
  }
  const fullProf = [[0, 0], ...prof, [W, 0]];
  const ribs = group("roof");
  for (let z = 0; z <= H + 1; z += Math.max(60, H / 14)) {
    const pts = fullProf.map(([x, y]) => new THREE.Vector3(x * S, y * S, z * S));
    if (!BARE) ribs.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), rib));
  }
  // Kasvihuone 4 is a bare frame: steel hoops, a rail low along each side
  // and one along the top, nothing else (kata's photos)
  if (BARE) {
    const steel = mat(0x8a9497), R = 1.6;
    const tube = (pts, r = R) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(8, pts.length * 3), r * S, 6), steel);
    for (let z = 0; z <= H + 1; z += H / 11) ribs.add(tube(fullProf.map(([x, y]) => new THREE.Vector3(x * S, y * S, z * S))));
    for (const x of [2, W - 2]) ribs.add(tube([new THREE.Vector3(x * S, 55 * S, 0), new THREE.Vector3(x * S, 55 * S, H * S)]));
    ribs.add(tube([new THREE.Vector3(W / 2 * S, roofY(W / 2) * S, 0), new THREE.Vector3(W / 2 * S, roofY(W / 2) * S, H * S)]));
  }
  // film over the roof and side walls
  if (!BARE) {
    const pos = [], idx = [];
    fullProf.forEach(([x, y]) => { pos.push(x * S, y * S, 0, x * S, y * S, H * S); });
    for (let i = 0; i < fullProf.length - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    ribs.add(new THREE.Mesh(g, film));
    // back wall (full) and front wall with the door gap
    const end = (z, door) => {
      const shape = new THREE.Shape(fullProf.map(([x, y]) => new THREE.Vector2(x * S, y * S)));
      if (door) { const h = new THREE.Path(); const [d0, d1] = door; h.moveTo(d0 * S, 0.001); h.lineTo(d1 * S, 0.001); h.lineTo(d1 * S, DH * S); h.lineTo(d0 * S, DH * S); shape.holes.push(h); }
      const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), film); m.position.z = z * S; ribs.add(m);
    };
    end(0, LAYOUT.exit || null); end(H, DOOR);
  }
  // door frame
  const doorM = mat(0x6b7a6a);
  if (!BARE) for (const x of DOOR) scene.add(at(box(6, DH, 6, 0x6b7a6a), x, DH / 2, H));
  if (!BARE) scene.add(at(box(DOOR[1] - DOOR[0], 6, 6, 0x6b7a6a), (DOOR[0] + DOOR[1]) / 2, DH, H));
  // exit door in the back wall (Kasvihuone 3, right corner)
  if (LAYOUT.exit) {
    const E = LAYOUT.exit, ex = group("roof");
    for (const x of E) ex.add(at(box(6, 200, 6, 0x6b7a6a), x, 100, 0));
    ex.add(at(box(E[1] - E[0], 6, 6, 0x6b7a6a), (E[0] + E[1]) / 2, 200, 0));
    const leaf = at(box(E[1] - E[0] - 8, 192, 3, 0xbfd3c4), (E[0] + E[1]) / 2, 98, 1);
    leaf.material.transparent = true; leaf.material.opacity = 0.55;
    leaf.userData.label = "Uloskäynti (takaovi)"; ex.add(leaf); pick.push(leaf);
  }

  // tables: legs + one top per section, coloured by what is planted
  const C_EMPTY = 0xeee6d3, C_TABLE = 0xd9c59a, C_LANE = 0xb9c2b4;
  const legs = group("tables");
  for (const t of TABLES) {
    const [x, y, w, h] = t.rect;
    if (t.floor) continue;
    const th = t.h3 ?? H_TABLE;
    for (const lx of [x + 4, x + w - 4]) for (const lz of [y + 4, y + h / 2, y + h - 4]) legs.add(at(box(4, th, 4, 0x8b8f86), lx, th / 2, lz));
    const sp = labelSprite(THREE, codeOf(t.id)); at(sp, x + w / 2, th + 40, t.dir === "v" ? y - 10 : y + h / 2); group("labels").add(sp);
  }
  // a planted table section: dark soil with rows of small flowers in the plant's colour
  // (instead of painting the whole table top), redrawn when the markings change
  const POT_SOIL = 0x6e5a43;
  const C_SOIL = 0x4b4f47, LEAF = new THREE.Color(0x5f9e48);   // grey-black soil so flower colours stand out
  const leafGeo = new THREE.SphereGeometry(4.2 * S, 7, 5), bloomGeo = new THREE.SphereGeometry(4.4 * S, 8, 6);
  const grow = (mesh, colour) => {
    const old = mesh.userData.flowers;
    if (old) { old.forEach(f => { f.parent.remove(f); f.dispose(); }); mesh.userData.flowers = null; }
    if (!colour) return;
    const { x, y, w, h, top } = mesh.userData.bed, STEP = 13;
    const nx = Math.max(1, Math.floor((w - 6) / STEP)), nz = Math.max(1, Math.floor((h - 6) / STEP)), n = nx * nz;
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: LEAF }), n);
    const blooms = new THREE.InstancedMesh(bloomGeo, new THREE.MeshLambertMaterial({ color: colour, emissive: colour.clone().multiplyScalar(0.45) }), n);   // a little glow keeps the colour bright in the shade
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++, k++) {
      const fx = x + (w - (nx - 1) * STEP) / 2 + i * STEP + Math.sin(k * 12.9) * 2, fz = y + (h - (nz - 1) * STEP) / 2 + j * STEP + Math.cos(k * 7.3) * 2;
      leaves.setMatrixAt(k, m4.makeTranslation(fx * S, (top + 6) * S, fz * S));
      blooms.setMatrixAt(k, m4.makeTranslation((fx + Math.sin(k) * 1.2) * S, (top + 11 + (k % 3)) * S, fz * S));
    }
    mesh.parent.add(leaves, blooms);
    mesh.userData.flowers = [leaves, blooms];
  };
  const spotColor = s => { const c = s.species && colorOf(s.species); return c ? new THREE.Color(c) : null; };

  for (const s of sections) {
    const g = GEOM[s.id];
    if (!g) continue;
    let mesh;
    if (s.kind === "table") {
      const [x, y, w, h] = g.rect;
      const own = TABLES.find(t => s.id.startsWith(t.id + "-"));
      const top = s.floor ? H_FLOOR : (own?.h3 ?? H_TABLE) - (s.part === "side" ? 3 : 0);
      mesh = at(box(w - 1, 5, h - 1, s.species ? C_TABLE : C_EMPTY), x + w / 2, top, y + h / 2);
      mesh.userData.bed = { x, y, w, h, top };
      group("tables").add(mesh);
    } else if (s.kind === "lane") {
      const [x, y, w, h] = g.rect;
      const z = under(x + w / 2, g.h3 ?? heightOfLane(s.id, g), 14), sy = stackedCentre(s.id);
      const cy = g.wallZ ?? (/^KT-/.test(s.id) ? 14 : ((HANGING && /^KE(-\d)?$/.test(s.id)) || (HOUSE_NO === "3" && /^K[EA]-\d$/.test(s.id))) ? H - 10 : (sy ?? y + h / 2));   // back-wall kourut and the KE shelf sit against their walls
      const [sw, sh] = g.size3 || [Math.max(w, 8), Math.max(h, 8)];
      mesh = at(box(sw, g.size3 ? 4 : 8, sh, C_LANE), g.at3 ? g.at3[0] : x + w / 2, z, g.at3 ? g.at3[1] : cy);
      group(g.under ? "under" : "lanes").add(mesh);
      // supports for the kourut above the tables
      if (HANGING && (g.under || heightOfLane(s.id, g) === H_UPPER)) { /* held by the wooden planks below */ } else if (!g.under && z === H_UPPER) for (const pz of [y + 20, y + h - 20]) group("lanes").add(at(box(2, H_UPPER - H_TABLE, 2, 0x9aa695), x + w / 2, (H_UPPER + H_TABLE) / 2, pz));
    } else {
      const [x, y] = g.pt;
      const r = (g.r || 12) * 0.9;
      const top = under(x, /^R\d/.test(s.id) ? GRID_H : 290, 8);   // where it hangs from
      const hang = Math.min(/^R\d/.test(s.id) ? AMP_HANG : 225, top - r - 18);
      // a hanging basket: white pot with the plant growing out of it (the plant
      // dome is the part you can point at; it takes the plant's colour)
      const dome = new THREE.SphereGeometry(r * 1.05 * S, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      const soil = new THREE.CylinderGeometry(r * 0.9 * S, r * 0.9 * S, 1 * S, 16).translate(0, -1.5 * S, 0);   // empty: just the soil surface inside the pot
      mesh = new THREE.Mesh(s.species ? dome : soil, mat(s.species ? 0x3f8a3a : POT_SOIL));
      mesh.userData.pot = { dome, soil };
      at(mesh, x, hang - r * 0.2, y);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98 * S, r * 0.62 * S, r * 0.95 * S, 16), mat(0xf3f1ea));
      pot.position.y = -r * 0.47 * S; mesh.add(pot);
      pot.userData = { id: s.id, potBody: true }; pick.push(pot);   // the pot can be pointed at too
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.98 * S, r * 0.12 * S, 6, 18), mat(0xffffff));
      rim.rotation.x = Math.PI / 2; mesh.add(rim);
      // three hanger strings from the rim up to one hook
      const hook = new THREE.Vector3(x * S, (hang + r * 1.6) * S, y * S);
      for (let k = 0; k < 3; k++) {
        const a3 = k * Math.PI * 2 / 3;
        group("amps").add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3((x + Math.cos(a3) * r * 0.98) * S, (hang - r * 0.2) * S, (y + Math.sin(a3) * r * 0.98) * S), hook]), rib));
      }
      group("amps").add(mesh);
      const str = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x * S, (hang + r * 1.6) * S, y * S), new THREE.Vector3(x * S, top * S, y * S)]), rib);
      group("amps").add(str);
    }
    const c = spotColor(s);
    if (mesh?.userData.bed) { if (s.species) mesh.material.color.setHex(C_SOIL); grow(mesh, s.species ? c || new THREE.Color(0xd9709a) : null); }
    else if (c && mesh) mesh.material.color = c;
    mesh.userData.id = s.id;
    pick.push(mesh);
  }
  // Kasvihuone 3: the blue heater in the front right corner, right of the door;
  // turned with its long side along the right wall; its duct rises and goes out
  // through the front wall beside the door (from kata's photo)
  if (HOUSE_NO === "2") {
    const heat = group("heater"), BLUE = 0x2f6fb3, DUCT = 0x9aa3a6;
    const hw = 60, hd = 110, hh = 95, hx = W - 20 - hw / 2, hz = H - 20 - hd / 2;
    const body = at(box(hw, hh, hd, BLUE), hx, hh / 2, hz);
    body.userData.label = "Lämmitin (sininen), edessä oikealla";
    heat.add(body); pick.push(body);
    heat.add(at(box(hw + 6, 6, hd + 6, 0x24507f), hx, hh + 3, hz));
    const r = 14, up = 160;
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, (up - hh) * S, 20), mat(DUCT));
    const pz = hz - 20;                              // pipe rises from the back half of the top
    heat.add(at(pipe, hx, (up + hh) / 2, pz));
    const out = H + 50 - pz;                         // out through the front wall
    const run = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, out * S, 20), mat(DUCT));
    run.rotation.x = Math.PI / 2;
    heat.add(at(run, hx, up, pz + out / 2));
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(r * S, 16, 12), mat(DUCT));
    heat.add(at(elbow, hx, up, pz));
  }
  // a heater given by the layout (Kasvihuone 2: yellow, front left), its duct
  // rising and running back under the roof
  if (LAYOUT.heater) {
    const { rect: [x, y, w, h], color, label } = LAYOUT.heater, heat = group("heater"), hh = 90;
    const body = at(box(w, hh, h, color), x + w / 2, hh / 2, y + h / 2);
    body.userData.label = label; heat.add(body); pick.push(body);
    const r = 13, up = 190, run = 220, DUCT = 0x8f989b;
    heat.add(at(new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, (up - hh) * S, 18), mat(DUCT)), x + w / 2, (up + hh) / 2, y + h / 2));
    const d = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, run * S, 18), mat(DUCT)); d.rotation.x = Math.PI / 2;
    heat.add(at(d, x + w / 2 + 20, up, y + h / 2 - run / 2));
  }
  // Kasvihuone 2: white wooden shelf towers on both sides of the middle path,
  // joined by a beam across the path that carries the garden signs
  if (LAYOUT.towers) {
    const WHITE = 0xf1efe8, T = group("tables"), TH = 230;
    const [a, b] = LAYOUT.towers, bz = a[1] + a[3] / 2;
    // the towers are part of the flat wall: two posts each beside the path
    for (const [x, , w] of LAYOUT.towers) for (const px of [x + 3, x + w - 3]) T.add(at(box(6, TH, 6, WHITE), px, TH / 2, bz));
    const beam = at(box(b[0] + b[2] - a[0], 8, 8, 0x6b4a33), (a[0] + b[0] + b[2]) / 2, TH + 6, bz);
    beam.userData.label = "Palkki kylteillä (Vegetable patch, Tomatoes, Garden)"; T.add(beam); pick.push(beam);
    // the white garden wall: posts and rails across the house from wall to wall,
    // open only at the middle path between the towers (kata's photo)
    const wallRun = (x0, x1) => {
      const n = Math.max(1, Math.round((x1 - x0) / 110));
      for (let i = 0; i <= n; i++) {
        const px = x0 + (x1 - x0) * i / n, ph = under(px, TH, 10);
        if (ph > 20) T.add(at(box(6, ph, 6, WHITE), px, ph / 2, bz));
      }
      // like the photo "mid section right shelf": two white rails at the top, an
      // aluminium kouru in the middle and three sloping felt-covered shelves
      // below, the same on both sides of the flat frame
      const ALU = 0xb7bfc2;
      for (let i = 0; i < n; i++) {
        const xa = x0 + (x1 - x0) * i / n, xb = x0 + (x1 - x0) * (i + 1) / n, cx = (xa + xb) / 2, len = xb - xa - 6;
        const fits = y => under(xa, y, 10) >= y && under(xb, y, 10) >= y;
        for (const ry of [TH, TH - 34]) if (fits(ry)) T.add(at(box(len + 6, 6, 6, WHITE), cx, ry, bz));
        for (const side of [-1, 1]) {
          if (fits(140)) T.add(at(box(len, 7, 12, ALU), cx, 140, bz + side * 10));
          for (const sy of [95, 70, 45]) if (fits(sy)) {
            const sh = at(box(len, 2, 12, WHITE), cx, sy, bz + side * 9);
            sh.rotation.x = side * 0.25;                // a narrow white shelf, sloping a little
            T.add(sh);
          }
        }
      }
    };
    const [s0, s1] = LAYOUT.wallSpan || [12, W - 12];   // only over the tables, the side walkways stay open
    wallRun(s0, a[0]); wallRun(b[0] + b[2], s1);
    [[0xb5442f, 0], [0x4f7f3c, 1], [0xb5442f, 2]].forEach(([c, i]) => T.add(at(box(46, 12, 2, c), (a[0] + b[0] + b[2]) / 2, TH - 12 - i * 16, bz)));
  }
  // Kasvihuone 2: the dark wooden frame over the herb table, with a slatted top
  // and the "Garden Herbs" sign (the two shelves are the YH lanes)
  if (LAYOUT.herb) {
    const [x, y, w, h] = LAYOUT.herb, WOOD = 0x5a3524, T = group("tables"), FH = 230;
    for (const px of [x + 4, x + w - 4]) for (const pz of [y + 4, y + 40]) T.add(at(box(6, FH, 6, WOOD), px, FH / 2, pz));
    for (const pz of [y + 4, y + 40]) T.add(at(box(w + 10, 6, 6, WOOD), x + w / 2, FH, pz));
    for (let i = 0; i < 6; i++) T.add(at(box(4, 5, 50, WOOD), x + 8 + i * (w - 16) / 5, FH + 5, y + 22));
    const sign = at(box(36, 22, 2, 0xe9e4d6), x + 26, FH - 18, y + 1);
    sign.userData.label = "Garden Herbs -kyltti"; T.add(sign); pick.push(sign);
  }
  // Kasvihuone 3: the table kourut rest on wooden planks laid across each table
  // (one for the 4 upper, one for the 2 lower kourut), hung from the roof on chains
  if (HANGING) {
    const WOOD2 = 0x9b6a3f, chain = new THREE.LineBasicMaterial({ color: 0x6f777a });
    for (const t of TABLES) {
      if (t.floor || t.dir !== "v" || t.lines === 0) continue;
      const [x, y, w, h] = t.rect, n = Math.max(3, Math.round(h / 220));
      for (let k = 0; k < n; k++) {
        const pz = y + 30 + (h - 60) * k / (n - 1);
        for (const [hy, grp] of [[H_UPPER - 8, "lanes"], [H_UNDER - 8, "under"]]) {
          const plank = at(box(w + 16, 4, 12, WOOD2), x + w / 2, hy, pz);
          plank.userData.label = "Puulankku, kantaa kukkakouruja"; group(grp).add(plank); pick.push(plank);
        }
        for (const cx of [x - 4, x + w + 4]) {
          const top = under(cx, GRID_H, 8);
          group("lanes").add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(cx * S, (H_UNDER - 10) * S, pz * S), new THREE.Vector3(cx * S, top * S, pz * S)]), chain));
        }
      }
    }
  }

  // Kasvihuone 3 back wall: a low concrete curb (the wooden posts and beams
  // were left out on kata's wish, they made the view busy)
  if (HOUSE_NO === "2") group("roof").add(at(box(W - 20, 14, 18, 0xc9c6bd), W / 2, 7, 10));

  // a 170 cm gardener for scale (1 map unit ≈ 1.07 cm, so 170 cm ≈ 160 units):
  // blond hair, the blue Alapihan Puutarha jacket with the logo on the back,
  // walking up and down the middle walkway and stopping to water the tables
  // on both sides with a kastelukannu
  let walker = null;
  {
    const P = group("person"), skin = 0xe8c4a0, shirt = 0x1f4fc4, pants = 0x3a3f45, HAIR = 0xe6c86e, CAN = 0x3f9b5a;
    let px = W / 2;
    const walks = TABLES.filter(t => t.dir === "v" && !t.floor).map(t => t.rect).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i + 1 < walks.length; i++) {          // middle of the walkway nearest the centre
      const mid = (walks[i][0] + walks[i][2] + walks[i + 1][0]) / 2;
      if (Math.abs(mid - W / 2) < Math.abs(px - W / 2) || px === W / 2) px = mid;
    }
    const cyl = (r, h, c, r2 = r) => new THREE.Mesh(new THREE.CylinderGeometry(r * S, r2 * S, h * S, 16), mat(c));
    const g = new THREE.Group(); P.add(g);              // the figure, in its own coordinates: feet at 0, facing −z
    const put = (m, x, y, z, parent = g) => { m.position.set(x * S, y * S, z * S); parent.add(m); return m; };
    const cap = (r, len, c) => new THREE.Mesh(new THREE.CapsuleGeometry(r * S, len * S, 4, 12), mat(c));
    const flat = (m, z) => { m.scale.z = z; return m; };
    // legs swing from the hips: thigh, shin and shoe
    const legs = [-5.5, 5.5].map(dx => {
      const hip = put(new THREE.Group(), dx, 88, 0);
      put(cap(5.2, 34, pants), 0, -21, 0, hip);
      put(cap(4.1, 34, pants), 0, -62, 0, hip);
      put(box(7.5, 4, 13, 0x1d1f22), 0, -86, -2.5, hip);
      return hip;
    });
    put(flat(cyl(10.5, 12, pants, 11), 0.7), 0, 92, 0);                                   // hips
    put(flat(cyl(12.5, 46, shirt, 10.5), 0.62), 0, 116, 0);                              // jacket: wide shoulders, narrower waist
    put(flat(new THREE.Mesh(new THREE.SphereGeometry(12.5 * S, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(shirt)), 0.62), 0, 138.5, 0).scale.y = 0.35;   // rounded shoulders
    put(cyl(5.2, 5, shirt), 0, 141, 0);                                                    // collar
    put(cyl(3.4, 7, skin), 0, 144, 0);                                                     // neck
    put(box(1, 44, 1, 0xffffff), 0, 116, -7.9);                                            // white zip at the front
    // arms hang from the shoulders: upper arm, forearm, hand
    const arms = [-14.5, 14.5].map(dx => {
      const sh = put(new THREE.Group(), dx, 136, 0);
      put(cap(3.7, 22, shirt), 0, -14, 0, sh);
      put(cap(3.2, 20, shirt), 0, -38, 0, sh);
      put(box(0.7, 42, 1, 0xe8eef8), dx < 0 ? -3.6 : 3.6, -26, 0, sh);                    // white sleeve stripe
      put(new THREE.Mesh(new THREE.SphereGeometry(3.3 * S, 10, 8), mat(skin)), 0, -53, 0, sh);   // hand
      return sh;
    });
    const headM = put(new THREE.Mesh(new THREE.SphereGeometry(9.5 * S, 20, 16), mat(skin)), 0, 154, 0);
    headM.scale.set(0.88, 1.1, 0.95);
    // long blond hair: a cap over the head and a fall down the back
    const hairCap = put(new THREE.Mesh(new THREE.SphereGeometry(9.9 * S, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(HAIR)), 0, 155.5, 0.8);
    hairCap.scale.set(0.9, 1.1, 1); hairCap.rotation.x = -0.35;
    // ponytail: a band at the back of the head and a tapered tail hanging down
    put(cyl(2.6, 2.5, 0x1f4fc4), 0, 155, 9.6).rotation.x = Math.PI / 2;
    const tail = put(cyl(3.2, 22, HAIR, 1.4), 0, 144, 12); tail.rotation.x = 0.25;
    // smiling face (the figure looks towards −z)
    for (const dx of [-3.1, 3.1]) put(new THREE.Mesh(new THREE.SphereGeometry(1.1 * S, 8, 6), mat(0x2b2b2b)), dx, 156, -8.4);
    const smile = put(new THREE.Mesh(new THREE.TorusGeometry(3 * S, 0.55 * S, 6, 16, Math.PI), mat(0xb5474f)), 0, 151.2, -8.5);
    smile.rotation.z = Math.PI;                          // the lower half of a ring = a smile
    for (const dx of [-5, 5]) put(new THREE.Mesh(new THREE.SphereGeometry(1.6 * S, 8, 6), new THREE.MeshLambertMaterial({ color: 0xf2a7a7, transparent: true, opacity: 0.6 })), dx, 152, -7.2);   // rosy cheeks
    // the watering can in the right hand
    const can = put(new THREE.Group(), 0, -55, -4, arms[1]);
    put(cyl(7, 14, CAN), 0, -8, 0, can);
    const spout = put(cyl(1.4, 18, CAN, 2.2), 0, -4, -12, can); spout.rotation.x = -1.0;
    put(cyl(2.6, 1.2, 0xcfd6d0), 0, 3, -19, can).rotation.x = -1.0;                       // rose
    const handle = put(new THREE.Mesh(new THREE.TorusGeometry(5 * S, 0.9 * S, 6, 16, Math.PI), mat(CAN)), 0, -1, 0, can); handle.rotation.y = Math.PI / 2;
    // water drops while watering
    const drops = [];
    for (let k = 0; k < 6; k++) { const d = put(new THREE.Mesh(new THREE.SphereGeometry(1.2 * S, 6, 4), new THREE.MeshBasicMaterial({ color: 0x6fb4e8 })), 0, 0, 0, P); d.visible = false; drops.push(d); }
    // the logo on the back of the jacket
    new THREE.TextureLoader().load("logo.png", tex => {
      tex.colorSpace = THREE.SRGBColorSpace;
      const logo = put(new THREE.Mesh(new THREE.PlaneGeometry(17 * S, 9.2 * S), new THREE.MeshBasicMaterial({ map: tex, transparent: true })), 0, 122, 8.1);
      logo.userData.label = "Puutarhuri, 170 cm · Alapihan Puutarhan takki"; pick.push(logo);
    });
    g.traverse(m => { if (m.isMesh) { m.userData.label = "Puutarhuri, 170 cm (mittakaavaksi) kastelukannun kanssa"; pick.push(m); } });

    // the walk: front → back → front along the walkway, stopping 4 times each way to water,
    // turning to the table on the left, then the right
    const z0 = LAYOUT.TOP + LAYOUT.LEN + 40, z1 = LAYOUT.TOP + 60, SPEED = 70;   // ≈ 0.75 m/s
    const stops = [0.2, 0.4, 0.6, 0.8], WATER = 2.6;
    const plan = [];                                      // [{ from, to, t }] segments; to === from means watering
    let t = 0;
    for (const [a, b] of [[z0, z1], [z1, z0]]) {
      let prev = a;
      for (const f of stops) {
        const z = a + (b - a) * f;
        plan.push({ from: prev, to: z, t0: t, t1: t += Math.abs(z - prev) / SPEED, dir: Math.sign(b - a) });
        plan.push({ from: z, to: z, t0: t, t1: t += WATER, dir: Math.sign(b - a), water: true });
        prev = z;
      }
      plan.push({ from: prev, to: b, t0: t, t1: t += Math.abs(b - prev) / SPEED, dir: Math.sign(b - a) });
      plan.push({ from: b, to: b, t0: t, t1: t += 0.8, dir: -Math.sign(b - a), turn: true });
    }
    const total = t;
    walker = now => {
      const tt = (now / 1000) % total, seg = plan.find(p => tt >= p.t0 && tt < p.t1) || plan[0];
      const f = (tt - seg.t0) / (seg.t1 - seg.t0), z = seg.from + (seg.to - seg.from) * f;
      g.position.set(px * S, 0, z * S);
      let face = seg.dir < 0 ? 0 : Math.PI;               // walking to the back faces −z
      const walking = !seg.water && !seg.turn;
      const sw = walking ? Math.sin(tt * 7) * 0.45 : 0;
      legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
      arms[0].rotation.x = -sw * 0.8;
      if (seg.water) {
        // turn towards one table for the first half, the other for the second
        const side = f < 0.5 ? 1 : -1, k = Math.sin(Math.min(1, (f < 0.5 ? f : f - 0.5) * 2) * Math.PI);
        face += side * (Math.PI / 2) * Math.min(1, k * 2);
        arms[1].rotation.x = 1.1 * k; can.rotation.x = -1.7 * k;   // arm forward, can tipped so the spout points down
        // drops falling from the rose in front of the figure
        g.updateMatrixWorld(true);
        const rose = new THREE.Vector3(0, 3 * S, -19 * S); can.localToWorld(rose);
        drops.forEach((d, k2) => { const ph = ((tt * 2.2 + k2 / drops.length) % 1); d.visible = k > 0.6; d.position.set(rose.x + (k2 % 3 - 1) * 0.02, rose.y - ph * 0.5, rose.z); });
      } else {
        arms[1].rotation.x = sw * 0.6; can.rotation.x = 0; drops.forEach(d => (d.visible = false));
      }
      if (seg.turn) face += Math.PI * f;
      g.rotation.y = face;
    };
  }
  // roof grid bars
  for (let [x1, y1, x2, y2] of LAYOUT.bars || []) {
    if (y1 === y2) {                                       // bars across: only where the roof is high enough
      while (roofY(x1) < GRID_H + 10) x1 += 4;
      while (roofY(x2) < GRID_H + 10) x2 -= 4;
    }
    const len = Math.hypot(x2 - x1, y2 - y1);
    const b = at(box(x1 === x2 ? 3 : len, 3, x1 === x2 ? len : 3, 0x7d8a86), (x1 + x2) / 2, GRID_H, (y1 + y2) / 2);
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
    tip.textContent = lit.userData.label || `${s.code} · ${s.name}${s.species ? " — " + s.species + (s.qty ? " × " + s.qty : "") : ""}`;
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
    // from in front of the door, far enough back to see the whole end of the
    // house, roof and all, and down the length of it (kata's chosen view)
    const top = roofY(W / 2), d = Math.max(W, top) * 1.1 + 80;
    controls.target.set(W / 2 * S, 60 * S, H / 2 * S);
    camera.position.set(W * 0.52 * S, (top + 150) * S, (H + d) * S);
    controls.update();
  };
  home();
  wrap.querySelector(".v3-home").onclick = home;
  // + / − buttons: move the camera towards / away from what it looks at
  wrap.querySelectorAll("[data-zoom]").forEach(btn => {
    btn.onclick = () => {
      const k = btn.dataset.zoom === "in" ? 0.8 : 1.25;
      const off = camera.position.clone().sub(controls.target).multiplyScalar(k);
      if (off.length() < 0.5 || off.length() > 60) return;
      camera.position.copy(controls.target).add(off); controls.update();
    };
  });
  let running = false;
  const loop = now => { if (!running) return; walker?.(now ?? performance.now()); controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop); };
  return {
    scene, THREE, walker,
    start() { running = true; resize(); loop(); },
    stop() { running = false; },
    refresh() {   // colours after new markings
      for (const m of pick) {
        if (!m.userData.id) continue;
        const s = byId(m.userData.id); if (!s) continue;
        const c = spotColor(s);
        if (m.userData.potBody) continue;
        if (m.userData.pot) { m.material.color = c || new THREE.Color(s.species ? 0x3f8a3a : POT_SOIL); m.geometry = s.species ? m.userData.pot.dome : m.userData.pot.soil; continue; }
        if (m.userData.bed) { m.material.color.setHex(s.species ? C_SOIL : C_EMPTY); grow(m, s.species ? c || new THREE.Color(0xd9709a) : null); continue; }
        m.material.color = c || new THREE.Color(s.kind === "plants" ? (s.species ? 0x2f6b3a : 0xf3f1ea) : s.kind === "lane" ? C_LANE : (s.species ? C_TABLE : C_EMPTY));
      }
    },
  };
}

/* Small preview above the 3D button: the same model, turning slowly. */
let preview = null, previewOn = false;
async function ensureView() {
  if (view) return view;
  ready ||= Promise.all([import(THREE_URL), import(ORBIT_URL)]);
  const [THREE, { OrbitControls }] = await ready;
  view ||= build(THREE, OrbitControls);
  return view;
}
export async function preview3D(show) {
  const pop = document.getElementById("pop3d");
  previewOn = show;
  if (!show) { pop.hidden = true; return; }
  pop.hidden = false;
  try {
    const v = await ensureView();
    if (!previewOn) return;
    pop.querySelector(".p3-status").textContent = "";
    if (!preview) {
      const { THREE } = v;
      const r = new THREE.WebGLRenderer({ antialias: true });
      r.setPixelRatio(Math.min(2, devicePixelRatio));
      r.setSize(pop.clientWidth, pop.clientWidth * 0.68, false);
      pop.querySelector(".p3-canvas").appendChild(r.domElement);
      const cam = new THREE.PerspectiveCamera(42, 1 / 0.68, 0.05, 200);
      preview = { r, cam, t0: performance.now() };
    }
    v.refresh();
    const { r, cam } = preview, cx = W / 2 * S, cz = H / 2 * S, rad = Math.max(W, H) * 1.3 * S;
    const step = now => {
      if (!previewOn) return;
      const a = 0.9 + (now - preview.t0) / 4000;       // one turn in about 25 s
      cam.position.set(cx + Math.sin(a) * rad, 640 * S, cz + Math.cos(a) * rad);
      cam.lookAt(cx, 120 * S, cz);
      v.walker?.(now); r.render(v.scene, cam);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  } catch (e) {
    pop.querySelector(".p3-status").textContent = "3D-esikatselua ei voitu ladata.";
  }
}

export async function open3D() {
  const wrap = document.getElementById("view3d");
  wrap.hidden = false;
  document.body.classList.add("v3-open");
  try {
    if (!view) {
      wrap.querySelector(".v3-status").textContent = "Ladataan 3D-näkymää…";
      await ensureView();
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
