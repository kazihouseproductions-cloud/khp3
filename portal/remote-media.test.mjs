import { test } from "node:test";
import assert from "node:assert/strict";
import { byteRange, publicOrigin } from "./http-media.mjs";
import { transferLabel } from "./transfers.mjs";
import { bufferWindow, allowWarmup } from "./studio/source/modules/flow/src/editor/media/buffering.mjs";

test("media ranges cover suffix, open, clamped, unsatisfiable and unsupported units", () => {
  assert.equal(byteRange("bytes=-10", 6).range, "bytes 0-5/6");
  assert.equal(byteRange("bytes=4-", 6).range, "bytes 4-5/6");
  assert.equal(byteRange("bytes=2-20", 6).range, "bytes 2-5/6");
  for (const header of ["bytes=-0","bytes=6-","bytes=4-2"]) {
    assert.deepEqual(byteRange(header, 6), {status:416, range:"bytes */6"});
  }
  assert.equal(byteRange("items=0-1", 6).status, 200);
  assert.equal(byteRange("bytes=1-2,4-5", 6).status, 200);
  assert.throws(() => publicOrigin("https://invalid.test/path"));
  assert.throws(() => publicOrigin("http://invalid.test"));
  assert.throws(() => publicOrigin("https://example.com@invalid.test"));
});

test("transfer status distinguishes received bytes from confirmed save", () => {
  assert.match(transferLabel("Uploading",2e6,4e6),/50%/);
  assert.match(transferLabel("Uploading",4e6,4e6),/Saving/);
  assert.doesNotMatch(transferLabel("Downloading",12345,0),/%/);
});

test("the playback indicator counts only contiguous buffered time ahead of the playhead", () => {
  const buffered = {length:2,start:i=>[0,12][i],end:i=>[5,20][i]};
  assert.deepEqual(bufferWindow(buffered,4,20),{ahead:1,target:3});
  assert.equal(bufferWindow(buffered,9,20).ahead,0);
  assert.deepEqual(bufferWindow(buffered,19,20),{ahead:1,target:1});
  assert.equal(bufferWindow(buffered,1,NaN).target,3);
  assert.equal(allowWarmup(false, {saveData:true}),false);
  assert.equal(allowWarmup(true, {}),false);
  assert.equal(allowWarmup(false, {effectiveType:"2g"}),false);
  assert.equal(allowWarmup(false, undefined),true);
});
