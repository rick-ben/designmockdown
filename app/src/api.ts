import type { Bootstrap, CanvasOp, EditRequest, EditResponse, PageView } from '../../src/workbench/server.ts'
import type { EditableTarget } from '../../src/workbench/select.ts'

export type { Bootstrap, CanvasOp, EditRequest, EditResponse, PageView, EditableTarget }

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await res.json()) as T & { ok?: boolean; error?: string }
  if (!res.ok && data.ok !== true) throw new Error(data.error ?? `request failed (${res.status})`)
  return data
}

export const api = {
  bootstrap: async (): Promise<Bootstrap> => {
    const res = await fetch('/api/bootstrap')
    if (!res.ok) throw new Error(`bootstrap failed (${res.status})`)
    return (await res.json()) as Bootstrap
  },
  op: (op: CanvasOp) => post<EditResponse>('/api/op', op),
  edit: (edit: EditRequest) => post<EditResponse>('/api/edit', edit),
  save: () => post<{ ok: boolean; saved?: string; error?: string }>('/api/save', {}),
}