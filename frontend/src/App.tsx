import { useState, useEffect, useRef } from 'react'
import { useMsal, useIsAuthenticated } from '@azure/msal-react'
import { InteractionStatus } from '@azure/msal-browser'
import { loginRequest } from './authConfig'
import { trackSuccess } from './analytics'
import {
  ApiError,
  getTasks,
  addTask,
  patchTask,
  removeTask,
  addProject, getProjects, type Project
} from './api'
import { Documents } from './Documents'
import {
  LayoutDashboard, ListTodo, Columns3, Files, LogOut, FolderKanban, Plus,
  Layers, CircleCheck, Timer, Trash2, Paperclip, ShieldCheck
} from 'lucide-react'
import './App.css'

const navigation = [
  { label: 'Dashboard', Icon: LayoutDashboard },
  { label: 'Projects', Icon: FolderKanban },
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
  projectId?: string | null
}

function App() {
  const { instance, accounts, inProgress } = useMsal()
  const account = instance.getActiveAccount() ?? accounts[0]
  const isAuthenticated = useIsAuthenticated()

  const [allTasks, setTasks] = useState<Task[]>([])
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<Priority>('Medium')
  const [projects, setProjects] = useState<Project[]>([])
  const [projectName, setProjectName] = useState('')
  const [filter, setFilter] = useState('')
  const [newProject, setNewProject] = useState('')
  const [docTarget, setDocTarget] = useState('')
  const tasks = filter ? allTasks.filter(task => task.projectId === filter) : allTasks
  const [errorMessage, setErrorMessage] = useState('')

  const [view, setView] = useState<typeof navigation[number]['label']>('Dashboard')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [retry, setRetry] = useState(0)
  const [formError, setFormError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)


  useEffect(() => {
    if (!isAuthenticated || inProgress !== InteractionStatus.None) return
    let cancelled = false
    Promise.all([getTasks(), getProjects()])
      .then(([data, groups]) => {
        if (!cancelled) {
          setTasks(data)
          setProjects(groups)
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
      const task = await addTask(title.trim(), priority, newProject || null)
      setTasks(previous => [...previous, task])
      if (filter && filter !== newProject) setFilter('')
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

  async function updateTask(id: string, changes: { status?: Status; projectId?: string | null }) {
    if (busy) return
    setBusy(true)
    try {
      const updated = await patchTask(id, changes)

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
    if (changes.status) trackSuccess('task_status_changed')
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

  async function createProject() {
    const value = projectName.trim()
    if (busy || !value) return
    if (projects.some(p => p.name.toLowerCase() === value.toLowerCase())) {
      setErrorMessage('This project already exists.')
      return
    }
    setBusy(true)
    try {
      const project = await addProject(value)
      setProjects(prev => [...prev, project])
      setProjectName('')
      setErrorMessage('')
    } catch (error) {
      setErrorMessage(error instanceof ApiError ? error.message : 'Could not create the project.')
    } finally {
      setBusy(false)
    }
  }

  function openDocuments(id: string) {
    setDocTarget(id)
    setView('Documents')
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

  const projectOptions = projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)

  function card(task: Task) {
    return (
      <article key={task.id} className="task">
        <span className={'priority ' + task.priority.toLowerCase()}>{task.priority}</span>
        <div className="taskInfo">
          <h3>{task.title}</h3>
          <div className="taskLinks">
            <select aria-label={'Project for ' + task.title} disabled={busy}
              value={task.projectId || ''} onChange={e => updateTask(task.id, { projectId: e.target.value || null })}>
              <option value="">No project</option>{projectOptions}
            </select>
            <button title="Task documents" aria-label={'Documents for ' + task.title}
              onClick={() => openDocuments(task.id)}><Paperclip /></button>
          </div>
        </div>
        <div className="actions">
          <select aria-label={'Status for ' + task.title} disabled={busy}
            value={task.status} onChange={e => updateTask(task.id, { status: e.target.value as Status })}>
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
              onClick={() => {
                setFilter('')
                setDocTarget('')
                setView(label)
              }}>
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
          {view !== 'Documents' && view !== 'Projects' && <button className="primary" disabled={!loaded || busy}
            onClick={() => { setNewProject(filter); setFormError(''); dialog.current?.showModal() }}>
            <Plus /> New task
          </button>}
        </header>
        {errorMessage && <div role="alert">{errorMessage}
          {!loaded && <button onClick={() => setRetry(n => n + 1)}>Retry</button>}
        </div>}
        {!loaded && !errorMessage && <p role="status">Loading tasks…</p>}
        {loaded && view === 'Projects' && <section>
          <form className="projectForm" onSubmit={e => { e.preventDefault(); createProject() }}>
            <input aria-label="Project name" placeholder="Project name" maxLength={100} value={projectName}
              disabled={busy} onChange={e => setProjectName(e.target.value)} />
            <button className="primary" disabled={busy || !projectName.trim()}><Plus /> Create project</button>
          </form>
          {!projects.length && <p className="empty">Create a project to group tasks and documents.</p>}
          <div className="projects">
            {projects.map(p => {
              const group = allTasks.filter(t => t.projectId === p.id)
              return <article className="task" key={p.id}>
                <FolderKanban /><h3>{p.name}</h3>
                <p>{group.filter(t => t.status === 'Done').length} of {group.length} tasks completed</p>
                <div className="actions">
                  <button onClick={() => { setFilter(p.id); setView('Kanban Board') }}>View tasks</button>
                  <button onClick={() => openDocuments(p.id)}>Documents</button>
                </div>
              </article>
            })}
          </div>
        </section>}
        {loaded && view !== 'Projects' && view !== 'Documents' && projects.length > 0 &&
          <select className="projectFilter" aria-label="Filter projects" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All projects</option>{projectOptions}
          </select>}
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
        {loaded && (dashboard || view === 'Documents') &&
          <Documents key={view + (dashboard ? filter : docTarget)} dashboard={dashboard}
            projects={projects} tasks={allTasks} initialTarget={dashboard ? filter : docTarget} />}
        <dialog ref={dialog} aria-labelledby="newTitle" onCancel={e => { if (busy) e.preventDefault() }}>
          <form onSubmit={e => { e.preventDefault(); createTask() }}>
            <h2 id="newTitle">New task</h2>
            <label>Task title<input required placeholder="What needs to be done?" value={title}
              disabled={busy} onChange={e => setTitle(e.target.value)} /></label>
            <label>Project<select value={newProject} disabled={busy} onChange={e => setNewProject(e.target.value)}>
              <option value="">No project</option>{projectOptions}
            </select></label>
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
