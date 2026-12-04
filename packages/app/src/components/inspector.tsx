import type { ComponentProps, ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

/**
 * Layout pieces every Inspector section shares, so all sections line up. Use these instead of
 * one-off markup: a section is an `InspectorPanel`; label + control pairs are `InspectorRow`s;
 * read-only facts are an `InspectorFacts` list.
 */

/** One section of the Inspector: a title, an optional action at the right, and its content. */
export function InspectorPanel({
  title,
  action,
  children,
  className,
  ...rest
}: Omit<ComponentProps<"section">, "title"> & { title?: ReactNode; action?: ReactNode }) {
  return (
    <section
      className={cn("flex animate-in flex-col gap-3 border-b p-3 duration-200 fade-in-0", className)}
      {...rest}
    >
      {(title !== undefined || action !== undefined) && (
        <div className="flex min-h-6 items-center justify-between gap-2">
          {title !== undefined && <h2 className="text-sm font-medium">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A label on the left and its control on the right. With `htmlFor` the label is a real `<label>`; else a plain span (for a labelled group). */
export function InspectorRow({
  label,
  htmlFor,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-2", className)}>
      {htmlFor === undefined ? (
        <span className="text-muted-foreground">{label}</span>
      ) : (
        <label htmlFor={htmlFor} className="text-muted-foreground">
          {label}
        </label>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A list of read-only facts: term on the left, value on the right. */
export function InspectorFacts({ className, ...rest }: ComponentProps<"dl">) {
  return (
    <dl
      className={cn(
        "m-0 grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-x-2 gap-y-1.5 [&_dd]:m-0 [&_dd]:tabular-nums [&_dt]:text-muted-foreground",
        className,
      )}
      {...rest}
    />
  );
}

/** Small grey helper text. */
export function Muted({ className, ...rest }: ComponentProps<"span">) {
  return <span className={cn("text-muted-foreground", className)} {...rest} />;
}

/** The engine's reason for a refusal or a parse error, under the controls it belongs to. */
export function InspectorError({ className, ...rest }: ComponentProps<typeof Alert>) {
  return <Alert variant="destructive" className={cn("py-1", className)} {...rest} />;
}

/**
 * A row that picks one of a few options: a labelled group of toggle buttons (`aria-pressed`) with
 * exactly one pressed. Pressing the pressed option again does nothing.
 */
export function InspectorChoice<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  options: readonly { value: V; label: ReactNode }[];
  onChange(value: V): void;
}) {
  return (
    <InspectorRow label={label}>
      <ToggleGroup
        aria-label={label}
        variant="outline"
        size="sm"
        spacing={0}
        className="w-full"
        value={[value]}
        onValueChange={(next) => {
          // Re-clicking the pressed option still reports it, as a plain button did.
          onChange((next.find((v) => v !== value) ?? value) as V);
        }}
      >
        {options.map((o) => (
          <ToggleGroupItem key={o.value} value={o.value} className="flex-1">
            {o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </InspectorRow>
  );
}

/**
 * A vertical list to pick one item from (Opening types, device types): plain rows, no box per
 * row. Hover is a quiet inset fill; the picked row is one solid step (the same as the tool rail's
 * pressed tool), never an outline. `onPick` also fires for the row that is already picked, as a
 * plain button would: re-picking can reset tool state.
 */
export function InspectorPicker({
  label,
  value,
  onPick,
  children,
  className,
}: {
  label: string;
  value: string | undefined;
  onPick(value: string): void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      orientation="vertical"
      spacing={0.5}
      className={cn("w-full", className)}
      value={value === undefined ? [] : [value]}
      onValueChange={(next) => {
        const picked = next.find((v) => v !== value) ?? value;
        if (picked !== undefined) onPick(picked);
      }}
    >
      {children}
    </ToggleGroup>
  );
}

/** One row of an `InspectorPicker`: an optional glyph, the name, and `meta` at the right. */
export function InspectorPickerItem({
  value,
  glyph,
  meta,
  children,
  className,
  ...rest
}: Omit<ComponentProps<typeof ToggleGroupItem>, "value" | "children"> & {
  value: string;
  glyph?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ToggleGroupItem
      value={value}
      className={cn(
        "group/pick h-auto min-h-7 w-full justify-start gap-2 px-2 py-1 text-left font-normal active:not-disabled:scale-[0.99]",
        "aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/90 aria-pressed:hover:text-primary-foreground",
        className,
      )}
      {...rest}
    >
      {glyph !== undefined && (
        <span className="flex size-5 shrink-0 items-center justify-center">{glyph}</span>
      )}
      <span className="min-w-0 truncate">{children}</span>
      {meta !== undefined && (
        <span className="ml-auto shrink-0 text-muted-foreground tabular-nums group-aria-pressed/pick:text-primary-foreground/70">
          {meta}
        </span>
      )}
    </ToggleGroupItem>
  );
}
