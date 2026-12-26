import { describe, expect, it } from "vitest";
import { buildXlsxBlob, parseCsv } from "./reportExport";

describe("reportExport", () => {
  it("parses RFC-4180 CSV with quoted commas and escaped quotes", () => {
    const csv = 'Test ID,Center,State\r\n"T-1","Marilao, Bulacan","ACCEPTED"\r\n"T-2","Quote ""Test""","BLOCKED"\r\n';
    expect(parseCsv(csv)).toEqual([
      ["Test ID", "Center", "State"],
      ["T-1", "Marilao, Bulacan", "ACCEPTED"],
      ["T-2", 'Quote "Test"', "BLOCKED"],
    ]);
  });

  it("builds a valid OOXML .xlsx zip archive containing headers and rows", async () => {
    const blob = buildXlsxBlob(
      "LTMS Submissions",
      ["Test ID", "Center", "State"],
      [["TST-001", "Marilao ETC", "ACCEPTED"]]
    );
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    // PK\x03\x04 ZIP local file header signature
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    const decoded = new TextDecoder().decode(bytes);
    expect(decoded).toContain("xl/worksheets/sheet1.xml");
    expect(decoded).toContain("Marilao ETC");
    expect(decoded).toContain("TST-001");
  });
});
