import { useQueryClient } from '@tanstack/react-query'
import { ChevronsUpDownIcon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { getErrorMessage, getProblemDetail } from '@/shared/api/problem-detail'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'

import {
  getOrganizationsQueryKey,
  useOrganizations,
  useSelectOrganization,
} from '../api/organizations'
import { organizationDescription, organizationName } from '../lib/labels'
import { publishOrganizationChange } from '../lib/tab-sync'
import { CreateOrganizationDialog } from './CreateOrganizationDialog'

/** Organização ativa, com tipo e papel, a troca para as demais e a criação de escritório. */
export function OrganizationSwitcher() {
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  const { data: organizations } = useOrganizations()
  const select = useSelectOrganization()
  const active = organizations?.find((o) => o.active)
  if (!active) return null

  const change = (id: string) => {
    if (id === active.id) return
    select.mutate(id, {
      onSuccess: (selected) => publishOrganizationChange(selected.id),
      onError: (error) => {
        if (getProblemDetail(error)?.code === 'ORGANIZACAO_NAO_ENCONTRADA') {
          void queryClient.invalidateQueries({ queryKey: getOrganizationsQueryKey() })
          toast.error('Organização não encontrada', {
            description: 'Você pode não fazer mais parte dela. A lista foi atualizada.',
          })
          return
        }
        toast.error('Não foi possível trocar de organização', {
          description: getErrorMessage(error),
        })
      },
    })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={select.isPending}
          aria-label={`Organização ativa: ${organizationName(active)}. Trocar de organização`}
          className="group flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors outline-none hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-sidebar-ring/50 disabled:opacity-60 data-[state=open]:bg-white/10"
        >
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sm font-semibold text-sidebar-primary-foreground"
          >
            {organizationName(active).trim().charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 text-sm leading-tight">
            <span className="block truncate font-medium">{organizationName(active)}</span>
            <span className="block truncate text-xs text-sidebar-foreground/80">
              {organizationDescription(active)}
            </span>
          </span>
          <ChevronsUpDownIcon
            className="size-4 shrink-0 opacity-70 group-hover:opacity-100"
            aria-hidden
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          sideOffset={14}
          className="w-60 rounded-xl border border-white/20 bg-[color-mix(in_srgb,var(--sidebar),black_25%)] p-1.5 text-sidebar-foreground shadow-xl ring-0"
        >
          <DropdownMenuLabel className="text-sidebar-foreground/70">Organizações</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={active.id} onValueChange={change}>
            {organizations?.map((organization) => (
              <DropdownMenuRadioItem
                key={organization.id}
                value={organization.id}
                className="rounded-lg py-2 focus:bg-white/10 focus:text-sidebar-foreground focus:**:text-sidebar-foreground data-[state=checked]:bg-white/15"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{organizationName(organization)}</span>
                  <span className="text-xs text-sidebar-foreground/70">
                    {organizationDescription(organization)}
                  </span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator className="bg-white/15" />
          <DropdownMenuItem
            onSelect={() => setCreating(true)}
            className="rounded-lg py-2 focus:bg-white/10 focus:text-sidebar-foreground"
          >
            <PlusIcon aria-hidden className="text-sidebar-foreground" />
            Criar escritório
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CreateOrganizationDialog open={creating} onOpenChange={setCreating} />
    </>
  )
}
