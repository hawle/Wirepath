import { createMemoryFolder, createProjectFromSample, rcdClash } from "@wirepath/engine";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sessionStore } from "../session/store.ts";
import { CircuitsPage } from "./CircuitsPage.tsx";
import { groupingStore } from "./groups.ts";

/*
 * RCD groups, RCBOs and the board strip on the Circuits page (#271, PRD #256 stories 35–39, 52, 56):
 * Group by Board | Kind, the board strip per Meter with its chips, the chip and card-header drags
 * that Lock, the RCD chip's dropdown, the Inspector's 30 mA row and the Meter's BOM parts.
 */

let sample: Awaited<ReturnType<typeof createProjectFromSample>>;
beforeAll(async () => {
  sample = await createProjectFromSample(createMemoryFolder());
});

const state = () => sessionStore.getState();
beforeEach(() => {
  groupingStore.getState().setGrouping("board");
  state().closeProject();
  state().openProject(sample);
});

const plan = () => state().plan!;
const circuit = (label: string) => plan().circuits.find((c) => c.label === label)!;
const rcdOf = (label: string) => plan().rcdGroups.find((g) => g.id === circuit(label).rcdGroup)!;
const strip = (meter = "Main") => within(screen.getByRole("region", { name: `${meter} Meter board` }));
const chip = (label: string) => screen.getByRole("button", { name: `${label} on the board` });
const card = (label: string) =>
  within(screen.getAllByRole("article").find((a) => a.getAttribute("aria-label")?.startsWith(`${label} `))!);
const inspector = () => within(screen.getByRole("complementary", { name: "Inspector" }));

/** Drag `from` and drop it on `onto`, as the browser does. */
function drag(from: HTMLElement, onto: HTMLElement) {
  const data = new Map<string, string>();
  const dataTransfer = {
    setData: (k: string, v: string) => data.set(k, v),
    getData: (k: string) => data.get(k) ?? "",
    get types() {
      return [...data.keys()];
    },
    effectAllowed: "",
  };
  fireEvent.dragStart(from, { dataTransfer });
  fireEvent.dragOver(onto, { dataTransfer });
  fireEvent.drop(onto, { dataTransfer });
  fireEvent.dragEnd(from, { dataTransfer });
}

/** An RCD of the main Meter other than `label`'s. */
const otherRcd = (label: string) =>
  plan().rcdGroups.find((g) => g.meterId === "main" && g.id !== circuit(label).rcdGroup)!;

