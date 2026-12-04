import { useState } from "react";
import { Input } from "@/components/ui/input";

interface Props {
  /** The accessible name of the field. */
  label: string;
  value: string;
  /** Called with the trimmed new text after Enter or leaving the field; never with empty text. */
  onCommit(text: string): void;
  id?: string;
}

/** A text field that commits on Enter or blur, restores on Esc, and keeps the old value if emptied. */
export function TextInput({ label, value, onCommit, id }: Props) {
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
      className="tabular-nums"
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
