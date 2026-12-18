<template>
    <v-container fluid>
        <v-card>
            <v-card-title class="d-flex align-center">
                Stock
            </v-card-title>

            <v-card-text class="pb-0">
                <v-row dense class="align-center">
                    <v-col cols="12" md="3">
                        <v-text-field v-model="search" label="Search" density="compact" variant="outlined"
                                      prepend-inner-icon="mdi-magnify" clearable hide-details />
                    </v-col>
                    <v-col cols="12" sm="5" md="2">
                        <v-select v-model="category" :items="categories" item-title="name" item-value="id"
                                  label="Category" density="compact" variant="outlined" clearable hide-details />
                    </v-col>
                    <v-col cols="12" sm="5" md="2">
                        <v-select v-model="status" :items="statuses" item-title="name" item-value="id"
                                  label="Status" density="compact" variant="outlined" clearable hide-details />
                    </v-col>
                    <v-col cols="12" md="2">
                        <v-switch v-model="showRemoved" label="Show removed" color="primary" density="compact"
                                  hide-details />
                    </v-col>
                    <v-col cols="12" md="2">
                        <v-btn color="primary" variant="tonal" 
                            prepend-icon="mdi-plus" 
                            @click="openNew"
                        >
                            New item
                        </v-btn>
                    </v-col>
                </v-row>
            </v-card-text>

            <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mx-4 mt-3">{{ error }}</v-alert>

            <v-data-table :headers="headers" :items="visibleItems" :search="search" :loading="loading"
                          item-value="item_id" :items-per-page="25" density="comfortable" class="mt-2">
                <template #item.name_en="{ item }">
                    <span :class="{ 'text-medium-emphasis text-decoration-line-through': item.deleted }">{{ item.name_en }}</span>
                    <div v-if="item.brand" class="text-caption text-medium-emphasis">{{ item.brand }}</div>
                </template>
                <template #item.free="{ item }">
                    <span :class="{ 'text-error': item.free <= 0 }">{{ item.free }}</span>
                </template>
                <template #item.current_unit_price="{ item }">{{ money(item.current_unit_price) }}</template>
                <template #item.tax="{ item }">{{ item.tax != null ? `${item.tax} %` : '–' }}</template>
                <template #item.status="{ item }">
                    <v-chip v-if="item.deleted" size="small" variant="tonal">Removed</v-chip>
                    <v-chip v-else size="small" variant="tonal" :color="statusColor(item.status_id)">
                        {{ item.status ?? '–' }}
                    </v-chip>
                </template>
                <template #item.actions="{ item }">
                    <div class="d-flex flex-nowrap justify-end">
                        <v-btn icon="mdi-pencil-outline" size="small" variant="text" title="Edit details" @click="openEdit(item)" />
                        <template v-if="!item.deleted">
                            <v-btn icon="mdi-package-variant" size="small" variant="text" title="Adjust stock" @click="openAdjust(item)" />
                            <v-btn icon="mdi-delete-outline" size="small" variant="text" color="error"
                                :disabled="item.quantity_in_requests > 0"
                                :title="item.quantity_in_requests > 0 ? 'In pending orders: it cannot be removed' : 'Remove'"
                                @click="askRemove(item)" />
                        </template>
                        <v-btn v-else icon="mdi-restore" size="small" variant="text" title="Restore" @click="restore(item)" />
                    </div>
                </template>
                <template #no-data>No items found.</template>
            </v-data-table>
        </v-card>
        <StockItemDialog v-model="dialogOpen" :item="editing" @saved="onSaved" />
        <StockAdjustDialog v-model="adjustOpen" :item="adjusting" @saved="onAdjusted" />
        <v-dialog v-model="confirmOpen" max-width="460" :persistent="removing">
            <v-card>
                <v-card-title>Remove this item?</v-card-title>
                <v-card-text>
                    <v-alert v-if="removeError" type="error" variant="tonal" density="compact" class="mb-3">{{ removeError }}</v-alert>
                    <strong>{{ toRemove?.name_en }}</strong> will be hidden from the inventory. Its orders and history are kept,
                    and you can restore it later.
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn variant="text" :disabled="removing" @click="confirmOpen = false">Cancel</v-btn>
                    <v-btn color="error" variant="flat" :loading="removing" @click="doRemove">Remove</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
        <v-snackbar v-model="snack.show" 
            :color="snack.color" 
            timeout="3000"
        >{{ snack.text }}</v-snackbar>
    </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { fetchManagedStock, removeStockItem, restoreStockItem, type StockItem } from '@/api/warehouse'
