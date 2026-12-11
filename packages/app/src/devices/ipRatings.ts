import { t, type MessageKey } from "../messages/t.ts";

/**
 * The IP codes the Inspector offers (the IP table on elektrikstore.hu/IP-vedettseg-jelentese).
 * The saved value is the whole number, 44 for IP44. Each code's typical use is the catalog key
 * `ip.use.<code>`; its digits are `ip.dust.<first>` and `ip.water.<second>`.
 */
export const IP_CODES = [20, 22, 23, 40, 43, 44, 54, 55, 64, 65, 66] as const;

/** The first digits (solids, dust) and second digits (water) the table has. */
const DUST_DIGITS = [2, 4, 5, 6];
const WATER_DIGITS = [0, 2, 3, 4, 5, 6];

/** "IP44". */
export const ipLabel = (rating: number): string => `IP${rating}`;

/** The typical use of an offered code, or null for a code outside the list. */
export function ipUse(rating: number): string | null {
  return (IP_CODES as readonly number[]).includes(rating) ? t(`ip.use.${rating}` as MessageKey) : null;
}

/** What a code's two digits mean ("IP44: Dust: wire (≥ 1 mm) · Water: splashing water"), or null when a digit is not one the table has. */
export function ipMeaning(rating: number): string | null {
  if (!Number.isInteger(rating) || rating < 0 || rating > 99) return null;
  const first = Math.floor(rating / 10);
  const second = rating % 10;
  if (!DUST_DIGITS.includes(first) || !WATER_DIGITS.includes(second)) return null;
  return t("ip.meaning", {
    code: ipLabel(rating),
    dust: t(`ip.dust.${first}` as MessageKey),
    water: t(`ip.water.${second}` as MessageKey),
  });
}
