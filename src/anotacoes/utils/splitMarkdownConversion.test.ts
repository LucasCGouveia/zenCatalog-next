import test from "node:test";
import assert from "node:assert/strict";
import { splitMarkdownConversion } from "./splitMarkdownConversion";

test("large literary text is split without cutting dialogue lines or losing words",()=>{
  const text = Array.from({length:800},(_,i)=>`— Fala número ${i} de Aurora. Loldam respondeu.\n`).join("");
  const chunks=splitMarkdownConversion(text);
  assert.ok(chunks.length>2);
  assert.ok(chunks.every(c=>c.length<=12000));
  assert.equal(chunks.join(""),text);
});
test("keeps complete fenced code blocks",()=>{
  const code="\x60\x60\x60js\nconst a = 1;\n\x60\x60\x60";
  const text="Um parágrafo.\n\n"+code+"\n\nOutro parágrafo.";
  const chunks=splitMarkdownConversion(text,32);
  assert.ok(chunks.some(c=>c.includes(code)));
  assert.ok(chunks.every(c=>c.length<=32));
});
test("rejects oversized indivisible blocks and excessively long notes",()=>{
  assert.throws(()=>splitMarkdownConversion("\x60\x60\x60\n"+"a".repeat(12001)+"\n\x60\x60\x60"));
  assert.throws(()=>splitMarkdownConversion("a".repeat(120001)));
});
test("small text stays intact",()=>assert.deepEqual(splitMarkdownConversion("Olá.\n— Sim."),["Olá.\n— Sim."]));