import { useLookup } from '@/composables/useLookup'
import { money } from '@/utils/money'
import StockItemDialog from './StockItemDialog.vue'
import StockAdjustDialog from './StockAdjustDialog.vue'

const items = ref<StockItem[]>([])
const loading = ref(false)
const error = ref('')

const search = ref('')
const category = ref<number | null>(null)
const status = ref<number | null>(null)
const showRemoved = ref(false)

const { items: categories } = useLookup('list-categories')
const { items: statuses } = useLookup('stock-item-statuses')

const visibleItems = computed(() =>
    items.value.filter(
        (i) =>
            (showRemoved.value || !i.deleted) &&
            (category.value == null || i.category_id === category.value) &&
            (status.value == null || i.status_id === status.value)
    )
)

const headers = [
    { title: 'Item', key: 'name_en' },
    { title: 'Reference', key: 'reference' },
    { title: 'Category', key: 'category' },
    { title: 'In stock', key: 'quantity_in_stock', align: 'end' as const },
    { title: 'Reserved', key: 'quantity_in_requests', align: 'end' as const },
    { title: 'Free', key: 'free', align: 'end' as const },
    { title: 'Price', key: 'current_unit_price', align: 'end' as const },
    { title: 'Tax', key: 'tax', align: 'end' as const },
    { title: 'Status', key: 'status' },
    { title: 'Actions', key: 'actions', sortable: false, align: 'end' as const, width: 150, minWidth: 150 },
]

const statusColor = (id: number | null) => (id === 1 ? 'success' : id === 2 ? 'warning' : id === 3 ? 'error' : undefined)

const dialogOpen = ref(false)
const editing = ref<StockItem | null>(null)
const snack = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => (snack.value = { show: true, text, color })

function replaceRow(row: StockItem) {
    const k = items.value.findIndex((i) => i.item_id === row.item_id)
    if (k >= 0) items.value[k] = row
}

function openEdit(i: StockItem) {
    editing.value = i
    dialogOpen.value = true
}
function openNew() {
    editing.value = null
    dialogOpen.value = true
}
function onSaved(row: StockItem) { 
    const k = items.value.findIndex((i) => i.item_id === row.item_id)
    if (k >= 0) items.value[k] = row
    else items.value.unshift(row)
    notify(k >= 0 ? 'Item updated' : 'Item created')
}   // replaces the earlier onSaved
function onAdjusted(row: StockItem) { replaceRow(row); notify('Stock updated') }

const adjustOpen = ref(false)
const adjusting = ref<StockItem | null>(null)
function openAdjust(i: StockItem) { adjusting.value = i; adjustOpen.value = true }

// ---- remove (soft delete) / restore
const confirmOpen = ref(false)
const toRemove = ref<StockItem | null>(null)
const removing = ref(false)
const removeError = ref('')

function askRemove(i: StockItem) { toRemove.value = i; removeError.value = ''; confirmOpen.value = true }
async function doRemove() {
    if (!toRemove.value) return
    removing.value = true
    removeError.value = ''
    try {
        replaceRow(await removeStockItem(toRemove.value.item_id))
        confirmOpen.value = false
        notify('Item removed')
    } catch (err) {
        removeError.value = (err as { message?: string }).message ?? 'Could not remove the item'
    } finally {
        removing.value = false
    }
}
async function restore(i: StockItem) {
    try {
        replaceRow(await restoreStockItem(i.item_id))
        notify('Item restored')
    } catch (err) {
        notify((err as { message?: string }).message ?? 'Could not restore the item', 'error')
    }
}

async function load() {
    loading.value = true
    error.value = ''
    try {
        items.value = await fetchManagedStock()
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not load the stock'
    } finally {
        loading.value = false
    }
}
onMounted(load)
</script>
