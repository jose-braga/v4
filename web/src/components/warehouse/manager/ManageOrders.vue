<template>
    <v-container fluid>
        <v-card>
            <v-card-title>Orders</v-card-title>

            <v-card-text class="pb-0">
                <v-row dense>
                    <v-col cols="12" md="7">
                        <v-select v-model="selectedStatuses" :items="statuses" item-title="name" item-value="id"
                                  label="Status" multiple chips closable-chips density="compact" variant="outlined"
                                  hide-details />
                    </v-col>
                    <v-col cols="12" md="5">
                        <v-text-field v-model="search" label="Search account or person" density="compact"
                                      variant="outlined" prepend-inner-icon="mdi-magnify" clearable hide-details />
                    </v-col>
                </v-row>
            </v-card-text>

            <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mx-4 mt-3">{{ error }}</v-alert>

            <v-data-table v-model:expanded="expanded" :headers="headers" :items="orders" :search="search"
                          :loading="loading" item-value="id" show-expand :items-per-page="15" density="comfortable"
                          class="mt-2" :sort-by="[{ key: 'datetime', order: 'desc' }]">
                <template #item.status="{ item }">
                    <v-chip v-if="item.status" size="small" variant="tonal" :color="orderStatusColor(item.status_id)">
                        {{ item.status }}
                    </v-chip>
                </template>
                <template #item.total_cost_tax="{ item }">{{ money(item.total_cost_tax) }}</template>

                <template #item.actions="{ item }">
                    <template v-if="item.status_id === S.PENDING">
                        <v-btn icon="mdi-check-circle-outline" size="small" variant="text" color="success"
                               title="Approve" :disabled="busy.has(item.id)" @click="approve(item)" />
                        <v-btn icon="mdi-close-circle-outline" size="small" variant="text" color="error"
                               title="Reject" :disabled="busy.has(item.id)" @click="ask('reject', item)" />
                    </template>
                    <template v-else-if="item.status_id === S.APPROVED">
                        <v-btn icon="mdi-truck-delivery-outline" size="small" variant="text" color="primary"
                               title="Register delivery" :disabled="busy.has(item.id)" @click="openDeliver(item)" />
                        <v-btn v-if="item.delivered_units === 0" icon="mdi-close-circle-outline" size="small"
                               variant="text" color="error" title="Reject" :disabled="busy.has(item.id)"
                               @click="ask('reject', item)" />
                    </template>
                    <template v-else-if="item.status_id === S.PARTIAL">
                        <v-btn icon="mdi-truck-delivery-outline" size="small" variant="text" color="primary"
                               title="Register delivery" :disabled="busy.has(item.id)" @click="openDeliver(item)" />
                        <v-btn icon="mdi-flag-checkered" size="small" variant="text" title="Close the order"
                               :disabled="busy.has(item.id)" @click="ask('close', item)" />
                    </template>
                </template>

                <template #expanded-row="{ columns, item }">
                    <tr>
                        <td :colspan="columns.length" class="py-2">
                            <v-progress-linear v-if="!lines[item.id]" indeterminate />
                            <v-table v-else density="compact">
                                <thead>
                                    <tr>
                                        <th>Item</th>
                                        <th class="text-end">Ordered</th>
                                        <th class="text-end">Delivered</th>
                                        <th class="text-end">Cost</th>
                                        <th class="text-end">Cost incl. tax</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr v-for="l in lines[item.id]" :key="l.id">
                                        <td>
                                            {{ l.name }}
                                            <span v-if="l.reference" class="text-caption text-medium-emphasis">· {{ l.reference }}</span>
                                            <v-chip v-if="l.changed_by_manager" size="x-small" color="warning"
                                                    variant="tonal" class="ml-2">Changed by manager</v-chip>
                                            <div v-if="l.change_reason" class="text-caption text-medium-emphasis">
                                                {{ l.change_reason }}
                                            </div>
                                        </td>
                                        <td class="text-end">{{ l.quantity }}</td>
                                        <td class="text-end">{{ l.delivered_quantity ?? 0 }}</td>
                                        <td class="text-end">{{ money(l.cost) }}</td>
                                        <td class="text-end">{{ money(l.cost_tax) }}</td>
                                        <td class="text-end">
                                            <v-btn v-if="canEditLine(item, l)" icon="mdi-pencil-outline" size="x-small"
                                                   variant="text" title="Reduce the quantity"
                                                   @click="openEditLine(item, l)" />
                                        </td>
                                    </tr>
                                </tbody>
                            </v-table>
                        </td>
                    </tr>
                </template>

                <template #no-data>No orders match the selected statuses.</template>
            </v-data-table>
        </v-card>

        <DeliverOrderDialog v-model="deliverOpen" :order="deliverFor" @done="onDelivered" />

        <EditOrderLineDialog v-model="editLineOpen" :order-id="editLine?.orderId ?? null"
                             :line-id="editLine?.lineId ?? null" :line-name="editLine?.name ?? ''"
                             :quantity="editLine?.quantity ?? 0" :delivered="editLine?.delivered ?? 0"
                             @saved="onLineSaved" />

        <v-dialog v-model="confirmOpen" max-width="480">
            <v-card>
                <v-card-title>{{ confirmKind === 'reject' ? 'Reject this order?' : 'Close this order?' }}</v-card-title>
                <v-card-text>
                    <template v-if="confirmKind === 'reject'">
                        Order #{{ confirmOrder?.id }} will be marked as not approved. The reserved stock and the
                        pending amount are released.
                    </template>
                    <template v-else>
                        Order #{{ confirmOrder?.id }} will be marked as finished. Items not delivered so far are
                        cancelled: their stock reservation and pending amount are released.
                    </template>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn variant="text" @click="confirmOpen = false">Cancel</v-btn>
                    <v-btn :color="confirmKind === 'reject' ? 'error' : 'primary'" variant="flat" @click="doConfirm">
                        {{ confirmKind === 'reject' ? 'Reject' : 'Close order' }}
                    </v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <v-snackbar v-model="snack.show" :color="snack.color" timeout="3500">{{ snack.text }}</v-snackbar>
    </v-container>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import {
    approveOrder,
    closeOrder,
    fetchManagedOrderLines,
    fetchManagedOrders,
    rejectOrder,
    type ManagedOrder,
    type OrderLine,
} from '@/api/warehouse'
import { useLookup } from '@/composables/useLookup'
import { money } from '@/utils/money'
import { ORDER_STATUS as S, orderStatusColor } from '@/utils/orderStatus'
import DeliverOrderDialog from './DeliverOrderDialog.vue'
import EditOrderLineDialog from './EditOrderLineDialog.vue'

