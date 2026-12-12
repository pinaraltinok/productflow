const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:7071/api'

export async function getTasks() {
  const response = await fetch(`${API_URL}/tasks`)
  if (!response.ok) throw new Error('Failed to fetch tasks')
  return response.json()
}

export async function addTask(title: string, priority: string) {
  const response = await fetch(`${API_URL}/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, priority })
  })
  if (!response.ok) throw new Error('Failed to create task')
  return response.json()
}

export async function changeTaskStatus(id: string, status: string) {
  const response = await fetch(`${API_URL}/tasks/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  })
  if (!response.ok) throw new Error('Failed to update task')
  return response.json()
}

export async function removeTask(id: string) {
  const response = await fetch(`${API_URL}/tasks/${id}`, {
    method: 'DELETE'
  })
  if (!response.ok) throw new Error('Failed to delete task')
}
export async function uploadDocument(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  const response = await fetch(`${API_URL}/documents`, {
    method: 'POST',
    body: formData
  })

  if (!response.ok) throw new Error('Failed to upload document')
  return response.json()
}