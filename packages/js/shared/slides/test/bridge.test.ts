import { describe, expect, it } from "bun:test";
import {
  parseSlidesBridgeMessage,
  slidesBridgeCancel,
  slidesBridgeRequest,
} from "../src/bridge.ts";

const scope = {
  instanceId: "mount-1",
  basePath: "/api/slides/host/",
  deckId: "dbx-tools",
  user: "person@example.com",
};
const state = { ready: true, dirty: false, saving: false, error: null, revision: 202 };
const envelope = { channel: "dbx-slides", version: 1, scope };

describe("slides editor bridge", () => {
  it("parses editor events and responses", () => {
    expect(parseSlidesBridgeMessage({ ...envelope, type: "ready", state })?.type).toBe("ready");
    expect(
      parseSlidesBridgeMessage({ ...envelope, type: "response", id: "a", status: "ok", state }),
    ).toMatchObject({ type: "response", status: "ok" });
  });

  it("ignores foreign, versioned, or malformed messages", () => {
    expect(parseSlidesBridgeMessage({ ...envelope, channel: "other", type: "state", state })).toBe(
      undefined,
    );
    expect(parseSlidesBridgeMessage({ ...envelope, version: 2, type: "state", state })).toBe(
      undefined,
    );
    expect(
      parseSlidesBridgeMessage({
        ...envelope,
        scope: { ...scope, extra: 1 },
        type: "state",
        state,
      }),
    ).toBe(undefined);
    expect(parseSlidesBridgeMessage({ ...envelope, type: "state" })).toBe(undefined);
    expect(parseSlidesBridgeMessage("dbx-slides:fullscreen")).toBe(undefined);
  });

  it("builds requests with the exact scope the editor checks", () => {
    expect(slidesBridgeRequest("id-1", scope, "prepare-navigation")).toEqual({
      channel: "dbx-slides",
      version: 1,
      type: "request",
      id: "id-1",
      scope,
      method: "prepare-navigation",
    });
    expect(slidesBridgeCancel("id-1", scope)).toEqual({
      channel: "dbx-slides",
      version: 1,
      type: "cancel",
      id: "id-1",
      scope,
    });
  });
});
