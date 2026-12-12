import { useState, useEffect } from 'react'
import {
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
  const [tasks, setTasks] = useState<Task[]>([])
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState<Priority>('Medium')
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')

  useEffect(() => {
    getTasks()
      .then(setTasks)
      .catch(error => alert(error.message))
  }, [])

  async function createTask() {
    if (!title.trim()) return

    try {
      const task = await addTask(title.trim(), priority)
      setTasks(previous => [...previous, task])
      setTitle('')
    } catch {
      alert('Failed to create task')
    }
  }

  async function updateStatus(id: string, status: Status) {
    try {
      const updated = await changeTaskStatus(id, status)
      setTasks(previous => previous.map(task =>
        task.id === id ? updated : task
      ))
    } catch {
      alert('Failed to update task')
    }
  }

  async function deleteTask(id: string) {
    try {
      await removeTask(id)
      setTasks(previous => previous.filter(task => task.id !== id))
    } catch {
      alert('Failed to delete task')
    }
  }

  async function handleUpload() {
    if (!file || uploading) return

    setUploading(true)
    setUploadMessage('')

    try {
      await uploadDocument(file)
      setUploadMessage('Document uploaded successfully!')
    } catch {
      setUploadMessage('Upload failed.')
    } finally {
      setUploading(false)
    }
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

        <nav>
          <button>Dashboard</button>
          <button>Projects</button>
          <button>Backlog</button>
          <button>Kanban Board</button>
          <button>Documents</button>
        </nav>
      </aside>

      <main className="main">
        <h1>Dashboard</h1>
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

        <p>{uploadMessage}</p>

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