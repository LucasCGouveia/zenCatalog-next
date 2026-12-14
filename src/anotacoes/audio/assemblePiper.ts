import { wavChunks, narrationUnits, type TimedRange } from "./timing";

export async function assemblePiper(text:string, generate:(text:string)=>Promise<Buffer>, onProgress?:(completed:number,total:number)=>void):Promise<Buffer> {
  const ranges=narrationUnits(text);
  if(!ranges.length) throw new Error("Empty text");
  onProgress?.(0,ranges.length);
  let format:Buffer|undefined, rate=0, total=0;
  const samples:Buffer[]=[];
  const timing:TimedRange[]=[];
  for(const range of ranges) {
    const chunks=wavChunks(await generate(text.slice(range.start,range.end)));
    const fmt=chunks.find(c=>c.id==="fmt "), pcm=chunks.find(c=>c.id==="data");
    if(!fmt||fmt.data.length<16||!pcm||!pcm.data.length) throw new Error("Missing PCM");
    const current=Buffer.from(fmt.data);
    if(current.readUInt16LE(0)!==1||current.readUInt16LE(2)!==1||current.readUInt16LE(14)!==16||current.readUInt16LE(12)!==2||pcm.data.length%2) throw new Error("Unsupported PCM");
    const byteRate=current.readUInt32LE(8);
    if(!byteRate||byteRate!==current.readUInt32LE(4)*2) throw new Error("Invalid PCM rate");
    if(format&&!format.equals(current)) throw new Error("Inconsistent PCM");
    format=current;rate=byteRate;total+=pcm.data.length;
    if(total>24*1024*1024) throw new Error("Audio too large");
    samples.push(Buffer.from(pcm.data));
    timing.push({...range,untilMs:total*1000/rate});
    onProgress?.(timing.length,ranges.length);
  }
  function chunk(id:string,data:Buffer) {
    const header=Buffer.alloc(8);header.write(id);header.writeUInt32LE(data.length,4);
    return Buffer.concat([header,data,Buffer.alloc(data.length%2)]);
  }
  const body=Buffer.concat([Buffer.from("WAVE"),chunk("fmt ",format!),chunk("data",Buffer.concat(samples)),chunk("ztim",Buffer.from(JSON.stringify(timing)))]);
  const riff=Buffer.alloc(8);riff.write("RIFF");riff.writeUInt32LE(body.length,4);
  return Buffer.concat([riff,body]);
}
