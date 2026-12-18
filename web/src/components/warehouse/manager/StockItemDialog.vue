<template>
    <v-dialog v-model="open" max-width="800" :persistent="saving">
        <v-card>
            <v-toolbar density="compact">
                <v-toolbar-title>{{ item ? item.name_en : 'New item' }}</v-toolbar-title>
                <v-btn icon="mdi-close" :disabled="saving" @click="open = false" />
            </v-toolbar>
            <v-card-text>
                <StockItemForm v-if="open" :key="item?.item_id ?? 'new'" :mode="item ? 'edit' : 'create'"
                               :initial-values="initial" :error="error" :saving="saving" @submit="onSubmit" />
            </v-card-text>
        </v-card>
    </v-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { createStockItem, updateStockItem, type StockItem, type StockItemPayload } from '@/api/warehouse'
import StockItemForm from './StockItemForm.vue'

const props = defineProps<{ item: StockItem | null }>() // null = create a new item
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ saved: [item: StockItem] }>()

const saving = ref(false)
const error = ref('')
watch(open, (o) => { if (o) error.value = '' })

const initial = computed<StockItemPayload>(() =>
    props.item
        ? {
              name_en: props.item.name_en,
              name_pt: props.item.name_pt,
              brand: props.item.brand,
              reference: props.item.reference,
              description: props.item.description,
              quantity_type_id: props.item.quantity_type_id,
              category_id: props.item.category_id,
              current_unit_price: props.item.current_unit_price ?? 0,
              tax: props.item.tax ?? 0,
              visible: props.item.visible,
          }
        : ({
              name_en: '',
              name_pt: null,
              brand: null,
              reference: null,
              description: null,
              quantity_type_id: null,
              category_id: null,
              current_unit_price: '', // blank: the manager must enter them
              tax: '',
              visible: true,
              quantity_in_stock: 0,
              status_id: 1, // Available
          } as unknown as StockItemPayload)
)

async function onSubmit(payload: StockItemPayload) {
    saving.value = true
    error.value = ''
    try {
        const row = props.item
            ? await updateStockItem(props.item.item_id, payload)
            : await createStockItem(payload)
        emit('saved', row)
        open.value = false
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not save the item'
    } finally {
        saving.value = false
    }
}
</script>

