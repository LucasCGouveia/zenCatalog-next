import test from "node:test";
import assert from "node:assert/strict";
import { sentenceAt, paintRanges } from "./review";
test("approximate sentence is bounded at start and end", () => {
  const text = "Primeira frase. Segunda frase.";
  const first = sentenceAt(text,0), last = sentenceAt(text,1);
  assert.equal(text.slice(first.start,first.end).trim(),"Primeira frase.");
  assert.equal(text.slice(last.start,last.end),"Segunda frase.");
});
test("overlapping review and playback ranges preserve the original text", () => {
  const text = "abcdefghij";
  const pieces = paintRanges(text,[{start:1,end:5},{start:3,end:7}],{start:4,end:9});
  assert.equal(pieces.map(p=>p.text).join(""),text);
  assert.equal(pieces.filter(p=>p.marked).map(p=>p.text).join(""),"bcdefg");
  assert.equal(pieces.filter(p=>p.active).map(p=>p.text).join(""),"efghi");
  assert.ok(pieces.some(p=>p.marked && p.active));
});
