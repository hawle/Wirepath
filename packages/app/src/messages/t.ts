import { en } from "./en.ts";

export type MessageKey = keyof typeof en;

type Params = Record<string, string | number>;

/**
 * The English text for a key. A key that is not in `messages/en.ts` fails typecheck.
 * `{name}` placeholders are filled from `params`.
 */
export function t(key: MessageKey, params?: Params): string {
  const text: string = en[key] ?? key;
  if (params === undefined) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(params[name] ?? whole));
}
