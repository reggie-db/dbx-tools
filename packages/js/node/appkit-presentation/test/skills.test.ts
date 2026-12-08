import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { describe, it } from "node:test";
import { databricksWorkspace } from "@dbx-tools/appkit-mastra";
import { RequestContext } from "@mastra/core/request-context";
import { PRESENTATION_SKILLS_MOUNT, presentationSkillMounts } from "../src/skills.ts";

describe("presentationSkillMounts", () => {
  it("locates the packaged skill tree", async () => {
    const [mount] = presentationSkillMounts();
    assert.ok(mount);
    assert.equal(mount.mountPath, PRESENTATION_SKILLS_MOUNT);
    const names = (await readdir(mount.root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    assert.deepEqual(names, ["presentation-authoring", "presentation-design"]);
    for (const name of names) {
      assert.ok((await readFile(`${mount.root}/${name}/SKILL.md`, "utf8")).length > 0);
    }
  });

  it("discovers both skills through Mastra's native workspace integration", async () => {
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      extraSkillMounts: presentationSkillMounts(),
    });
    const configured = workspace.skills;
    assert.ok(configured);
    const skills =
      (await configured.getScoped?.({ requestContext: new RequestContext() })) ?? configured;
    for (const name of ["presentation-authoring", "presentation-design"]) {
      const discovered = await skills.search(name);
      assert.ok(discovered.some((skill) => skill.skillName === name));
    }
  });
});
