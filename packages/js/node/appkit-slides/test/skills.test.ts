import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { promisify } from "node:util";
import { databricksWorkspace } from "@dbx-tools/appkit-mastra";
import { applyPublishConfig } from "@dbx-tools/projen";
import { RequestContext } from "@mastra/core/request-context";
import { slidesSkillMounts, SLIDES_SKILLS_MOUNT } from "../index.ts";

const temporary: string[] = [];
const exec = promisify(execFile);
after(async () => Promise.all(temporary.map((path) => rm(path, { recursive: true, force: true }))));

async function skillsFor(root: string) {
  const workspace = databricksWorkspace({
    assistantPaths: false,
    sandbox: false,
    extraSkillMounts: [{ root, mountPath: SLIDES_SKILLS_MOUNT }],
  });
  const configured = workspace.skills;
  assert.ok(configured);
  return (await configured.getScoped?.({ requestContext: new RequestContext() })) ?? configured;
}

describe("slidesSkillMounts", () => {
  it("publishes the actual concise skill and every progressive reference", async () => {
    const [mount] = slidesSkillMounts();
    assert.ok(mount);
    assert.equal(mount.mountPath, SLIDES_SKILLS_MOUNT);
    const rootEntries = await readdir(mount.root);
    assert.deepEqual(rootEntries, ["dbx-tools-slides"]);
    const entry = await readFile(join(mount.root, "dbx-tools-slides", "SKILL.md"), "utf8");
    assert.match(entry, /^---\nname: dbx-tools-slides\n/);
    assert.match(entry, /deck_get_info/);
    assert.doesNotMatch(entry, /\/Users\//);
    const references = await readdir(join(mount.root, "dbx-tools-slides", "references"));
    assert.deepEqual(references.sort(), [
      "batching.md",
      "branding.md",
      "editorial-recipes.md",
      "native-authoring.md",
      "provenance.md",
      "quality.md",
    ]);
    for (const reference of references) {
      assert.match(entry, new RegExp(`references/${reference.replace(".", "\\.")}`));
    }
  });

  it("works after relocation and exposes native search, activation, and reference reads", async () => {
    const [mount] = slidesSkillMounts();
    assert.ok(mount);
    const relocated = await mkdtemp(join(tmpdir(), "dbx-tools-slides-skill-"));
    temporary.push(relocated);
    await cp(mount.root, relocated, { recursive: true });
    const skills = await skillsFor(relocated);
    const found = await skills.search("create an editable branded presentation deck");
    assert.equal(found[0]?.skillName, "dbx-tools-slides");
    const activated = await skills.get("dbx-tools-slides");
    assert.match(activated?.instructions ?? "", /Confirm the returned deck id before writes/);
    assert.match(
      (await skills.getReference("dbx-tools-slides", "references/batching.md")) ?? "",
      /Promise\.all/,
    );
  });

  it("keeps skill assets usable from a packed package relocated outside the workspace", async () => {
    const temporaryRoot = await mkdtemp(join(tmpdir(), "dbx-tools-slides-pack-"));
    temporary.push(temporaryRoot);
    const packageRoot = join(import.meta.dirname, "..");
    const archiveRoot = join(temporaryRoot, "archive");
    await exec(process.execPath, ["pm", "pack", "--ignore-scripts", "--destination", archiveRoot], {
      cwd: packageRoot,
    });
    const [archive] = await readdir(archiveRoot);
    assert.ok(archive?.endsWith(".tgz"));
    await exec("tar", ["-xzf", join(archiveRoot, archive), "-C", temporaryRoot]);
    const consumerModules = join(temporaryRoot, "node_modules", "@dbx-tools");
    await mkdir(consumerModules, { recursive: true });
    const packed = join(consumerModules, "appkit-slides");
    await rename(join(temporaryRoot, "package"), packed);
    assert.equal(
      await readFile(join(packed, "skills/dbx-tools-slides/SKILL.md"), "utf8").then((content) =>
        content.includes("name: dbx-tools-slides"),
      ),
      true,
    );
    // Explicit post-compile smoke exercises the same manifest transform as release.
    if (process.env.DBX_TOOLS_SLIDES_PACKED_SMOKE === "1") {
      const manifestPath = join(packed, "package.json");
      const published = applyPublishConfig(JSON.parse(await readFile(manifestPath, "utf8")));
      await chmod(manifestPath, 0o644);
      await writeFile(manifestPath, JSON.stringify(published));
      assert.equal(published.main, "./lib/index.js");
      await readFile(join(packed, "lib/index.js"));
    }
    const result = await exec(
      process.execPath,
      [
        "--eval",
        [
          `import { slidesSkillMounts } from "@dbx-tools/appkit-slides";`,
          `import { databricksWorkspace } from "@dbx-tools/appkit-mastra";`,
          "const [mount] = slidesSkillMounts();",
          "const workspace = databricksWorkspace({assistantPaths:false,sandbox:false,extraSkillMounts:[mount]});",
          "const skills = workspace.skills;",
          "console.log(JSON.stringify(await skills.search('editable branded presentation deck')));",
          "console.log((await skills.get('dbx-tools-slides')).instructions);",
          "console.log(await skills.getReference('dbx-tools-slides','references/batching.md'));",
        ].join(""),
      ],
      {
        cwd: temporaryRoot,
        env: {
          ...process.env,
          NODE_PATH: join(import.meta.dirname, "../../../../../node_modules"),
        },
      },
    );
    assert.match(result.stdout, /dbx-tools-slides/);
    assert.match(result.stdout, /Confirm the returned deck id before writes/);
    assert.match(result.stdout, /Promise\.all/);
  });

  it("preserves omission and first-name precedence without advertising duplicates", async () => {
    const empty = databricksWorkspace({ assistantPaths: false, sandbox: false });
    assert.equal(empty.skills, undefined);
    const [mount] = slidesSkillMounts();
    assert.ok(mount);
    const override = await mkdtemp(join(tmpdir(), "dbx-tools-slides-override-"));
    temporary.push(override);
    const skill = join(override, "dbx-tools-slides");
    await Bun.$`mkdir -p ${skill}`;
    await Bun.write(
      join(skill, "SKILL.md"),
      "---\nname: dbx-tools-slides\ndescription: Consumer override for decks.\n---\n\nUse the consumer procedure.\n",
    );
    const workspace = databricksWorkspace({
      assistantPaths: false,
      sandbox: false,
      extraSkillMounts: [{ root: override, mountPath: "/override" }, mount],
    });
    const configured = workspace.skills;
    assert.ok(configured);
    const skills =
      (await configured.getScoped?.({ requestContext: new RequestContext() })) ?? configured;
    assert.match((await skills.get("dbx-tools-slides"))?.instructions ?? "", /consumer procedure/);
    assert.equal(
      (await skills.search("deck slides")).filter((x) => x.skillName === "dbx-tools-slides").length,
      1,
    );
  });
});
