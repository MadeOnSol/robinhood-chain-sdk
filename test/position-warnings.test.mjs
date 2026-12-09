// position:warnings is a subscribable channel (frames typed in test/types/position-warnings-0190.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { STREAM_CHANNELS } from "../dist/index.js";

test("position:warnings is a subscribable channel", () => {
  assert.ok(STREAM_CHANNELS.includes("position:warnings"));
  assert.equal(new Set(STREAM_CHANNELS).size, STREAM_CHANNELS.length, "no duplicate channels");
});
