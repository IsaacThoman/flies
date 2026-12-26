import assert from "node:assert/strict";
import { test } from "node:test";
import { contentType } from "./serve.ts";
import { SITE_ASSOCIATION, siteAssociation } from "./webBuild.ts";

test("the solo edition leaves legacy room links and shared passwords unclaimed by default", () => {
  for (const team of [undefined, "", "0"]) assert.equal(siteAssociation(team), null);
  assert.throws(() => siteAssociation("invalid"), /APPLE_TEAM_ID/);
  const links = JSON.parse(siteAssociation("ABCDE12345")!);
  const app = "ABCDE12345.com.isaacthoman.flies";
  assert.deepEqual(links.applinks.details[0].appIDs, [app]);
  assert.deepEqual(links.webcredentials.apps, [app]);
  assert.match(contentType(SITE_ASSOCIATION), /^application\/json/);
});

test("generated postcards have the same content type on the preview server and static host", () => {
  for (const suffix of [".jpg", ".jpeg"]) assert.equal(contentType("assets/lab-10" + suffix), "image/jpeg");
});
