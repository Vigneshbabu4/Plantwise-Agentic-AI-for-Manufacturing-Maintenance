import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export function buildBot() {
  const root = new T.Group();
  const paint = (color: number) =>
    new T.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.12 });
  const shell = paint(0xeff7ff),
    blue = paint(0x1263dc),
    joint = paint(0x183653),
    hat = paint(0xff7605),
    band = paint(0xffae25),
    glass = paint(0x06192e);
  const led = new T.MeshBasicMaterial({ color: 0x6affff });
  function put<A extends T.Object3D>(
    parent: T.Object3D,
    object: A,
    x: number,
    y: number,
    z: number,
  ) {
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }
  const group = (p: T.Object3D, x: number, y: number, z: number) =>
    put(p, new T.Group(), x, y, z);
  const box = (
    p: T.Object3D,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.08,
  ) => put(p, new T.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m), x, y, z);
  function orb(
    p: T.Object3D,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const mesh = put(
      p,
      new T.Mesh(new T.SphereGeometry(1, 28, 18), m),
      x,
      y,
      z,
    );
    mesh.scale.set(w, h, d);
    return mesh;
  }
  const body = group(root, 0, 1.03, 0);
  box(body, joint, 0, 0.04, 0, 0.94, 0.34, 0.66, 0.15);
  box(body, blue, 0, 0.53, -0.39, 0.92, 0.79, 0.4, 0.12);
  box(body, shell, 0, 0.54, 0, 1.21, 0.99, 0.93, 0.29);
  box(body, blue, 0, 0.58, 0.45, 0.76, 0.47, 0.12, 0.06);
  box(body, led, 0, 0.58, 0.52, 0.38, 0.07, 0.02);
  box(body, led, 0, 0.58, 0.52, 0.07, 0.3, 0.02);
  orb(body, joint, 0, 1.05, 0, 0.39, 0.22, 0.36);
  const head = group(body, 0, 1.74, 0);
  box(head, shell, 0, 0, 0, 2.02, 1.33, 1.48, 0.44);
  box(head, joint, 0, -0.04, 0.62, 1.8, 1.06, 0.35, 0.17);
  box(head, glass, 0, -0.04, 0.7, 1.71, 0.97, 0.26, 0.13);
  const eyes = group(head, 0, 0.045, 0.839);
  const smile = new T.QuadraticBezierCurve3(
    new T.Vector3(-0.18, -0.19, 0.84),
    new T.Vector3(0, -0.4, 0.84),
    new T.Vector3(0.18, -0.19, 0.84),
  );
  head.add(new T.Mesh(new T.TubeGeometry(smile, 20, 0.032, 8, false), led));
  orb(head, hat, 0, 0.48, 0, 1.1, 0.71, 0.92);
  orb(head, hat, 0, 0.49, 0.095, 1.19, 0.11, 1.11);
  orb(head, band, 0, 0.68, 0, 0.135, 0.56, 0.895);
  box(head, joint, 0, 0.81, 0.843, 0.39, 0.28, 0.07, 0.035);
  box(head, band, 0, 0.81, 0.884, 0.24, 0.06, 0.02);
  const limbs = [-1, 1].map((side) => {
    orb(eyes, led, 0.39 * side, 0, 0, 0.093, 0.17, 0.04);
    orb(head, blue, side * 1.015, -0.05, 0, 0.17, 0.36, 0.34);
    orb(head, joint, side * 1.15, -0.05, 0, 0.054, 0.23, 0.22);
    orb(head, led, side * 1.2, -0.05, 0, 0.02, 0.12, 0.12);
    const arm = group(body, 0.74 * side, 0.78, 0);
    orb(arm, blue, 0, 0, 0, 0.235, 0.245, 0.24);
    box(arm, joint, 0, -0.26, 0, 0.25, 0.44, 0.25);
    const elbow = group(arm, 0, -0.41, 0);
    elbow.rotation.x = -0.35;
    box(elbow, shell, 0, -0.14, 0, 0.39, 0.48, 0.42, 0.14);
    box(elbow, blue, 0, -0.39, 0, 0.36, 0.14, 0.36);
    orb(elbow, joint, 0, -0.53, 0, 0.18, 0.19, 0.19);
    const leg = group(body, side * 0.3, 0, 0);
    box(leg, blue, 0, -0.2, 0, 0.4, 0.46, 0.43, 0.13);
    const knee = group(leg, 0, -0.4, 0);
    orb(knee, joint, 0, 0, 0, 0.205, 0.19, 0.2);
    box(knee, shell, 0, -0.23, 0, 0.42, 0.38, 0.44, 0.11);
    const foot = group(knee, 0, -0.44, 0);
    box(foot, blue, 0, 0, 0.095, 0.51, 0.34, 0.75, 0.13);
    box(foot, joint, 0, -0.135, 0.095, 0.52, 0.11, 0.76, 0.05);
    return { side, arm, leg, knee, foot };
  });
  function pose(
    phase: number,
    direction: number,
    walk: number,
    time: number,
    climb = 0,
  ) {
    root.rotation.y = direction * 1.09;
    head.rotation.y = -direction * 0.48;
    eyes.scale.y = 1 - 0.94 * Math.pow(Math.max(0, Math.cos(time * 1.6)), 160);
    body.position.y = 1.03 - 0.09 * walk * Math.cos(phase) ** 2;
    body.rotation.z = 0.045 * walk * Math.sin(phase);
    for (const { side, arm, leg, knee, foot } of limbs) {
      const swing = side * Math.cos(phase) * walk;
      const lift = Math.max(0, side * Math.sin(phase)) * walk;
      const reach = Math.max(0, side * climb);
      arm.rotation.x = -0.62 * swing - 2.65 * reach;

      arm.rotation.z = side * (0.13 + 0.32 * reach);
      leg.rotation.x = 0.5 * swing - 0.43 * lift - 1.15 * reach;
      knee.rotation.x = 1.05 * lift + 1.55 * reach;
      foot.rotation.x = -leg.rotation.x - knee.rotation.x;
    }
  }
  return { root, pose };
}

export function mountBot(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setSize(256, 300, false);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1.92, 1.92, 4.25, -0.25, 0.1, 50);
  camera.position.set(0, 1.2, 12);
  camera.rotation.x = -0.095;
  const bot = buildBot();
  const key = new T.DirectionalLight(0xfff4df, 2.45),
    rim = new T.DirectionalLight(0x9ddcff, 3.1);
  key.position.set(-4, 7, 5);
  rim.position.set(4, 3, -4);
  scene.add(bot.root, key, rim, new T.HemisphereLight(0xffffff, 0xb5ceef, 1.8));
  return {
    draw(
      phase: number,
      direction: number,
      walk: number,
      time: number,
      climb = 0,
    ) {
      bot.pose(phase, direction, walk, time, climb);
      renderer.render(scene, camera);
    },
    dispose() {
      const materials = new Set<T.Material>();
      scene.traverse((obj) => {
        if (obj instanceof T.Mesh) {
          obj.geometry.dispose();
          materials.add(obj.material);
        }
      });
      materials.forEach((m) => m.dispose());
      renderer.dispose();
    },
  };
}
