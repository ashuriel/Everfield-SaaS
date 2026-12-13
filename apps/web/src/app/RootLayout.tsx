import { Outlet } from 'react-router'
import { OfflineBanner } from '../features/shell/OfflineBanner.tsx'

export function RootLayout() {
  return (
    <>
      <OfflineBanner />
      <Outlet />
    </>
  )
}
