import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { parseProjectGhRemote, type ProjectGhAccount } from "@dbx-tools/core";

import { parseReleaseTagAnnotation } from "../src/release-options.ts";
import {
  refreshReleaseTagFromRemote,
  prepareReleaseBranch,
  resolveSuccessfulReleaseTag,
  runRelease,
  watchReleaseGithubActions,
} from "../tasks/release.ts";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function fixture(): { remote: string; root: string } {
  const base = mkdtempSync(join(tmpdir(), "release-tag-"));
  const remote = join(base, "remote.git");
  const root = join(base, "repo");
  execFileSync("git", ["init", "--bare", remote], { stdio: "ignore" });
  execFileSync("git", ["init", "-b", "main", root], { stdio: "ignore" });
  git(root, "config", "user.name", "Release Test");
  git(root, "config", "user.email", "release@example.com");
  git(root, "config", "core.hooksPath", "/dev/null");
  writeFileSync(join(root, "VERSION"), "1.0.0\n");
  writeFileSync(
    join(root, "package.json"),
    `${JSON.stringify({ name: "fixture", private: true, scripts: { bump: "node bump.mjs", "version:check": "true" } }, null, 2)}\n`,
  );
  writeFileSync(
    join(root, "bump.mjs"),
    [
      'import { writeFileSync } from "node:fs";',
      'writeFileSync("VERSION", "1.0.1\\n");',
      'writeFileSync("generated.txt", "1.0.1\\n");',
      'writeFileSync("install-env.txt", `${process.env.ONNXRUNTIME_NODE_INSTALL ?? ""}\\n`);',
      "",
    ].join("\n"),
  );
  git(root, "add", ".");
  git(root, "commit", "-m", "initial");
  git(root, "remote", "add", "origin", remote);
  git(root, "push", "--set-upstream", "origin", "main");
  return { remote, root };
}

