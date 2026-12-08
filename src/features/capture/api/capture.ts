import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { getBalanceQueryKey } from '@/features/credits'
import { getRecordsQueryKey } from '@/features/records'
import { customInstance, type ErrorType } from '@/shared/api/http'
import type { ProblemDetail } from '@/shared/api/problem-detail'

import { isFinalCaptureState } from '../types'
import { CAPTURE_ENDPOINTS } from './endpoints'
import type { Capture, CreateCaptureRequest } from './types'

// Escrito à mão no formato do orval (funções + query keys + hooks).

export type CaptureError = ErrorType<ProblemDetail>

/** 402: o saldo não cobre a captura; nada foi criado. */
export const INSUFFICIENT_CREDITS = 'SALDO_INSUFICIENTE'
/** 422: endereço interno ou que não é http/https. */
export const URL_NOT_ALLOWED = 'URL_NAO_PERMITIDA'
/** 503: todas as capturas simultâneas estão em uso; nada foi cobrado. */
export const CAPTURE_CAPACITY_EXHAUSTED = 'CAPACIDADE_DE_CAPTURA_ESGOTADA'

export const postCapture = (body: CreateCaptureRequest, idempotencyKey: string) =>
  customInstance<Capture>({
    url: CAPTURE_ENDPOINTS.create,
    method: 'POST',
    data: body,
    headers: { 'Idempotency-Key': idempotencyKey },
  })

export const getCapture = (id: string, signal?: AbortSignal) =>
  customInstance<Capture>({ url: CAPTURE_ENDPOINTS.detail(id), method: 'GET', signal })

export const postStopCapture = (id: string) =>
  customInstance<Capture>({ url: CAPTURE_ENDPOINTS.stop(id), method: 'POST' })

export const getCaptureQueryKey = (id: string) => ['captures', 'detail', id] as const

/** Consulta enquanto a página abre (a tela termina em segundos). */
export const CAPTURE_STARTING_POLL_MS = 1_500
/** Consulta durante a gravação: partes salvas e créditos gastos. */
export const CAPTURE_RUNNING_POLL_MS = 5_000

/**
 * Estado da captura. Consulta de novo enquanto ela roda: o fim também chega pelo
 * WebSocket (código 4000), mas a captura de tela não usa o WebSocket.
 */
export function useCapture(id: string | undefined) {
  return useQuery<Capture, CaptureError>({
    queryKey: getCaptureQueryKey(id ?? ''),
    queryFn: ({ signal }) => getCapture(id ?? '', signal),
    enabled: !!id,
    refetchInterval: (query) => {
      const state = query.state.data?.state
      if (!state || isFinalCaptureState(state)) return false
      return state === 'INICIANDO' ? CAPTURE_STARTING_POLL_MS : CAPTURE_RUNNING_POLL_MS
    },
  })
}

type CreateVariables = { body: CreateCaptureRequest; idempotencyKey: string }

/** Inicia a captura. Os créditos saem no início: o saldo muda na hora. */
export function useCreateCapture() {
  const queryClient = useQueryClient()
  return useMutation<Capture, CaptureError, CreateVariables>({
    mutationFn: ({ body, idempotencyKey }) => postCapture(body, idempotencyKey),
    onSuccess: async (capture) => {
      queryClient.setQueryData(getCaptureQueryKey(capture.id), capture)
      await queryClient.invalidateQueries({ queryKey: getBalanceQueryKey() })
    },
  })
}

/** "Parar gravação": o backend fecha a parte em andamento e conclui a captura. */
export function useStopCapture(id: string) {
  const queryClient = useQueryClient()
  return useMutation<Capture, CaptureError, void>({
    mutationFn: () => postStopCapture(id),
    onSuccess: (capture) => queryClient.setQueryData(getCaptureQueryKey(id), capture),
  })
}

/** Ao terminar: estado final, saldo (estornos) e registros mudam. */
export function useRefreshEndedCapture(id: string) {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getCaptureQueryKey(id) }),
      queryClient.invalidateQueries({ queryKey: getBalanceQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getRecordsQueryKey().slice(0, 2) }),
    ])
}

/** Depois do fim visto pela consulta: saldo (estornos, blocos cobrados) e registros. */
export function useRefreshAfterCapture() {
  const queryClient = useQueryClient()
  return useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: getBalanceQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getRecordsQueryKey().slice(0, 2) }),
      ]),
    [queryClient],
  )
}
