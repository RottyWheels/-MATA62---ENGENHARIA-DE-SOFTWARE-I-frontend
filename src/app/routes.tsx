import { redirect, type RouteObject } from 'react-router'

import { RedirectIfAuthenticated, RequireAuth } from '@/features/auth'
import { RequirePermission } from '@/features/organizations'
import { FullPageLoader } from '@/shared/components/FullPageLoader'

import { RouteErrorPage } from './pages/RouteErrorPage'

/**
 * Rotas da aplicação. As páginas de cada feature são carregadas sob demanda (`lazy`).
 * Separado de `router.tsx` para que os testes montem as mesmas rotas num memory router.
 */
export const routes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <FullPageLoader />,
    children: [
      {
        element: <RedirectIfAuthenticated />,
        children: [
          {
            lazy: async () => ({
              Component: (await import('./layouts/PublicLayout')).PublicLayout,
            }),
            children: [
              {
                path: 'login',
                lazy: async () => ({
                  Component: (await import('@/features/auth/pages/LoginPage')).LoginPage,
                }),
              },
              {
                path: 'cadastro',
                lazy: async () => ({
                  Component: (await import('@/features/auth/pages/RegisterPage')).RegisterPage,
                }),
              },
              {
                path: 'recuperar-senha',
                lazy: async () => ({
                  Component: (await import('@/features/auth/pages/PasswordResetPage'))
                    .PasswordResetPage,
                }),
              },
            ],
          },
        ],
      },
      {
        // Fora do <RedirectIfAuthenticated>: os links do e-mail funcionam mesmo com sessão aberta.
        lazy: async () => ({
          Component: (await import('./layouts/PublicLayout')).PublicLayout,
        }),
        children: [
          {
            path: 'redefinir-senha',
            lazy: async () => ({
              Component: (await import('@/features/auth/pages/NewPasswordPage')).NewPasswordPage,
            }),
          },
          {
            // Sem loader: a confirmação é um POST feito pela página, nunca no carregamento da rota.
            path: 'confirmar-email',
            lazy: async () => ({
              Component: (await import('@/features/auth/pages/ConfirmEmailPage')).ConfirmEmailPage,
            }),
          },
          {
            // Com ou sem sessão: logado aceita, sem sessão entra ou se cadastra pelo link.
            path: 'convite',
            lazy: async () => ({
              Component: (await import('@/features/organizations/pages/InvitationPage'))
                .InvitationPage,
            }),
          },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            lazy: async () => ({
              Component: (await import('./layouts/AppLayout')).AppLayout,
            }),
            children: [
              { index: true, loader: () => redirect('/registros') },
              {
                path: 'creditos',
                lazy: async () => ({
                  Component: (await import('@/features/credits/pages/PurchasePage')).PurchasePage,
                }),
              },
              {
                path: 'creditos/historico',
                lazy: async () => ({
                  Component: (await import('@/features/credits/pages/PaymentsHistoryPage'))
                    .PaymentsHistoryPage,
                }),
              },
              {
                path: 'creditos/checkout/:pacoteId',
                lazy: async () => ({
                  Component: (await import('@/features/credits/pages/PurchasePage')).PurchasePage,
                }),
              },
              {
                path: 'creditos/pagamento/:pagamentoId',
                lazy: async () => ({
                  Component: (await import('@/features/credits/pages/PaymentStatusPage'))
                    .PaymentStatusPage,
                }),
              },
              {
                path: 'perfil',
                lazy: async () => ({
                  Component: (await import('@/features/profile/pages/ProfilePage')).ProfilePage,
                }),
              },
              {
                path: 'perfil/editar',
                lazy: async () => ({
                  Component: (await import('@/features/profile/pages/EditProfilePage'))
                    .EditProfilePage,
                }),
              },
              {
                element: <RequirePermission permission="GERIR_ORGANIZACAO" />,
                children: [
                  {
                    path: 'organizacao',
                    lazy: async () => ({
                      Component: (await import('@/features/organizations/pages/OrganizationPage'))
                        .OrganizationPage,
                    }),
                  },
                ],
              },
              {
                element: <RequirePermission permission="CRIAR_REGISTROS" />,
                children: [
                  {
                    path: 'capturas/nova',
                    lazy: async () => ({
                      Component: (await import('@/features/capture/pages/NewCapturePage'))
                        .NewCapturePage,
                    }),
                  },
                  {
                    path: 'capturas/:id/sessao',
                    lazy: async () => ({
                      Component: (await import('@/features/capture/pages/CaptureSessionPage'))
                        .CaptureSessionPage,
                    }),
                  },
                ],
              },
              {
                // Uma rota só, com o id opcional: abrir e fechar o painel de detalhes
                // (Figma) não remonta a lista, e o foco volta para o link de origem.
                path: 'registros/:id?',
                lazy: async () => ({
                  Component: (await import('@/features/records/pages/RecordsPage')).RecordsPage,
                }),
              },
            ],
          },
        ],
      },
      {
        path: '*',
        lazy: async () => ({
          Component: (await import('./pages/NotFoundPage')).NotFoundPage,
        }),
      },
    ],
  },
]
