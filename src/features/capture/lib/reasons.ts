import type { Capture } from '../api/types'
import { CAPTURE_PRICING } from './pricing'

type Ending = {
  /** Título curto do fim. */
  title: string
  /** O que aconteceu e o que ficou salvo. */
  description: string
  /** Fim ruim (falha ou interrupção), mostrado como erro. */
  problem: boolean
}

/** Título e explicação do fim de uma captura, a partir do estado e do motivo. */
export function describeEnding(capture: Pick<Capture, 'state' | 'reason' | 'type'>): Ending {
  const video = capture.type === 'VIDEO'

  switch (capture.reason) {
    case 'PAGINA_NAO_ABRIU':
      return {
        title: 'Não foi possível abrir a página',
        description:
          'O endereço não respondeu. Confira se ele está correto e se o site está no ar. O crédito foi estornado.',
        problem: true,
      }
    case 'SEM_CAPACIDADE':
      return {
        title: 'Sem vaga para a captura',
        description:
          'Todas as capturas simultâneas estavam em uso. O crédito foi estornado; tente de novo em instantes.',
        problem: true,
      }
    case 'SALDO_ESGOTADO':
      return {
        title: 'Os créditos acabaram',
        description:
          'Não havia saldo para o próximo bloco de gravação. O registro foi concluído com o que já tinha sido gravado.',
        problem: false,
      }
    case 'DURACAO_MAXIMA':
      return {
        title: 'Duração máxima atingida',
        description: `A gravação chegou a ${CAPTURE_PRICING.maxVideoMinutes / 60} hora e foi concluída com tudo o que foi gravado.`,
        problem: false,
      }
    case 'FALHA_DO_MOTOR':
      return {
        title: 'O navegador seguro falhou',
        description:
          capture.state === 'INTERROMPIDA'
            ? 'A captura parou no meio. As partes já salvas continuam no registro; o bloco em andamento foi estornado.'
            : 'Nada foi salvo e o crédito foi estornado.',
        problem: true,
      }
    case 'REINICIO_DO_SISTEMA':
      return {
        title: 'O sistema reiniciou durante a captura',
        description:
          'As partes já salvas continuam no registro; o bloco em andamento foi estornado.',
        problem: true,
      }
    case 'PARADA_PELO_USUARIO':
      return {
        title: 'Gravação concluída',
        description: 'Você parou a gravação. Todas as partes foram salvas no registro.',
        problem: false,
      }
  }

  if (capture.state === 'CONCLUIDA') {
    return {
      title: video ? 'Gravação concluída' : 'Tela capturada',
      description: video
        ? 'Todas as partes foram salvas no registro.'
        : 'A imagem da página foi salva no registro.',
      problem: false,
    }
  }
  if (capture.state === 'INTERROMPIDA') {
    return {
      title: 'Captura interrompida',
      description: 'A captura parou no meio. As partes já salvas continuam no registro.',
      problem: true,
    }
  }
  return {
    title: 'A captura falhou',
    description: 'Nada foi salvo e o crédito foi estornado.',
    problem: true,
  }
}
