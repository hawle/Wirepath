import { levelRoof, type Plan } from "@wirepath/engine";
import { memo, useMemo } from "react";
import type { Mode } from "../keymap/registry.ts";
import { t } from "../messages/t.ts";
import type { Point } from "../view/matrix.ts";
import { labelPoint, regionAreaM2, wallBandPolygon } from "./geometry.ts";
import { OutdoorHatch } from "../outdoor/OutdoorHatch.tsx";
import styles from "./PlanDrawing.module.css";

interface Props {
  plan: Plan;
  levelId: string;
  mode: Mode;
  /** Pixels per millimetre: text is sized in plan units so it stays the same size on screen. */
  scale: number;
}

const points = (ring: readonly Point[]) => ring.map((p) => `${p.x},${p.y}`).join(" ");
const path = (rings: readonly (readonly Point[])[]) =>
  rings.map((ring) => `M${ring.map((p) => `${p.x} ${p.y}`).join("L")}Z`).join("");

/**
 * One Level of a Plan, read-only, in plan millimetres: room fills with name and area, Wall bands,
 * Room dividers and Wall faces. In Attic mode the faces stay as dimmed references and the Eave
 * faces are marked. Strokes keep their pixel width through `vector-effect`.
 */
export const PlanDrawing = memo(function PlanDrawing({ plan, levelId, mode, scale }: Props) {
  const attic = mode === "attic";
  const level = useMemo(() => {
    const faces = plan.wallFaces.filter((f) => f.levelId === levelId);
    const faceById = new Map(faces.map((f) => [f.id, f]));
    // Only Attic mode marks them (and no Wall face moves there): proposing them traces the Level's outer faces.
    const eaves = new Set(attic ? (levelRoof(plan, levelId)?.eaveWallFaceIds ?? []) : []);
    const rooms = plan.spaces.flatMap((s) => (s.levelId === levelId && s.kind !== "outdoor" ? [s] : []));
    const bands = plan.walls.flatMap((wall) => {
      const polygon = wallBandPolygon(wall, faceById);
      return polygon === null ? [] : [{ id: wall.id, polygon }];
    });
    const dividers = plan.roomDividers.filter((d) => d.levelId === levelId);
    return { faces, eaves, rooms, bands, dividers };
  }, [plan, levelId, attic]);

  return (
    <>
      {!attic && <OutdoorHatch plan={plan} levelId={levelId} scale={scale} />}
      {!attic && (
        <g>
          {level.rooms.map((room) => (
            <path
              key={room.id}
              data-room={room.id}
              className={styles.room}
              fillRule="evenodd"
              d={path([room.polygon.outline, ...room.polygon.holes])}
            />
          ))}
        </g>
      )}
      <g className={attic ? styles.dim : undefined}>
        {level.bands.map((band) => (
          <polygon key={band.id} data-wall={band.id} className={styles.band} points={points(band.polygon)} />
        ))}
        {level.faces.map((face) => (
          <line
            key={face.id}
            data-face={face.id}
            data-eave={attic && level.eaves.has(face.id) ? "true" : undefined}
            className={styles.face}
            x1={face.a.x}
            y1={face.a.y}
            x2={face.b.x}
            y2={face.b.y}
          />
        ))}
      </g>
      {attic &&
        level.faces
          .filter((face) => level.eaves.has(face.id))
          .map((face) => (
            <line
              key={face.id}
              className={styles.eave}
              x1={face.a.x}
              y1={face.a.y}
              x2={face.b.x}
              y2={face.b.y}
            />
          ))}
      {!attic &&
        level.dividers.map((divider) => (
          <polyline
            key={divider.id}
            data-divider={divider.id}
            className={styles.divider}
            points={points(divider.polyline)}
          />
        ))}
      {!attic &&
        level.rooms.map((room) => {
          const at = labelPoint(room.polygon);
          return (
            <g key={room.id} className={styles.label}>
              <text className={styles.roomName} x={at.x} y={at.y - 4 / scale} fontSize={12 / scale}>
                {room.name}
              </text>
              <text className={styles.roomArea} x={at.x} y={at.y + 11 / scale} fontSize={10 / scale}>
                {t("canvas.roomArea", { area: regionAreaM2(room.polygon).toFixed(1) })}
              </text>
            </g>
          );
        })}
    </>
  );
});
