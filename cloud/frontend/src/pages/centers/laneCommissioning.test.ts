import { expect, test } from "vitest";
import { laneCommissioningFile } from "./laneCommissioning";

test("a UAT credential for Lane 2 downloads with the slug and expected lane", () => {
  const file = laneCommissioningFile({
    id: "credential-id",
    rawKey: "example-key",
    centerSlug: "uat-center",
    laneNumber: 2,
  }, "https://uat-app.petc.siiportal.com");

  expect(file.filename).toBe("petc-uat-center-lane-2.properties");
  expect(file.contents.split("\n")).toEqual(expect.arrayContaining([
    "petc.profile=accreditation-demo",
    "petc.cloud.url=https://uat-api.petc.siiportal.com",
    "petc.cloud.key=example-key",
    "petc.expected.center=uat-center",
    "petc.expected.lane=2",
    "petc.update.url=https://uat-app.petc.siiportal.com/downloads/desktop/uat",
  ]));
});
