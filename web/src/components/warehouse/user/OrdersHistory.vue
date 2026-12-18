
<template>
    <v-card>
        <v-card-title>Previous orders</v-card-title>

        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mx-4 mb-2">{{ error }}</v-alert>

        <v-data-table v-model:expanded="expanded" :headers="headers" :items="orders" :loading="loading"
                      item-value="id" show-expand :items-per-page="10" density="comfortable"
                      :sort-by="[{ key: 'datetime', order: 'desc' }]">
            <template #item.ordered_by="{ item }">
                {{ item.is_mine ? 'You' : item.ordered_by }}
            </template>
            <template #item.status="{ item }">
                <v-chip v-if="item.status" size="small" variant="tonal" :color="statusColor[item.status_id ?? 0]">
                    {{ item.status }}
                </v-chip>
            </template>
            <template #item.total_cost="{ item }">{{ money(item.total_cost) }}</template>
            <template #item.total_cost_tax="{ item }">{{ money(item.total_cost_tax) }}</template>

            <template #expanded-row="{ columns, item }">
                <tr>
                    <td :colspan="columns.length" class="py-2">
                        <v-progress-linear v-if="!lines[item.id]" indeterminate />
                        <v-table v-else density="compact">
                            <thead>
                                <tr>
                                    <th>Item</th>
                                    <th class="text-end">Quantity</th>
                                    <th class="text-end">Cost</th>
                                    <th>Delivery</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="l in lines[item.id]" :key="l.id">
                                    <td>
                                        {{ l.name }}
                                        <v-chip v-if="l.changed_by_manager" size="x-small" color="warning"
                                                variant="tonal" class="ml-2" :title="l.change_reason ?? ''">
                                            Changed by manager
                                        </v-chip>
                                        <div v-if="l.changed_by_manager && l.change_reason"
                                             class="text-caption text-medium-emphasis">{{ l.change_reason }}</div>
                                    </td>
                                    <td class="text-end">{{ l.quantity }}</td>
                                    <td class="text-end">{{ money(l.cost) }}</td>
                                    <td>
                                        <v-icon :icon="l.delivered ? 'mdi-check-circle-outline' : 'mdi-clock-outline'"
                                                :color="l.delivered ? 'success' : undefined" size="small" />
                                        <span v-if="l.delivered_quantity != null" class="ml-1">
                                            {{ l.delivered_quantity }} delivered
                                        </span>
                                    </td>
                                </tr>
                            </tbody>
                        </v-table>
                    </td>
                </tr>
            </template>

            <template #no-data>No orders yet.</template>
        </v-data-table>
    </v-card>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { fetchAccountOrders, fetchOrderLines, type OrderLine, type OrderRow } from '@/api/warehouse'
import { money } from '@/utils/money'

const props = defineProps<{ accountId: number }>()

const orders = ref<OrderRow[]>([])
const loading = ref(false)
const error = ref('')
const expanded = ref<string[]>([])
const lines = ref<Record<number, OrderLine[]>>({})

const headers = [
    { title: 'Date', key: 'datetime' },
    { title: 'Ordered by', key: 'ordered_by' },
    { title: 'Status', key: 'status' },
    { title: 'Total', key: 'total_cost', align: 'end' as const },
    { title: 'Total incl. tax', key: 'total_cost_tax', align: 'end' as const },
]

const statusColor: Record<number, string> = {
    1: 'warning', // pending validation
    2: 'info', // approved
    3: 'success', // finished
    4: 'error', // not approved
    5: 'primary', // partially delivered
}

async function load() {
    loading.value = true
    error.value = ''
    expanded.value = []
    lines.value = {}
    try {
        orders.value = await fetchAccountOrders(props.accountId)
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not load orders'
    } finally {
        loading.value = false
    }
}

onMounted(load)
watch(() => props.accountId, load)

// order lines are fetched the first time a row is expanded
watch(expanded, async (ids) => {
    for (const raw of ids) {
        const id = Number(raw)
        if (lines.value[id]) continue
        try {
            lines.value[id] = await fetchOrderLines(id)
        } catch (err) {
            error.value = (err as { message?: string }).message ?? 'Could not load the order lines'
        }
    }
})
</script>
