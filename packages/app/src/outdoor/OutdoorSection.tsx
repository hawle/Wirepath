import { devicesOnLevel } from "../devices/geometry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import fields from "../ui/Field.module.css";
import { TextInput } from "../ui/TextInput.tsx";
import styles from "../workbench/Inspector.module.css";

/**
 * The selected Outdoor area: its name (renameable; the room type stays outdoor) and the devices
 * in it. It cannot be deleted: every Level has exactly one.
 */
export function OutdoorSection({ spaceId }: { spaceId: string }) {
  const plan = useSession((s) => s.plan);
  const applyEdit = useSession((s) => s.applyEdit);
  const space = plan?.spaces.find((s) => s.id === spaceId);
  if (plan === null || space === undefined || space.kind !== "outdoor") return null;
  const devices = devicesOnLevel(plan, space.levelId).filter((d) => d.spaceId === space.id);
  const typeName = (id: string) => plan.catalog.deviceTypes.find((d) => d.id === id)?.name ?? id;
  return (
    <section className={styles.panel} aria-label={t("inspector.outdoor")}>
      <div className={styles.head}>
        <h2>{space.name}</h2>
        <span className={styles.muted}>{t("inspector.outdoor")}</span>
      </div>
      <div className={styles.stack}>
        <div className={fields.field}>
          <label htmlFor="outdoor-name">{t("inspector.name")}</label>
          <TextInput
            id="outdoor-name"
            label={t("inspector.name")}
            value={space.name}
            onCommit={(name) =>
              applyEdit({ type: "setRoomTypeAndName", spaceId: space.id, roomType: "outdoor", name })
            }
          />
        </div>
        <h3 className={styles.muted}>{t("inspector.outdoorDevices")}</h3>
        {devices.length === 0 ? (
          <p className={styles.muted}>{t("inspector.outdoorNoDevices")}</p>
        ) : (
          <ul className={styles.list}>
            {devices.map((d) => (
              <li key={d.id}>{typeName(d.type)}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
