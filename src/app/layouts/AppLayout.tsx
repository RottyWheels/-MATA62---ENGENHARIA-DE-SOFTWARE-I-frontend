import { LogOutIcon, MenuIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import { useLogout } from '@/features/auth'
import { useBalance, useCreditsMode } from '@/features/credits'
import {
  OrganizationSwitcher,
  ROLE_PERMISSIONS,
  useActiveOrganization,
  useOrganizations,
  useOrganizationSync,
} from '@/features/organizations'
import { FullPageLoader } from '@/shared/components/FullPageLoader'
import { Logo } from '@/shared/components/Logo'
import { Button } from '@/shared/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/shared/components/ui/sheet'
import { formatCredits } from '@/shared/lib/format'
import { cn } from '@/shared/lib/utils'

import { NAV_ITEMS } from './nav-items'

/** Conteúdo da barra lateral (Figma): logo, navegação e, no rodapé, organização ativa + sair. */
function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const navigate = useNavigate()
  const { data: balance } = useBalance()
  const logout = useLogout()
  const organization = useActiveOrganization()
  const permissions = organization ? ROLE_PERMISSIONS[organization.role] : undefined
  const contract = useCreditsMode() === 'CONTRATO'
  const items = NAV_ITEMS.map((item) =>
    contract && item.contract ? { ...item, ...item.contract } : item,
  ).filter((item) => !item.permission || permissions?.includes(item.permission))

  const handleLogout = async () => {
    onNavigate?.()
    try {
      await logout.mutateAsync()
    } finally {
      await navigate('/login', { replace: true })
    }
  }

  return (
    <div className="flex h-full flex-col gap-8 bg-sidebar p-4 text-sidebar-foreground">
      <Link
        to="/"
        onClick={onNavigate}
        className="w-fit rounded-sm px-1 outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring/50"
      >
        <Logo />
      </Link>

      <nav aria-label="Navegação principal" className="flex flex-col gap-1">
        <p className="mb-1 px-2 text-xs text-sidebar-foreground/70">Navegação</p>
        {items.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'rounded-md px-2 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring/50',
                isActive
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                  : 'text-sidebar-foreground hover:bg-white/10',
              )
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-3">
        <div className="rounded-xl border border-white/25 bg-white/10 p-1.5 shadow-lg shadow-black/20">
          <OrganizationSwitcher />
          <p
            className="mx-1.5 mt-1.5 border-t border-white/15 pt-2 pb-1 text-xs font-medium"
            data-testid="saldo-creditos"
          >
            Créditos: {formatCredits(balance?.balance)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={logout.isPending}
          className="flex w-fit items-center gap-2 rounded-md px-1 py-1 text-sm text-sidebar-foreground/90 outline-none hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 disabled:opacity-60"
        >
          <LogOutIcon className="size-4" aria-hidden />
          Sair da conta
        </button>
      </div>
    </div>
  )
}

/**
 * Um registro ou pagamento aberto é da organização anterior (daria 404): ao trocar, volta
 * para a tela-mãe. A lista também volta para a primeira página.
 */
function useLeaveDetailsOnSwitch(organizationId: string | undefined) {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const previous = useRef(organizationId)

  useEffect(() => {
    const before = previous.current
    previous.current = organizationId
    if (!before || before === organizationId) return
    if (pathname.startsWith('/registros') && (pathname !== '/registros' || search)) {
      void navigate('/registros', { replace: true })
    } else if (pathname.startsWith('/creditos/pagamento/')) {
      void navigate('/creditos', { replace: true })
    }
  }, [organizationId, pathname, search, navigate])
}

/** Layout das rotas autenticadas. No celular, a barra lateral vira um `sheet`. */
export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false)
  const organizations = useOrganizations()
  const organizationId = organizations.data?.find((o) => o.active)?.id
  useOrganizationSync()
  useLeaveDetailsOnSwitch(organizationId)

  // As páginas só montam com a organização conhecida: o cabeçalho e as permissões dependem dela.
  if (organizations.isPending) return <FullPageLoader label="Carregando organização…" />
  if (!organizations.data) {
    return (
      <div role="alert" className="flex min-h-svh flex-col items-center justify-center gap-3 p-6">
        <p className="font-medium">Não foi possível carregar suas organizações.</p>
        <Button variant="outline" onClick={() => void organizations.refetch()}>
          Tentar novamente
        </Button>
      </div>
    )
  }

  return (
    <div className="flex min-h-svh bg-background">
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 md:block">
        <SidebarContent />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-2 bg-sidebar px-4 text-sidebar-foreground md:hidden">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-foreground"
                aria-label="Abrir menu"
              >
                <MenuIcon />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 border-none p-0">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SheetDescription className="sr-only">Navegação principal</SheetDescription>
              <SidebarContent onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>
          <Logo />
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8">
          <div className="mx-auto w-full max-w-5xl">
            {/* A chave descarta o estado local (formulários, diálogos) ao trocar. */}
            <div key={organizationId}>
              <Outlet />
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
