import { request } from "node:http";
import { isWav } from "./cacheKey";
import { assemblePiper } from "./assemblePiper";

const MAX_RESPONSE_BYTES = 24 * 1024 * 1024;
let inFlight = false;
export class PiperError extends Error {
  constructor(public kind: "CONFIGURATION" | "GENERATION_IN_PROGRESS" | "TIMEOUT" | "PROVIDER_UNAVAILABLE" | "INVALID_AUDIO", message: string) { super(message); }
}
export function piperTimeout(raw: string | undefined) {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= 1000 ? Math.min(105000, Math.floor(n)) : 100000;
}
export function piperEndpoint(raw: string | undefined): URL {
  try {
    const url = new URL(raw || "");
    if (url.protocol !== "http:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" || !url.port) throw new Error("invalid");
    return url;
  } catch { throw new PiperError("CONFIGURATION", "Configure PIPER_TTS_URL como URL HTTP interna com porta."); }
}
export async function synthesizePiper(text: string): Promise<Buffer> {
  if (process.env.PIPER_TTS_ENABLED !== "true") throw new PiperError("CONFIGURATION", "Piper não habilitado no servidor.");
  const endpoint = piperEndpoint(process.env.PIPER_TTS_URL);
  if (inFlight) throw new PiperError("GENERATION_IN_PROGRESS", "O Piper está gerando outro áudio. Tente novamente em instantes.");
  inFlight = true;
  const signal = AbortSignal.timeout(piperTimeout(process.env.PIPER_TTS_TIMEOUT_MS));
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
    })).catch(error => {
      if(error instanceof PiperError || signal.aborted) throw error;
      if(error instanceof Error && /PCM|RIFF|WAV chunk|Audio too large|Empty text/.test(error.message)) throw new PiperError("INVALID_AUDIO","O Piper retornou áudio incompleto ou incompatível. Nenhum novo áudio foi salvo.");
      throw error;
    });
  } catch (error) {
    if (error instanceof PiperError) throw error;
    if (signal.aborted) throw new PiperError("TIMEOUT","O Piper demorou demais para gerar o áudio. Tente novamente.");
    throw new PiperError("PROVIDER_UNAVAILABLE","Não foi possível conectar ao Piper local. Confira o serviço e a rede.");
  } finally { inFlight = false; }
}
