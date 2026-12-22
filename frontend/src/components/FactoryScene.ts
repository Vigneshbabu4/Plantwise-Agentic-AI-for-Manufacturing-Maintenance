import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export function factory(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-6, 6, 5, -5, 0.1, 70);
  const navy = 0x143151,
    blue = 0x1657ba,
    slate = 0x486783,
    steel = 0xa3bbcf,
    white = 0xe6f0f7,
    orange = 0xff710c,
    black = 0x112234,
    chrome = 0xc6d4e4;
  const mats = new Map<number, T.MeshStandardMaterial>();
  const geos = new Map<string, T.BufferGeometry>();
  function group(p: T.Object3D, x: number, y: number, z: number) {
    const g = new T.Group();
    g.position.set(x, y, z);
    p.add(g);
    return g;
  }
  function mesh(
    p: T.Object3D,
    x: number,
    y: number,
    z: number,
    c: number,
    key: string,
    make: () => T.BufferGeometry,
  ) {
    if (!mats.has(c))
      mats.set(
        c,
        new T.MeshStandardMaterial({
          color: c,
          roughness: 0.48,
          metalness: c === chrome ? 0.38 : 0.1,
        }),
      );
    if (!geos.has(key)) geos.set(key, make());
    const m = new T.Mesh(geos.get(key)!, mats.get(c)!);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    p.add(m);
    return m;
  }
  function box(
    p: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    r = 0,
  ) {
    const m = mesh(p, x, y, z, c, r ? [w, h, d, r].join("/") : "box", () =>
      r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(),
    );
    if (!r) m.scale.set(w, h, d);
    return m;
  }
  function cyl(
    p: T.Object3D,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    c: number,
    axis = "y",
  ) {
    const m = mesh(
      p,
      x,
      y,
      z,
      c,
      "cylinder",
      () => new T.CylinderGeometry(1, 1, 1, 32),
    );
    m.scale.set(r, h, r);
    if (axis === "z") m.rotation.x = Math.PI / 2;
    if (axis === "x") m.rotation.z = Math.PI / 2;
    return m;
  }
  scene.add(new T.HemisphereLight(0xf7fbff, 0xb3c4dc, 1.85));
  const key = new T.DirectionalLight(0xfff6ed, 2.35);
  key.position.set(4, 10, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -7,
    right: 7,
    bottom: -7,
    top: 7,
    near: 0.5,
    far: 26,
  });
  key.shadow.normalBias = 0.018;
  key.shadow.bias = -0.00025;
  const rim = new T.DirectionalLight(0xddeeff, 2);
  rim.position.set(-5, 6, -4);
  scene.add(key, rim);
  const root = group(scene, 0, 0, 0);
  // Raised steel deck and recessed panel seams
  box(root, 0, -0.38, 0, 8.85, 0.34, 5.95, navy, 0.13);
  box(root, 0, -0.18, 0, 9, 0.32, 6.1, steel, 0.1);
  box(root, 0, -0.045, 0, 8.96, 0.09, 6.05, 0xd3e1ed, 0.04);
  for (let j = -4; j <= 4; j++)
    box(root, j, 0.002, 0, 0.014, 0.006, 5.96, steel);
  for (let j = -2; j <= 2; j++)
    box(root, 0, 0.002, j, 8.86, 0.006, 0.014, steel);
  for (const x of [-3.9, -3, -2.1, 2.1, 3, 3.9])
    box(root, x, -0.16, 3.055, 0.42, 0.07, 0.014, white);
  for (let j = 0; j < 9; j++)
    box(
      root,
      -0.92 + j * 0.23,
      -0.16,
      3.055,
      0.13,
      0.19,
      0.015,
      j % 2 ? navy : orange,
    ).rotation.z = -0.38;
  function beacon(p: T.Group, x: number, y: number, z: number) {
    cyl(p, x, y + 0.24, z, 0.045, 0.48, black);
    [navy, 0xfe5b26, navy, 0xfaaa1b, navy, 0x0ad39a, navy].forEach((c, j) =>
      cyl(p, x, y + 0.49 + j * 0.095, z, 0.092, j % 2 ? 0.15 : 0.045, c),
    );
  }
  // Enclosed machining station
  const cnc = group(root, 2.27, 0, -1.06);
  box(cnc, 0, 0.22, 0, 3.32, 0.42, 2.46, navy, 0.07);
  box(cnc, 0, 1.61, 0, 3.5, 2.54, 2.55, white, 0.09);
  box(cnc, 0, 2.87, 0, 3.52, 0.18, 2.57, navy, 0.045);
  box(cnc, -0.29, 1.65, 1.275, 2.5, 2.41, 0.1, blue, 0.04);
  for (const x of [-0.87, 0.29]) {
    box(cnc, x, 1.79, 1.34, 1.09, 1.98, 0.06, navy, 0.045);
    box(cnc, x, 1.88, 1.383, 0.92, 1.49, 0.045, 0x255272, 0.03);
    box(cnc, x, 2.38, 1.408, 0.91, 0.14, 0.012, 0x33648a);
    box(
      cnc,
      x + (x < 0 ? 0.34 : -0.34),
      1.65,
      1.47,
      0.052,
      0.65,
      0.09,
      chrome,
      0.02,
    );
  }
  box(cnc, -0.29, 0.55, 1.35, 2.42, 0.09, 0.045, orange);
  box(cnc, 1.29, 1.91, 1.4, 0.71, 1.17, 0.28, navy, 0.055);
  box(cnc, 1.29, 2.07, 1.55, 0.57, 0.59, 0.03, 0x39b5ef);
  for (let j = 0; j < 4; j++)
    box(
      cnc,
      1.1 + j * 0.115,
      1.91 + j * 0.037,
      1.57,
      0.07,
      0.14 + j * 0.075,
      0.02,
      white,
    );
  [0x13c993, white, 0xff4826].forEach((c, j) =>
    cyl(cnc, 1.09 + j * 0.19, 1.53, 1.56, 0.062, 0.07, c, "z"),
  );
  box(cnc, 1.759, 1.6, 0, 0.03, 2.17, 2.1, steel);
  box(cnc, 1.78, 1.6, 0, 0.03, 2.1, 2.03, white);
  for (let j = 0; j < 8; j++)
    box(cnc, 1.81, 1.79 + j * 0.085, 0, 0.035, 0.043, 1.26, slate);
  box(cnc, 1.813, 0.68, 0, 0.04, 0.23, 2.04, blue);
  for (const x of [-0.88, 0.35]) {
    box(cnc, x, 2.98, -0.24, 1, 0.1, 1.1, slate, 0.04);
    for (let j = 0; j < 7; j++)
      box(cnc, x, 3.04, -0.65 + j * 0.137, 0.84, 0.04, 0.065, navy);
  }
  beacon(cnc, 1.42, 2.95, 0.88);
  // Roller conveyor, end drums and indexed pallets
  const belt = group(root, 0, 0, 1.88);
  for (const x of [-3.51, -1.18, 1.18, 3.51])
    for (const z of [-0.49, 0.49]) {
      box(belt, x, 0.49, z, 0.14, 0.92, 0.15, slate);
      box(belt, x, 0.06, z, 0.35, 0.11, 0.3, navy, 0.025);
      box(belt, x, 0.57, z, 0.045, 0.8, 0.166, chrome);
    }
  for (const z of [-0.64, 0.64]) {
    box(belt, 0, 0.9, z, 8.48, 0.33, 0.13, navy, 0.035);
    box(belt, 0, 1.03, z, 8.42, 0.04, 0.14, steel);
    for (let j = 0; j < 15; j++)
      cyl(belt, -4 + j * 0.57, 0.9, z, 0.042, 0.16, chrome, "z");
  }
  for (let j = 0; j <= 36; j++)
    cyl(belt, -4.14 + j * 0.23, 1, 0, 0.104, 1.2, j % 3 ? chrome : steel, "z");
  const pallets = Array.from({ length: 4 }, () => {
    const p = group(belt, 0, 1.11, 0);
    box(p, 0, 0.07, 0, 0.94, 0.14, 0.94, slate, 0.025);
    box(p, 0, 0.32, 0, 0.83, 0.39, 0.8, blue, 0.04);
    for (const x of [-0.28, 0, 0.28])
      box(p, x, 0.32, 0.408, 0.05, 0.37, 0.045, navy);
    box(p, 0, 0.545, 0, 0.9, 0.078, 0.88, 0x488cec, 0.018);
    box(p, 0.42, 0.32, 0, 0.018, 0.17, 0.36, white);
    return p;
  });
  // Safety rails and service cabinet
  for (const x of [-4.15, -2.75, -1.35, 0.05])
    cyl(root, x, 0.61, -2.67, 0.05, 1.22, orange);
  for (const y of [0.52, 1.19])
    cyl(root, -2.05, y, -2.67, 0.048, 4.27, orange, "x");
  for (const z of [-2.64, -1.19, 0.26])
    cyl(root, -4.15, 0.61, z, 0.05, 1.22, orange);
  for (const y of [0.52, 1.19])
    cyl(root, -4.15, y, -1.19, 0.05, 2.93, orange, "z");
  box(root, -3.48, 0.72, -1.73, 0.9, 1.42, 1, white, 0.055);
  box(root, -3.48, 1.46, -1.73, 0.94, 0.1, 1.04, navy);
  for (let j = 0; j < 5; j++)
    box(root, -3.48, 0.31 + j * 0.087, -1.21, 0.55, 0.044, 0.025, slate);
  beacon(root, -3.47, 1.47, -1.7);
  // Shoulder, elbow and wrist rotate about fixed local hinge axes
  const base = group(root, -1.83, 0, -0.28);
  box(base, 0, 0.105, 0, 2.09, 0.2, 2.07, slate, 0.06);
  for (const x of [-0.85, 0.85])
    for (const z of [-0.85, 0.85]) cyl(base, x, 0.23, z, 0.083, 0.085, chrome);
  cyl(base, 0, 0.34, 0, 0.92, 0.27, navy);
  cyl(base, 0, 0.6, 0, 0.77, 0.29, orange);
  cyl(base, 0, 0.78, 0, 0.74, 0.09, black);
  const turret = group(base, 0, 0.83, 0);
  cyl(turret, 0, 0.18, 0, 0.71, 0.36, orange);
  box(turret, 0, 0.5, 0, 1.04, 0.78, 0.97, orange, 0.15);
  function hinge(p: T.Group, r: number, d: number) {
    cyl(p, 0, 0, 0, r, d, orange, "z");
    for (const sign of [-1, 1]) {
      cyl(p, 0, 0, sign * (d / 2 + 0.04), r * 0.77, 0.1, navy, "z");
      cyl(p, 0, 0, sign * (d / 2 + 0.1), r * 0.51, 0.055, slate, "z");
      cyl(p, 0, 0, sign * (d / 2 + 0.14), r * 0.31, 0.044, chrome, "z");
      for (let j = 0; j < 6; j++)
        cyl(
          p,
          Math.cos((j * Math.PI) / 3) * r * 0.63,
          Math.sin((j * Math.PI) / 3) * r * 0.63,
          sign * (d / 2 + 0.1),
          0.028,
          0.036,
          white,
          "z",
        );
    }
  }
  const shoulder = group(turret, 0, 0.81, 0);
  hinge(shoulder, 0.62, 1.26);
  box(shoulder, 0, 1.32, 0, 0.77, 2.64, 0.83, orange, 0.145);
  box(shoulder, 0, 1.39, 0.415, 0.42, 1.52, 0.043, 0xe45508, 0.02);
  box(shoulder, -0.47, 1.4, 0, 0.21, 1.56, 0.46, navy, 0.07);
  cyl(shoulder, -0.47, 2.22, 0, 0.096, 0.86, chrome);
  const elbow = group(shoulder, 0, 2.62, 0);
  hinge(elbow, 0.51, 1.08);
  box(elbow, 1.42, 0, 0, 2.91, 0.59, 0.69, orange, 0.12);
  box(elbow, 1.52, 0.34, 0, 1.73, 0.12, 0.45, navy, 0.04);
  for (let j = 0; j < 4; j++)
    box(elbow, 0.74 + j * 0.13, 0, 0.35, 0.063, 0.28, 0.022, navy).rotation.z =
      -0.3;
  const cable = new T.CatmullRomCurve3([
    new T.Vector3(-0.42, 0.13, 0),
    new T.Vector3(-0.32, 0.69, 0),
    new T.Vector3(0.32, 0.78, 0),
    new T.Vector3(1, 0.37, 0),
  ]);
  mesh(
    elbow,
    0,
    0,
    0,
    black,
    "hose",
    () => new T.TubeGeometry(cable, 24, 0.068, 8, false),
  );
  const wrist = group(elbow, 2.94, 0, 0);
  hinge(wrist, 0.37, 0.8);
  cyl(wrist, 0, -0.46, 0, 0.24, 0.4, navy);
  cyl(wrist, 0, -0.69, 0, 0.21, 0.14, chrome);
  box(wrist, 0, -0.84, 0, 0.82, 0.2, 0.47, black, 0.04);
  for (const x of [-0.33, 0.33])
    box(wrist, x, -1.05, 0, 0.12, 0.35, 0.35, chrome, 0.03);
  let angle = 0.59,
    time = 0,
    prev = 0,
    frame = 0,
    visible = true,
    playing = false;
  function draw() {
    const phase = time * 0.89;
    turret.rotation.y = -0.55 + 0.23 * Math.cos(phase);
    shoulder.rotation.z = 0.38 + 0.12 * Math.cos(phase);
    elbow.rotation.z = -shoulder.rotation.z - 0.17 - 0.18 * Math.sin(phase);
    wrist.rotation.z = 0.17 + 0.18 * Math.sin(phase);
    pallets.forEach((p, j) => {
      p.position.x = ((time * 0.59 + j * 2.28 + 0.7) % 9.12) - 4.56;
      p.scale.setScalar(
        T.MathUtils.smoothstep(4.56 - Math.abs(p.position.x), 0, 0.72),
      );
    });
    camera.position.set(14 * Math.sin(angle), 9.6, 14 * Math.cos(angle));
    camera.lookAt(0, 1.65, 0);
    renderer.render(scene, camera);
  }
  function animate(t: number) {
    if (!playing || !visible) return;
    if (t - prev >= 40) {
      time += Math.min(t - prev, 90) / 1000;
      prev = t;
      draw();
    }
    frame = requestAnimationFrame(animate);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (visible && playing) frame = requestAnimationFrame(animate);
  }
  const resize = new ResizeObserver(() => {
    if (!canvas.clientWidth) return;
    const aspect = canvas.clientWidth / canvas.clientHeight;
    const h = Math.max(8.9, 11.6 / aspect);
    Object.assign(camera, {
      left: (-h * aspect) / 2,
      right: (h * aspect) / 2,
      top: h / 2,
      bottom: -h / 2,
    });
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(1.6, window.devicePixelRatio));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    draw();
  });
  resize.observe(canvas);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  });
  observer.observe(canvas);
  return {
    play(on: boolean) {
      playing = on;
      update();
    },
    turn(delta: number) {
      angle += delta;
      draw();
    },
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      observer.disconnect();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      key.shadow.dispose();
      renderer.dispose();
    },
  };
}
