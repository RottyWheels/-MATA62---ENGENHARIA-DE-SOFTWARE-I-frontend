import { Building2Icon, PlusIcon } from 'lucide-react'
import { useState } from 'react'

import { PageHeader } from '@/shared/components/page/PageHeader'
import { Button } from '@/shared/components/ui/button'
import { Card, CardContent } from '@/shared/components/ui/card'

import { useActiveOrganization } from '../api/organizations'
import { AuditSection } from '../components/AuditSection'
import { CreateOrganizationDialog } from '../components/CreateOrganizationDialog'
import { InvitationsSection } from '../components/InvitationsSection'
import { MembersSection } from '../components/MembersSection'
import { organizationDescription, organizationName } from '../lib/labels'

/**
 * Membros e convites da organização ativa (só o administrador chega aqui). A organização
 * pessoal não tem membros: a tela oferece criar um escritório.
 */
export function OrganizationPage() {
  const organization = useActiveOrganization()
  const [creating, setCreating] = useState(false)
  if (!organization) return null

  if (organization.type === 'PESSOAL') {
    return (
      <>
        <PageHeader title="Organização" description="Pessoal · Administrador" />
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <Building2Icon className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-medium">A organização pessoal é só sua</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Ela não recebe convites nem membros. Para trabalhar em equipe, crie um escritório:
              você será o administrador e poderá convidar outras pessoas.
            </p>
            <Button onClick={() => setCreating(true)}>
              <PlusIcon aria-hidden />
              Criar escritório
            </Button>
          </CardContent>
        </Card>
        <div className="mt-6">
          <AuditSection />
        </div>
        <CreateOrganizationDialog open={creating} onOpenChange={setCreating} />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={organizationName(organization)}
        description={organizationDescription(organization)}
      />
      <div className="grid gap-6">
        <MembersSection />
        <InvitationsSection />
        <AuditSection />
      </div>
    </>
  )
}
