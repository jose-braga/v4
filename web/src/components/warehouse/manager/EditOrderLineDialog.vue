<template>
    <v-dialog v-model="open" max-width="480" :persistent="saving">
        <v-card>
            <v-card-title>Reduce the quantity</v-card-title>
            <v-card-text>
                <div class="text-body-2 mb-3">
                    <strong>{{ lineName }}</strong>: ordered {{ quantity }}, delivered {{ delivered }}.
                    The difference is released from the stock reservation and from the account's pending amount.
                </div>
                <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ error }}</v-alert>
                <v-text-field v-model="newQty" type="number" step="1" :min="delivered" :max="quantity - 1"
                              label="New quantity"
                              :error-messages="qtyOk || newQty === '' ? [] : [`Between ${delivered} and ${quantity - 1}`]" />
                <v-textarea v-model="reason" label="Reason (shown to the user)" rows="2" auto-grow counter="500"
                            maxlength="500" />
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
import { editOrderLine } from '@/api/warehouse'

const props = defineProps<{
    orderId: number | null
    lineId: number | null
    lineName: string
    quantity: number
    delivered: number
}>()
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ saved: [orderId: number] }>()

const newQty = ref<number | string>('')
const reason = ref('')
const saving = ref(false)
const error = ref('')

watch(open, (o) => {
    if (!o) return
    newQty.value = props.quantity - 1 >= props.delivered ? props.quantity - 1 : props.delivered
    reason.value = ''
    error.value = ''
})

const qty = computed(() => (newQty.value === '' ? null : Number(newQty.value)))
const qtyOk = computed(
    () => qty.value != null && Number.isInteger(qty.value) && qty.value >= props.delivered && qty.value < props.quantity
)
const canSave = computed(() => qtyOk.value && reason.value.trim().length > 0)

async function save() {
    if (!canSave.value || props.orderId == null || props.lineId == null) return
    saving.value = true
    error.value = ''
    try {
        await editOrderLine(props.orderId, props.lineId, { quantity: qty.value!, reason: reason.value.trim() })
        emit('saved', props.orderId)
        open.value = false
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not change the line'
    } finally {
        saving.value = false
    }
}
</script>

