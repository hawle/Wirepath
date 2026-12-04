import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface Props {
  /** The accessible name of the field. */
  label: string;
  value: number;
  /** Called with the new whole number after Enter or leaving the field. */
  onCommit(value: number): void;
  /** Refuse numbers the field does not allow (for example, not below 1). */
  validate?(value: number): boolean;
  /** The value is the catalog's, not the user's: shown in grey. */
  inherited?: boolean;
  id?: string;
}

/**
 * A field for a whole number (gangs, watts, IP rating). Enter or blur commits, Esc restores; text
 * that is not an allowed number is marked and never committed.
 */
export function NumberInput({ label, value, onCommit, validate, inherited = false, id }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  const reset = () => {
    setDraft(null);
    setInvalid(false);
  };
  /** Returns whether the field is now consistent (committed, or nothing to commit). */
  const commit = (): boolean => {
    const text = draft?.trim();
    if (text === undefined || text === String(value)) {
      reset();
      return true;
    }
    const n = /^\d+$/.test(text) ? Number(text) : null;
    if (n === null || (validate !== undefined && !validate(n))) {
      setInvalid(true);
      return false;
    }
    reset();
    onCommit(n);
    return true;
  };

  return (
    <Input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      data-inherited={inherited || undefined}
      className={cn("tabular-nums", inherited && "text-muted-foreground")}
      aria-label={label}
      aria-invalid={invalid}
      value={draft ?? String(value)}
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
