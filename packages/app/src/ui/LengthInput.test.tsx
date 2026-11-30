import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LengthInput } from "./LengthInput.tsx";

const setup = (props: Partial<Parameters<typeof LengthInput>[0]> = {}) => {
  const onCommit = vi.fn();
  const view = render(<LengthInput label="Height" valueMm={2700} unit="mm" onCommit={onCommit} {...props} />);
  return { onCommit, input: screen.getByRole("textbox", { name: "Height" }) as HTMLInputElement, ...view };
};

describe("LengthInput", () => {
  it("shows the length in the project unit", () => {
    const { input, rerender } = setup();
    expect(input).toHaveValue("2700 mm");
    rerender(<LengthInput label="Height" valueMm={2700} unit="m" onCommit={() => {}} />);
    expect(input).toHaveValue("2.70 m");
  });

  it("commits a typed length in millimetres on Enter", async () => {
    const { input, onCommit } = setup();
    await userEvent.clear(input);
    await userEvent.type(input, "2,5m{Enter}");
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(2500);
  });

  it("reads a bare number in the project unit", async () => {
    const { input, onCommit } = setup({ unit: "cm" });
    await userEvent.clear(input);
    await userEvent.type(input, "250{Enter}");
    expect(onCommit).toHaveBeenCalledWith(2500);
  });

  it("commits on blur too", async () => {
    const { input, onCommit } = setup();
    await userEvent.clear(input);
    await userEvent.type(input, "60cm");
    await userEvent.tab();
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(600);
  });

  it("does not commit when nothing was changed, so rounding in the display never alters a stored value", async () => {
    const { input, onCommit } = setup({ valueMm: 2705, unit: "cm" });
    await userEvent.click(input);
    await userEvent.tab();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("marks text that is not a length and keeps it until blur, which restores the value", async () => {
    const { input, onCommit } = setup();
    await userEvent.clear(input);
    await userEvent.type(input, "tall{Enter}");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(onCommit).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(input).toHaveValue("2700 mm");
    expect(input).not.toHaveAttribute("aria-invalid", "true");
  });

  it("refuses a length the field does not allow", async () => {
    const { input, onCommit } = setup({ validate: (mm) => mm > 0 });
    await userEvent.clear(input);
    await userEvent.type(input, "0{Enter}");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("goes back to the value on Escape", async () => {
    const { input, onCommit } = setup();
    await userEvent.clear(input);
    await userEvent.type(input, "100{Escape}");
    expect(input).toHaveValue("2700 mm");
    expect(onCommit).not.toHaveBeenCalled();
  });
});
