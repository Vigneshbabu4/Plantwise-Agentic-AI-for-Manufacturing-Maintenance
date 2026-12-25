import { factoryFloor } from "./FactoryFloor";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

type Item = { id: string; kind: string; color: string };
const navy = 0x233b54,
  blue = 0x1662bd,
  steel = 0x98adbf,
  white = 0xe1eaf1,
  dark = 0x142436,
  orange = 0xff841c,
  chrome = 0xc3d5e3;
const pi = Math.PI;
export function build(kind: string, part: boolean) {
  const g = new T.Group();
  function add(
    geo: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    c: number,
  ) {
    const m = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({
        color: c,
        metalness: c === steel || c === chrome ? 0.48 : 0.15,
        roughness: 0.44,
      }),
    );
    m.position.set(x, y, z);
    g.add(m);
    return m;
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
  ) {
    return add(
      new RoundedBoxGeometry(w, h, d, 1, Math.min(0.055, w / 5, h / 5, d / 5)),
      x,
      y,
      z,
      c,
    );
  }
  function cyl(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    c: number,
    axis = "y",
    sides = 36,
  ) {
    const m = add(new T.CylinderGeometry(r, r, h, sides), x, y, z, c);
    if (axis === "x") m.rotation.z = pi / 2;
    if (axis === "z") m.rotation.x = pi / 2;
    return m;
  }
  function ring(
    x: number,
    y: number,
    z: number,
    r: number,
    t: number,
    c: number,
  ) {
    return add(new T.TorusGeometry(r, t, 12, 48), x, y, z, c);
  }
  function bolts(x: number, y: number, z: number, r: number, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * pi) / n;
      cyl(
        x + r * Math.sin(a),
        y + r * Math.cos(a),
        z,
        0.042,
        0.055,
        chrome,
        "z",
        6,
      );
    }
  }
  function screen(x: number, y: number, z: number) {
    box(x, y, z, 0.48, 0.73, 0.19, navy);
    box(x, y + 0.12, z + 0.1, 0.37, 0.29, 0.03, 0x49ccdf);
    for (let i = 0; i < 3; i++)
      cyl(
        x + (i - 1) * 0.125,
        y - 0.17,
        z + 0.12,
        0.046,
        0.05,
        [orange, white, 0x25ce94][i],
        "z",
      );
  }
  function pipe(points: number[][], r: number, c: number) {
    add(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
        52,
        r,
        12,
        false,
      ),
      0,
      0,
      0,
      c,
    );
  }
  if (part) {
    const k = kind.toLowerCase().trim();
    if (/bearing|gasket|seal|belt/.test(k)) {
      const belt = k.endsWith("belt");
      const annulus = (r: number, t: number, depth: number, c: number) => {
        const s = new T.Shape();
        s.absarc(0, 0, r, 0, 2 * pi, false);
        const hole = new T.Path();
        hole.absarc(0, 0, r - t, 0, 2 * pi, true);
        s.holes.push(hole);
        const m = add(
          new T.ExtrudeGeometry(s, {
            depth,
            bevelThickness: 0.018,
            bevelSize: 0.018,
            bevelSegments: 2,
            curveSegments: 42,
          }),
          0,
          0,
          -depth / 2,
          c,
        );
        if (belt) m.scale.x = 1.6;
      };
      annulus(
        1,
        k.endsWith("gasket") ? 0.25 : 0.115,
        belt ? 0.35 : 0.24,
        belt || k.endsWith("seal") ? dark : steel,
      );
      if (belt) {
        for (let i = 0; i < 48; i++) {
          const a = (i * pi) / 24;
          const tooth = box(
            1.38 * Math.cos(a),
            0.854 * Math.sin(a),
            0,
            0.086,
            0.083,
            0.31,
            navy,
          );
          tooth.rotation.z = Math.atan2(1.6 * Math.sin(a), Math.cos(a));
        }
      }
      if (k.endsWith("bearing")) {
        annulus(0.49, 0.13, 0.28, chrome);
        for (let i = 0; i < 12; i++)
          add(
            new T.SphereGeometry(0.183, 22, 16),
            0.69 * Math.cos((i * pi) / 6),
            0.69 * Math.sin((i * pi) / 6),
            0,
            chrome,
          );
      }
      if (k.endsWith("seal")) ring(0, 0, 0.07, 0.81, 0.09, orange);
      if (k.endsWith("gasket")) bolts(0, 0, 0.14, 0.87, 10);
    } else if (k.endsWith("fan")) {
      ring(0, 0, 0, 1, 0.06, navy);
      cyl(0, 0, 0, 0.26, 0.4, steel, "z");
      for (let i = 0; i < 8; i++) {
        const a = (i * pi) / 4;
        const b = box(
          0.59 * Math.cos(a),
          0.59 * Math.sin(a),
          0,
          0.67,
          0.21,
          0.07,
          blue,
        );
        b.rotation.order = "ZXY";
        b.rotation.z = a + 0.25;
        b.rotation.x = 0.6;
      }
    } else if (/probe|sensor|fuse|coupling|connector/.test(k)) {
      const r = k.endsWith("coupling")
        ? 0.64
        : k.endsWith("probe")
          ? 0.12
          : 0.3;
      cyl(0, 0, 0, r, 2, chrome, "x");
      for (const x of [-0.67, 0.67])
        cyl(
          x,
          0,
          0,
          r + 0.07,
          0.44,
          k.endsWith("fuse") ? orange : steel,
          "x",
          k.endsWith("probe") ? 6 : 32,
        );
      if (!k.endsWith("fuse")) cyl(0.22, 0, 0, r + 0.11, 0.26, blue, "x", 8);
      if (/sensor|probe|connector/.test(k))
        cyl(0.98, 0, 0, 0.14, 0.44, navy, "x");
    } else if (k.endsWith("filter")) {
      cyl(0, 0, 0, 0.58, 1.6, white);
      for (let i = 0; i < 36; i++)
        cyl(
          0.59 * Math.cos((i * pi) / 18),
          0,
          0.59 * Math.sin((i * pi) / 18),
          0.035,
          1.58,
          0xf3bd64,
        );
      for (const y of [-0.81, 0.81]) cyl(0, y, 0, 0.69, 0.13, navy);
      cyl(0, 0.89, 0, 0.29, 0.08, dark);
    } else if (k.endsWith("cable")) {
      pipe(
        [
          [-1, 0, 0],
          [-0.6, 0.7, 0],
          [0.6, 0.65, 0],
          [0.75, -0.46, 0],
          [-0.5, -0.63, 0],
          [-0.73, 0.37, 0.3],
          [0.95, 0.1, 0.4],
        ],
        0.09,
        dark,
      );
      cyl(1, 0.1, 0.4, 0.13, 0.32, orange, "x");
    } else if (/mount|bracket/.test(k)) {
      box(0, 0, 0, 2, 0.18, 1, steel);
      box(0, 0.6, -0.4, 2, 1.3, 0.19, blue);
      for (const x of [-0.7, 0.7]) {
        cyl(x, 0.11, 0.21, 0.1, 0.09, navy, "y", 6);
        cyl(x, 0.92, -0.3, 0.12, 0.04, dark, "z");
      }
    } else {
      box(0, 0, 0, 1.55, 1.18, 0.84, navy);
      box(0, 0, 0.45, 1.4, 1, 0.13, white);
      if (k.endsWith("controller")) screen(0, 0, 0.57);
      else if (k.endsWith("switch")) cyl(0, 0, 0.6, 0.28, 0.31, orange, "z");
      else if (k.endsWith("relay")) box(0, 0, 0.58, 0.75, 0.66, 0.24, blue);
      for (let i = -2; i <= 2; i++) {
        box(i * 0.28, -0.65, 0, 0.21, 0.27, 0.52, orange);
        cyl(i * 0.28, -0.66, 0.28, 0.06, 0.06, steel, "z", 6);
      }
    }
  } else {
    box(0, 0.1, 0, 3.5, 0.2, 2.15, navy);
    for (const x of [-1.5, 1.5])
      for (const z of [-0.86, 0.86])
        cyl(x, 0.22, z, 0.065, 0.05, steel, "y", 6);
    switch (kind.toLowerCase().trim()) {
      case "motor":
        box(0, 0.35, 0, 2.15, 0.28, 1.32, steel);
        cyl(0, 1, 0, 0.73, 2.16, blue, "x");
        for (let i = 0; i < 22; i++) {
          const a = (i * pi) / 11;
          box(
            0,
            1 + 0.74 * Math.cos(a),
            0.74 * Math.sin(a),
            1.7,
            0.13,
            0.055,
            blue,
          ).rotation.x = a;
        }
        for (const x of [-1, 1]) cyl(x, 1, 0, 0.78, 0.18, navy, "x");
        cyl(1.15, 1, 0, 0.43, 0.24, chrome, "x");
        cyl(1.55, 1, 0, 0.19, 0.77, steel, "x");
        box(-0.23, 1.86, 0, 0.86, 0.38, 0.78, blue);
        box(-0.23, 2.07, 0, 0.93, 0.06, 0.85, steel);
        box(-0.2, 1, 0.81, 0.65, 0.34, 0.04, white);
        break;
      case "cnc":
        box(0, 1.37, 0, 3.28, 2.27, 1.84, white);
        box(0, 0.48, 0, 3.34, 0.46, 1.9, blue);
        for (const x of [-0.88, 0.29]) {
          box(x, 1.55, 0.96, 1.12, 1.66, 0.1, steel);
          box(x, 1.73, 1.03, 0.92, 0.94, 0.07, dark);
          box(x, 1.77, 1.07, 0.75, 0.72, 0.02, 0x255674);
          box(x + (x < 0 ? 0.48 : -0.48), 1.5, 1.12, 0.05, 0.6, 0.12, orange);
        }
        screen(1.27, 1.72, 1);
        box(1.66, 1.3, 0, 0.06, 1.65, 1.41, blue);
        for (let i = 0; i < 8; i++)
          box(1.71, 0.84 + i * 0.1, 0, 0.04, 0.04, 0.96, navy);
        break;
      case "hydraulic press":
        for (const x of [-1.25, 1.25]) {
          box(x, 1.53, 0, 0.42, 2.6, 1.22, blue);
          cyl(x * 0.75, 1.69, 0.39, 0.077, 2.34, chrome);
        }
        box(0, 2.99, 0, 3.15, 0.52, 1.44, blue);
        cyl(0, 2.63, 0, 0.51, 1.34, navy);
        cyl(0, 2, 0, 0.31, 0.7, chrome);
        box(0, 1.71, 0, 2.11, 0.26, 1.25, orange);
        box(0, 0.65, 0, 2.52, 0.46, 1.55, steel);
        box(0, 0.96, 0, 1.22, 0.2, 0.83, navy);
        for (let i = -4; i <= 4; i++)
          box(i * 0.21, 1.71, 0.64, 0.085, 0.25, 0.025, dark).rotation.z =
            -0.35;
        screen(1.36, 1.54, 0.71);
        break;
      case "conveyor":
        for (const x of [-1.32, 1.32])
          for (const z of [-0.66, 0.66]) box(x, 0.65, z, 0.13, 1, 0.13, blue);
        for (const z of [-0.72, 0.72]) box(0, 1.12, z, 3.55, 0.25, 0.14, blue);
        for (let i = -7; i <= 7; i++)
          cyl(i * 0.227, 1.16, 0, 0.108, 1.41, chrome, "z");
        for (const x of [-0.85, 0.45]) {
          box(x, 1.52, 0, 0.76, 0.51, 0.83, 0xdd9e54);
          box(x, 1.53, 0, 0.14, 0.53, 0.85, 0xffdc91);
        }
        break;
      case "pump":
        cyl(-0.79, 0.82, 0, 0.51, 1.27, blue, "x");
        box(-0.8, 0.34, 0, 1.1, 0.26, 0.85, steel);
        cyl(0, 0.82, 0, 0.33, 0.57, orange, "x");
        cyl(0.75, 0.92, 0, 0.72, 0.9, blue, "z");
        cyl(0.75, 0.92, 0.64, 0.32, 0.55, steel, "z");
        cyl(0.75, 0.92, 0.9, 0.47, 0.12, navy, "z");
        cyl(0.75, 0.92, 0.97, 0.25, 0.03, dark, "z");
        bolts(0.75, 0.92, 1, 0.38);
        cyl(0.93, 1.67, 0, 0.24, 0.8, blue);
        cyl(0.93, 2.08, 0, 0.38, 0.13, steel);
        break;
      case "compressor":
        cyl(0, 0.9, 0, 0.66, 2.65, blue, "x");
        for (const x of [-1.32, 1.32]) {
          add(new T.SphereGeometry(0.66, 36, 18), x, 0.9, 0, blue).scale.x =
            0.46;
          box(x * 0.78, 0.31, 0, 0.22, 0.3, 0.76, steel);
        }
        box(0, 1.57, 0, 2.32, 0.14, 0.8, navy);
        for (const x of [-0.7, 0.1])
          for (let i = 0; i < 7; i++)
            cyl(
              x,
              1.68 + i * 0.1,
              0,
              i % 2 ? 0.33 : 0.38,
              0.1,
              i % 2 ? dark : steel,
            );
        pipe(
          [
            [-0.7, 2.33, 0],
            [-0.7, 2.62, 0],
            [0.75, 2.58, 0],
            [1.05, 1.48, 0],
          ],
          0.06,
          orange,
        );
        cyl(0.67, 1.63, 0.51, 0.22, 0.11, white, "z");
        box(0.67, 1.65, 0.58, 0.025, 0.23, 0.02, dark).rotation.z = 0.4;
        break;
      default:
        box(0, 0.8, 0, 2.6, 1.2, 1.5, steel);
        screen(0.69, 0.9, 0.82);
    }
  }
  return g;
}

