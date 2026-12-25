import { expect, it } from "vitest";
import { Box3, Vector3 } from "three";
import { build } from "./EquipmentScene";

const machines = [
  "Motor",
  "CNC",
  "Hydraulic press",
  "Pump",
  "Conveyor",
  "Compressor",
];
const parts = [
  "Bearing",
  "Temperature probe",
  "Coupling",
  "Drive belt",
  "Seal",
  "Mount",
  "Speed sensor",
  "Cooling fan",
  "Filter",
  "Terminal",
  "Cable",
  "Relay",
  "Gasket",
  "Switch",
  "Controller",
  "Connector",
  "Fuse",
  "Bracket",
];
it.each([...machines, ...parts])(
  "constructs finite 3D geometry for %s",
  (kind) => {
    const part = parts.includes(kind);
    const model = build(part ? "Motor " + kind : kind, part);
    const size = new Box3().setFromObject(model).getSize(new Vector3());
    expect(size.toArray().every((x) => Number.isFinite(x) && x > 0)).toBe(true);
    expect(model.children.length).toBeGreaterThan(1);
  },
);
import { factoryFloor } from "./FactoryFloor";
it.each([1, 7, 10, 12, 30])(
  "places %i machines inside the factory with separate risk rings",
  (count) => {
    const { hall, bays } = factoryFloor(count);
    const bounds = new Box3().setFromObject(hall);
    expect(bays).toHaveLength(count);
    for (const [i, bay] of bays.entries()) {
      expect(
        bounds.containsBox(
          new Box3().setFromCenterAndSize(bay, new Vector3(4.28, 0, 4.28)),
        ),
      ).toBe(true);
      for (const other of bays.slice(i + 1))
        expect(bay.distanceTo(other)).toBeGreaterThan(4.28);
    }
  },
);
