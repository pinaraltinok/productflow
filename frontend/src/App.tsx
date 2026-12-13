import { useState, useEffect, useRef } from 'react'
import { useMsal, useIsAuthenticated } from '@azure/msal-react'
import { InteractionStatus } from '@azure/msal-browser'
import { loginRequest } from './authConfig'
import { trackSuccess } from './analytics'
import {
  ApiError,
  getTasks,
  addTask,
  changeTaskStatus,
  removeTask,
  uploadDocument
} from './api'
import {
  LayoutDashboard, ListTodo, Columns3, Files, LogOut, Upload, Plus,
  Layers, CircleCheck, Timer, Trash2, FileUp, ShieldCheck
} from 'lucide-react'
import './App.css'

const navigation = [
  { label: 'Dashboard', Icon: LayoutDashboard },
  { label: 'Backlog', Icon: ListTodo },
  { label: 'Kanban Board', Icon: Columns3 },
  { label: 'Documents', Icon: Files }
] as const
const priorities: Priority[] = ['High', 'Medium', 'Low']

function Brand() {
  return <div className="brand"><img width="34" height="34" alt="" src="/productflow.svg" />ProductFlow</div>
}

const statuses = ['To Do', 'In Progress', 'Testing', 'Done'] as const

type Status = typeof statuses[number]
type Priority = 'Low' | 'Medium' | 'High'

interface Task {
  id: string
  title: string
  priority: Priority
  status: Status
}

