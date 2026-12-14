import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { piperEndpoint, piperTimeout, synthesizePiper } from "./piper";
import { readTiming, rangeAtTime } from "./timing";
import { isVoiceForModel, PIPER_MODEL } from "./options";

test("Piper configuration and voice", () => {
  assert.equal(piperEndpoint("http://piper:5000").hostname,"piper");
  for (const url of ["https://piper:5000","http://piper","http://user:pass@piper:5000","http://piper:5000/other"]) assert.throws(()=>piperEndpoint(url));
  assert.equal(piperTimeout("120000"),120000);
  assert.equal(piperTimeout("240000"),240000);
  assert.equal(piperTimeout("999999"),240000);
  assert.equal(piperTimeout(undefined),240000);
  assert.equal(piperTimeout("invalid"),240000);
  assert.equal(piperTimeout("100000"),100000);
  assert.ok(isVoiceForModel(PIPER_MODEL,"pt-BR-dii"));
  assert.ok(!isVoiceForModel(PIPER_MODEL,"Kore"));
});
test("Piper sends text over IPv4, validates response and refuses concurrent generation",async()=>{
  const wav=Buffer.alloc(48);wav.write("RIFF");wav.writeUInt32LE(40,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(22050,24);wav.writeUInt32LE(44100,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(4,40);
  let received="";
  const server=createServer((req,res)=>{
    req.setEncoding("utf8");req.on("data",chunk=>received+=chunk);req.on("end",()=>{res.writeHead(200,{"Content-Type":"audio/wav"});res.end(wav);});
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const address=server.address();assert.ok(address && typeof address!=="string");
  const old=[process.env.PIPER_TTS_ENABLED,process.env.PIPER_TTS_URL];
  process.env.PIPER_TTS_ENABLED="true";process.env.PIPER_TTS_URL="http://localhost:"+address.port;
  try {
    const progress:number[]=[];
    const first=synthesizePiper("Olá, Aurora.",event=>progress.push(event.completed));
    await assert.rejects(synthesizePiper("Outro trecho"),{kind:"GENERATION_IN_PROGRESS"});
    const result=await first;
    assert.deepEqual(rangeAtTime(readTiming(result),0),{start:0,end:12});
    assert.deepEqual(JSON.parse(received),{text:"Olá, Aurora."});
    assert.deepEqual(progress,[0,1]);
  } finally {
    for(const [i,key] of ["PIPER_TTS_ENABLED","PIPER_TTS_URL"].entries()) {if(old[i]===undefined)delete process.env[key];else process.env[key]=old[i];}
    await new Promise<void>(resolve=>server.close(()=>resolve()));
  }
});