describe("Group by Board | Kind", () => {
  it("groups the cards by Board by default, per RCD of each Meter; Kind regroups them", async () => {
    render(<CircuitsPage />);
    const names = plan().rcdGroups.map((g) => g.name);
    for (const name of names) expect(screen.getByRole("region", { name })).toBeInTheDocument();
    const first = within(screen.getByRole("region", { name: rcdOf("L1").name }));
    expect(first.getByRole("article", { name: /^L1 / })).toBeInTheDocument();
    expect(first.getByText(/40 A 4P · 30 mA type A · \d \/ 6/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(screen.getByRole("button", { name: "Kind" }));
    expect(screen.getByRole("region", { name: "Lights" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: names[0] })).toBeNull();
    // Kind cards don't drag by their header.
    expect(
      card("L1")
        .getByRole("button", { name: /^Show L1 / })
        .closest("[draggable='true']"),
    ).toBeNull();
  });
});

describe("The board strip", () => {
  it("shows each Meter's main switch, SPD, phase bars and RCD brackets of Circuit chips", () => {
    render(<CircuitsPage />);
    expect(strip().getByText("Main sw.")).toBeInTheDocument();
    expect(strip().getByText("40 A 4P")).toBeInTheDocument();
    expect(strip().getByText("T1+T2 3+1")).toBeInTheDocument();
    expect(strip().getAllByRole("listitem")).toHaveLength(3);
    const bracket = within(strip().getByRole("group", { name: rcdOf("S3").name }));
    expect(
      within(bracket.getByRole("button", { name: "S3 on the board" })).getByText("B16"),
    ).toBeInTheDocument();
    // Every Circuit has one chip.
    expect(screen.getAllByRole("button", { name: / on the board$/ })).toHaveLength(plan().circuits.length);
  });

  it("picks a Circuit for the Inspector when its chip is clicked", async () => {
    render(<CircuitsPage />);
    await userEvent.click(chip("S3"));
    expect(chip("S3")).toHaveAttribute("aria-pressed", "true");
    expect(inspector().getByRole("region", { name: "Protection" })).toBeInTheDocument();
  });

  it("moves a Circuit to another RCD when its chip is dropped there, Locking its RCD, in one undo step", () => {
    render(<CircuitsPage />);
    const to = otherRcd("S3");
    const edits = state().editCount;
    drag(chip("S3"), strip().getByRole("group", { name: to.name }));
    expect(circuit("S3")).toMatchObject({ rcdGroup: to.id, lockedFields: ["rcd"] });
    expect(state().editCount).toBe(edits + 1);
    expect(card("S3").getByRole("button", { name: `S3 30 mA: ${to.name}, locked` })).toBeInTheDocument();
    state().undo();
    expect(circuit("S3").lockedFields).toEqual([]);
  });

  it("moves a Circuit onto another Meter when its chip is dropped on that Meter's strip, Locking its Meter", () => {
    state().applyEdit({ type: "addMeter", meterId: "night" });
    render(<CircuitsPage />);
    drag(chip("D1"), screen.getByRole("region", { name: "Night Meter board" }));
    expect(circuit("D1")).toMatchObject({ meterId: "night", lockedFields: ["meter"] });
    // Its own RCD there, 2P on the 1-phase Meter.
    expect(rcdOf("D1").meterId).toBe("night");
    expect(strip("Night").getByText(/40 A 2P · 30 mA/)).toBeInTheDocument();
  });

  it("moves a Circuit when a card's header is dropped on another RCD group in Board grouping", () => {
    render(<CircuitsPage />);
    const to = otherRcd("L1");
    const header = card("L1")
      .getByRole("button", { name: /^Show L1 / })
      .closest("[draggable='true']") as HTMLElement;
    drag(header, screen.getByRole("region", { name: to.name }));
    expect(circuit("L1")).toMatchObject({ rcdGroup: to.id, lockedFields: ["rcd"] });
  });
});

describe("The 30 mA protection", () => {
  it("shows the RCD chip on each card; its dropdown moves the Circuit, Locking only its 30 mA", async () => {
    render(<CircuitsPage />);
    const from = rcdOf("S3");
    const to = otherRcd("S3");
    await userEvent.click(card("S3").getByRole("button", { name: `S3 30 mA: ${from.name}` }));
    expect(await screen.findByRole("menuitemradio", { name: /^New RCD/ })).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: /^RCBO/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitemradio", { name: new RegExp(`^${to.name}`) }));
    expect(circuit("S3")).toMatchObject({ rcdGroup: to.id, lockedFields: ["rcd"] });
  });

  it("switches one Circuit to No RCD, in red under a No RCD group", async () => {
    render(<CircuitsPage />);
    await userEvent.click(card("S4").getByRole("button", { name: /^S4 30 mA/ }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "No RCD" }));
    expect(circuit("S4")).toMatchObject({ rcd: "none", lockedFields: ["rcd"] });
    expect(
      within(screen.getByRole("region", { name: "No RCD" })).getByRole("article", { name: /^S4 / }),
    ).toBeInTheDocument();
    expect(strip().getByRole("group", { name: "No RCD" })).toBeInTheDocument();
  });

  it("has a 30 mA select with its padlock in the Inspector", async () => {
    render(<CircuitsPage />);
    await userEvent.click(chip("S3"));
    const protection = within(inspector().getByRole("region", { name: "Protection" }));
    const select = protection.getByRole("combobox", { name: "30 mA" });
    expect(select).toHaveValue(circuit("S3").rcdGroup);
    expect(protection.getByRole("button", { name: "Lock the 30 mA" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await userEvent.selectOptions(select, "rcbo");
    expect(circuit("S3")).toMatchObject({ rcd: "rcbo", lockedFields: ["rcd"] });
    await userEvent.click(protection.getByRole("button", { name: "Unlock the 30 mA" }));
    expect(circuit("S3")).toMatchObject({ rcd: "group", lockedFields: [] });
  });

  it("gives every Circuit an RCBO with RCBO per circuit in the header, and takes the RCD groups away", async () => {
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("switch", { name: "RCBO per circuit" }));
    expect(plan().ruleSet.rcboPerCircuit).toBe(true);
    expect(plan().rcdGroups).toEqual([]);
    expect(within(strip().getByRole("group", { name: "RCBO" })).getAllByRole("button")).toHaveLength(
      plan().circuits.length,
    );
    expect(card("S3").getByRole("button", { name: "S3 30 mA: RCBO" })).toBeInTheDocument();
  });
});

describe("The Meter Inspector", () => {
  it("lists the Meter's BOM parts; an RCD's rating select Locks that RCD", async () => {
    render(<CircuitsPage />);
    await userEvent.click(screen.getByRole("button", { name: "Show the Main Meter in the Inspector" }));
    const parts = within(inspector().getByRole("region", { name: "In the BOM for this Meter" }));
    expect(parts.getByText("Main switch")).toBeInTheDocument();
    expect(parts.getByText("T1+T2 3+1")).toBeInTheDocument();
    const first = plan().rcdGroups[0]!;
    const rating = parts.getByRole("combobox", { name: `${first.name} rating` });
    expect(rating).toHaveValue("40");
    await userEvent.selectOptions(rating, "63");
    expect(plan().rcdGroups[0]).toMatchObject({ ratingA: 63, locked: true });
    expect(parts.getByText("set by you")).toBeInTheDocument();
  });
});

describe("Board notes (#274)", () => {
  it("show the Meter's main fuse Warning on its strip, red", () => {
    render(<CircuitsPage />);
    const notes = within(strip().getByRole("region", { name: "Board notes of the Main Meter" }));
    expect(notes.getByRole("note")).toHaveTextContent(
      /^Safety · Main fuse exceeded: Main Meter L\d carries 25.7 A on 25 A$/,
    );
    // Not a Plan Warning: no "Show on plan".
    expect(notes.queryByRole("button", { name: "Show on plan" })).toBeNull();
  });

  it("show an RCD Warning with Re-propose RCD groups, which clears it in one undo step", async () => {
    const lights = plan().circuits.find((a) => plan().circuits.some((b) => rcdClash(plan(), a, b)))!;
    const sockets = plan().circuits.find((b) => rcdClash(plan(), lights, b))!;
    act(() => {
      state().applyEdit({ type: "setCircuitRcd", circuitId: sockets.id, to: lights.rcdGroup! });
    });
    render(<CircuitsPage />);
    const group = plan().rcdGroups.find((g) => g.id === lights.rcdGroup)!;
    const notes = within(strip().getByRole("region", { name: "Board notes of the Main Meter" }));
    const text = `Lights and sockets of the same rooms share ${group.name}`;
    expect(notes.getByText(text)).toBeInTheDocument();
    // Every RCD Warning offers the same fix.
    await userEvent.click(notes.getAllByRole("button", { name: "Re-propose RCD groups" })[0]!);
    expect(screen.queryByText(text)).toBeNull();
    expect(circuit(sockets.label).lockedFields).toEqual([]);
    act(() => state().undo());
    expect(circuit(sockets.label).lockedFields).toEqual(["rcd"]);
  });
});
