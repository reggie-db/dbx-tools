import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { applyTheme, parseTheme, type Theme, THEME_STORAGE_KEY } from "../theme.tsx";

function fakeDocument() {
  const classes = new Set<string>();
  const metas = ["light", "dark"].map((theme) => {
    const meta = {
      dataset: { theme },
      media: "",
      setAttribute: (_name: string, value: string) => {
        meta.media = value;
      },
    };
    return meta;
  });
  const documentRef = {
    documentElement: {
      classList: {
        toggle: (name: string, force: boolean) =>
          force ? classes.add(name) : classes.delete(name),
      },
    },
    querySelectorAll: () => metas,
  } as unknown as Document;
  return { documentRef, classes, media: () => metas.map((meta) => meta.media) };
}

void describe("demo theme", () => {
  void it("follows the system for unknown stored values", () => {
    for (const theme of ["light", "dark", "system"]) assert.equal(parseTheme(theme), theme);
    for (const value of ["", "auto", "Dark"]) assert.equal(parseTheme(value), "system");
  });

  void it("pins one AppKit root class and clears both for System", () => {
    const { documentRef, classes, media } = fakeDocument();
    const expected: ReadonlyArray<[Theme, string[], string[]]> = [
      ["dark", ["dark"], ["not all", "all"]],
      ["light", ["light"], ["all", "not all"]],
      ["system", [], ["(prefers-color-scheme: light)", "(prefers-color-scheme: dark)"]],
    ];
    for (const [theme, rootClasses, themeColorMedia] of expected) {
      applyTheme(theme, documentRef);
      assert.deepEqual([...classes], rootClasses);
      assert.deepEqual(media(), themeColorMedia);
    }
  });

  void it("restores the saved choice before first paint", async () => {
    const html = await readFile(new URL("../../index.html", import.meta.url), "utf8");
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
    assert.ok(script);
    const run = (stored: string | null) => {
      const added: string[] = [];
      new Function("localStorage", "document", script)(
        { getItem: (key: string) => (key === THEME_STORAGE_KEY ? stored : null) },
        { documentElement: { classList: { add: (name: string) => added.push(name) } } },
      );
      return added;
    };
    assert.deepEqual(run("dark"), ["dark"]);
    assert.deepEqual(run("light"), ["light"]);
    for (const value of ["system", "unknown", null]) assert.deepEqual(run(value), []);
  });
});
