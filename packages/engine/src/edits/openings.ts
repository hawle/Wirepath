import { nextId } from "../ids.ts";
import { faceLength, overlappingOpening } from "../openings.ts";
import { removeObjects } from "../references.ts";
import type { Plan } from "../schema.ts";
import { EditError, type EditHandlers } from "./common.ts";

type Opening = Plan["openings"][number];
type OpeningType = Plan["catalog"]["openingTypes"][number];
type Swing = "face" | "partner";
type Hinge = "left" | "right" | "none";

/** What an Opening's values can be set to; every one is optional. `swing` is ignored with no hinge. */
export interface OpeningValues {
  widthMm?: number;
  heightMm?: number;
  sillMm?: number;
  hinge?: Hinge;
  swing?: Swing;
}

function requireType(plan: Plan, typeId: string): OpeningType {
  const type = plan.catalog.openingTypes.find((t) => t.id === typeId);
  if (type === undefined) throw new EditError(`opening type ${typeId} does not exist`);
  return type;
}

/** The swing a type has by default: toward the face it is placed on. */
const defaultSwing = (type: OpeningType): Swing => (type.hinge === "none" ? "face" : type.swing);

/** An Opening of the given base values, hinged or not (an unhinged one has no swing). */
function build(base: Omit<Opening, "hinge" | "swing">, hinge: Hinge, swing: Swing): Opening {
  return hinge === "none" ? { ...base, hinge } : { ...base, hinge, swing };
}

/** Refuse an Opening that does not fit its face, has bad numbers, or overlaps another Opening. */
function check(plan: Plan, opening: Opening) {
  const face = plan.wallFaces.find((f) => f.id === opening.wallFaceId);
  if (face === undefined) throw new EditError(`Wall face ${opening.wallFaceId} does not exist`);
  for (const [name, value] of [
    ["offset", opening.offsetMm],
    ["width", opening.widthMm],
    ["height", opening.heightMm],
    ["sill", opening.sillMm],
  ] as const) {
    if (!Number.isInteger(value)) throw new EditError(`an Opening's ${name} must be whole millimetres`);
  }
  if (opening.widthMm <= 0) throw new EditError("an Opening needs a width above zero");
  if (opening.heightMm <= 0) throw new EditError("an Opening needs a height above zero");
  if (opening.offsetMm < 0 || opening.sillMm < 0) throw new EditError("an Opening cannot start before zero");
  if (opening.offsetMm + opening.widthMm > faceLength(face) + 1) {
    throw new EditError("the Opening does not fit on the Wall face");
  }
  const other = overlappingOpening(plan, opening.wallFaceId, opening.offsetMm, opening.widthMm, opening.id);
  if (other !== undefined) throw new EditError(`the Opening would overlap ${other.id}`);
}

export const openingEdits = {
  /**
   * Add an Opening of a catalog type to a Wall face, with the next `opening-<n>` ID. It takes the
   * type's width, height, sill, hinge and swing unless given others. Refused when it runs past
   * the face or overlaps another Opening (touching at a jamb is fine). The cut through the Wall
   * is derived from the face, so nothing else changes.
   */
  addOpening(
    plan: Plan,
    {
      wallFaceId,
      openingType,
      offsetMm,
      ...values
    }: { wallFaceId: string; openingType: string; offsetMm: number } & OpeningValues,
  ): Plan {
    const catalogType = requireType(plan, openingType);
    const counters = { ...plan.counters };
    const opening = build(
      {
        id: nextId(counters, "opening"),
        wallFaceId,
        type: openingType,
        kind: catalogType.kind,
        offsetMm,
        widthMm: values.widthMm ?? catalogType.widthMm,
        heightMm: values.heightMm ?? catalogType.heightMm,
        sillMm: values.sillMm ?? catalogType.sillMm,
      },
      values.hinge ?? catalogType.hinge,
      values.swing ?? defaultSwing(catalogType),
    );
    check(plan, opening);
    return { ...plan, counters, openings: [...plan.openings, opening] };
  },

  /**
   * Change an Opening: slide it (`offsetMm`), resize it, set its height, sill, hinge or swing, or
   * attach it to another face (`wallFaceId`, which resets the swing to the type's default unless
   * one is given). Same refusals as adding.
   */
  updateOpening(
    plan: Plan,
    {
      openingId,
      changes,
    }: { openingId: string; changes: OpeningValues & { offsetMm?: number; wallFaceId?: string } },
  ): Plan {
    const current = plan.openings.find((o) => o.id === openingId);
    if (current === undefined) throw new EditError(`Opening ${openingId} does not exist`);
    let swing: Swing;
    if (changes.swing !== undefined) swing = changes.swing;
    else if (changes.wallFaceId !== undefined && changes.wallFaceId !== current.wallFaceId)
      swing = defaultSwing(requireType(plan, current.type));
    else swing = current.hinge === "none" ? "face" : current.swing;
    const { hinge: _hinge, swing: _swing, ...base } = current as Opening & { swing?: Swing };
    const updated = build(
      {
        ...base,
        wallFaceId: changes.wallFaceId ?? current.wallFaceId,
        offsetMm: changes.offsetMm ?? current.offsetMm,
        widthMm: changes.widthMm ?? current.widthMm,
        heightMm: changes.heightMm ?? current.heightMm,
        sillMm: changes.sillMm ?? current.sillMm,
      },
      changes.hinge ?? current.hinge,
      swing,
    );
    check(plan, updated);
    return { ...plan, openings: plan.openings.map((o) => (o === current ? updated : o)) };
  },

  /** Delete Openings. */
  deleteOpenings(plan: Plan, { openingIds }: { openingIds: string[] }): Plan {
    if (openingIds.length === 0) throw new EditError("no Openings to delete");
    for (const id of openingIds) {
      if (!plan.openings.some((o) => o.id === id)) throw new EditError(`Opening ${id} does not exist`);
    }
    return removeObjects(plan, "openings", openingIds);
  },
} satisfies EditHandlers;
