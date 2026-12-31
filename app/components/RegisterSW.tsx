'use client'

import { useEffect } from 'react'

export default function RegisterSW() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    const isLocalHost =
      ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) ||
      /^192\.168\.|^10\./.test(window.location.hostname)

    // Di development / localhost: bersihkan Service Worker & cache lama agar JS/CSS selalu segar
    if (process.env.NODE_ENV !== 'production' || isLocalHost) {
      const hadController = Boolean(navigator.serviceWorker.controller)
      Promise.all([
        navigator.serviceWorker.getRegistrations().then((regs) =>
          Promise.all(regs.map((reg) => reg.unregister()))
        ),
        'caches' in window
          ? caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
          : Promise.resolve(),
      ]).then(() => {
        if (hadController && !sessionStorage.getItem('ops_sw_cleaned')) {
          sessionStorage.setItem('ops_sw_cleaned', '1')
          window.location.reload()
        }
      })
      return
    }

    let intervalId: number | undefined

    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        intervalId = window.setInterval(() => {
          registration.update()
        }, 60 * 1000)
      })
      .catch((error) => {
        console.log('SW registration failed: ', error)
      })

    return () => {
      if (intervalId) window.clearInterval(intervalId)
    }
  }, [])

  return null
}
