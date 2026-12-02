import type { Dashboard } from '../../shared/types'
export function useGame() {
  const data = useState<Dashboard | null>('game', () => null)
  const message = useState('message', () => '')
  const busy = useState('busy', () => false)
  const request = useRequestFetch()
  async function load() {
    try { data.value = await request<Dashboard>('/api/dashboard') }
    catch (error: any) { if (error.statusCode === 401 || error.status === 401) data.value = null; else throw error }
  }
  async function action(path: string, body?: any, method: 'POST' | 'PATCH' = 'POST') {
    if (busy.value) return false
    busy.value = true
    try { await $fetch(`/api/${path}`, { method, body }); await load(); return true }
    catch (error: any) { message.value = error.data?.statusMessage || 'Das hat nicht geklappt. Bitte erneut versuchen.'; return false }
    finally { busy.value = false }
  }
  return { data, message, busy, load, action }
}
