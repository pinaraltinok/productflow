import { useEffect, useRef, useState } from 'react'
import { Download, FileText, FileUp, RefreshCw, Upload } from 'lucide-react'
import {
  ApiError, downloadDocument, getDocuments, linkDocument, uploadDocument,
  type DocumentItem, type Project,
} from './api'
import { trackSuccess } from './analytics'

interface Props {
  projects: Project[]
  tasks: { id: string; title: string; projectId?: string | null }[]
  initialTarget: string
  dashboard: boolean
}

export function Documents({ projects, tasks, initialTarget, dashboard }: Props) {
  const [files, setFiles] = useState<DocumentItem[]>([])
  const [target, setTarget] = useState(initialTarget)
  const [filter, setFilter] = useState(initialTarget)
  const [file, setFile] = useState<File | null>(null)
  const [version, setVersion] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const picker = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    getDocuments().then(items => {
      if (!cancelled) setFiles(items)
    }).catch(() => {
      if (!cancelled) setError('Could not load documents. Try refreshing the list.')
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [version])

  function refresh() {
    setError('')
    setLoading(true)
    setVersion(n => n + 1)
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    setError('')
    try { await action() }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Document operation failed. Try again.') }
    finally { setBusy(false) }
  }

  async function upload() {
    if (!file) return
    const result = await uploadDocument(file, target)
    setMessage(result.linkFailed ? 'Uploaded, but linking failed. Select a link below.' : 'Document uploaded successfully!')
    setFile(null)
    if (picker.current) picker.current.value = ''
    setFilter('')
    refresh()
    trackSuccess('document_uploaded')
  }

  const projectNames = new Map(projects.map(p => [p.id, p.name]))
  const taskProjects = new Map(tasks.map(t => [t.id, t.projectId]))
  const options = <>
    <optgroup label="Projects">{projects.map(p =>
      <option key={p.id} value={p.id}>Project · {p.name}</option>)}</optgroup>
    <optgroup label="Tasks">{tasks.map(t =>
      <option key={t.id} value={t.id}>Task · {t.title}{t.projectId && ' / ' + projectNames.get(t.projectId)}</option>)}</optgroup>
  </>
  function linkedId(doc: DocumentItem) {
    const id = doc.targetId
    return id && (projectNames.has(id) || taskProjects.has(id)) ? id : ''
  }
  const shown = files.filter(doc => {
    const id = linkedId(doc)
    return !filter || (filter === 'none' ? !id : id === filter || taskProjects.get(id) === filter)
  })

  return <section className="documents">
    {dashboard && <h2>Documents</h2>}
    <div className="upload">
      <FileUp />
      <label>Choose a file
        <input type="file" ref={picker} disabled={busy} onChange={e => {
          setFile(e.target.files?.[0] || null)
          setMessage('')
        }} />
      </label>
      <label>Link to
        <select value={target} disabled={busy} onChange={e => setTarget(e.target.value)}>
          <option value="">Unlinked</option>{options}
        </select>
      </label>
      <button className="primary" disabled={!file || busy || loading} onClick={() => perform(upload)}>
        <Upload />Upload document
      </button>
    </div>
    <p role="status">{busy ? 'Working…' : message}</p>
    {error && <p role="alert">{error}</p>}
    <div className="library">
      <strong>Files ({shown.length})</strong>
      <select aria-label="Filter documents" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">All documents</option><option value="none">Unlinked</option>{options}
      </select>
      <button aria-label="Refresh documents" disabled={busy || loading} onClick={refresh}><RefreshCw /></button>
    </div>
    {loading ? <p>Loading documents…</p> : shown.map(doc =>
      <article className="fileRow" key={doc.key}>
        <FileText />
        <div><strong>{doc.name}</strong>
          <small>{new Date(doc.uploadedAt).toLocaleString()} · {doc.size.toLocaleString()} bytes</small>
        </div>
        <select aria-label={'Link ' + doc.name} value={linkedId(doc)} disabled={busy}
          onChange={e => {
            const id = e.target.value || null
            perform(async () => {
              await linkDocument(doc.key, id)
              setFiles(prev => prev.map(item => item.key === doc.key ? { ...item, targetId: id } : item))
              setMessage('Document link updated.')
            })
          }}>
          <option value="">Unlinked</option>{options}
        </select>
        <button disabled={busy} aria-label={'Download ' + doc.name} title="Download"
          onClick={() => perform(() => downloadDocument(doc))}><Download /></button>
      </article>)}
    {!loading && !shown.length && !error && <p className="empty">No documents in this view.</p>}
  </section>
}
