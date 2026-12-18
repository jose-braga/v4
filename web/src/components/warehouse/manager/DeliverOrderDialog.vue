<template>
    <v-dialog v-model="open" max-width="760" :persistent="saving">
        <v-card>
            <v-card-title>Register delivery{{ order ? ` · order #${order.id}` : '' }}</v-card-title>

            <v-card-text>
                <v-progress-linear v-if="loading" indeterminate />
                <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ error }}</v-alert>

                <v-table v-if="!loading && pending.length" density="compact">
                    <thead>
                        <tr>
                            <th>Item</th>
                            <th class="text-end">Ordered</th>
                            <th class="text-end">Delivered</th>
                            <th style="width: 130px">Deliver now</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="l in pending" :key="l.id">
                            <td>{{ l.name }}</td>
                            <td class="text-end">{{ l.quantity }}</td>
                            <td class="text-end">{{ l.delivered_quantity ?? 0 }}</td>
                            <td>
                                <v-text-field :model-value="qty[l.id] ?? ''" type="number" min="0" :max="remaining(l)"
                                              density="compact" variant="outlined" hide-details single-line
                                              @update:model-value="setQty(l, $event)" />
                            </td>
                        </tr>
                    </tbody>
                </v-table>
                <div v-else-if="!loading" class="text-medium-emphasis">Everything has been delivered.</div>
            </v-card-text>

            <v-card-actions>
                <v-btn variant="text" :disabled="saving || !pending.length" @click="deliverAll">Deliver all remaining</v-btn>
                <v-spacer />
                <v-btn variant="text" :disabled="saving" @click="open = false">Cancel</v-btn>
                <v-btn color="primary" variant="flat" :loading="saving" :disabled="total === 0" @click="submit">
                    Register delivery
                </v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { deliverOrder, fetchManagedOrderLines, type ManagedOrder, type OrderLine } from '@/api/warehouse'

const props = defineProps<{ order: ManagedOrder | null }>()
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ done: [order: ManagedOrder] }>()

const lines = ref<OrderLine[]>([])
const qty = ref<Record<number, number>>({})
const loading = ref(false)
const saving = ref(false)
const error = ref('')

const remaining = (l: OrderLine) => l.quantity - (l.delivered_quantity ?? 0)
const pending = computed(() => lines.value.filter((l) => remaining(l) > 0))
const total = computed(() => Object.values(qty.value).reduce((s, n) => s + n, 0))

watch(
    () => [open.value, props.order] as const,
    async ([isOpen, o]) => {
        if (!isOpen || !o) return
        loading.value = true
        error.value = ''
        try {
            lines.value = await fetchManagedOrderLines(o.id)
            qty.value = {}
        } catch (err) {
            error.value = (err as { message?: string }).message ?? 'Could not load the order'
        } finally {
            loading.value = false
        }
    },
    { immediate: true }
)

function setQty(l: OrderLine, raw: unknown) {
    const n = Math.max(0, Math.min(Math.floor(Number(raw) || 0), remaining(l)))
    qty.value = { ...qty.value, [l.id]: n }
}
function deliverAll() {
    qty.value = Object.fromEntries(pending.value.map((l) => [l.id, remaining(l)]))
}

async function submit() {
    if (!props.order) return
    saving.value = true
    error.value = ''
    try {
        const deliveries = Object.entries(qty.value)
            .filter(([, q]) => q > 0)
            .map(([id, q]) => ({ line_id: Number(id), quantity: q }))
        emit('done', await deliverOrder(props.order.id, deliveries))
        open.value = false
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not register the delivery'
    } finally {
        saving.value = false
    }
}
</script>