function App() {
  const { instance, accounts, inProgress } = useMsal()
  const account = instance.getActiveAccount() ?? accounts[0]
  const isAuthenticated = useIsAuthenticated()

  const [tasks, setTasks] = useState<Task[]>([])
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<Priority>('Medium')
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const [view, setView] = useState<typeof navigation[number]['label']>('Dashboard')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [retry, setRetry] = useState(0)
  const [formError, setFormError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const picker = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!isAuthenticated || inProgress !== InteractionStatus.None) return
    let cancelled = false
    getTasks()
      .then(data => {
        if (!cancelled) {
          setTasks(data)
          setLoaded(true)
          setErrorMessage('')
        }
      })
      .catch(error => {
        if (!cancelled) setErrorMessage(error instanceof ApiError ? error.message : 'Failed to load tasks.')
      })
    return () => { cancelled = true }
  }, [isAuthenticated, inProgress, account?.homeAccountId, retry])

  async function createTask() {
    if (busy || !title.trim()) return
    setBusy(true)

    try {
      const task = await addTask(title.trim(), priority)
      setTasks(previous => [...previous, task])
      setTitle('')
      setPriority('Medium')
      dialog.current?.close()
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : 'Failed to create task.')
      return
    } finally {
      setBusy(false)
    }
    setErrorMessage('')
    trackSuccess('task_created')
  }

  async function updateStatus(id: string, status: Status) {
    if (busy) return
    setBusy(true)
    try {
      const updated = await changeTaskStatus(id, status)

      setTasks(previous => previous.map(task =>
        task.id === id ? updated : task
      ))
    } catch (error) {
      setErrorMessage(error instanceof ApiError ? error.message : 'Failed to update task.')
      return
    } finally {
      setBusy(false)
    }
    setErrorMessage('')
    trackSuccess('task_status_changed')
  }

  async function deleteTask(id: string) {
    if (busy) return
    setBusy(true)
    try {
      await removeTask(id)
      setTasks(previous => previous.filter(task => task.id !== id))
    } catch (error) {
      setErrorMessage(error instanceof ApiError ? error.message : 'Failed to delete task.')
      return
    } finally {
      setBusy(false)
    }
    setErrorMessage('')
    trackSuccess('task_deleted')
  }

  async function handleUpload() {
    if (!file || uploading) return

    setUploading(true)
    setUploadMessage('')

    try {
      await uploadDocument(file)
      setUploadMessage('Document uploaded successfully!')
      setFile(null)
      if (picker.current) picker.current.value = ''
    } catch (error) {
      setUploadMessage(error instanceof ApiError ? error.message : 'Upload failed.')
      return
    } finally {
      setUploading(false)
    }
    trackSuccess('document_uploaded')
  }

  const signOut = () => instance.logoutRedirect({ account })
    .catch(() => setErrorMessage('Sign-out failed. Please try again.'))

  if (!isAuthenticated) {
    return (
      <main className="login">
        <section>
          <Brand />
          <h1>Welcome back</h1>
          <p>Sign in to manage your team’s tasks and upload project documents.</p>
          <button className="primary" disabled={inProgress !== InteractionStatus.None}
            onClick={() => instance.loginRedirect(loginRequest)
              .catch(() => setErrorMessage('Sign-in failed. Please try again.'))}>
            <span className="ms" aria-hidden="true" />
            {inProgress === InteractionStatus.None ? 'Sign in with Microsoft' : 'Connecting…'}
          </button>
          {errorMessage && <p role="alert">{errorMessage}</p>}
          <small><ShieldCheck /> Access is limited to your organization.</small>
        </section>
        <div className="illustration" aria-hidden="true">
          {statuses.map((s, i) => <div className={'sample lane' + i} key={s}>
            <span className="dot" />{s}<i /><i />
          </div>)}
        </div>
      </main>
    )
  }

  const name = account?.name || 'Workspace member'
  const backlog = tasks.filter(t => t.status === 'To Do')
    .sort((a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority))
  const done = tasks.filter(t => t.status === 'Done').length
  const percent = tasks.length ? Math.round(done / tasks.length * 100) : 0
  const dashboard = view === 'Dashboard'
  const stats = [
    { label: 'Total tasks', count: tasks.length, Icon: Layers },
    { label: 'In progress', count: tasks.filter(t => t.status === 'In Progress').length, Icon: Timer },
    { label: 'Completed', count: done, Icon: CircleCheck }
  ]

  function card(task: Task) {
    return (
      <article key={task.id} className="task">
        <span className={'priority ' + task.priority.toLowerCase()}>{task.priority}</span>
        <h3>{task.title}</h3>
        <div className="actions">
          <select aria-label={'Status for ' + task.title} disabled={busy}
            value={task.status} onChange={e => updateStatus(task.id, e.target.value as Status)}>
            {statuses.map(s => <option key={s}>{s}</option>)}
          </select>
          <button className="delete" disabled={busy} aria-label={'Delete ' + task.title}
            title="Delete task" onClick={() => {
              if (window.confirm('Delete “' + task.title + '”?')) deleteTask(task.id)
            }}><Trash2 /></button>
        </div>
      </article>
    )
  }

  return (
    <div className="app">
      <aside>
        <Brand />
        <nav aria-label="Workspace">
          {navigation.map(({ label, Icon }) =>
            <button key={label} aria-current={view === label ? 'page' : undefined}
              onClick={() => setView(label)}>
              <Icon />{label}
              {label === 'Backlog' && loaded && <span>{backlog.length}</span>}
            </button>)}
        </nav>
        <footer>
          <span className="avatar">{name.slice(0, 1)}</span>
          <strong>{name}</strong>
          <button aria-label="Sign Out" title="Sign Out" onClick={signOut}><LogOut /></button>
        </footer>
      </aside>
      <main className="workspace">
        <header>
          <div><small>Team workspace</small><h1>{view}</h1></div>
          {view !== 'Documents' && <button className="primary" disabled={!loaded || busy}
            onClick={() => { setFormError(''); dialog.current?.showModal() }}>
            <Plus /> New task
          </button>}
        </header>
        {errorMessage && <div role="alert">{errorMessage}
          {!loaded && <button onClick={() => setRetry(n => n + 1)}>Retry</button>}
        </div>}
        {!loaded && !errorMessage && view !== 'Documents' && <p role="status">Loading tasks…</p>}
        {loaded && dashboard && <section className="stats" aria-label="Task overview">
          {stats.map(({ label, count, Icon }) => <div key={label}>
            <span><Icon /></span><div>{label}<strong>{count}</strong></div>
          </div>)}
          <div className="progress"><div>Completion <b>{percent}%</b>
            <progress aria-label="Completion" max="100" value={percent} /></div>
          </div>
        </section>}
        {loaded && (dashboard || view === 'Kanban Board') && <section>
          {dashboard && <h2>Kanban board</h2>}
          <div className="board">
            {statuses.map((status, i) => {
              const group = tasks.filter(t => t.status === status)
              return <section key={status} className={'column lane' + i}>
                <h2><span className="dot" />{status}<span>{group.length}</span></h2>
                {group.map(card)}
                {!group.length && <p className="empty">No tasks yet</p>}
              </section>
            })}
          </div>
        </section>}
        {loaded && view === 'Backlog' && <section className="backlog">
          <p>Tasks in To Do, highest priority first. Change a status to move a task to the board’s next stage.</p>
          {backlog.map(card)}
          {!backlog.length && <p className="empty">No tasks waiting to start.</p>}
        </section>}
        {(dashboard || view === 'Documents') && <section className="documents">
          {dashboard && <h2>Documents</h2>}
          <div className="upload">
            <FileUp />
            <label>Choose a project file
              <input type="file" ref={picker} disabled={uploading} onChange={e => {
                setFile(e.target.files?.[0] || null)
                setUploadMessage('')
              }} />
            </label>
            <button className="primary" onClick={handleUpload} disabled={!file || uploading}>
              <Upload />{uploading ? 'Uploading…' : 'Upload document'}
            </button>
          </div>
          <p role="status">{uploadMessage}</p>
        </section>}
        <dialog ref={dialog} aria-labelledby="newTitle" onCancel={e => { if (busy) e.preventDefault() }}>
          <form onSubmit={e => { e.preventDefault(); createTask() }}>
            <h2 id="newTitle">New task</h2>
            <label>Task title<input required placeholder="What needs to be done?" value={title}
              disabled={busy} onChange={e => setTitle(e.target.value)} /></label>
            <label>Priority<select value={priority} disabled={busy}
              onChange={e => setPriority(e.target.value as Priority)}>
              {priorities.map(p => <option key={p}>{p}</option>)}
            </select></label>
            {formError && <p role="alert">{formError}</p>}
            <div className="actions">
              <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
              <button className="primary" disabled={busy || !title.trim()}>{busy ? 'Creating…' : 'Create task'}</button>
            </div>
          </form>
        </dialog>
      </main>
    </div>
  )
}

export default App
