import styles from "./Logomark.module.css";

/** The Wirepath icon: a rounded w with the accent junction box above its middle stroke. Decorative; the Wordmark beside it names the app. */
export function Logomark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className={[styles.mark, className].filter(Boolean).join(" ")}
    >
      <path
        d="M9 24 V38 a11.5 11.5 0 0 0 23 0 V30 M32 38 a11.5 11.5 0 0 0 23 0 V24"
        fill="none"
        stroke="currentColor"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect className={styles.box} x="26" y="12" width="12" height="12" rx="2" />
    </svg>
  );
}
