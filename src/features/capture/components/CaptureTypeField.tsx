import { CameraIcon, VideoIcon, type LucideIcon } from 'lucide-react'
import { Controller, type Control } from 'react-hook-form'

import { FieldError, FieldLegend, FieldSet } from '@/shared/components/ui/field'
import { RadioGroup, RadioGroupItem } from '@/shared/components/ui/radio-group'

import { describeCost } from '../lib/pricing'
import type { NewCaptureFormValues } from '../schemas/capture'
import type { CaptureType } from '../types'

const OPTIONS: { value: CaptureType; label: string; description: string; icon: LucideIcon }[] = [
  {
    value: 'TELA',
    label: 'Tela',
    description: 'Uma imagem da página, tirada assim que ela abre.',
    icon: CameraIcon,
  },
  {
    value: 'VIDEO',
    label: 'Vídeo',
    description: 'Grava a sua navegação no site até você parar.',
    icon: VideoIcon,
  },
]

/** Tela ou Vídeo, escolhido antes de começar, com o custo de cada um. */
export function CaptureTypeField({ control }: { control: Control<NewCaptureFormValues> }) {
  return (
    <Controller
      control={control}
      name="type"
      render={({ field, fieldState }) => (
        <FieldSet>
          <FieldLegend>Tipo de registro</FieldLegend>
          <RadioGroup
            name={field.name}
            value={field.value}
            onValueChange={field.onChange}
            aria-invalid={fieldState.invalid || undefined}
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {OPTIONS.map(({ value, label, description, icon: Icon }) => (
              <label
                key={value}
                htmlFor={`tipo-captura-${value}`}
                className="flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-4 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-data-[state=checked]:border-primary has-data-[state=checked]:ring-2 has-data-[state=checked]:ring-primary/20"
              >
                <RadioGroupItem value={value} id={`tipo-captura-${value}`} className="mt-0.5" />
                <span className="flex flex-1 flex-col gap-1">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Icon aria-hidden className="size-4" />
                    {label}
                  </span>
                  <span className="text-sm text-muted-foreground">{description}</span>
                  <span className="text-xs font-medium">{describeCost(value)}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          <FieldError errors={[fieldState.error]} />
        </FieldSet>
      )}
    />
  )
}
