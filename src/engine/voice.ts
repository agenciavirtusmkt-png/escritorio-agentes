import { useSyncExternalStore } from 'react'
import type { AgentId } from '../types'
import { supabase } from './supabaseClient'

// Voz dos agentes (só no modo ao vivo): fila de falas tocadas uma por vez
// e gravação "aperte para falar" transcrita pela função "voz".

let enabled = true
let speaking: AgentId | null = null
const queue: { agent: AgentId; text: string }[] = []
let playing = false
const subs = new Set<() => void>()
let version = 0
const bump = () => { version++; subs.forEach((f) => f()) }

export function setVoiceEnabled(on: boolean) {
  enabled = on
  if (!on) { queue.length = 0; current?.pause(); speaking = null }
  bump()
}

let current: HTMLAudioElement | null = null

// Voz automática no chat: lembrada neste navegador. Ligada por padrão.
let chatAuto = (() => { try { return localStorage.getItem('voz-chat-auto') !== '0' } catch { return true } })()

export function setChatAuto(on: boolean) {
  chatAuto = on
  try { localStorage.setItem('voz-chat-auto', on ? '1' : '0') } catch { /* sem armazenamento */ }
  if (!on) { queue.length = 0; current?.pause() }
  bump()
}

/** Resposta nova de um agente no chat: toca sozinha se a voz automática estiver ligada. */
export function speakChat(agent: AgentId, text: string) {
  if (chatAuto) speak(agent, text, true)
}

/** Coloca uma fala na fila. Toca na ordem em que chegaram. manual = pedido seu (botão Ouvir). */
export function speak(agent: AgentId, text: string, manual = false) {
  if ((!enabled && !manual) || !text.trim()) return
  queue.push({ agent, text })
  void next()
}

async function next() {
  if (playing) return
  const item = queue.shift()
  if (!item) return
  playing = true
  try {
    const { data, error } = await supabase.functions.invoke('voz', { body: { agent: item.agent, text: item.text } })
    if (error || !(data instanceof Blob) || data.size === 0) throw error ?? new Error('sem áudio')
    const url = URL.createObjectURL(new Blob([data], { type: 'audio/mpeg' }))
    current = new Audio(url)
    speaking = item.agent; bump()
    await new Promise<void>((resolve) => {
      current!.onended = () => resolve()
      current!.onerror = () => resolve()
      current!.play().catch(() => resolve())
    })
    URL.revokeObjectURL(url)
  } catch (e) {
    console.warn('Não consegui tocar a voz', e)
  } finally {
    speaking = null; current = null; playing = false; bump()
    if (queue.length) void next()
  }
}

/** Grava enquanto o botão estiver pressionado e devolve o texto falado. */
export class Recorder {
  private rec: MediaRecorder | null = null
  private chunks: Blob[] = []
  private stream: MediaStream | null = null

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    this.chunks = []
    this.rec = new MediaRecorder(this.stream)
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data) }
    this.rec.start()
  }

  async stop(): Promise<string> {
    const rec = this.rec
    if (!rec) return ''
    const done = new Promise<void>((r) => { rec.onstop = () => r() })
    rec.stop()
    await done
    this.stream?.getTracks().forEach((t) => t.stop())
    this.rec = null
    const blob = new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' })
    if (blob.size < 2000) return '' // toque rápido demais, sem fala
    const form = new FormData()
    const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('ogg') ? 'ogg' : 'webm'
    form.append('audio', new File([blob], `fala.${ext}`, { type: blob.type }))
    const { data, error } = await supabase.functions.invoke('voz', { body: form })
    if (error) throw error
    return String((data as { text?: string })?.text ?? '')
  }
}

export function useVoice() {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => version)
  return { enabled, speaking, chatAuto }
}
