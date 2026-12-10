import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { piperEndpoint, piperTimeout, synthesizePiper } from "./piper";
import { isVoiceForModel, PIPER_MODEL } from "./options";

test("Piper configuration and voice", () => {
  assert.equal(piperEndpoint("http://piper:5000").hostname,"piper");
  for (const url of ["https://piper:5000","http://piper","http://user:pass@piper:5000","http://piper:5000/other"]) assert.throws(()=>piperEndpoint(url));
  assert.equal(piperTimeout("120000"),105000);
  assert.equal(piperTimeout(undefined),100000);
  assert.ok(isVoiceForModel(PIPER_MODEL,"pt-BR-dii"));
  assert.ok(!isVoiceForModel(PIPER_MODEL,"Kore"));
});
test("Piper sends text over IPv4, validates response and refuses concurrent generation",async()=>{
  const wav=Buffer.alloc(48);wav.write("RIFF");wav.write("WAVE",8);
  let received="";
  const server=createServer((req,res)=>{
    req.setEncoding("utf8");req.on("data",chunk=>received+=chunk);req.on("end",()=>{res.writeHead(200,{"Content-Type":"audio/wav"});res.end(wav);});
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const address=server.address();assert.ok(address && typeof address!=="string");
  const old=[process.env.PIPER_TTS_ENABLED,process.env.PIPER_TTS_URL];
  process.env.PIPER_TTS_ENABLED="true";process.env.PIPER_TTS_URL="http://localhost:"+address.port;
  try {
    const first=synthesizePiper("Olá, Aurora.");
    await assert.rejects(synthesizePiper("Outro trecho"),{kind:"GENERATION_IN_PROGRESS"});
    assert.deepEqual(await first,wav);
    assert.deepEqual(JSON.parse(received),{text:"Olá, Aurora."});
  } finally {
    for(const [i,key] of ["PIPER_TTS_ENABLED","PIPER_TTS_URL"].entries()) {if(old[i]===undefined)delete process.env[key];else process.env[key]=old[i];}
    await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});