describe("direct release tags", () => {
  it("fast-forwards a release branch that another worktree has checked out", async () => {
    const { remote, root } = fixture();
    const feature = join(root, "..", "feature");
    git(root, "worktree", "add", "-b", "feature", feature);
    writeFileSync(join(feature, "change.txt"), "change\n");
    git(feature, "add", ".");
    git(feature, "commit", "-m", "feature change");
    const head = git(feature, "rev-parse", "HEAD");

    await prepareReleaseBranch({ branch: "main", remote: "origin", root: feature });

    assert.equal(git(remote, "rev-parse", "refs/heads/main"), head);
    assert.equal(git(root, "rev-parse", "HEAD"), head);
    assert.equal(git(feature, "branch", "--show-current"), "feature");
    assert.equal(git(root, "branch", "--show-current"), "main");
  });

  it("refuses a dirty release worktree before moving remote refs", async () => {
    const { remote, root } = fixture();
    const feature = join(root, "..", "feature");
    git(root, "worktree", "add", "-b", "feature", feature);
    writeFileSync(join(feature, "change.txt"), "change\n");
    git(feature, "add", ".");
    git(feature, "commit", "-m", "feature change");
    const mainHead = git(root, "rev-parse", "HEAD");
    writeFileSync(join(root, "pending.txt"), "pending\n");

    await assert.rejects(
      () => prepareReleaseBranch({ branch: "main", remote: "origin", root: feature }),
      /cannot synchronize local main worktree .* working tree is not clean/,
    );

    assert.equal(git(remote, "rev-parse", "refs/heads/main"), mainHead);
    assert.equal(git(root, "rev-parse", "HEAD"), mainHead);
    assert.equal(git(root, "ls-remote", "--heads", "origin", "feature"), "");
    assert.match(git(root, "status", "--short"), /\?\? pending\.txt/);
  });

  it("refuses a diverged local release branch before moving remote refs", async () => {
    const { remote, root } = fixture();
    const feature = join(root, "..", "feature");
    git(root, "worktree", "add", "-b", "feature", feature);
    writeFileSync(join(feature, "feature.txt"), "feature\n");
    git(feature, "add", ".");
    git(feature, "commit", "-m", "feature change");
    writeFileSync(join(root, "main-only.txt"), "main\n");
    git(root, "add", ".");
    git(root, "commit", "-m", "local main change");
    const mainHead = git(root, "rev-parse", "HEAD");
    const remoteHead = git(remote, "rev-parse", "refs/heads/main");

    await assert.rejects(
      () => prepareReleaseBranch({ branch: "main", remote: "origin", root: feature }),
      /cannot safely fast-forward local main to feature/,
    );

    assert.equal(git(root, "rev-parse", "HEAD"), mainHead);
    assert.equal(git(remote, "rev-parse", "refs/heads/main"), remoteHead);
    assert.equal(git(root, "ls-remote", "--heads", "origin", "feature"), "");
  });

  it("fast-forwards an already-merged source branch to the release branch", async () => {
    const { remote, root } = fixture();
    const initial = git(root, "rev-parse", "HEAD");
    const feature = join(root, "..", "feature");
    try {
      git(root, "worktree", "add", "-b", "feature", feature);
      writeFileSync(join(feature, "feature.txt"), "feature\n");
      git(feature, "add", ".");
      git(feature, "commit", "-m", "feature change");
      git(feature, "push", "--set-upstream", "origin", "feature");

      git(root, "merge", "--ff-only", "feature");
      writeFileSync(join(root, "main.txt"), "main\n");
      git(root, "add", ".");
      git(root, "commit", "-m", "main advance");
      git(root, "push", "origin", "main");
      const releaseHead = git(root, "rev-parse", "HEAD");
      git(root, "reset", "--hard", initial);

      await prepareReleaseBranch({ branch: "main", remote: "origin", root: feature });

      assert.equal(git(feature, "rev-parse", "HEAD"), releaseHead);
      assert.equal(git(remote, "rev-parse", "refs/heads/feature"), releaseHead);
      assert.equal(git(remote, "rev-parse", "refs/heads/main"), releaseHead);
      assert.equal(git(feature, "branch", "--show-current"), "feature");
      assert.equal(git(root, "branch", "--show-current"), "main");
      assert.equal(git(root, "rev-parse", "HEAD"), releaseHead);
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("recognizes GitHub HTTPS, SSH, and configured SSH aliases", () => {
    assert.equal(
      parseProjectGhRemote("https://github.example.com/example/dbx-tools.git")?.repository,
      "example/dbx-tools",
    );
    assert.equal(
      parseProjectGhRemote("git@github.example.com:example/dbx-tools.git")?.repository,
      "example/dbx-tools",
    );
    assert.deepEqual(parseProjectGhRemote("git@github-release:example/dbx-tools.git"), {
      accountHint: "release",
      host: "github-release",
      repository: "example/dbx-tools",
    });
    assert.equal(parseProjectGhRemote("/tmp/remote.git"), undefined);
  });

  it("refreshes a local tag when the remote created a different annotated tag object", () => {
    const { remote, root } = fixture();
    try {
      git(root, "tag", "-a", "v1.0.0", "-m", "local annotation");
      const commit = git(root, "rev-parse", "HEAD");
      const remoteObject = execFileSync("git", ["mktag"], {
        cwd: remote,
        encoding: "utf8",
        input: [
          `object ${commit}`,
          "type commit",
          "tag v1.0.0",
          "tagger GitHub API <noreply@github.com> 1700000000 +0000",
          "",
          "remote annotation",
          "",
        ].join("\n"),
      }).trim();
      git(remote, "update-ref", "refs/tags/v1.0.0", remoteObject);

      refreshReleaseTagFromRemote({
        expectedObject: remoteObject,
        remote: "origin",
        root,
        tag: "v1.0.0",
      });

      assert.equal(git(root, "rev-parse", "refs/tags/v1.0.0"), remoteObject);
      assert.equal(git(root, "rev-parse", "refs/tags/v1.0.0^{}"), commit);
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("prints the matching run URL by default and watches it only when requested", async () => {
    const root = mkdtempSync(join(tmpdir(), "release-watch-"));
    const executable = join(root, "gh");
    const calls = join(root, "calls");
    const head = "0123456789abcdef0123456789abcdef01234567";
    const tag = "v1.0.1";
    writeFileSync(
      executable,
      [
        "#!/usr/bin/env node",
        'import { appendFileSync } from "node:fs";',
        "const args = process.argv.slice(2);",
        'appendFileSync(process.env.TEST_CALLS, `${args.join(" ")}\\n`);',
        'if (args[0] === "run" && args[1] === "list") {',
        "  console.log(JSON.stringify([{",
        "    databaseId: 42,",
        "    headBranch: process.env.TEST_TAG,",
        "    headSha: process.env.TEST_HEAD,",
        '    status: "in_progress",',
        '    url: "https://github.com/example/repo/actions/runs/42",',
        "  }]));",
        "}",
        'if (args[0] === "run" && args[1] === "watch" && process.env.TEST_CONCLUSION === "failure") {',
        "  process.exitCode = 1;",
        "}",
        "",
      ].join("\n"),
    );
    chmodSync(executable, 0o755);
    const account: ProjectGhAccount = {
      env: {
        ...process.env,
        PATH: `${root}:${process.env.PATH ?? ""}`,
        TEST_CALLS: calls,
        TEST_HEAD: head,
        TEST_TAG: tag,
      },
      host: "github.com",
      login: "release-user",
      remote: { host: "github.com", repository: "example/repo" },
      root,
    };

    try {
      await watchReleaseGithubActions({
        account,
        head,
        root,
        tag,
        watch: false,
        pollIntervalMs: 1,
        startTimeoutMs: 100,
      });
      const invocations = readFileSync(calls, "utf8");
      assert.match(invocations, /run list .*--workflow release\.yml/);
      assert.doesNotMatch(invocations, /run watch|run view|annotations/);
      assert.doesNotMatch(invocations, /--log(?:-failed)?/);
      assert.doesNotMatch(invocations, /\bcancel\b/);

      writeFileSync(calls, "");
      await watchReleaseGithubActions({
        account,
        head,
        root,
        tag,
        watch: true,
        pollIntervalMs: 1,
        startTimeoutMs: 100,
      });
      assert.match(readFileSync(calls, "utf8"), /run watch 42 .*--exit-status/);

      writeFileSync(calls, "");
      await assert.rejects(() =>
        watchReleaseGithubActions({
          account: {
            ...account,
            env: { ...account.env, TEST_CONCLUSION: "failure" },
          },
          head,
          root,
          tag,
          watch: true,
          pollIntervalMs: 1,
          startTimeoutMs: 100,
        }),
      );
      assert.match(readFileSync(calls, "utf8"), /run watch 42 .*--exit-status/);
      assert.match(readFileSync(calls, "utf8"), /run view 42 .*--log-failed/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("uses the newest valid tag from successful GitHub release workflow runs", () => {
    const { root } = fixture();
    const executable = join(root, "gh");
    const calls = join(root, "gh-calls");
    try {
      const successfulHead = git(root, "rev-parse", "HEAD");
      git(root, "tag", "-a", "v1.0.0", "-m", "v1.0.0");
      writeFileSync(join(root, "feature.txt"), "feature\n");
      git(root, "add", ".");
      git(root, "commit", "-m", "feat: unreleased change");
      git(root, "tag", "-a", "v1.0.1", "-m", "v1.0.1");
      writeFileSync(
        executable,
        [
          "#!/usr/bin/env node",
          'import { appendFileSync } from "node:fs";',
          "const args = process.argv.slice(2);",
          'appendFileSync(process.env.TEST_CALLS, `${args.join(" ")}\\n`);',
          "console.log(process.env.TEST_RUNS);",
          "",
        ].join("\n"),
      );
      chmodSync(executable, 0o755);
      const account: ProjectGhAccount = {
        env: {
          ...process.env,
          PATH: `${root}:${process.env.PATH ?? ""}`,
          TEST_CALLS: calls,
          TEST_RUNS: JSON.stringify([
            {
              databaseId: 43,
              headBranch: "v1.0.1",
              headSha: "0000000000000000000000000000000000000000",
              status: "completed",
              url: "https://github.com/example/repo/actions/runs/43",
            },
            {
              databaseId: 42,
              headBranch: "v1.0.0",
              headSha: successfulHead,
              status: "completed",
              url: "https://github.com/example/repo/actions/runs/42",
            },
          ]),
        },
        host: "github.com",
        login: "release-user",
        remote: { host: "github.com", repository: "example/repo" },
        root,
      };

      assert.equal(resolveSuccessfulReleaseTag({ account, prefix: "v", root }), "v1.0.0");
      const invocation = readFileSync(calls, "utf8");
      assert.match(invocation, /run list .*--workflow release\.yml/);
      assert.match(invocation, /--event push/);
      assert.match(invocation, /--status success/);

      assert.equal(
        resolveSuccessfulReleaseTag({
          account: { ...account, env: { ...account.env, TEST_RUNS: "[]" } },
          prefix: "v",
          root,
        }),
        undefined,
      );
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("carries task selections through the pushed annotation and skips optional checks", async () => {
    const { remote, root } = fixture();
    try {
      await runRelease({
        root,
        branch: "main",
        prefix: "v",
        remote: "origin",
        publish: "pypi",
        docs: false,
        validation: false,
        ciValidation: false,
        validationTasks: ["missing-task"],
        install: "never",
        localPublish: false,
        releaseNotes: false,
      });
      const annotation = git(remote, "for-each-ref", "--format=%(contents)", "refs/tags/v1.0.1");
      assert.deepEqual(parseReleaseTagAnnotation(annotation), {
        npm: false,
        pypi: true,
        docs: false,
        validation: false,
      });
      const output = join(root, "actions-output");
      execFileSync(
        process.execPath,
        [
          resolve(import.meta.dirname, "../tasks/release-options.ts"),
          "--tag",
          "v1.0.1",
          "--output",
          output,
        ],
        { cwd: root },
      );
      assert.equal(
        readFileSync(output, "utf8"),
        "npm=false\npypi=true\ndocs=false\nvalidation=false\n",
      );
      assert.equal(
        git(root, "rev-parse", "v1.0.1^{commit}"),
        git(remote, "rev-parse", "refs/heads/main"),
      );
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });
  it("commits the local bump, pushes main, and pushes an annotated tag", async () => {
    const { remote, root } = fixture();
    try {
      assert.equal(
        await runRelease({
          root,
          branch: "main",
          prefix: "v",
          remote: "origin",
          localPublish: false,
          releaseNotes: false,
          githubActionsWatcher: async () =>
            assert.fail("watcher should be skipped without account"),
        }),
        "v1.0.1",
      );
      assert.equal(git(root, "log", "-1", "--pretty=%s"), "chore(release): 1.0.1");
      assert.equal(git(root, "cat-file", "-t", "v1.0.1"), "tag");
      assert.equal(
        git(root, "rev-parse", "v1.0.1^{commit}"),
        git(remote, "rev-parse", "refs/heads/main"),
      );
      assert.equal(
        git(remote, "rev-parse", "refs/tags/v1.0.1^{commit}"),
        git(root, "rev-parse", "HEAD"),
      );
      assert.equal(readFileSync(join(root, "VERSION"), "utf8"), "1.0.1\n");
      assert.equal(readFileSync(join(root, "install-env.txt"), "utf8"), "skip\n");
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("skips the repeated demo check and passes the optional profile to demo deploy", async () => {
    const { root } = fixture();
    try {
      writeFileSync(
        join(root, "demo-deploy.mjs"),
        'import { writeFileSync } from "node:fs";\nwriteFileSync("demo-deployed", JSON.stringify(process.argv.slice(2)));\n',
      );
      writeFileSync(
        join(root, "package.json"),
        `${JSON.stringify(
          {
            name: "fixture",
            private: true,
            scripts: {
              bump: "node bump.mjs",
              "version:check": "true",
              "demo:deploy": "node demo-deploy.mjs",
            },
          },
          null,
          2,
        )}\n`,
      );
      git(root, "add", "package.json");
      git(root, "commit", "-m", "add demo:deploy");
      await runRelease({
        root,
        branch: "main",
        prefix: "v",
        remote: "origin",
        localPublish: false,
        demoDeploy: true,
        demoProfile: "FEVM-REGGIE-PIERCE-AWS",
        validation: false,
        releaseNotes: false,
      });
      assert.deepEqual(JSON.parse(readFileSync(join(root, "demo-deployed"), "utf8")), [
        "--no-validation",
        "--profile",
        "FEVM-REGGIE-PIERCE-AWS",
      ]);
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("runs demo deployment before watching GitHub Actions", async () => {
    const { root } = fixture();
    let watched = false;
    try {
      writeFileSync(
        join(root, "demo-deploy.mjs"),
        'import { writeFileSync } from "node:fs";\nwriteFileSync("demo-deployed", JSON.stringify(process.argv.slice(2)));\n',
      );
      writeFileSync(
        join(root, "package.json"),
        `${JSON.stringify(
          {
            name: "fixture",
            private: true,
            scripts: {
              bump: "node bump.mjs",
              "version:check": "true",
              "demo:deploy": "node demo-deploy.mjs",
            },
          },
          null,
          2,
        )}\n`,
      );
      git(root, "add", "package.json");
      git(root, "commit", "-m", "add demo:deploy");
      await runRelease({
        root,
        branch: "main",
        prefix: "v",
        remote: "origin",
        localPublish: false,
        demoDeploy: true,
        releaseNotes: false,
        resolveGithubAccount: () => ({
          env: process.env,
          host: "github.com",
          login: "release-user",
          remote: { host: "github.com", repository: "example/repo" },
          root,
        }),
        githubActionsWatcher: async ({ watch }) => {
          assert.deepEqual(JSON.parse(readFileSync(join(root, "demo-deployed"), "utf8")), [
            "--no-validation",
          ]);
          assert.equal(watch, false);
          watched = true;
        },
      });
      assert.deepEqual(JSON.parse(readFileSync(join(root, "demo-deployed"), "utf8")), [
        "--no-validation",
      ]);
      assert.equal(watched, true);
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("runs each validation task once before bump without invoking the lint fixer", async () => {
    const { root } = fixture();
    try {
      writeFileSync(
        join(root, "package.json"),
        `${JSON.stringify(
          {
            name: "fixture",
            private: true,
            scripts: {
              bump: "node bump.mjs",
              "version:check": "true",
              "lint:fix": "touch lint-fixed",
              lint: 'test ! -f generated.txt && test ! -f notes-started && printf "lint\\n" >> ../validation-runs',
            },
          },
          null,
          2,
        )}\n`,
      );
      await runRelease({
        root,
        branch: "main",
        prefix: "v",
        remote: "origin",
        localPublish: false,
        validationTasks: ["lint"],
        writeReleaseNotes: ({ root: notesRoot, version }) => {
          writeFileSync(join(notesRoot, "notes-started"), "");
          const destination = join(notesRoot, "docs", "releases", `v${version}.md`);
          mkdirSync(join(notesRoot, "docs", "releases"), { recursive: true });
          writeFileSync(destination, `# Release ${version}\n`);
          return destination;
        },
      });
      assert.equal(existsSync(join(root, "lint-fixed")), false);
      assert.equal(readFileSync(join(root, "..", "validation-runs"), "utf8"), "lint\n");
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("fails validation after local preparation but before remote push or bump", async () => {
    const { remote, root } = fixture();
    try {
      const head = git(root, "rev-parse", "HEAD");
      writeFileSync(
        join(root, "package.json"),
        `${JSON.stringify(
          {
            name: "fixture",
            private: true,
            scripts: {
              bump: "node bump.mjs",
              "version:check": "true",
              validate: "false",
            },
          },
          null,
          2,
        )}\n`,
      );
      writeFileSync(join(root, "pending.txt"), "pending\n");

      await assert.rejects(
        () =>
          runRelease({
            root,
            branch: "main",
            prefix: "v",
            remote: "origin",
            localPublish: false,
            releaseNotes: false,
            validationTasks: ["validate"],
          }),
        /bun(?:\.exe)? failed \(exit 1\)/,
      );

      assert.equal(git(root, "rev-parse", "HEAD^"), head);
      assert.equal(git(root, "log", "-1", "--pretty=%s"), "chore: prepare release");
      assert.equal(git(remote, "rev-parse", "refs/heads/main"), head);
      assert.equal(readFileSync(join(root, "VERSION"), "utf8"), "1.0.0\n");
      assert.equal(existsSync(join(root, "generated.txt")), false);
      assert.equal(readFileSync(join(root, "pending.txt"), "utf8"), "pending\n");
      assert.equal(git(root, "status", "--short"), "");
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("can use an existing bump when explicitly requested", async () => {
    const { root } = fixture();
    try {
      writeFileSync(join(root, "VERSION"), "1.0.1\n");
      writeFileSync(join(root, "generated.txt"), "1.0.1\n");
      git(root, "add", ".");
      git(root, "commit", "-m", "chore(release): 1.0.1");
      assert.equal(
        await runRelease({
          root,
          branch: "main",
          bump: false,
          prefix: "v",
          remote: "origin",
          localPublish: false,
          releaseNotes: false,
        }),
        "v1.0.1",
      );
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("commits Genie or fallback release notes with the version bump", async () => {
    const { root } = fixture();
    let releaseNotesInstructions: string | undefined;
    let releaseNotesSuccessfulTag: string | undefined;
    try {
      git(root, "tag", "-a", "v1.0.0", "-m", "v1.0.0");
      await runRelease({
        root,
        branch: "main",
        prefix: "v",
        remote: "origin",
        localPublish: false,
        releaseNotesInstructions: "Focus on operator-visible changes.",
        watchGithubActions: false,
        resolveGithubAccount: () => ({
          env: process.env,
          host: "github.com",
          login: "release-user",
          remote: { host: "github.com", repository: "example/repo" },
          root,
        }),
        resolveSuccessfulReleaseTag: () => "v1.0.0",
        githubActionsWatcher: async ({ watch }) => assert.equal(watch, false),
        writeReleaseNotes: ({ root: notesRoot, version, instructions, successfulTag }) => {
          releaseNotesInstructions = instructions;
          releaseNotesSuccessfulTag = successfulTag;
          const dest = join(notesRoot, "docs", "releases", `v${version}.md`);
          mkdirSync(join(notesRoot, "docs", "releases"), { recursive: true });
          writeFileSync(dest, `# Release ${version}\n\nGenie notes.\n`);
          return dest;
        },
      });
      assert.equal(
        readFileSync(join(root, "docs/releases/v1.0.1.md"), "utf8"),
        "# Release 1.0.1\n\nGenie notes.\n",
      );
      assert.equal(releaseNotesInstructions, "Focus on operator-visible changes.");
      assert.equal(releaseNotesSuccessfulTag, "v1.0.0");
      assert.match(git(root, "ls-tree", "-r", "--name-only", "HEAD"), /docs\/releases\/v1.0.1.md/);
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("commits and pushes a feature branch before fast-forwarding main", async () => {
    const { remote, root } = fixture();
    try {
      git(root, "switch", "-c", "feature");
      writeFileSync(join(root, "feature.txt"), "feature\n");
      assert.equal(
        await runRelease({
          root,
          branch: "main",
          prefix: "v",
          remote: "origin",
          localPublish: false,
          releaseNotes: false,
        }),
        "v1.0.1",
      );
      assert.equal(git(root, "branch", "--show-current"), "main");
      assert.equal(git(root, "log", "feature", "-1", "--pretty=%s"), "chore: prepare release");
      assert.equal(
        git(remote, "rev-parse", "refs/heads/feature"),
        git(root, "rev-parse", "feature"),
      );
      assert.equal(git(remote, "rev-parse", "refs/heads/main"), git(root, "rev-parse", "HEAD"));
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("synchronizes a separate main worktree to the final release commit", async () => {
    const { remote, root } = fixture();
    const feature = join(root, "..", "feature");
    try {
      git(root, "worktree", "add", "-b", "feature", feature);
      writeFileSync(join(feature, "feature.txt"), "feature\n");
      assert.equal(
        await runRelease({
          root: feature,
          branch: "main",
          prefix: "v",
          remote: "origin",
          localPublish: false,
          releaseNotes: false,
        }),
        "v1.0.1",
      );
      const releaseHead = git(feature, "rev-parse", "HEAD");
      assert.equal(git(root, "branch", "--show-current"), "main");
      assert.equal(git(root, "rev-parse", "HEAD"), releaseHead);
      assert.equal(git(remote, "rev-parse", "refs/heads/main"), releaseHead);
      assert.equal(git(feature, "branch", "--show-current"), "feature");
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("merges a conflict-free divergent feature into main before pushing either branch", async () => {
    const { remote, root } = fixture();
    try {
      git(root, "switch", "-c", "feature");
      writeFileSync(join(root, "feature.txt"), "feature\n");
      git(root, "add", ".");
      git(root, "commit", "-m", "feature");
      const featureHead = git(root, "rev-parse", "HEAD");
      git(root, "switch", "main");
      writeFileSync(join(root, "main.txt"), "main\n");
      git(root, "add", ".");
      git(root, "commit", "-m", "main advance");
      git(root, "push", "origin", "main");
      const mainHead = git(root, "rev-parse", "HEAD");
      git(root, "switch", "feature");

      let validatedHead = "";
      await prepareReleaseBranch({
        branch: "main",
        remote: "origin",
        root,
        beforePush: () => {
          validatedHead = git(root, "rev-parse", "HEAD");
          assert.deepEqual(git(root, "rev-list", "--parents", "-n", "1", "HEAD").split(" "), [
            validatedHead,
            mainHead,
            featureHead,
          ]);
          assert.equal(readFileSync(join(root, "feature.txt"), "utf8"), "feature\n");
          assert.equal(readFileSync(join(root, "main.txt"), "utf8"), "main\n");
          assert.equal(git(remote, "rev-parse", "refs/heads/main"), mainHead);
          assert.equal(git(root, "ls-remote", "--heads", "origin", "feature"), "");
        },
      });

      assert.equal(git(remote, "rev-parse", "refs/heads/feature"), validatedHead);
      assert.equal(git(remote, "rev-parse", "refs/heads/main"), validatedHead);
      assert.equal(git(root, "rev-parse", "main"), validatedHead);
      assert.equal(git(root, "branch", "--show-current"), "main");
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("aborts a conflicting divergent merge without moving remote refs", async () => {
    const { remote, root } = fixture();
    try {
      writeFileSync(join(root, "shared.txt"), "base\n");
      git(root, "add", ".");
      git(root, "commit", "-m", "shared base");
      git(root, "push", "origin", "main");
      git(root, "switch", "-c", "feature");
      writeFileSync(join(root, "shared.txt"), "feature\n");
      git(root, "add", ".");
      git(root, "commit", "-m", "feature");
      const featureHead = git(root, "rev-parse", "HEAD");
      git(root, "switch", "main");
      writeFileSync(join(root, "shared.txt"), "main\n");
      git(root, "add", ".");
      git(root, "commit", "-m", "main");
      git(root, "push", "origin", "main");
      const mainHead = git(root, "rev-parse", "HEAD");
      git(root, "switch", "feature");

      await assert.rejects(
        () => prepareReleaseBranch({ branch: "main", remote: "origin", root }),
        /cannot merge feature into main without conflicts/,
      );

      assert.equal(git(root, "branch", "--show-current"), "feature");
      assert.equal(git(root, "rev-parse", "HEAD"), featureHead);
      assert.equal(git(remote, "rev-parse", "refs/heads/main"), mainHead);
      assert.equal(git(root, "ls-remote", "--heads", "origin", "feature"), "");
      assert.equal(git(root, "status", "--short"), "");
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });

  it("fails when a dirty source branch is behind its remote", async () => {
    const { root } = fixture();
    try {
      // Advance origin/main past a dirty local tip so automatic alignment is unsafe.
      writeFileSync(join(root, "ahead.txt"), "remote\n");
      git(root, "add", ".");
      git(root, "commit", "-m", "remote advance");
      git(root, "push", "origin", "main");
      const remoteHead = git(root, "rev-parse", "origin/main");
      git(root, "reset", "--hard", "HEAD~1");
      const localHead = git(root, "rev-parse", "HEAD");
      writeFileSync(join(root, "pending.txt"), "pending\n");
      await assert.rejects(
        () =>
          runRelease({
            root,
            branch: "main",
            prefix: "v",
            remote: "origin",
            localPublish: false,
            releaseNotes: false,
          }),
        /fast-forward/,
      );
      assert.equal(git(root, "rev-parse", "HEAD"), localHead);
      assert.equal(git(root, "rev-parse", "origin/main"), remoteHead);
      assert.equal(readFileSync(join(root, "VERSION"), "utf8"), "1.0.0\n");
      assert.match(git(root, "status", "--short"), /pending\.txt/);
    } finally {
      rmSync(join(root, ".."), { recursive: true, force: true });
    }
  });
});
