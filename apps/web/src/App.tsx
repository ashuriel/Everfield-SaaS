import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { createBrowserRouter, RouterProvider } from 'react-router'
import { createQueryClient } from './api/queryClient.ts'
import { routes } from './app/routes.tsx'
import './app/app.css'

export function AppProviders({ queryClient, children }: { queryClient: QueryClient; children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

let browserRouter: ReturnType<typeof createBrowserRouter> | null = null

/** Aplicación: TanStack Query solo en memoria y el enrutador de D6. */
export function App() {
  const [queryClient] = useState(() => createQueryClient())
  browserRouter ??= createBrowserRouter(routes)
  return (
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={browserRouter} />
    </AppProviders>
  )
}