let renderer: T.WebGLRenderer | undefined;
const cache = new Map<string, string>();
export function mount(
  el: HTMLCanvasElement,
  items: Item[],
  mode: string,
  labels: HTMLDivElement | null,
) {
  const part = mode === "part",
    map = mode === "map",
    thumb = mode === "thumb";
  const key = items[0].kind + items[0].color;
  el.style.backgroundImage = "";
  el.width = el.width;
  if (thumb && cache.has(key)) {
    el.style.backgroundImage = "url(" + cache.get(key) + ")";
    return;
  }
  renderer ??= new T.WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  const gl = renderer,
    scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 500);
  scene.add(new T.HemisphereLight(0xffffff, 0xb6cfe7, 1.92));
  const sun = new T.DirectionalLight(0xfff4da, 2.6);
  sun.position.set(5, 9, 5);
  scene.add(sun);
  const edge = new T.DirectionalLight(0xbadfff, 2);
  edge.position.set(-4, 3, -4);
  scene.add(edge);
  const floor = map ? factoryFloor(items.length) : null,
    anchors: T.Vector3[] = [];
  if (floor) scene.add(floor.hall);
  items.forEach((item, i) => {
    const model = build(item.kind, part);
    if (floor) model.position.copy(floor.bays[i]);
    if (!part) {
      const halo = new T.Mesh(
        new T.RingGeometry(map ? 1.96 : 2.02, 2.14, 64),
        new T.MeshBasicMaterial({ color: item.color, side: T.DoubleSide }),
      );
      halo.rotation.x = -pi / 2;
      model.add(halo);
      const light = new T.Mesh(
        new T.SphereGeometry(0.115, 16, 10),
        new T.MeshBasicMaterial({ color: item.color }),
      );
      light.position.set(-1.54, 0.34, 0.88);
      model.add(light);
    }
    anchors.push(
      model.position.clone().add(new T.Vector3(0, 0.15, map ? 2.37 : 1.68)),
    );
    scene.add(model);
  });
  const bounds = new T.Box3().setFromObject(scene),
    center = bounds.getCenter(new T.Vector3()),
    size = bounds.getSize(new T.Vector3());
  const radius = Math.max(size.x, size.y, size.z);
  camera.position
    .copy(center)
    .add(
      new T.Vector3(map ? 0.32 : 0.74, map ? 1.24 : 0.54, 1).multiplyScalar(
        radius * 2,
      ),
    );
  camera.lookAt(center);
  // Fit all eight corners of the factory at the initial angle, including the crane.
  camera.updateMatrixWorld();
  const fit = bounds
    .clone()
    .applyMatrix4(camera.matrixWorldInverse)
    .getSize(new T.Vector3());
  const controls = thumb ? null : new OrbitControls(camera, el);
  if (controls) {
    controls.target.copy(center);
    controls.minZoom = 0.65;
    controls.maxZoom = 4;
    controls.enablePan = map;
    controls.maxPolarAngle = map ? 1.12 : part ? pi : 1.54;
    controls.update();
    controls.saveState();
  }
  function draw() {
    const w = thumb ? 180 : el.clientWidth,
      h = thumb ? 125 : el.clientHeight;
    if (!w || !h) return;
    const ratio = w / h;
    const half =
      (map
        ? Math.max(fit.y, fit.x / ratio) * 0.5
        : Math.max(size.y * 0.58, radius * 0.48, (radius * 0.68) / ratio)) *
      (part ? 1.28 : 1.08);
    camera.top = half;
    camera.bottom = -half;
    camera.right = half * ratio;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    const px = Math.min(devicePixelRatio, 2);
    gl.setSize(Math.round(w * px), Math.round(h * px), false);
    gl.render(scene, camera);
    el.width = gl.domElement.width;
    el.height = gl.domElement.height;
    el.getContext("2d")!.drawImage(gl.domElement, 0, 0);
    if (thumb) {
      const image = el.toDataURL();
      cache.set(key, image);
      el.style.backgroundImage = "url(" + image + ")";
      el.width = el.width;
    }
    if (labels)
      labels.classList.toggle(
        "eqCompact",
        (w * 5.3 * camera.zoom) / (2 * half * ratio) < 115,
      );
    if (labels)
      anchors.forEach((v, i) => {
        const a = v.clone().project(camera),
          b = labels!.children[i] as HTMLElement;
        if (b) {
          b.style.left = (a.x + 1) * 50 + "%";
          b.style.top = (1 - a.y) * 50 + "%";
        }
      });
  }
  controls?.addEventListener("change", draw);
  draw();
  const observer = new ResizeObserver(draw);
  if (!thumb) observer.observe(el);
  const release = () => {
    scene.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Line) {
        if (o instanceof T.InstancedMesh) o.dispose();
        o.geometry.dispose();
        for (const m of [o.material].flat()) m.dispose();
      }
    });
    scene.clear();
    gl.renderLists.dispose();
  };
  if (thumb) {
    release();
    return;
  }
  return {
    command(action: string) {
      if (action === "reset") controls!.reset();
      else
        camera.zoom = T.MathUtils.clamp(
          camera.zoom * (action === "in" ? 1.25 : 0.8),
          0.65,
          4,
        );
      draw();
    },
    dispose() {
      observer.disconnect();
      controls?.dispose();
      release();
    },
  };
}
