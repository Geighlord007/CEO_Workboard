import { describe, expect, it } from "vitest";
import { buildPartialRow, type FieldSpec } from "../sync";

describe("sync partial-update safety", () => {
  it("omits unprovided fields so existing DB columns are never overwritten with null", () => {
    type Row = { name: string; industry: string | null; location: string | null };
    const specs: FieldSpec<Row>[] = [
      { key: "name", col: "name", parse: (v) => String(v ?? "").trim() },
      { key: "industry", col: "industry", parse: (v) => (v ? String(v) : null) },
      { key: "location", col: "location", parse: (v) => (v ? String(v) : null) },
    ];
    const partial = buildPartialRow<Row>({ wtc_id: 12, name: "北科生物" }, specs);
    expect(partial).toEqual({ name: "北科生物" });
    expect("industry" in partial).toBe(false);
    expect("location" in partial).toBe(false);
  });
});
