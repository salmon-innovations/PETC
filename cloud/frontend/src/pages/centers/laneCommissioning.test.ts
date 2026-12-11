import { describe, expect, it } from "vitest";
import { laneCommissioningFile } from "./laneCommissioning";

const sample = {
  id: "cred-1",
  rawKey: "petc_secret_key",
  centerSlug: "marilao-petc-uat",
  laneNumber: 2,
};

describe("laneCommissioningFile", () => {
  it("sets petc.gov.mock=false for UAT portal origin", () => {
    const file = laneCommissioningFile(sample, "https://uat-app.petc.siiportal.com");

    expect(file.filename).toBe("petc-marilao-petc-uat-lane-2.properties");
    expect(file.contents).toContain("petc.profile=accreditation-demo");
    expect(file.contents).toContain("petc.cloud.url=https://uat-api.petc.siiportal.com");
    expect(file.contents).toContain("petc.gov.mock=false");
    expect(file.contents).toContain("petc.enforce.hardware=false");
  });

  it("sets petc.gov.mock=false and omits enforce.hardware=false for production portal origin", () => {
    const file = laneCommissioningFile(sample, "https://petc.siiportal.com");

    expect(file.contents).toContain("petc.profile=production");
    expect(file.contents).toContain("petc.cloud.url=https://app.petc.siiportal.com");
    expect(file.contents).toContain("petc.gov.mock=false");
    expect(file.contents).not.toContain("petc.enforce.hardware=false");
  });

  it("keeps petc.gov.mock=true for local development origins", () => {
    const file = laneCommissioningFile(sample, "http://localhost:3000");

    expect(file.contents).toContain("petc.profile=dev");
    expect(file.contents).toContain("petc.cloud.url=http://localhost:3000");
    expect(file.contents).toContain("petc.gov.mock=true");
  });
});
