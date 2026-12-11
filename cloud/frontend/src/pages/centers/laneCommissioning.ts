export interface LaneCredential {
  id: string;
  rawKey: string;
  centerSlug: string;
  laneNumber: number;
}

export function laneCommissioningFile(credential: LaneCredential, portalOrigin: string) {
  const portal = new URL(portalOrigin);
  const uat = portal.hostname === "uat-app.petc.siiportal.com";
  const production = portal.hostname === "petc.siiportal.com";
  const profile = uat ? "accreditation-demo" : production ? "production" : "dev";
  const cloudUrl = uat
    ? "https://uat-api.petc.siiportal.com"
    : production
      ? "https://app.petc.siiportal.com"
      : portal.origin;
  const updateChannel = uat ? "uat" : "stable";
  const updateUrl = uat || production ? `${portal.origin}/downloads/desktop/${updateChannel}` : "";
  const govMock = !(uat || production);
  return {
    filename: `petc-${credential.centerSlug}-lane-${credential.laneNumber}.properties`,
    contents: [
      "# PETC lane commissioning file. Keep this file restricted.",
      `petc.profile=${profile}`,
      `petc.cloud.url=${cloudUrl}`,
      `petc.cloud.key=${credential.rawKey}`,
      `petc.expected.center=${credential.centerSlug}`,
      `petc.expected.lane=${credential.laneNumber}`,
      `petc.update.url=${updateUrl}`,
      `petc.gov.mock=${govMock}`,
      ...(production ? [] : ["petc.enforce.hardware=false"]),
      "",
    ].join("\n"),
  };
}
