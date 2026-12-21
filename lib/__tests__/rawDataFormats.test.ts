import { describe, expect, it } from "vitest";
import { DATA_FORMATS, formatData, type DataFormat } from "../rawDataFormats";

const sample = {
  vendor: "Acme & Co",
  total: 1200.5,
  paid: false,
  notes: "line 1",
  line_items: [{ sku: "A-1", qty: 2 }],
};

describe("raw data formats", () => {
  it("exposes the six export formats", () => {
    expect(DATA_FORMATS.map((format) => format.id)).toEqual([
      "json",
      "xml",
      "csv",
      "yaml",
      "tsv",
      "sql",
    ]);
  });

  it.each(DATA_FORMATS.map((format) => format.id))(
    "serializes %s without dropping the vendor field",
    (format: DataFormat) => {
      const output = formatData(sample, format);
      expect(output.length).toBeGreaterThan(0);
      expect(output).toContain("Acme");
      expect(output).not.toContain("<script");
    }
  );

  it("escapes XML, CSV, YAML, and SQL special characters", () => {
    const tricky = {
      name: `Bob "O'Hara" <admin>`,
      memo: "a,b\n\tc",
    };

    const xml = formatData(tricky, "xml");
    expect(xml).toContain("&lt;admin&gt;");
    expect(xml).toContain("&quot;");
    expect(xml).not.toContain("<admin>");

    const csv = formatData(tricky, "csv");
    expect(csv.split("\n")[0]).toContain("name");
    expect(csv).toContain('"a,b');

    const yaml = formatData(tricky, "yaml");
    expect(yaml).toContain("name:");
    expect(yaml).toContain("\\n");

    const sql = formatData(tricky, "sql");
    expect(sql).toContain("INSERT INTO extracted_document");
    expect(sql).toContain("''");
  });

  it("keeps TSV fields on a single row", () => {
    const tsv = formatData({ memo: "a\tb\nc" }, "tsv");
    const lines = tsv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).not.toContain("\t\t");
    expect(lines[1]).toContain("a b c");
  });
});
