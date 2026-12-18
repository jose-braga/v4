<template>
    <v-dialog v-model="open" max-width="480" :persistent="saving">
        <v-card v-if="item">
            <v-card-title>{{ item.name_en }}</v-card-title>
            <v-card-text>
                <div class="text-body-2 text-medium-emphasis mb-4">
                    In stock: <strong>{{ item.quantity_in_stock }}</strong> ·
                    reserved by orders: <strong>{{ item.quantity_in_requests }}</strong> ·
                    free: <strong>{{ item.free }}</strong>
                </div>

                <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ error }}</v-alert>

                <v-btn-toggle v-model="mode" mandatory density="comfortable" color="primary" variant="outlined"
                              class="mb-4">
                    <v-btn value="add">Add</v-btn>
                    <v-btn value="remove">Remove</v-btn>
                    <v-btn value="set">Set to</v-btn>
                </v-btn-toggle>

                <v-text-field v-model="quantity" type="number" min="0" step="1" label="Quantity"
                              :suffix="item.quantity_type ?? ''" :error-messages="qtyValid ? [] : ['Enter a whole number']" />

                <v-select v-model="status" :items="statuses" item-title="name" item-value="id" label="Status" />

                <div v-if="qty != null && qtyValid" class="text-body-2" :class="{ 'text-error': belowReserved }">
                    New stock: <strong>{{ newStock }}</strong>
                    <span v-if="belowReserved"> — below the {{ item.quantity_in_requests }} reserved by pending orders</span>
                </div>
            </v-card-text>
            <v-card-actions>
                <v-spacer />
                <v-btn variant="text" :disabled="saving" @click="open = false">Cancel</v-btn>
                <v-btn color="primary" variant="flat" :loading="saving" :disabled="!canSave" @click="save">Save</v-btn>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { adjustStock, type StockItem } from '@/api/warehouse'
import { useLookup } from '@/composables/useLookup'

const props = defineProps<{ item: StockItem | null }>()
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ saved: [item: StockItem] }>()

const { items: statuses } = useLookup('stock-item-statuses')

const mode = ref<'add' | 'remove' | 'set'>('add')
const quantity = ref<number | string>('')
const status = ref<number | null>(null)
const saving = ref(false)
const error = ref('')

watch(open, (o) => {
    if (!o || !props.item) return
    mode.value = 'add'
    quantity.value = ''
    status.value = props.item.status_id
    error.value = ''
})

const qty = computed(() => (quantity.value === '' ? null : Number(quantity.value)))
const qtyValid = computed(() => qty.value == null || (Number.isInteger(qty.value) && qty.value >= 0))

const newStock = computed(() => {
    if (!props.item) return null
    const cur = props.item.quantity_in_stock
    if (qty.value == null || !qtyValid.value) return cur
    return mode.value === 'add' ? cur + qty.value : mode.value === 'remove' ? cur - qty.value : qty.value
})
const belowReserved = computed(() => !!props.item && newStock.value! < props.item.quantity_in_requests)
const statusChanged = computed(() => status.value !== props.item?.status_id)
const canSave = computed(() => qtyValid.value && !belowReserved.value && (qty.value != null || statusChanged.value))

async function save() {
    if (!props.item || !canSave.value) return
    saving.value = true
    error.value = ''
    try {
        const row = await adjustStock(props.item.item_id, {
            ...(qty.value != null ? { mode: mode.value, quantity: qty.value } : {}),
            ...(statusChanged.value && status.value != null ? { status_id: status.value } : {}),
        })
        emit('saved', row)
        open.value = false
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not update the stock'
    } finally {
        saving.value = false
    }
}
</script>

