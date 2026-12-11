import { InspectorRow } from "@/components/inspector";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { t } from "../messages/t.ts";
import { IP_CODES, ipLabel, ipMeaning, ipUse } from "./ipRatings.ts";

const DEFAULT = "default";

/**
 * The IP rating as a list: "Type default (IPnn)" first (clears the override), then the offered
 * codes with their typical use. `overrides` is each selected device's own rating (undefined when
 * it has none); several different ones show Mixed. A saved code outside the list shows as itself
 * and stays until another is picked. Under it, what the chosen code's two digits mean.
 */
export function IpRatingField({
  overrides,
  typeRating,
  onPick,
}: {
  overrides: readonly (number | undefined)[];
  typeRating: number | undefined;
  /** The picked rating, or null for the type's own. */
  onPick(rating: number | null): void;
}) {
  const keys = new Set(overrides.map((o) => (o === undefined ? DEFAULT : String(o))));
  const value = keys.size === 1 ? [...keys][0]! : null;
  const shown = value === null ? null : value === DEFAULT ? typeRating : Number(value);
  const unlisted = shown !== null && shown !== undefined && value !== DEFAULT && !isListed(shown);
  const meaning = shown === null || shown === undefined ? null : ipMeaning(shown);
  const defaultLabel = t("device.ipTypeDefault", {
    code: typeRating === undefined ? "" : ipLabel(typeRating),
  });

  const label = (key: string | null): string =>
    key === null ? t("device.ipMixed") : key === DEFAULT ? defaultLabel : ipLabel(Number(key));
  return (
    <>
      <InspectorRow label={t("device.ipRating")} htmlFor="device-ipRating">
        <Select
          value={value}
          onValueChange={(next) => {
            if (next !== null) onPick(next === DEFAULT ? null : Number(next));
          }}
        >
          <SelectTrigger id="device-ipRating" aria-label={t("device.ipRating")} className="w-full">
            <SelectValue placeholder={t("device.ipMixed")}>{label}</SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} className="w-80">
            <SelectItem value={DEFAULT}>{defaultLabel}</SelectItem>
            {unlisted && <SelectItem value={String(shown)}>{ipLabel(shown)}</SelectItem>}
            {IP_CODES.map((code) => (
              <SelectItem key={code} value={String(code)}>
                <span className="max-w-64 whitespace-normal">
                  <b className="font-medium">{ipLabel(code)}</b> {ipUse(code)}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </InspectorRow>
      {meaning !== null && <p className="m-0 text-muted-foreground">{meaning}</p>}
    </>
  );
}

const isListed = (rating: number) => (IP_CODES as readonly number[]).includes(rating);
