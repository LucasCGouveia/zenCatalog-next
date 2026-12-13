import type { TextRange } from "./review";
export type TimedRange = TextRange & { untilMs: number };
export function narrationUnits(text: string): TextRange[] {
  const ranges: TextRange[] = [];
  const re = /[.!?…]+[”’"')\]]*(?=\s|$)|\n+/g;
  let start = 0;
  function add(end: number) {
    while (start < end && /\s/.test(text[start])) start++;
    while (end > start && /\s/.test(text[end-1])) end--;
    if (end > start) ranges.push({start,end});
  }
  for (const match of text.matchAll(re)) {
    const end = match.index! + match[0].length;
    add(end); start = end;
  }
  add(text.length);
  return ranges;
}
export function wavChunks(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const tag = (offset:number) => String.fromCharCode(...bytes.subarray(offset,offset+4));
  if (bytes.length < 12 || tag(0)!=="RIFF" || tag(8)!=="WAVE" || view.getUint32(4,true)+8!==bytes.length) throw new Error("Invalid RIFF length");
  const chunks: {id:string; data:Uint8Array}[] = [];
  let offset=12;
  while(offset<bytes.length) {
    if(offset+8>bytes.length) throw new Error("Incomplete WAV chunk");
    const size=view.getUint32(offset+4,true), end=offset+8+size;
    if(end+(size%2)>bytes.length) throw new Error("Truncated WAV chunk");
    chunks.push({id:tag(offset),data:bytes.subarray(offset+8,end)});
    offset=end+(size%2);
  }
  return chunks;
}
export function readTiming(bytes: Uint8Array): TimedRange[] | undefined {
  try {
    const chunk=wavChunks(bytes).find(c=>c.id==="ztim");
    if(!chunk || chunk.data.length>100000) return;
    const rows: unknown=JSON.parse(new TextDecoder().decode(chunk.data));
    if(!Array.isArray(rows)||!rows.length||rows.length>2400) return;
    let end=0, time=0;
    for(const row of rows) {
      if(!row || !Number.isInteger(row.start)||!Number.isInteger(row.end)||row.start<end||row.end<=row.start||!Number.isFinite(row.untilMs)||row.untilMs<=time) return;
      end=row.end;time=row.untilMs;
    }
    return rows;
  } catch { return; }
}
export function rangeAtTime(ranges: TimedRange[] | undefined, seconds:number): TextRange | undefined {
  if(!ranges?.length||!Number.isFinite(seconds)) return;
  const row=ranges.find(r=>seconds*1000<r.untilMs)??ranges[ranges.length-1];
  return {start:row.start,end:row.end};
}
