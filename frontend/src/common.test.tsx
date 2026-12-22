// @vitest-environment jsdom
import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Facts, money } from "./services/common";
it("renders missing data, risk and INR", () => {
  render(<Facts row={{ risk: "High", cost_inr: 300000, unknown: null }} />);
  expect(screen.getByText("High")).toBeTruthy();
  expect(screen.getByText("—")).toBeTruthy();
  expect(screen.getByText(money(300000))).toBeTruthy();
});
