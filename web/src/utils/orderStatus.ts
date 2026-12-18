export const ORDER_STATUS = { PENDING: 1,
    APPROVED: 2,
    FINISHED: 3,
    NOT_APPROVED: 4,
    PARTIAL: 5
} as const

const colors: Record<number, string> = { 1: 'warning', 2: 'info', 3: 'success', 4: 'error', 5: 'primary' }
export const orderStatusColor = (id: number | null) => colors[id ?? 0]