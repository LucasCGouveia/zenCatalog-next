import { request } from "node:http";
import { isWav } from "./cacheKey";
import { assemblePiper } from "./assemblePiper";
import { piperTimeout } from "./budgets";
export { piperTimeout } from "./budgets";

const MAX_RESPONSE_BYTES = 24 * 1024 * 1024;
let inFlight = false;
export class PiperError extends Error {
  constructor(public kind: "CONFIGURATION" | "GENERATION_IN_PROGRESS" | "TIMEOUT" | "PROVIDER_UNAVAILABLE" | "INVALID_AUDIO", message: string) { super(message); }
}
export function piperEndpoint(raw: string | undefined): URL {
  try {
    const url = new URL(raw || "");
    if (url.protocol !== "http:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" || !url.port) throw new Error("invalid");
    return url;
  } catch { throw new PiperError("CONFIGURATION", "Configure PIPER_TTS_URL como URL HTTP interna com porta."); }
}
export type PiperProgress = { completed: number; total: number; elapsedMs: number };
export async function synthesizePiper(text: string, onProgress?: (progress: PiperProgress) => void): Promise<Buffer> {
  if (process.env.PIPER_TTS_ENABLED !== "true") throw new PiperError("CONFIGURATION", "Piper não habilitado no servidor.");
  const endpoint = piperEndpoint(process.env.PIPER_TTS_URL);
  if (inFlight) throw new PiperError("GENERATION_IN_PROGRESS", "O Piper está gerando outro áudio. Tente novamente em instantes.");
  inFlight = true;
  const started = Date.now();
  const signal = AbortSignal.timeout(piperTimeout(process.env.PIPER_TTS_TIMEOUT_MS));
  let completed = 0, total = 0;
  try {
    return await assemblePiper(text, segment => new Promise<Buffer>((resolve,reject) => {
      const body = Buffer.from(JSON.stringify({text:segment}),"utf8");
      // Only this provider prefers IPv4. No redirects, no user-supplied URL.
      const req = request(endpoint,{method:"POST",family:4,signal,headers:{"Content-Type":"application/json","Content-Length":body.length}},res => {
        if (res.statusCode !== 200) {
          res.destroy();
          reject(new PiperError("PROVIDER_UNAVAILABLE","O serviço Piper recusou a geração."));
          return;
        }
        let bytes = 0;
        const chunks: Buffer[] = [];
        res.on("data",(chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > MAX_RESPONSE_BYTES) { reject(new PiperError("INVALID_AUDIO","Áudio Piper excede o limite de resposta.")); res.destroy(); return; }
          chunks.push(chunk);
        });
        res.on("error",reject);
        res.on("aborted",()=>reject(new Error("response aborted")));
        res.on("end",()=> {
          const wav = Buffer.concat(chunks);
          if (!isWav(wav)) reject(new PiperError("INVALID_AUDIO","O Piper não retornou um WAV válido."));
          else resolve(wav);
        });
      });
      req.on("error",reject);
      req.end(body);
    }), (done, count) => {
      completed = done; total = count;
      onProgress?.({completed,total,elapsedMs:Date.now()-started});
    }).catch(error => {
      if(error instanceof PiperError || signal.aborted) throw error;
      if(error instanceof Error && /PCM|RIFF|WAV chunk|Audio too large|Empty text/.test(error.message)) throw new PiperError("INVALID_AUDIO","O Piper retornou áudio incompleto ou incompatível. Nenhum novo áudio foi salvo.");
      throw error;
    });
  } catch (error) {
    const detail = total ? ` (${completed}/${total} frases concluídas)` : "";
    if (signal.aborted) throw new PiperError("TIMEOUT","O Piper atingiu o limite de tempo"+detail+". Tente novamente ou use o modo Clássica.");
    if (error instanceof PiperError) throw new PiperError(error.kind,error.message+detail);
    const code = (error as {code?:unknown})?.code;
    const safeCode = typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code) ? " ["+code+"]" : "";
    throw new PiperError("PROVIDER_UNAVAILABLE","A comunicação com o Piper falhou durante a geração"+detail+safeCode+". Confira os logs do serviço.");
  } finally { inFlight = false; }
}
