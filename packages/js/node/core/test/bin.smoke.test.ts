import { describe, it } from "bun:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, chmod, mkdtemp, readFile, rm, symlink, writeFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

import { c as createTar } from "tar";

import { bin } from "../index.ts";

/** Zip containing one executable at `nested/tool`. */
const EXECUTABLE_ZIP =
  "UEsDBBQAAAAAAAAAIQDihkXDEQAAABEAAAALAAAAbmVzdGVkL3Rvb2wjIS9iaW4vc2gKZXhpdCAwClBLAQIUAxQAAAAAAAAAIQDihkXDEQAAABEAAAALAAAAAAAAAAAAAADtgQAAAABuZXN0ZWQvdG9vbFBLBQYAAAAAAQABADkAAAA6AAAAAAA=";
const EXECUTABLE_SOURCE = '#!/bin/sh\necho "example version 1.2.3.patchdev"\n';

function executableUrl(source: string = EXECUTABLE_SOURCE): string {
  return `data:application/octet-stream;base64,${Buffer.from(source).toString("base64")}`;
}

describe("bunExecutable", () => {
  it("reuses the active Bun runtime", () => {
    assert.equal(bin.bunExecutable(), process.versions.bun ? process.execPath : "bun");
  });
});

describe("executableOnPath", () => {
  it("returns the first executable candidate from PATH", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-bin-path-"));
    const first = join(root, "first");
    const second = join(root, "second");
    await mkdir(first);
    await mkdir(second);
    await writeFile(join(second, "bun"), "#!/bin/sh\nexit 0\n");
    await chmod(join(second, "bun"), 0o755);
    try {
      assert.equal(
        bin.executableOnPath("bun", { PATH: `${first}:${second}` }, "linux"),
        join(second, "bun"),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("ignores non-executable files", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-bin-path-"));
    await writeFile(join(root, "bun"), "#!/bin/sh\nexit 0\n");
    try {
      assert.equal(bin.executableOnPath("bun", { PATH: root }, "linux"), undefined);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

async function serveFile(path: string): Promise<{
  close: () => Promise<void>;
  url: string;
}> {
  const server = createServer(async (_request, response) => {
    response.end(await readFile(path));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test server has no TCP address");
  return {
    url: `http://127.0.0.1:${address.port}/${basename(path)}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  };
}

describe("bin.parseVersion", () => {
  it("prefers deeper versions, then the highest version from stdout", () => {
    assert.equal(
      bin.parseVersion({
        stdout: "tool 99.7, dependency v1.2.3rc1, release 2.0.1.patchdev",
        stderr: "ignored fallback v300.0.0",
      }),
      "2.0.1.patchdev",
    );
    assert.equal(bin.parseVersion({ stdout: "supports v1 and 1.4", stderr: "" }), "1.4");
  });

  it("falls back to common Python-style versions on stderr", () => {
    assert.equal(bin.parseVersion({ stdout: "tool", stderr: "Python 3.13.5rc1" }), "3.13.5rc1");
  });
});

describe("bin.isVersionAtLeast", () => {
  it("compares partial and suffixed versions through semver", () => {
    assert.equal(bin.isVersionAtLeast("0.296.0", "0.205"), true);
    assert.equal(bin.isVersionAtLeast("3.13.5rc1", "3.13.5"), true);
    assert.equal(bin.isVersionAtLeast("1.9", "2"), false);
  });

  it("rejects an invalid minimum version", () => {
    assert.throws(() => bin.isVersionAtLeast("1.2.3", "release-1.2.3"), TypeError);
  });
});

describe("bin.ensure", () => {
  it("installs to an explicit destination", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "dbx-bin-destination-"));
    const root = join(homeDir, ".dbx-tools", "example");
    const destination = {
      root,
      binDir: root,
      path: join(root, "example_1_2_3"),
    };
    try {
      const installed = await bin.ensure("example", executableUrl(), {
        destination,
        minVersion: "1.2.3",
      });

      assert.deepEqual(installed, destination);
      await access(installed.path, constants.X_OK);
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("verifies an available SHA-256 download digest", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "dbx-bin-digest-"));
    const sha256 = createHash("sha256").update(EXECUTABLE_SOURCE).digest("hex");
    try {
      await bin.ensure("example", { url: executableUrl(), sha256 }, { homeDir });
      await assert.rejects(
        bin.ensure("another", { url: executableUrl(), sha256: "0".repeat(64) }, { homeDir }),
        /digest mismatch/,
      );
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("downloads an executable and reuses the installed path", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "dbx-bin-home-"));
    try {
      const installed = await bin.ensure("example", executableUrl(), {
        homeDir,
        minVersion: "1.2",
      });

      assert.equal(installed.root, join(homeDir, ".example"));
      assert.equal(installed.binDir, join(homeDir, ".example", "bin"));
      assert.equal(installed.path, join(homeDir, ".example", "bin", "example"));
      await access(installed.path, constants.X_OK);

      const reused = await bin.ensure(
        "example",
        () => {
          throw new Error("an existing executable must not resolve another download");
        },
        { homeDir, minVersion: "1.2.3" },
      );
      assert.deepEqual(reused, installed);

      const majorOnly = await bin.ensure(
        "example",
        () => {
          throw new Error("a partial minimum must reuse the installed binary");
        },
        { homeDir, minVersion: "1" },
      );
      assert.deepEqual(majorOnly, installed);
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("reinstalls an accepted executable when forced", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "dbx-bin-force-"));
    try {
      const first = await bin.ensure("example", executableUrl("#!/bin/sh\necho first\n"), {
        homeDir,
        skipVersionCheck: true,
      });
      await bin.ensure("example", executableUrl("#!/bin/sh\necho second\n"), {
        homeDir,
        skipVersionCheck: true,
        force: true,
      });

      assert.match(await readFile(first.path, "utf8"), /second/);
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("checks again under the process lock before downloading", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "dbx-bin-lock-"));
    let resolutions = 0;
    const resolveUrl = async (): Promise<string> => {
      resolutions += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return executableUrl();
    };

    try {
      const [first, second, third] = await Promise.all([
        bin.ensure("example", resolveUrl, { homeDir }),
        bin.ensure("example", resolveUrl, { homeDir }),
        bin.ensure("example", resolveUrl, { homeDir }),
      ]);

      assert.equal(resolutions, 1);
      assert.deepEqual(second, first);
      assert.deepEqual(third, first);
      await access(first.path, constants.X_OK);
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("replaces an installed binary below the minimum version", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "dbx-bin-min-"));
    const path = join(homeDir, ".example", "bin", "example");
    await mkdir(join(homeDir, ".example", "bin"), { recursive: true });
    await writeFile(path, '#!/bin/sh\necho "example 1.1"\n');
    await chmod(path, 0o755);
    let resolutions = 0;

    try {
      const installed = await bin.ensure(
        "example",
        () => {
          resolutions += 1;
          return executableUrl('#!/bin/sh\necho "example 1.3.5"\n');
        },
        { homeDir, minVersion: "1.2" },
      );

      assert.equal(resolutions, 1);
      assert.match(await readFile(installed.path, "utf8"), /1\.3\.5/);
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("supports a custom version argument and parser", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-bin-version-"));
    const homeDir = join(root, "home with spaces");
    let parses = 0;
    const source = [
      "#!/bin/sh",
      'if [ "$1" != "version" ]; then exit 2; fi',
      'echo "release train alpha" >&2',
      "",
    ].join("\n");

    try {
      const installed = await bin.ensure("example", executableUrl(source), {
        homeDir,
        minVersion: "2",
        versionArgument: "version",
        versionParser: ({ stderr }) => {
          parses += 1;
          return stderr.includes("alpha") ? "2.1.0-dev.3" : undefined;
        },
      });

      assert.equal(parses, 2);
      await access(installed.path, constants.X_OK);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("throws when the renamed binary fails its final version check", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "dbx-bin-final-"));
    let parses = 0;
    try {
      await assert.rejects(
        bin.ensure("example", executableUrl(), {
          homeDir,
          versionParser: () => {
            parses += 1;
            return parses === 1 ? "1.2.3" : undefined;
          },
        }),
        /installed binary is invalid after rename/,
      );
      assert.equal(parses, 2);
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("unpacks a zstd archive and reports download progress", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-bin-zstd-"));
    const archive = join(root, "example.tar.zst");
    await mkdir(join(root, "fixture", "nested"), { recursive: true });
    await writeFile(join(root, "fixture", "nested", "tool"), EXECUTABLE_SOURCE);
    await createTar({ cwd: join(root, "fixture"), file: archive, zstd: true }, ["nested"]);
    const server = await serveFile(archive);
    const progress: number[] = [];

    try {
      const installed = await bin.ensure("example", server.url, {
        autoUnpackage: true,
        homeDir: join(root, "home"),
        onProgress: ({ completed }) => progress.push(completed),
      });

      assert.equal(await readFile(installed.path, "utf8"), EXECUTABLE_SOURCE);
      assert.equal(progress.at(-1), (await readFile(archive)).length);
    } finally {
      await server.close();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("unpacks tar archives and lets a selector prepare the binary", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-bin-tar-"));
    const homeDir = join(root, "home");
    const fixture = join(root, "fixture");
    const archive = join(root, "example.tar.gz");
    await mkdir(join(fixture, "nested"), { recursive: true });
    const executable = join(fixture, "nested", "tool");
    await writeFile(executable, EXECUTABLE_SOURCE);
    await chmod(executable, 0o755);
    await createTar({ cwd: fixture, file: archive, gzip: true }, ["nested"]);
    const server = await serveFile(archive);

    try {
      const installed = await bin.ensure("example", server.url, {
        autoUnpackage: true,
        homeDir,
        selector: async ({ source }) => {
          const selected = join(source, "nested", "tool");
          await chmod(selected, 0o755);
          return selected;
        },
      });

      assert.equal(await readFile(installed.path, "utf8"), EXECUTABLE_SOURCE);
      await access(installed.path, constants.X_OK);
    } finally {
      await server.close();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("atomically preserves and validates a multi-file package", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-bin-package-"));
    const fixture = join(root, "fixture");
    const archive = join(root, "example.tar.gz");
    const destinationRoot = join(root, "home", "releases", "1.2.3");
    const destination = {
      root: destinationRoot,
      binDir: join(destinationRoot, "bin"),
      path: join(destinationRoot, "bin", "example"),
    };
    await mkdir(join(fixture, "bin"), { recursive: true });
    await mkdir(join(fixture, "resources"), { recursive: true });
    await writeFile(join(fixture, "bin", "example"), EXECUTABLE_SOURCE);
    await writeFile(join(fixture, "manifest.json"), "{}\n");
    await writeFile(join(fixture, "resources", "data.txt"), "package data\n");
    await symlink("resources", join(fixture, "current"), "dir");
    await createTar({ cwd: fixture, file: archive, gzip: true }, [
      "bin",
      "current",
      "manifest.json",
      "resources",
    ]);
    let resolutions = 0;
    const source = () => {
      resolutions += 1;
      return { url: pathToFileURL(archive).href };
    };

    try {
      const installed = await bin.ensure("example", source, {
        destination,
        package: {
          entrypoint: "bin/example",
          requiredPaths: ["current/data.txt", "manifest.json", "resources"],
        },
      });

      assert.deepEqual(installed, destination);
      assert.equal(await readFile(join(destinationRoot, "manifest.json"), "utf8"), "{}\n");
      assert.equal(
        await readFile(join(destinationRoot, "resources", "data.txt"), "utf8"),
        "package data\n",
      );
      assert.equal(
        await readFile(join(destinationRoot, "current", "data.txt"), "utf8"),
        "package data\n",
      );
      await bin.ensure(
        "example",
        () => {
          throw new Error("a valid package must not resolve another download");
        },
        {
          destination,
          package: {
            entrypoint: "bin/example",
            requiredPaths: ["current/data.txt", "manifest.json", "resources"],
          },
        },
      );

      await rm(join(destinationRoot, "resources"), { recursive: true });
      await bin.ensure("example", source, {
        destination,
        package: {
          entrypoint: "bin/example",
          requiredPaths: ["current/data.txt", "manifest.json", "resources"],
        },
      });
      assert.equal(resolutions, 2);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("unpacks a single executable from a zip archive by default", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-bin-zip-"));
    const archive = join(root, "example.zip");
    await writeFile(archive, Buffer.from(EXECUTABLE_ZIP, "base64"));
    const server = await serveFile(archive);

    try {
      const installed = await bin.ensure("example", server.url, {
        autoUnpackage: true,
        homeDir: join(root, "home"),
        versionParser: () => "1.2.3",
      });

      assert.equal(await readFile(installed.path, "utf8"), "#!/bin/sh\nexit 0\n");
      await access(installed.path, constants.X_OK);
    } finally {
      await server.close();
      await rm(root, { recursive: true, force: true });
    }
  });

  it("makes a downloaded candidate executable before validating it", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "dbx-bin-mode-"));
    try {
      const installed = await bin.ensure("example", executableUrl(), {
        homeDir,
        selector: async ({ source }) => {
          await chmod(source, 0o644);
          return source;
        },
      });

      await access(installed.path, constants.X_OK);
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("copies a file URL without unpacking and passes tempDir to the resolver", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-bin-file-"));
    const homeDir = join(root, "home");
    const sourcePath = join(root, "local-tool");
    await writeFile(
      sourcePath,
      '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "example 9.9.9"; else echo "file source"; fi\n',
    );
    await chmod(sourcePath, 0o755);
    let seenTemp: string | undefined;

    try {
      const installed = await bin.ensure(
        "example",
        ({ tempDir }) => {
          seenTemp = tempDir;
          return { url: pathToFileURL(sourcePath).href };
        },
        { homeDir, autoUnpackage: true, minVersion: "9.9.9" },
      );

      assert.ok(seenTemp);
      assert.match(seenTemp, /example-/);
      assert.match(await readFile(installed.path, "utf8"), /example 9\.9\.9/);
      await access(installed.path, constants.X_OK);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
