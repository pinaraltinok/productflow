type EventName = 'task_created' | 'task_status_changed' | 'task_deleted' | 'document_uploaded'

declare global {
  interface Window {
    dataLayer?: unknown[]
  }
}

let initialized = false

const gtag: (...args: unknown[]) => void = function () {
  // Google tag expects the arguments object in the data layer.
  // eslint-disable-next-line prefer-rest-params
  window.dataLayer?.push(arguments)
}

export function trackSuccess(event: EventName) {
  const id = import.meta.env.VITE_GA_MEASUREMENT_ID?.trim()
  if (!id || !/^G-[A-Z0-9]+$/.test(id)) return

  if (!initialized) {
    window.dataLayer ??= []
    gtag('js', new Date())
    gtag('config', id, {
      send_page_view: false,
      page_location: window.location.origin + window.location.pathname,
      page_referrer: '',
    })
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id
    document.head.appendChild(script)
    initialized = true
  }
  gtag('event', event)
}
