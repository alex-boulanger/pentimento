// Stands in for @tauri-apps/api/core when the studio runs in a plain browser for end-to-end tests.
// Analysis goes to the real vision worker through the dev server; saved plots are kept for assertions.
declare global {
  interface Window { pentimento: { analyses: number[]; saved: { content: string; name: string; format: string }[] } }
}
window.pentimento = { analyses: [], saved: [] }

export const isTauri = () => true

export async function invoke<T>(command: string, body: unknown, options?: { headers: Record<string, string> }): Promise<T> {
  if (command === 'save_plot') {
    window.pentimento.saved.push(body as { content: string; name: string; format: string })
    return undefined as T
  }
  const settings = options!.headers['x-settings']
  window.pentimento.analyses.push(JSON.parse(settings).resolution)
  const response = await fetch('/__vision', { method: 'POST', body: body as ArrayBuffer, headers: { 'x-settings': settings } })
  if (!response.ok) throw await response.text()
  return await response.arrayBuffer() as T
}
