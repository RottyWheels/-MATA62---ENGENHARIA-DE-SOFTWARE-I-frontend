import { cn } from '@/shared/lib/utils'

/** Marca do Veridt: só o nome. Herda a cor do texto. */
export function Logo({ className }: { className?: string }) {
  return <span className={cn('text-base font-semibold', className)}>Veridt</span>
}
