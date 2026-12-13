import { useState, useEffect } from 'react'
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
import './App.css'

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

  useEffect(() => {
    if (!isAuthenticated || inProgress !== InteractionStatus.None) return
    let cancelled = false
    getTasks()
      .then(data => {
        if (!cancelled) {
          setTasks(data)
          setErrorMessage('')
        }
      })
      .catch(error => {
        if (!cancelled) setErrorMessage(error instanceof ApiError ? error.message : 'Failed to load tasks.')
      })
    return () => { cancelled = true }
  }, [isAuthenticated, inProgress, account?.homeAccountId])

  async function createTask() {
    if (!title.trim()) return

    try {
      const task = await addTask(title.trim(), priority)
      setTasks(previous => [...previous, task])
      setTitle('')
    } catch (error) {
      setErrorMessage(error instanceof ApiError ? error.message : 'Failed to create task.')
      return
    }
    setErrorMessage('')
    trackSuccess('task_created')
  }

  async function updateStatus(id: string, status: Status) {
    try {
      const updated = await changeTaskStatus(id, status)

      setTasks(previous => previous.map(task =>
        task.id === id ? updated : task
      ))
    } catch (error) {
      setErrorMessage(error instanceof ApiError ? error.message : 'Failed to update task.')
      return
    }
    setErrorMessage('')
    trackSuccess('task_status_changed')
  }

  async function deleteTask(id: string) {
    try {
      await removeTask(id)
      setTasks(previous => previous.filter(task => task.id !== id))
    } catch (error) {
      setErrorMessage(error instanceof ApiError ? error.message : 'Failed to delete task.')
      return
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
    } catch (error) {
      setUploadMessage(error instanceof ApiError ? error.message : 'Upload failed.')
      return
    } finally {
      setUploading(false)
    }
    trackSuccess('document_uploaded')
  }

  if (inProgress !== InteractionStatus.None && !isAuthenticated) {
    return (
      <div className="app">
        <main className="main">
          <h1>ProductFlow</h1>
          <p>Loading...</p>
        </main>
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="app">
        <main className="main">
          <h1>ProductFlow</h1>
          <p>Sign in to access your workspace.</p>
          {errorMessage && <p role="alert">{errorMessage}</p>}

          <button
            onClick={() => {
              instance.loginRedirect(loginRequest).catch(() => setErrorMessage('Sign-in failed. Please try again.'))
            }}
          >
            Sign in with Microsoft
          </button>
        </main>
      </div>
    )
  }

  const stats = [
    {
      title: 'Total Tasks',
      count: tasks.length
    },
    {
      title: 'In Progress',
      count: tasks.filter(t => t.status === 'In Progress').length
    },
    {
      title: 'Completed',
      count: tasks.filter(t => t.status === 'Done').length
    }
  ]

  return (
    <div className="app">
      <aside className="sidebar">
        <h2>ProductFlow</h2>
        <p>TPO Workspace</p>
        <p>{account?.name}</p>

        <nav>
          <button>Dashboard</button>
          <button>Projects</button>
          <button>Backlog</button>
          <button>Kanban Board</button>
          <button>Documents</button>

          <button
            onClick={() => {
              instance.logoutRedirect({
                account
              }).catch(() => setErrorMessage('Sign-out failed. Please try again.'))
            }}
          >
            Sign Out
          </button>
        </nav>
      </aside>

      <main className="main">
        <h1>Dashboard</h1>
        {errorMessage && <p role="alert">{errorMessage}</p>}
        <p>Manage your projects and product backlog.</p>

        <div className="stats">
          {stats.map(stat => (
            <div className="stat-card" key={stat.title}>
              <h3>{stat.title}</h3>
              <h2>{stat.count}</h2>
            </div>
          ))}
        </div>

        <h2>Create Task</h2>

        <form
          className="task-form"
          onSubmit={e => {
            e.preventDefault()
            createTask()
          }}
        >
          <input
            placeholder="Enter task title"
            value={title}
            onChange={e => setTitle(e.target.value)}
            required
          />

          <select
            value={priority}
            onChange={e => setPriority(e.target.value as Priority)}
          >
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
          </select>

          <button type="submit">+ Create Task</button>
        </form>

        <h2>Documents</h2>

        <div className="task-form">
          <input
            type="file"
            onChange={e => {
              setFile(e.target.files?.[0] || null)
              setUploadMessage('')
            }}
          />

          <button
            type="button"
            onClick={handleUpload}
            disabled={!file || uploading}
          >
            {uploading ? 'Uploading...' : 'Upload Document'}
          </button>
        </div>

        <p role="status">{uploadMessage}</p>

        <h2>Kanban Board</h2>

        <div className="board">
          {statuses.map(status => (
            <div className="column" key={status}>
              <h3>{status}</h3>

              {tasks.filter(t => t.status === status).map(task => (
                <div className="task-card" key={task.id}>
                  <h4>{task.title}</h4>

                  <span className={`priority ${task.priority.toLowerCase()}`}>
                    {task.priority}
                  </span>

                  <select
                    value={task.status}
                    onChange={e =>
                      updateStatus(task.id, e.target.value as Status)
                    }
                  >
                    {statuses.map(s => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>

                  <button
                    className="delete-button"
                    onClick={() => deleteTask(task.id)}
                  >
                    Delete
                  </button>
                </div>
              ))}

              {!tasks.some(t => t.status === status) && (
                <p>No tasks yet</p>
              )}
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}

export default App
