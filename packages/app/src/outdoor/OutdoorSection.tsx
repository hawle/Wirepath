import { InspectorPanel, InspectorRow, Muted } from "@/components/inspector";
import { devicesOnLevel } from "../devices/geometry.ts";
import { t } from "../messages/t.ts";
import { useSession } from "../session/store.ts";
import { TextInput } from "../ui/TextInput.tsx";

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
    <InspectorPanel
      aria-label={t("inspector.outdoor")}
      title={space.name}
      action={<Muted>{t("inspector.outdoor")}</Muted>}
    >
      <InspectorRow label={t("inspector.name")} htmlFor="outdoor-name">
        <TextInput
          id="outdoor-name"
          label={t("inspector.name")}
          value={space.name}
          onCommit={(name) =>
            applyEdit({ type: "setRoomTypeAndName", spaceId: space.id, roomType: "outdoor", name })
          }
        />
      </InspectorRow>
      <h3 className="m-0 text-xs font-normal text-muted-foreground">{t("inspector.outdoorDevices")}</h3>
      {devices.length === 0 ? (
        <p className="m-0 text-muted-foreground">{t("inspector.outdoorNoDevices")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {devices.map((d) => (
            <li key={d.id}>{typeName(d.type)}</li>
          ))}
        </ul>
      )}
    </InspectorPanel>
  );
}
