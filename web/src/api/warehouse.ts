import { apiClient } from './client'

export interface WarehouseAccount {
    id: number
    name: string
    role_id: number
    role: string
    year: number | null
    initial_amount: number | null
    current_amount: number | null
    current_amount_tax: number | null
    amount_requests: number | null
    amount_requests_tax: number | null
    available_amount: number | null
}

export interface InventoryItem {
    id: number
    name: string
    brand: string | null
    reference: string | null
    description: string | null
    unit_price: number
    tax: number | null
    unit_singular: string | null
    unit_plural: string | null
    category_ids: number[]
    available: number
    incoming: number
}

export interface OrderRow {
    id: number
    datetime: string
    ordered_by: string | null
    is_mine: boolean
    status_id: number | null
    status: string | null
    total_cost: number | null
    total_cost_tax: number | null
}

export interface OrderLine {
    id: number
    item_id: number
    name: string
    reference: string | null
    quantity: number
    cost: number | null
    cost_tax: number | null
    delivered: boolean
    delivered_quantity: number | null
    changed_by_manager: boolean
    change_reason: string | null
}

export async function fetchMyAccounts(): Promise<WarehouseAccount[]> {
    const { data } = await apiClient.get('/api/warehouse/accounts')
    return data
}
export async function fetchInventory(): Promise<InventoryItem[]> {
    const { data } = await apiClient.get('/api/warehouse/items')
    return data
}
export async function fetchAccountOrders(accountId: number): Promise<OrderRow[]> {
    const { data } = await apiClient.get(`/api/warehouse/accounts/${accountId}/orders`)
    return data
}
export async function fetchOrderLines(orderId: number): Promise<OrderLine[]> {
    const { data } = await apiClient.get(`/api/warehouse/orders/${orderId}/lines`)
    return data
}

export async function placeOrder(
    accountId: number,
    items: { item_id: number; quantity: number }[]
): Promise<{ order_id: number; total_cost: number; total_cost_tax: number }> {
    const { data } = await apiClient.post(`/api/warehouse/accounts/${accountId}/orders`, { items })
    return data
}

export async function editOrderLine(orderId: number, lineId: number, payload: { quantity: number; reason: string }) {
    await apiClient.put(`/api/warehouse/manage/orders/${orderId}/lines/${lineId}`, payload)
}

export interface ManagedOrder {
    id: number
    datetime: string
    account_id: number
    account: string
    ordered_by: string | null
    total_cost: number | null
    total_cost_tax: number | null
    status_id: number | null
    status: string | null
    delivered_units: number
}

export async function fetchManagedOrders(statuses: number[]): Promise<ManagedOrder[]> {
    const { data } = await apiClient.get('/api/warehouse/manage/orders', { params: { statuses: statuses.join(',') } })
    return data
}
export async function fetchManagedOrderLines(orderId: number): Promise<OrderLine[]> {
    const { data } = await apiClient.get(`/api/warehouse/manage/orders/${orderId}/lines`)
    return data
}

async function orderAction(orderId: number, action: string, body?: unknown): Promise<ManagedOrder> {
    const { data } = await apiClient.post(`/api/warehouse/manage/orders/${orderId}/${action}`, body)
    return data
}
export const approveOrder = (id: number) => orderAction(id, 'approve')
export const rejectOrder = (id: number) => orderAction(id, 'reject')
export const closeOrder = (id: number) => orderAction(id, 'close')
export const deliverOrder = (id: number, deliveries: { line_id: number; quantity: number }[]) =>
    orderAction(id, 'deliver', { deliveries })

import type { AccountPayload } from '@/components/warehouse/manager/AccountDetailsForm.vue'
import type { AccountPeoplePayload } from '@/components/warehouse/manager/AccountPeopleForm.vue'

export interface ManagedAccount {
    id: number
    name_en: string
    name_pt: string
    cost_center_id: number | null
    cost_center: string | null
    active: boolean
    year: number
    responsible: string | null
    delegates: number
    has_orders: boolean
    initial_amount: number | null
    amount_requests_tax: number | null
    available_amount: number | null
}

export interface AccountBudget {
    year: number
    initial_amount: number | null
    amount_requests_tax: number | null
    spent_tax: number | null
    available_amount: number | null
}

