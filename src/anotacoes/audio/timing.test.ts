import test from "node:test";
import assert from "node:assert/strict";
import { narrationUnits, rangeAtTime, readTiming, wavChunks } from "./timing";
import { assemblePiper } from "./assemblePiper";
function pcm(frames:number) {
  const b=Buffer.alloc(44+frames*2);b.write("RIFF");b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(22050,24);b.writeUInt32LE(44100,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(frames*2,40);return b;
}
test("actual durations govern highlight rather than text length",async()=>{
  const text="Primeira. Segunda frase!\n— Sim.";
  const seen:string[]=[];
  const result=await assemblePiper(text,async s=>{seen.push(s);return pcm(seen.length===1?44100:22050);});
  assert.deepEqual(seen,["Primeira.","Segunda frase!","— Sim."]);
  const timing=readTiming(result)!;
  assert.equal(timing.at(-1)?.untilMs,4000);
  assert.deepEqual(rangeAtTime(timing,1.9),{start:0,end:9});
  assert.equal(text.slice(rangeAtTime(timing,2.1)!.start,rangeAtTime(timing,2.1)!.end),"Segunda frase!");
  assert.equal(wavChunks(result).find(c=>c.id==="data")!.data.length,176400);
});
test("no words lost; reject truncated WAV and incomplete synthesis",async()=>{
  const text="Olá!\n\n— Sim. Última linha";
  assert.equal(narrationUnits(text).map(r=>text.slice(r.start,r.end)).join(" "),text.replace(/\s+/g," "));
  await assert.rejects(assemblePiper(text,async()=>pcm(100).subarray(0,80)));
  let n=0;await assert.rejects(assemblePiper(text,async()=>{if(++n===2)throw new Error("network");return pcm(100);}));
  assert.equal(readTiming(pcm(100)),undefined);
});
