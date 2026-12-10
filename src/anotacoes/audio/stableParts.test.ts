import test from "node:test";
import assert from "node:assert/strict";
import { narrationText, partOffsets } from "./narration";
import { effectivePlan, preservePlan, replaceNarratedSelection, locateReviewAfterEdit, findChange } from "./stableParts";
const body = Array.from({length:18},(_,i)=>("Parágrafo "+i+". A personagem caminhou pela sala. ").repeat(12).trim()).join("\n\n");
test("one correction preserves every unaffected continuous block", () => {
  const title="Capítulo", before=effectivePlan(narrationText(title,body),null);
  const part=before.continuous[1], start=part.indexOf("caminhou");
  const edit=replaceNarratedSelection(title,body,before,"continuous",1,start,start+8,"caminhou","andou");
  assert.ok(edit);
  assert.equal(edit.plan.continuous.length,before.continuous.length);
  assert.equal(edit.plan.continuous[0],before.continuous[0]);
  assert.deepEqual(edit.plan.continuous.slice(2),before.continuous.slice(2));
  assert.equal(edit.plan.continuous[1],part.slice(0,start)+"andou"+part.slice(start+8));
  assert.deepEqual(effectivePlan(edit.plan.source,edit.plan),edit.plan);
});
test("full block edits preserve title and Markdown, repeated quote selects exact location",()=>{
  const raw="**Nome** e Nome.\n\nNome.";
  const plan=effectivePlan(narrationText("Título",raw),null), part=plan.continuous[0];
  const start=part.lastIndexOf("Nome"), changed=part.slice(0,start)+"Lucas"+part.slice(start+4);
  const result=replaceNarratedSelection("Título",raw,plan,"continuous",0,0,part.length,part,changed);
  assert.ok(result); assert.equal(result.content,"**Nome** e Nome.\n\nLucas.");
  assert.equal(replaceNarratedSelection("Título",raw,plan,"continuous",0,0,6,"Título","Outro"),null);
});
test("changed mark stays historical; other offsets follow edit",()=>{
  const before=effectivePlan(narrationText("Livro",body),null),source=before.source;
  const pos=source.indexOf("caminhou"),after=source.slice(0,pos)+"andou"+source.slice(pos+8);
  const change=findChange(source,after),next=preservePlan(before,after,change);
  const idx=2,quote=before.continuous[idx].slice(0,15);
  const mapped=locateReviewAfterEdit(source,before.continuous,after,next.continuous,change,{partIndex:idx,start:0,end:15,quote});
  assert.ok(mapped); assert.equal(next.continuous[mapped.partIndex].slice(mapped.start,mapped.end),quote);
  const oldStart=pos-partOffsets(source,before.continuous)[0];
  assert.equal(locateReviewAfterEdit(source,before.continuous,after,next.continuous,change,{partIndex:0,start:oldStart,end:oldStart+8,quote:"caminhou"}),null);
});
test("large insertion resegments only affected span",()=>{
  const before=effectivePlan(narrationText("Livro",body),null),offsets=partOffsets(before.source,before.continuous);
  const pos=offsets[1]+20,after=before.source.slice(0,pos)+" palavra".repeat(400)+before.source.slice(pos);
  const next=preservePlan(before,after);
  assert.equal(next.continuous[0],before.continuous[0]);
  assert.equal(next.continuous.at(-1),before.continuous.at(-1));
  assert.ok(next.continuous.every(p=>p.length<=2400));
  assert.notDeepEqual(effectivePlan(after,before),before);
});
