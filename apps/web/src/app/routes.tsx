import { Navigate, type RouteObject } from 'react-router'
import { MembersPage } from '../features/members/MembersPage.tsx'
import { LoginPage } from '../features/session/LoginPage.tsx'
import { OrganizationsPage } from '../features/session/OrganizationsPage.tsx'
import { AccountPage } from '../features/shell/AccountPage.tsx'
import { NotFoundPage } from '../features/shell/NotFoundPage.tsx'
import { farmRoutes } from './farmRoutes.tsx'
import { OrganizationLayout } from './OrganizationLayout.tsx'
import { LOGIN_PATH, ORGANIZATIONS_PATH } from './paths.ts'
import { RequireSession } from './RequireSession.tsx'
import { RootLayout } from './RootLayout.tsx'

/** Rutas de D6. Se comparten entre el navegador y las pruebas (createMemoryRouter). */
export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { path: LOGIN_PATH, element: <LoginPage /> },
      {
        element: <RequireSession />,
        children: [
          { index: true, element: <Navigate to={ORGANIZATIONS_PATH} replace /> },
          { path: ORGANIZATIONS_PATH, element: <OrganizationsPage /> },
          {
            path: '/o/:organizationId',
            element: <OrganizationLayout />,
            children: [
              ...farmRoutes,
              { path: 'cuenta', element: <AccountPage /> },
              { path: 'miembros', element: <MembersPage /> },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]
