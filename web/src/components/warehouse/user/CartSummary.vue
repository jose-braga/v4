<template>
    <v-card>
        <v-card-title class="d-flex align-center">
            Your order
            <v-spacer />
            <v-btn v-if="lines.length" size="small" variant="text" @click="emit('clear')">Clear</v-btn>
        </v-card-title>

        <v-card-text v-if="!lines.length" class="text-medium-emphasis">
            Choose quantities in the inventory to build your order.
        </v-card-text>

        <v-list v-else density="compact">
            <v-list-item v-for="l in lines" :key="l.item.id" :title="l.item.name"
                         :subtitle="`${l.quantity} × ${money(l.item.unit_price)}`">
                <template #append>
                    <span class="mr-2">{{ money(l.cost) }}</span>
                    <v-btn icon="mdi-close" size="x-small" variant="text" title="Remove"
                           @click="emit('remove', l.item.id)" />
                </template>
            </v-list-item>
        </v-list>

        <v-divider />
        <v-card-text>
            <div class="d-flex justify-space-between">
                <span>Subtotal (before tax)</span><span>{{ money(total) }}</span>
            </div>
            <div class="d-flex justify-space-between">
                <span>Tax</span><span>{{ money(taxAmount) }}</span>
            </div>
            <div class="d-flex justify-space-between text-subtitle-1 mt-1">
                <strong>Total</strong><strong>{{ money(totalTax) }}</strong>
            </div>
            <v-alert v-if="goesNegative" type="info" variant="tonal" density="compact" class="mt-3">
                This order is more than the available amount ({{ money(available) }}). The account balance will become negative.
            </v-alert>
        </v-card-text>

        <v-card-actions>
            <v-btn block color="primary" variant="flat" :disabled="!lines.length" @click="review">
                Place order
            </v-btn>
        </v-card-actions>

        <v-dialog v-model="confirmOpen" max-width="520" :persistent="placing">
            <v-card>
                <v-card-title>Confirm your order</v-card-title>
                <v-card-text>
                    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ error }}</v-alert>
                    <div v-for="l in lines" :key="l.item.id" class="d-flex justify-space-between">
                        <span>{{ l.quantity }} × {{ l.item.name }}</span>
                        <span>{{ money(l.costTax) }}</span>
                    </div>
                    <v-divider class="my-3" />
                    <div class="d-flex justify-space-between text-subtitle-1">
                        <strong>Total (with tax)</strong><strong>{{ money(totalTax) }}</strong>
                    </div>
                    <div class="text-caption text-medium-emphasis mt-2">
                        The amount is reserved in your account until the order is processed.
                    </div>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn variant="text" :disabled="placing" @click="confirmOpen = false">Cancel</v-btn>
                    <v-btn color="primary" variant="flat" :loading="placing" @click="confirm">Confirm</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </v-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { placeOrder, type InventoryItem } from '@/api/warehouse'
import { money } from '@/utils/money'

const props = defineProps<{
    accountId: number
    items: InventoryItem[]
    quantities: Record<number, number>
    available: number | null
}>()
const emit = defineEmits<{ remove: [id: number]; clear: []; placed: [orderId: number] }>()

const round2 = (x: number) => Math.round(x * 100) / 100

// same formula as the server: line cost rounded to cents, then the tax percentage added
const lines = computed(() =>
    props.items
        .filter((i) => (props.quantities[i.id] ?? 0) > 0)
        .map((i) => {
            const quantity = props.quantities[i.id]
            const cost = round2(quantity * i.unit_price)
            return { item: i, quantity, cost, costTax: round2(cost * (1 + (i.tax ?? 0) / 100)) }
        })
)
const total = computed(() => round2(lines.value.reduce((s, l) => s + l.cost, 0)))
const totalTax = computed(() => round2(lines.value.reduce((s, l) => s + l.costTax, 0)))
const taxAmount = computed(() => round2(totalTax.value - total.value))
const goesNegative = computed(() => props.available != null && totalTax.value > props.available)

const confirmOpen = ref(false)
const placing = ref(false)
const error = ref('')

function review() {
    error.value = ''
    confirmOpen.value = true
}

async function confirm() {
    placing.value = true
    error.value = ''
    try {
        const r = await placeOrder(
            props.accountId,
            lines.value.map((l) => ({ item_id: l.item.id, quantity: l.quantity }))
        )
        confirmOpen.value = false
        emit('placed', r.order_id)
    } catch (err) {
        // e.g. not enough stock or funds because something changed meanwhile
        error.value = (err as { message?: string }).message ?? 'Could not place the order'
    } finally {
        placing.value = false
    }
}
</script>