const { items: statuses } = useLookup('order-statuses')
const selectedStatuses = ref<number[]>([S.PENDING, S.APPROVED, S.PARTIAL]) // open orders
const search = ref('')

const orders = ref<ManagedOrder[]>([])
const loading = ref(false)
const error = ref('')
const expanded = ref<string[]>([])
const lines = ref<Record<number, OrderLine[]>>({})
const busy = ref(new Set<number>())
const snack = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => (snack.value = { show: true, text, color })

const headers = [
    { title: 'Order', key: 'id' },
    { title: 'Date', key: 'datetime' },
    { title: 'Account', key: 'account' },
    { title: 'Ordered by', key: 'ordered_by' },
    { title: 'Status', key: 'status' },
    { title: 'Total (with tax)', key: 'total_cost_tax', align: 'end' as const },
    { title: 'Actions', key: 'actions', sortable: false, align: 'end' as const, width: 180 },
]

async function load() {
    loading.value = true
    error.value = ''
    expanded.value = []
    lines.value = {}
    try {
        orders.value = await fetchManagedOrders(selectedStatuses.value)
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not load orders'
    } finally {
        loading.value = false
    }
}
onMounted(load)
watch(selectedStatuses, load)

async function loadLines(id: number) {
    try {
        lines.value[id] = await fetchManagedOrderLines(id)
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not load the order lines'
    }
}
watch(expanded, (ids) => {
    for (const raw of ids) {
        const id = Number(raw)
        if (!lines.value[id]) loadLines(id)
    }
})

// after an action: put the updated order in the table and refresh its lines
function applyUpdate(updated: ManagedOrder) {
    const i = orders.value.findIndex((o) => o.id === updated.id)
    if (i >= 0) orders.value[i] = updated
    delete lines.value[updated.id]
    if (expanded.value.map(Number).includes(updated.id)) loadLines(updated.id)
}

async function run(order: ManagedOrder, action: (id: number) => Promise<ManagedOrder>, message: string) {
    busy.value.add(order.id)
    try {
        applyUpdate(await action(order.id))
        notify(message)
    } catch (err) {
        notify((err as { message?: string }).message ?? 'The action failed', 'error')
    } finally {
        busy.value.delete(order.id)
    }
}

const approve = (o: ManagedOrder) => run(o, approveOrder, `Order #${o.id} approved`)

// reject / close ask for confirmation first
const confirmOpen = ref(false)
const confirmKind = ref<'reject' | 'close'>('reject')
const confirmOrder = ref<ManagedOrder | null>(null)

function ask(kind: 'reject' | 'close', o: ManagedOrder) {
    confirmKind.value = kind
    confirmOrder.value = o
    confirmOpen.value = true
}
async function doConfirm() {
    const o = confirmOrder.value
    if (!o) return
    confirmOpen.value = false
    if (confirmKind.value === 'reject') await run(o, rejectOrder, `Order #${o.id} rejected`)
    else await run(o, closeOrder, `Order #${o.id} closed`)
}

const deliverOpen = ref(false)
const deliverFor = ref<ManagedOrder | null>(null)
function openDeliver(o: ManagedOrder) {
    deliverFor.value = o
    deliverOpen.value = true
}
function onDelivered(updated: ManagedOrder) {
    applyUpdate(updated)
    notify(`Delivery registered for order #${updated.id}`)
}

// ---- manager edit of an order line (reduce the quantity, with a reason)
const editLineOpen = ref(false)
const editLine = ref<{ orderId: number; lineId: number; name: string; quantity: number; delivered: number } | null>(null)

// only approved / partially delivered orders, and only lines that still have units to deliver
const canEditLine = (o: ManagedOrder, l: OrderLine) =>
    (o.status_id === S.APPROVED || o.status_id === S.PARTIAL) && l.quantity > (l.delivered_quantity ?? 0)

function openEditLine(o: ManagedOrder, l: OrderLine) {
    editLine.value = {
        orderId: o.id,
        lineId: l.id,
        name: l.name,
        quantity: l.quantity,
        delivered: l.delivered_quantity ?? 0,
    }
    editLineOpen.value = true
}

// the order's total or status may have changed (even to finished): refetch the list, keep the rest expanded
async function onLineSaved(orderId: number) {
    try {
        orders.value = await fetchManagedOrders(selectedStatuses.value)
        delete lines.value[orderId]
        if (expanded.value.map(Number).includes(orderId) && orders.value.some((o) => o.id === orderId)) {
            loadLines(orderId)
        }
        notify(`Order #${orderId} updated`)
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not reload the orders'
    }
}
</script>