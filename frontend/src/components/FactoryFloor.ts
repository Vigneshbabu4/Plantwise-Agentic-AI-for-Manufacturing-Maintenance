import * as T from "three";

// Positions are illustrative. Keep clear space around each machine's risk ring.
export function factoryFloor(count: number) {
  const hall = new T.Group();
  const cols = Math.min(count, Math.ceil(Math.sqrt(count * 2))),
    rows = Math.ceil(count / cols);
  const pitch = 5.65,
    spacing = 6.6;
  const bays = Array.from(
    { length: count },
    (_, i) =>
      new T.Vector3(
        ((i % cols) -
          (Math.min(cols, count - Math.floor(i / cols) * cols) - 1) / 2) *
          pitch,
        0,
        (Math.floor(i / cols) - (rows - 1) / 2) * spacing,
      ),
  );
  const width = cols * pitch + 6,
    depth = rows * spacing + 5;
  const left = -width / 2,
    right = width / 2,
    back = -depth / 2,
    front = depth / 2;
  const navy = 0x193552,
    steel = 0x567795,
    white = 0xe2edf4,
    glass = 0x5498bf,
    orange = 0xff830f,
    yellow = 0xffc126;
  // Batch the architectural details into two draw calls.
  const cubes: T.Object3D[] = [],
    round: T.Object3D[] = [];
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    axis = "box",
  ) {
    const o = new T.Object3D();
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    o.userData.color = color;
    (axis === "box" ? cubes : round).push(o);
    return o;
  }
  box(0, -0.43, 0, width + 0.42, 0.58, depth + 0.42, navy);
  box(0, -0.13, 0, width, 0.2, depth, 0xa5b6c5);
  for (let x = left + 1; x < right; x += 1.4)
    box(x, -0.028, 0, 0.018, 0.004, depth, 0x8498aa);
  for (let z = back + 1; z < front; z += 1.4)
    box(0, -0.028, z, width, 0.004, 0.018, 0x8498aa);
  for (const { x, z } of bays) {
    box(x, -0.02, z, 5.32, 0.013, 5.12, 0xc1d0da);
    box(x - 0.1, -0.009, z - 0.08, 3.99, 0.012, 2.51, 0x8195a7);
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        box(x + s * 2.2, -0.006, z + t * 2.42, 0.78, 0.01, 0.075, white);
        box(x + s * 2.55, -0.006, z + t * 2.07, 0.075, 0.01, 0.78, white);
      }
  }
  for (let i = 0; i <= rows; i++) {
    const z = (i - rows / 2) * spacing;
    box(0, -0.017, z, width - 1, 0.016, 1.27, 0x5a7081);
    for (const s of [-1, 1])
      box(0, -0.005, z + s * 0.64, width - 1, 0.011, 0.078, yellow);
    for (let x = left + 2; x < right - 1; x += 2)
      box(x, -0.005, z, 0.91, 0.01, 0.05, white);
  }
  // Rear wall, ribbon glazing and steel roof truss.
  box(0, 2.2, back, width, 4.45, 0.22, 0xb1c6d6);
  box(0, 0.63, back + 0.13, width, 1.28, 0.13, steel);
  for (let i = 0; i <= cols + 1; i++) {
    const span = width / (cols + 1),
      x = left + i * span;
    box(x, 2.55, back + 0.15, 0.26, 5.14, 0.45, navy);
    if (i === cols + 1) break;
    for (let k = 0; k < 4; k++) {
      const cx = x + (span * (k + 0.5)) / 4;
      box(cx, 3, back + 0.15, span / 4 - 0.08, 1.69, 0.1, glass);
      box(cx, 3.52, back + 0.21, span / 4 - 0.08, 0.5, 0.04, 0x98dcf5);
      box(
        cx,
        4.69,
        back + 0.2,
        Math.hypot(span / 4, 0.79),
        0.095,
        0.12,
        steel,
      ).rotation.z = (k % 2 ? -1 : 1) * Math.atan2(0.79, span / 4);
    }
    box(x + span / 2, 2.06, back + 0.22, span, 0.12, 0.25, white);
  }
  for (const h of [4.25, 5.1]) box(0, h, back + 0.2, width, 0.15, 0.31, navy);
  // Twin overhead crane beams and trolley above the rear service aisle.
  for (const z of [back + 1.3, back + 2.2]) {
    box(0, 4.36, z, width, 0.41, 0.24, orange);
    box(0, 4.61, z, width, 0.1, 0.39, yellow);
    for (const x of [left + 0.4, right - 0.4])
      box(x, 2.15, z, 0.27, 4.3, 0.27, navy);
  }
  const hook = width * 0.17;
  box(hook, 4.72, back + 1.75, 1.86, 0.27, 1.55, navy);
  box(hook, 4.99, back + 1.75, 1.23, 0.39, 1.16, orange);
  for (const s of [-1, 1])
    box(hook + 0.21 * s, 3.74, back + 1.75, 0.05, 1.44, 0.05, navy);
  box(hook, 2.98, back + 1.75, 0.8, 0.47, 0.47, yellow);
  for (let i = -1; i <= 1; i++)
    box(hook + i * 0.22, 2.98, back + 2, 0.09, 0.45, 0.025, navy).rotation.z =
      -0.36;
  for (const side of [-1, 1]) {
    const x = side * right;
    box(x, 0.36, 0, 0.24, 0.76, depth, steel);
    box(x, 0.8, 0, 0.32, 0.12, depth, navy);
    box(x, 2.35, back + 2.4, 0.24, 3.2, 4.8, glass);
    box(x, 4.02, back + 2.4, 0.38, 0.18, 4.9, navy);
    for (let i = 0; i <= 4; i++) box(x, 2, back + i * 1.2, 0.31, 4, 0.12, navy);
    for (const h of [1.15, 1.55])
      box(x - side * 0.17, h, 0, 0.09, 0.09, depth, yellow);
    for (let z = back; z < front; z += 2)
      box(x - side * 0.17, 0.77, z, 0.09, 1.56, 0.09, yellow);
  }
  // Pallet storage and banded cartons down the left wall.
  for (let j = 0; j < rows; j++) {
    const z = (j - (rows - 1) / 2) * spacing,
      x = left + 1.25;
    for (const a of [-0.73, 0.73])
      for (const b of [-2, 2]) box(x + a, 1.55, z + b, 0.105, 3.1, 0.105, navy);
    for (let k = 0; k < 3; k++) {
      box(x, k + 0.19, z, 1.62, 0.15, 4.2, orange);
      for (let n = -1; n <= 1; n++) {
        if (k === 2 && n === 1) continue;
        box(x, k + 0.59, z + n * 1.27, 1.31, 0.65, 1.13, 0xc58b53);
        box(x, k + 0.59, z + n * 1.27, 1.33, 0.67, 0.13, 0xffdfad);
      }
    }
  }
  // Utility tanks and service lines.
  for (const z of [back + 3.85, back + 5.75]) {
    const x = right - 1.39;
    box(x, 1.42, z, 1.47, 2.85, 1.47, white, "round");
    for (const y of [0.26, 1.86, 2.68])
      box(x, y, z, 1.51, 0.13, 1.51, steel, "round");
    box(x, 3, z, 0.45, 0.34, 0.45, navy, "round");
    box(x, 3.24, z, 0.16, 0.36, 0.16, orange, "round");
  }
  box(right - 1.39, 3.4, back + 3, 0.16, 0.16, 6, orange);
  // Front loading apron with an open gate and a parked forklift.
  for (const s of [-1, 1]) {
    const length = right - 2.5,
      x = s * (right - length / 2);
    box(x, 0.22, front, length, 0.47, 0.23, navy);
    box(x, 0.5, front, length, 0.1, 0.28, yellow);
    for (let i = 0; i < 4; i++)
      box(
        s * (2.5 + i * 0.64),
        0.4,
        front - 0.4,
        0.18,
        0.85,
        0.18,
        orange,
        "round",
      );
  }
  for (let i = -3; i <= 3; i++)
    box(i * 0.61, -0.011, front - 1, 0.32, 0.019, 1.64, white);
  const fx = right - 4.4,
    fz = front - 1.15;
  box(fx, 0.58, fz, 2.17, 0.8, 1.22, orange);
  box(fx + 0.47, 1.17, fz, 0.29, 0.66, 0.83, navy);
  for (const s of [-1, 1]) {
    for (const n of [-1, 1]) {
      box(
        fx + n * 0.7,
        0.39,
        fz + s * 0.62,
        0.77,
        0.27,
        0.77,
        navy,
        "round",
      ).rotation.x = Math.PI / 2;
      box(
        fx + n * 0.7,
        0.39,
        fz + s * 0.78,
        0.36,
        0.08,
        0.36,
        steel,
        "round",
      ).rotation.x = Math.PI / 2;
      box(fx + n * 0.65, 1.52, fz + s * 0.53, 0.09, 1.33, 0.09, navy);
    }
    box(fx - 1.14, 1.18, fz + s * 0.4, 0.13, 2.3, 0.13, navy);
    box(fx - 1.73, 0.16, fz + s * 0.4, 1.3, 0.1, 0.13, navy);
  }
  box(fx, 2.2, fz, 1.66, 0.15, 1.39, orange);
  for (const [parts, geometry] of [
    [cubes, new T.BoxGeometry()],
    [round, new T.CylinderGeometry(0.5, 0.5, 1, 24)],
  ] as const) {
    const batch = new T.InstancedMesh(
      geometry,
      new T.MeshStandardMaterial({ roughness: 0.73 }),
      parts.length,
    );
    parts.forEach((o, i) => {
      o.updateMatrix();
      batch.setMatrixAt(i, o.matrix);
      batch.setColorAt(i, new T.Color(o.userData.color));
    });
    hall.add(batch);
  }
  return { hall, bays };
}
