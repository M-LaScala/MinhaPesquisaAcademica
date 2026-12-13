// Fluxos de anexar PDF: avisa sobre arquivo repetido e oferece abrir o registro existente.
import { useStore } from './store'
import { cleanError } from './util'

type Result = { sourceId: string; fileId: string } | null

async function pickWithDuplicateCheck(): Promise<{ path: string; name: string } | 'opened' | null> {
  const st = useStore.getState()
  if (!st.projectId) return null
  const picked = await window.api.pickPdf(st.projectId)
  if (!picked) return null
  if (picked.duplicates.length > 0) {
    const titles = picked.duplicates.map((d) => `“${d.title}”`).join(', ')
    const choice = await st.choose({
      title: 'Este PDF já está no projeto',
      message: `O mesmo arquivo já está cadastrado em ${titles}. Nada é substituído ou unido automaticamente.`,
      buttons: [
        { label: 'Cancelar', value: 'cancel' },
        { label: 'Abrir o existente', value: 'open' },
        { label: 'Cadastrar mesmo assim', value: 'add', kind: 'primary' }
      ]
    })
    if (choice === 'open') {
      const existing = st.data?.files.find((f) => f.source_id === picked.duplicates[0].source_id)
      if (existing) st.openInReader(existing.id)
      return 'opened'
    }
    if (choice !== 'add') return null
  }
  return { path: picked.path, name: picked.name }
}

/** Cria uma fonte nova a partir de um PDF (os dados bibliográficos são preenchidos depois). */
export async function newSourceFromPdf(): Promise<Result> {
  const st = useStore.getState()
  try {
    const picked = await pickWithDuplicateCheck()
    if (!picked || picked === 'opened') return null
    const { source, file } = await window.api.createSourceFromPdf(st.projectId!, picked.path, picked.name)
    await st.reload()
    return { sourceId: source.id, fileId: file.id }
  } catch (err) {
    st.showToast(`Não foi possível adicionar o PDF: ${cleanError(err)}`)
    return null
  }
}

/** Anexa um PDF a uma fonte que ainda não tem arquivo. */
export async function attachPdfToSource(sourceId: string): Promise<Result> {
  const st = useStore.getState()
  try {
    const picked = await pickWithDuplicateCheck()
    if (!picked || picked === 'opened') return null
    const file = await window.api.attachPdf(sourceId, picked.path, picked.name)
    await st.reload()
    return { sourceId, fileId: file.id }
  } catch (err) {
    st.showToast(cleanError(err))
    return null
  }
}
