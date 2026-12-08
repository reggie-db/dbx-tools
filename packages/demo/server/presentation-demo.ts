/** The demo selects its authored fixture; the reusable plugin owns hosting and tools. */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { presentation } from "@dbx-tools/appkit-presentation";
import { DBX_TOOLS_PRESENTATION_ID } from "../shared/presentation-demo.ts";

/** Configure the existing scratch collection, or seed the packaged authored presentation. */
export function createPresentationDemoComposition() {
  const projectDirectory = process.env.TURBOSLIDE_PROJECT_DIR;
  const externalDeck = process.env.TURBOSLIDE_DECK_DIR;
  const executable =
    process.env.TURBOSLIDE_EXECUTABLE ??
    (projectDirectory ? resolve(projectDirectory, "apps/cli/bin/turboslide.mjs") : undefined);
  const editorExecutable = process.env.TURBOSLIDE_EDITOR_EXECUTABLE;
  const deckDirectory =
    externalDeck ??
    (projectDirectory
      ? resolve(projectDirectory, "decks", DBX_TOOLS_PRESENTATION_ID)
      : resolve(".tmp/presentation-engine", DBX_TOOLS_PRESENTATION_ID));
  return presentation({
    source: {
      ...(executable ? { executable } : {}),
      ...(editorExecutable ? { editorExecutable } : {}),
      deckDirectory,
      cwd: projectDirectory ?? dirname(dirname(deckDirectory)),
      chromeExecutable: process.env.TURBOSLIDE_CHROME,
    },
    ...(!projectDirectory && !externalDeck
      ? {
          seedDirectory: fileURLToPath(
            new URL(`../presentation-fixtures/${DBX_TOOLS_PRESENTATION_ID}`, import.meta.url),
          ),
        }
      : {}),
  });
}
