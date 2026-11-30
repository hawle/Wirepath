import type { ComponentProps } from "react";
import styles from "./Button.module.css";

type Props = ComponentProps<"button"> & {
  /** `primary`: the accent pill; `line`: an outlined pill; `link`: a small underlined text button. */
  variant?: "primary" | "line" | "link";
};

export function Button({ variant = "primary", className, type = "button", ...rest }: Props) {
  return <button type={type} className={[styles[variant], className].filter(Boolean).join(" ")} {...rest} />;
}
