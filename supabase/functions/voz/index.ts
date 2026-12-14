// Função "voz": transforma a fala dos agentes em áudio e o seu áudio em texto (OpenAI).
// POST JSON { action: "falar", agent, text }  -> áudio MP3
// POST multipart { action: "ouvir", audio }    -> { text }
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

const TTS_MODEL = Deno.env.get('OPENAI_TTS_MODEL') ?? 'gpt-4o-mini-tts'
const STT_MODEL = Deno.env.get('OPENAI_STT_MODEL') ?? 'gpt-4o-mini-transcribe'
// Estimativa de custo da voz: ~US$ 0,015 por minuto, ~900 caracteres por minuto
const TTS_COST_PER_CHAR = 0.015 / 900

const VOICES: Record<string, { voice: string; style: string }> = {
  sofia: { voice: 'coral', style: 'gerente simpática e organizada, ritmo tranquilo' },
  rafa: { voice: 'ash', style: 'jovem animado e direto' },
  bia: { voice: 'shimmer', style: 'comercial calorosa e sorridente' },
  leo: { voice: 'echo', style: 'calmo e prestativo' },
  carla: { voice: 'sage', style: 'segura e objetiva, tom de negociação' },
  duda: { voice: 'nova', style: 'criativa e entusiasmada' },
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const url = Deno.env.get('SUPABASE_URL')!
  const key = Deno.env.get('OPENAI_API_KEY')
  const asUser = createClient(url, envKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
  const check = await asUser.from('agents').select('id').limit(1)
  if (check.error || !check.data?.length) return json({ error: 'not_owner' }, 401)
  if (!key) return json({ error: 'missing_openai_key' }, 500)

  const type = req.headers.get('content-type') ?? ''
  try {
    if (type.includes('multipart/form-data')) {
      const form = await req.formData()
      const audio = form.get('audio')
      if (!(audio instanceof File) || audio.size === 0) return json({ error: 'no_audio' }, 400)
      if (audio.size > 10 * 1024 * 1024) return json({ error: 'audio_too_long' }, 413)
      const body = new FormData()
      body.append('file', audio, audio.name || 'fala.webm')
      body.append('model', STT_MODEL)
      body.append('language', 'pt')
      const res = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body })
      const out = await res.json()
      if (!res.ok) return json({ error: out?.error?.message ?? 'transcription_failed' }, 502)
      return json({ text: String(out.text ?? '').trim() })
    }

    const { agent, text } = await req.json()
    const v = VOICES[agent] ?? VOICES.sofia
    const input = String(text ?? '').slice(0, 1200)
    if (!input) return json({ error: 'no_text' }, 400)
    const res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: TTS_MODEL, voice: v.voice, input, response_format: 'mp3', instructions: `Fale em português do Brasil, de forma natural. Personagem: ${v.style}.` }),
    })
    if (!res.ok) return json({ error: (await res.json().catch(() => ({})))?.error?.message ?? 'speech_failed' }, 502)

    // Soma o custo estimado da voz no agente
    const db = createClient(url, envKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'))
    const { data } = await db.from('agents').select('cost_usd').eq('id', agent).maybeSingle()
    if (data) await db.from('agents').update({ cost_usd: Number(data.cost_usd) + input.length * TTS_COST_PER_CHAR }).eq('id', agent)

    return new Response(res.body, { headers: { ...CORS, 'Content-Type': 'application/octet-stream' } })
  } catch (e) {
    return json({ error: String((e as Error).message ?? e).slice(0, 200) }, 500)
  }
})

function envKey(dict: string, legacy: string): string {
  try { const d = JSON.parse(Deno.env.get(dict) ?? '{}'); if (d.default) return d.default } catch { /* usa a antiga */ }
  return Deno.env.get(legacy) ?? ''
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}
