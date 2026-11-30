import { t } from "../messages/t.ts";
import styles from "../workbench/Inspector.module.css";
import { Button } from "./Button.tsx";
import fields from "./Field.module.css";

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
    <div className={fields.field}>
      <span />
      <span className={styles.muted}>
        {overridden ? (
          <>
            <span className={fields.dot} aria-hidden="true">
              ●
            </span>{" "}
            {t("catalog.overridden", { value: catalog })}{" "}
            <Button variant="link" onClick={onReset}>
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
