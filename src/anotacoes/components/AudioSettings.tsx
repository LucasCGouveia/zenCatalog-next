"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AUDIO_MODELS, voicesForModel, WAVENET_MODEL, PIPER_MODEL, DEFAULT_AUDIO_MODEL, DEFAULT_AUDIO_VOICE } from "../audio/options";
import { getAudioSettings, saveAudioSettings } from "../actions/audioSettingsActions";

export default function AudioSettings() {
  const [model, setModel] = useState<string>(DEFAULT_AUDIO_MODEL);
  const [voice, setVoice] = useState<string>(DEFAULT_AUDIO_VOICE);
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [piperEnabled, setPiperEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    getAudioSettings().then(settings => {
      if (active) { setModel(settings.audioModel); setVoice(settings.audioVoice); setCloudEnabled(settings.cloudEnabled); setPiperEnabled(settings.piperEnabled); }
    }).catch(() => { if (active) { setFailed(true); toast.error("Erro ao carregar configurações de áudio."); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  async function save() {
    setSaving(true);
    try { await saveAudioSettings(model, voice); toast.success("Configurações de áudio salvas!"); }
    catch { toast.error("Não foi possível salvar as configurações."); }
    finally { setSaving(false); }
  }
  return (
    <section className="space-y-6 text-slate-800">
      <div>
        <h2 className="text-2xl font-black">Narração das anotações</h2>
        <p className="text-slate-500">Piper local / Google Gemini / Cloud Text-to-Speech · Português brasileiro</p>
      </div>
      <label className="block font-bold">Modelo de áudio
        <select disabled={loading || failed || saving} value={model} onChange={e => { const next = e.target.value; setModel(next); setVoice(voicesForModel(next)[0].id); }}
          className="mt-2 block w-full bg-slate-50 border border-slate-200 rounded-xl p-3">
          {AUDIO_MODELS.map(item => <option key={item.id} value={item.id} disabled={(item.id === WAVENET_MODEL && !cloudEnabled) || (item.id === PIPER_MODEL && !piperEnabled)}>{item.label}</option>)}
        </select>
      </label>
      <label className="block font-bold">Voz
        <select disabled={loading || failed || saving} value={voice} onChange={e => setVoice(e.target.value)}
          className="mt-2 block w-full bg-slate-50 border border-slate-200 rounded-xl p-3">
          {voicesForModel(model).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <p className="text-sm text-slate-500">{cloudEnabled ? "WaveNet usa uma API separada do Gemini e pode gerar cobranças além da franquia. A troca de modelo é manual." : "WaveNet está desabilitado até o administrador configurar a API, credenciais e faturamento do Google Cloud."}</p>
      <p className="text-sm text-slate-500">{piperEnabled ? "Piper gera a narração no servidor local, sem consumir cota do Google. A voz Dii é destinada ao uso pessoal. Não há troca automática de provedor." : "Piper está desabilitado até o administrador configurar o serviço local."}</p>
      <p className="text-sm text-slate-500">Conversão em Markdown e narração com modelos Google podem consumir cota ou gerar cobranças. Com Piper, o texto da narração fica na infraestrutura local configurada.</p>
      <button disabled={loading || failed || saving || (model === WAVENET_MODEL && !cloudEnabled) || (model === PIPER_MODEL && !piperEnabled)} onClick={save}
        className="bg-blue-600 text-white rounded-xl px-5 py-3 font-bold disabled:opacity-50">
        {saving ? "Salvando..." : "Salvar áudio"}
      </button>
    </section>
  );
}
