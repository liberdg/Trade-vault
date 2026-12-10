'use client'
import { useEffect } from 'react'
import { useTradingStore } from '@/store/tradingStore'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { Toaster } from 'react-hot-toast'

export function AppShell({ children }: { children: React.ReactNode }) {
  const loadAll = useTradingStore(s => s.loadAll)

  useEffect(() => {
    loadAll()
  }, [loadAll])

  return (
    <div className="flex h-screen overflow-hidden bg-void">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar />
        <main className="relative flex-1 overflow-auto px-4 py-5 sm:px-5 lg:px-6">
          {children}
        </main>
      </div>

      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: '#141F2D',
            border: '1px solid rgba(67, 139, 255,0.2)',
            color: '#EDF3FA',
            fontFamily: 'var(--font-body), sans-serif',
            fontSize: '14px',
          },
          success: { iconTheme: { primary: '#20C997', secondary: '#080C12' } },
          error: { iconTheme: { primary: '#F06470', secondary: '#080C12' } },
        }}
      />
    </div>
  )
}
