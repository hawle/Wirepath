import { Button } from "@/components/ui/button";
import { t } from "../messages/t.ts";

/**
 * The line under an inspector field whose value the catalog supplies: "from catalog" while it is
 * the catalog's, else a dot, the catalog value (already formatted) and a Reset link.
 */
export function CatalogNote({
  overridden,
  catalog,
  onReset,
}: {
  overridden: boolean;
  catalog: string;
  onReset(): void;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-2">
      <span />
      <span className="text-muted-foreground">
        {overridden ? (
          <>
            <span className="text-primary" aria-hidden="true">
              ●
            </span>{" "}
            {t("catalog.overridden", { value: catalog })}{" "}
            <Button variant="link" size="xs" className="h-auto px-0" onClick={onReset}>
              {t("catalog.reset")}
            </Button>
          </>
        ) : (
          t("catalog.fromCatalog")
        )}
      </span>
    </div>
  );
}