export interface UserOption { id: number; name: string }

export async function fetchManagedAccounts(): Promise<ManagedAccount[]> {
    const { data } = await apiClient.get('/api/warehouse/manage/accounts')
    return data
}
export async function createAccount(payload: AccountPayload): Promise<ManagedAccount> {
    const { data } = await apiClient.post('/api/warehouse/manage/accounts', payload)
    return data
}
export async function updateAccount(id: number, payload: AccountPayload): Promise<ManagedAccount> {
    const { data } = await apiClient.put(`/api/warehouse/manage/accounts/${id}`, payload)
    return data
}
export async function deleteAccount(id: number): Promise<void> {
    await apiClient.delete(`/api/warehouse/manage/accounts/${id}`)
}
// the API returns a bare array: wrapped for the form
export async function fetchAccountPeople(id: number): Promise<AccountPeoplePayload> {
    const { data } = await apiClient.get(`/api/warehouse/manage/accounts/${id}/people`)
    return { people: data }
}
export async function updateAccountPeople(id: number, payload: AccountPeoplePayload): Promise<AccountPeoplePayload> {
    const { data } = await apiClient.put(`/api/warehouse/manage/accounts/${id}/people`, payload)
    return { people: data }
}
export async function fetchAccountBudgets(id: number): Promise<AccountBudget[]> {
    const { data } = await apiClient.get(`/api/warehouse/manage/accounts/${id}/budgets`)
    return data
}
export async function setAccountBudget(id: number, year: number, amount: number): Promise<AccountBudget[]> {
    const { data } = await apiClient.put(`/api/warehouse/manage/accounts/${id}/budgets/${year}`, { amount })
    return data
}
export async function searchUsers(q: string): Promise<UserOption[]> {
    const { data } = await apiClient.get('/api/warehouse/manage/users', { params: { q } })
    return data
}

export interface StockItem {
    item_id: number
    stock_id: number | null
    name_en: string
    name_pt: string | null
    brand: string | null
    reference: string | null
    description: string | null
    category_id: number | null
    category: string | null
    quantity_type_id: number | null
    quantity_type: string | null
    current_unit_price: number | null
    tax: number | null
    quantity_in_stock: number
    quantity_in_requests: number
    free: number
    status_id: number | null
    status: string | null
    visible: boolean
    deleted: boolean
}

export async function fetchManagedStock(): Promise<StockItem[]> {
    const { data } = await apiClient.get('/api/warehouse/manage-stock/items')
    return data
}

export interface StockItemPayload {
    name_en: string
    name_pt: string | null
    brand: string | null
    reference: string | null
    description: string | null
    quantity_type_id: number | null
    category_id: number | null
    current_unit_price: number
    tax: number
    visible: boolean
}

export async function updateStockItem(itemId: number, payload: StockItemPayload): Promise<StockItem> {
    const { data } = await apiClient.put(`/api/warehouse/manage-stock/items/${itemId}`, payload)
    return data
}

export interface StockAdjustPayload {
    mode?: 'add' | 'remove' | 'set'
    quantity?: number
    status_id?: number
}

export async function adjustStock(itemId: number, payload: StockAdjustPayload): Promise<StockItem> {
    const { data } = await apiClient.put(`/api/warehouse/manage-stock/items/${itemId}/stock`, payload)
    return data
}
export async function removeStockItem(itemId: number): Promise<StockItem> {
    const { data } = await apiClient.delete(`/api/warehouse/manage-stock/items/${itemId}`)
    return data
}
export async function restoreStockItem(itemId: number): Promise<StockItem> {
    const { data } = await apiClient.post(`/api/warehouse/manage-stock/items/${itemId}/restore`)
    return data
}

export interface StockItemPayload {
    name_en: string
    name_pt: string | null
    brand: string | null
    reference: string | null
    description: string | null
    quantity_type_id: number | null
    category_id: number | null
    current_unit_price: number
    tax: number
    visible: boolean
    quantity_in_stock?: number // create only
    status_id?: number // create only
}

export async function createStockItem(payload: StockItemPayload): Promise<StockItem> {
    const { data } = await apiClient.post('/api/warehouse/manage-stock/items', payload)
    return data
}