import { useState } from "react";
import { formatLength, parseLength, type LengthUnit } from "../units/length.ts";
import { Input } from "@/components/ui/input";

interface Props {
  /** The accessible name of the field. */
  label: string;
  /** The stored length in millimetres. */
  valueMm: number;
  /** The project unit: how the value is shown and how a bare typed number is read. */
  unit: LengthUnit;
  /** Called with the new length in whole millimetres, after Enter or leaving the field. */
  onCommit(mm: number): void;
  /** Refuse lengths the field does not allow (for example, not above zero). */
  validate?(mm: number): boolean;
  id?: string;
}

/**
 * A text field for a length. It shows the value in the project unit and accepts a number with an
 * optional `mm`, `cm` or `m` (see `parseLength`). Enter or blur commits; Esc restores. Text that
 * is not an allowed length is marked and not committed; leaving the field restores the value.
 * Untouched text never commits, so the display's rounding cannot change a stored value.
 */
export function LengthInput({ label, valueMm, unit, onCommit, validate, id }: Props) {
  const shown = formatLength(valueMm, unit);
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  const reset = () => {
    setDraft(null);
    setInvalid(false);
  };
  /** Returns whether the field is now consistent (committed, or nothing to commit). */
  const commit = (): boolean => {
    if (draft === null || draft === shown) {
      reset();
      return true;
    }
    const mm = parseLength(draft, unit);
    if (mm === null || (validate !== undefined && !validate(mm))) {
      setInvalid(true);
      return false;
    }
    reset();
    if (mm !== valueMm) onCommit(mm);
    return true;
  };

  return (
    <Input
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      className="tabular-nums"
      aria-label={label}
      aria-invalid={invalid}
      value={draft ?? shown}
      onChange={(e) => {
        setDraft(e.target.value);
        setInvalid(false);
      }}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          reset();
        }
      }}
      onBlur={() => {
        if (!commit()) reset();
      }}
    />
  );
}
