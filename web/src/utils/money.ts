const fmt = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' })
export const money = (v: number | null | undefined) => (v == null ? '–' : fmt.format(v))