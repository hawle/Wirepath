import { useRef, type ComponentProps } from "react";
import { t } from "../messages/t.ts";
import { Button } from "../ui/Button.tsx";
import { loadImage } from "./actions.ts";
import styles from "./underlay.module.css";

interface Props {
  label: string;
  variant?: ComponentProps<typeof Button>["variant"];
  /** Called with the reason when the chosen file cannot be used, and with null when it can. */
  onResult(error: string | null): void;
}

/** A button that opens the file chooser for a PNG, JPEG or WebP and loads the choice as the Level's image. */
export function ImagePicker({ label, variant = "line", onResult }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant={variant} onClick={() => input.current?.click()}>
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        className={styles.file}
        accept="image/png,image/jpeg,image/webp"
        aria-label={t("underlay.fileLabel")}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file !== undefined) onResult(await loadImage(file));
        }}
      />
    </>
  );
}
