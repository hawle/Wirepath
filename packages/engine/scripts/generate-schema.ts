import { writeFileSync } from "node:fs";
import { z } from "zod";
import { Plan } from "../src/schema.ts";

const schema = { title: "Wirepath plan.json", ...z.toJSONSchema(Plan) };
const out = new URL("../schema/plan.schema.json", import.meta.url);
writeFileSync(out, JSON.stringify(schema, null, 2) + "\n");
console.log(`wrote ${out.pathname}`);
