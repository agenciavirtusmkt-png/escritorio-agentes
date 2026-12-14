import { supabase } from './supabaseClient'
import type { AgentId } from '../types'

// Dados de apoio do modo ao vivo: manuais (treinamento) e frentes de prospecção.

export interface Manual { id: number; agentId: AgentId | null; title: string; body: string; sort: number }
export interface Target { id: number; niche: string; city: string; active: boolean; found: number; lastUsedAt: string | null; addedBy: string }

export async function listManuals(): Promise<Manual[]> {
  const r = await supabase.from('knowledge').select('id,agent_id,title,body,sort').order('sort').order('id')
  return (r.data ?? []).map((m) => ({ id: m.id, agentId: m.agent_id, title: m.title, body: m.body, sort: m.sort }))
}

export async function saveManual(m: { id?: number; agentId: AgentId | null; title: string; body: string }) {
  const row = { agent_id: m.agentId, title: m.title.trim(), body: m.body.trim(), sort: m.agentId ? 10 : 5 }
  const r = m.id ? await supabase.from('knowledge').update({ title: row.title, body: row.body }).eq('id', m.id) : await supabase.from('knowledge').insert(row)
  return !r.error
}

export async function deleteManual(id: number) {
  const r = await supabase.from('knowledge').delete().eq('id', id)
  return !r.error
}

export async function listTargets(): Promise<Target[]> {
  const r = await supabase.from('targets').select('id,niche,city,active,found,last_used_at,added_by').order('active', { ascending: false }).order('created_at')
  return (r.data ?? []).map((t) => ({ id: t.id, niche: t.niche, city: t.city, active: t.active, found: t.found, lastUsedAt: t.last_used_at, addedBy: t.added_by }))
}

export async function addTarget(niche: string, city: string) {
  const r = await supabase.from('targets').insert({ niche: niche.trim().toLowerCase(), city: city.trim() })
  return !r.error
}

export async function setTargetActive(id: number, active: boolean) {
  const r = await supabase.from('targets').update({ active }).eq('id', id)
  return !r.error
}

export async function deleteTarget(id: number) {
  const r = await supabase.from('targets').delete().eq('id', id)
  return !r.error
}
