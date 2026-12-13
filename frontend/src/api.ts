import { msalInstance, loginRequest } from './authConfig'
import { InteractionRequiredAuthError } from '@azure/msal-browser'

const API_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:7071/api'

export class ApiError extends Error {}

async function getAccessToken(forceRefresh = false) {
  const account =
    msalInstance.getActiveAccount() ||
    msalInstance.getAllAccounts()[0]

  if (!account) {
    throw new ApiError('Please sign in first.')
  }

  try {
    const result = await msalInstance.acquireTokenSilent({
      ...loginRequest,
      account,
      forceRefresh
    })

    return result.accessToken
  } catch (error) {
    if (error instanceof InteractionRequiredAuthError) {
      throw new ApiError('Your session needs attention. Sign out and sign back in.')
    }

    throw new ApiError('Microsoft sign-in failed. Check your connection and try again.')
  }
}

async function authenticatedFetch(
  path: string,
  options: RequestInit = {}
) {
  async function send(forceRefresh: boolean) {
    const headers = new Headers(options.headers)
    headers.set('Authorization', `Bearer ${await getAccessToken(forceRefresh)}`)
    try {
      return await fetch(`${API_URL}${path}`, { ...options, headers })
    } catch {
      throw new ApiError('Cannot reach ProductFlow. Check your connection and try again.')
    }
  }

  let result = await send(false)
  if (result.status === 401) result = await send(true)
  if (result.status === 401) throw new ApiError('Session expired. Sign out and sign back in.')
  if (result.status === 403) throw new ApiError('Your account does not have permission for this action.')
  return result
}

export async function getTasks() {
  const response = await authenticatedFetch('/tasks')

  if (!response.ok) {
    throw new Error('Failed to fetch tasks')
  }

  return response.json()
}

export async function addTask(title: string, priority: string) {
  const response = await authenticatedFetch('/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, priority })
  })

  if (!response.ok) {
    throw new Error('Failed to create task')
  }

  return response.json()
}

export async function changeTaskStatus(id: string, status: string) {
  const response = await authenticatedFetch(`/tasks/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  })

  if (!response.ok) {
    throw new Error('Failed to update task')
  }

  return response.json()
}

export async function removeTask(id: string) {
  const response = await authenticatedFetch(`/tasks/${id}`, {
    method: 'DELETE'
  })

  if (!response.ok) {
    throw new Error('Failed to delete task')
  }
}

export async function uploadDocument(file: File) {
  const formData = new FormData()
  formData.append('file', file)

  const response = await authenticatedFetch('/documents', {
    method: 'POST',
    body: formData
  })

  if (!response.ok) {
    throw new Error('Failed to upload document')
  }

  return response.json()
}
