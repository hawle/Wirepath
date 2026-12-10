import type { Bom, Plan } from "@wirepath/engine";
import type { ComponentType } from "react";
import { t, type MessageKey } from "../messages/t.ts";
import { CableSection } from "./CableSection.tsx";
import { ConduitSection } from "./ConduitSection.tsx";
import { DevicesSection } from "./DevicesSection.tsx";
import { JointsSection } from "./JointsSection.tsx";
import { DrillSection } from "./DrillSection.tsx";
import { ProtectionSection } from "./ProtectionSection.tsx";
import { metres } from "./format.ts";
import { SegmentsSection } from "./SegmentsSection.tsx";

export interface BomSectionProps {
  readonly bom: Bom;
  readonly plan: Plan;
}

/**
 * One section of the BOM page. The page lists them in this order, the contents rail gets one entry
 * each (with `count`), and the totals row one cell per section that has a `total`.
 */
export interface BomSection {
  /** The anchor the rail jumps to: `bom-<name>`. */
  readonly id: string;
  readonly title: MessageKey;
  /** A quiet note beside the title. */
  readonly meta?: MessageKey;
  /** The rail's count: "311 m", "58 Wagos". */
  count(bom: Bom): string;
  /** The totals row cell; the label defaults to the title. */
  readonly total?: { readonly label?: MessageKey; value(bom: Bom): string };
  readonly Component: ComponentType<BomSectionProps>;
}

/**
 * The BOM sections, in page order: Cable, then Conduit, Boxes and devices, Joints, Protection,
 * Drill points, Segments (spec "Bill of materials"). Adding a section is one entry here (plus its
 * engine section in `bom()` and its texts in `messages/en.ts`).
 */
export const BOM_SECTIONS: readonly BomSection[] = [
  {
    id: "bom-cable",
    title: "bom.cable",
    meta: "bom.cable.meta",
    count: (bom) => metres(bom.cable.totalM),
    total: { value: (bom) => metres(bom.cable.totalM) },
    Component: CableSection,
  },
  {
    id: "bom-conduit",
    title: "bom.conduit",
    meta: "bom.conduit.meta",
    count: (bom) => metres(bom.conduit.totalM),
    total: { value: (bom) => metres(bom.conduit.totalM) },
    Component: ConduitSection,
  },
  {
    id: "bom-devices",
    title: "bom.devices",
    meta: "bom.devices.meta",
    count: (bom) => t("bom.devices.railCount", { count: bom.devices.totalBoxes }),
    total: { label: "bom.devices.totals", value: (bom) => String(bom.devices.totalBoxes) },
    Component: DevicesSection,
  },
  {
    id: "bom-joints",
    title: "bom.joints",
    meta: "bom.joints.meta",
    count: (bom) => t("bom.joints.count", { count: bom.joints.totalWagos }),
    total: { label: "bom.joints.wagos", value: (bom) => String(bom.joints.totalWagos) },
    Component: JointsSection,
  },
  {
    id: "bom-protection",
    title: "bom.protection",
    meta: "bom.protection.meta",
    count: (bom) => t("bom.protection.count", { count: bom.protection.totalParts }),
    total: { label: "bom.protection.totals", value: (bom) => String(bom.protection.totalParts) },
    Component: ProtectionSection,
  },
  {
    id: "bom-drills",
    title: "bom.drills",
    meta: "bom.drills.meta",
    count: (bom) => String(bom.drills.points.length),
    total: { value: (bom) => String(bom.drills.points.length) },
    Component: DrillSection,
  },
  {
    id: "bom-segments",
    title: "bom.segments",
    meta: "bom.segments.meta",
    count: (bom) => String(bom.segments.segments.length),
    total: { value: (bom) => String(bom.segments.segments.length) },
    Component: SegmentsSection,
  },
];
