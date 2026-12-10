import type { Bom, Plan } from "@wirepath/engine";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLegend, FieldSet } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { t, type MessageKey } from "../messages/t.ts";
import {
  csvFiles,
  csvText,
  downloadCsv,
  exportFile,
  type CsvDialect,
  type CsvFile,
  type CsvShape,
} from "./csv.ts";

/** Rows of each file the preview shows (the header and the first lines). */
const PREVIEW_ROWS = 6;

const SHAPES: readonly CsvShape[] = ["one", "zip"];
const DIALECTS: readonly CsvDialect[] = ["comma", "semicolon"];

/** One-line hints under an option, where it has one. */
const HINT: Partial<Record<string, MessageKey>> = {
  one: "bom.csv.shape.one.hint",
  zip: "bom.csv.shape.zip.hint",
  semicolon: "bom.csv.dialect.semicolon.hint",
};

/**
 * The Export CSV dialog on the BOM page (PRD #256 stories 31, 32): One file (bom.csv, everything
 * to buy) or a Zip with 4 files (adding the cut list, Segments and Joints), Comma + decimal point
 * or Semicolon + decimal comma, a preview of each file, then Download. The files are built by
 * `csvFiles` and are UTF-8 with a byte order mark.
 */
export function ExportCsvDialog({
  bom,
  plan,
  open,
  onOpenChange,
}: {
  bom: Bom;
  plan: Plan;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const [shape, setShape] = useState<CsvShape>("one");
  const [dialect, setDialect] = useState<CsvDialect>("comma");
  const files = useMemo(() => (open ? csvFiles(bom, plan, shape) : []), [open, bom, plan, shape]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] gap-3 overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("bom.csv.title")}</DialogTitle>
          <DialogDescription>{t("bom.csv.description")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Choice
            legend={t("bom.csv.shape")}
            name="shape"
            value={shape}
            options={SHAPES.map((v) => [v, t(`bom.csv.shape.${v}` as MessageKey)])}
            onChange={(v) => setShape(v as CsvShape)}
          />
          <Choice
            legend={t("bom.csv.dialect")}
            name="dialect"
            value={dialect}
            options={DIALECTS.map((v) => [v, t(`bom.csv.dialect.${v}` as MessageKey)])}
            onChange={(v) => setDialect(v as CsvDialect)}
          />
        </div>
        <section aria-label={t("bom.csv.preview")} className="flex flex-col gap-2">
          {files.map((file) => (
            <Preview key={file.name} file={file} dialect={dialect} />
          ))}
        </section>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("bom.csv.cancel")}
          </Button>
          <Button
            onClick={() => {
              downloadCsv(exportFile(files, dialect, plan.name));
              onOpenChange(false);
            }}
          >
            {t("bom.csv.download")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Choice({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange(value: string): void;
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label" className="text-muted-foreground">
        {legend}
      </FieldLegend>
      <RadioGroup value={value} onValueChange={(v) => onChange(v)}>
        {options.map(([v, label]) => {
          const hint = HINT[v];
          return (
            <Field key={v} orientation="horizontal" className="items-start">
              <RadioGroupItem id={`csv-${name}-${v}`} value={v} />
              <Label htmlFor={`csv-${name}-${v}`} className="flex flex-col items-start gap-0.5">
                {label}
                {hint !== undefined && <span className="font-normal text-muted-foreground">{t(hint)}</span>}
              </Label>
            </Field>
          );
        })}
      </RadioGroup>
    </FieldSet>
  );
}

function Preview({ file, dialect }: { file: CsvFile; dialect: CsvDialect }) {
  const head = csvText({ ...file, rows: file.rows.slice(0, PREVIEW_ROWS) }, dialect).trimEnd();
  const more = file.rows.length - PREVIEW_ROWS;
  return (
    <figure aria-label={t("bom.csv.previewFile", { name: file.name })} className="flex flex-col gap-1">
      <figcaption className="text-xs font-medium">{file.name}</figcaption>
      <pre className="max-h-40 overflow-auto rounded-md bg-muted/50 p-2 font-mono text-[11px] leading-4 ring-1 ring-border">
        {head}
        {more > 0 && `\n${t("bom.csv.more", { count: more })}`}
      </pre>
    </figure>
  );
}
