import assert from "node:assert/strict";
import { test } from "node:test";
import { createLoadingTracker } from "../frontend/ui/loading-tracker";

test("loading remains visible until all concurrent operations finish", () => {
  const tracker = createLoadingTracker();
  const finishFirst = tracker.begin("Loading events…");
  const finishSecond = tracker.begin("Loading products…");
  assert.equal(tracker.getSnapshot(), "Loading events…");
  finishFirst();
  assert.equal(tracker.getSnapshot(), "Loading products…");
  finishFirst();
  assert.equal(tracker.getSnapshot(), "Loading products…");
  finishSecond();
  assert.equal(tracker.getSnapshot(), null);
});

test("identically labelled operations and out-of-order cleanup remain independent", () => {
  const tracker = createLoadingTracker();
  let updates = 0;
  const unsubscribe = tracker.subscribe(() => updates++);
  const first = tracker.begin("Saving…");
  const second = tracker.begin("Saving…");
  second();
  assert.equal(tracker.getSnapshot(), "Saving…");
  first();
  assert.equal(tracker.getSnapshot(), null);
  assert.equal(updates, 4);
  unsubscribe();
  tracker.begin("Loading…")();
  assert.equal(updates, 4);
});
