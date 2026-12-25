// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PlantBot, { entrance } from "./PlantBot";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

it("opens PlantBot after the landing hint is dismissed", () => {
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<PlantBot />} />
        <Route path="/chat" element={<h1>PlantBot</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Dismiss PlantBot tip" }));
  expect(screen.queryByText("Ask PlantBot about your plant")).toBeNull();
  fireEvent.click(screen.getByRole("link", { name: /Open PlantBot/ }));
  expect(screen.getByRole("heading").textContent).toBe("PlantBot");
});

it("only shows the snapshot count for a supplied dashboard scope", () => {
  const client = new QueryClient();
  client.setQueryData(["dashboard/summary?plant=P1"], { metrics: [0, 0, 7] });
  const view = (params?: string) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PlantBot page="dashboard" params={params} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const { rerender } = render(view("plant=P1"));
  expect(screen.getByTitle(/7 high-risk/)).toBeTruthy();
  rerender(view());
  expect(screen.queryByTitle(/7 high-risk/)).toBeNull();
});

it("rises at center, walks right once, and stays parked", () => {
  const at = (time: number) => entrance(time, 600, 25);
  expect(at(0)).toMatchObject({ offset: 600, drop: 1 });
  expect(at(0.8).drop).toBeCloseTo(0.5);
  expect(at(1.6)).toMatchObject({ offset: 600, drop: 0 });
  expect(at(2.6).offset).toBeCloseTo(507);
  expect(at(10)).toMatchObject({ offset: 0, walk: 0, parked: true });
  expect(at(100)).toEqual(at(10));
  expect(at(Infinity)).toEqual(at(10));
});
