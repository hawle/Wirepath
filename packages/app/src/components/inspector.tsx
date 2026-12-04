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
    <section className={cn("flex flex-col gap-3 border-b p-3", className)} {...rest}>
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
