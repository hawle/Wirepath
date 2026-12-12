import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface Props {
  /** The accessible name of the field. */
  label: string;
  value: string;
  /** Called with the trimmed new text after Enter or leaving the field; never with empty text. */
  onCommit(text: string): void;
  id?: string;
  /** The value is a default, not the user's own: it shows in grey. */
  inherited?: boolean;
  /** Shown but not editable (the setting has no effect now). */
  disabled?: boolean;
}

/** A text field that commits on Enter or blur, restores on Esc, and keeps the old value if emptied. */
export function TextInput({ label, value, onCommit, id, inherited = false, disabled = false }: Props) {
  const [draft, setDraft] = useState<string | null>(null);

  const finish = () => {
    const text = draft?.trim();
    setDraft(null);
    if (text !== undefined && text !== "" && text !== value) onCommit(text);
  };

  return (
    <Input
      id={id}
      type="text"
      autoComplete="off"
      disabled={disabled}
      data-inherited={inherited || undefined}
      className={cn("tabular-nums", inherited && "text-muted-foreground")}
      aria-label={label}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          finish();
        } else if (e.key === "Escape") {
          e.preventDefault();
          setDraft(null);
        }
      }}
      onBlur={finish}
    />
  );
}
