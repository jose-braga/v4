
<template>
    <v-card>
        <v-card-title>Inventory</v-card-title>

        <v-card-text class="pb-0">
            <v-row dense>
                <v-col cols="12" sm="5">
                    <v-text-field v-model="search" label="Search name, brand or reference" density="compact"
                                  variant="outlined" prepend-inner-icon="mdi-magnify" clearable hide-details />
                </v-col>
                <v-col cols="12" sm="4">
                    <v-select v-model="category" :items="categories" item-title="name" item-value="id"
                              label="Category" density="compact" variant="outlined" clearable hide-details />
                </v-col>
                <v-col cols="12" sm="3" class="d-flex align-center" >
                    <v-switch class="ml-2" v-model="onlyAvailable" label="In stock only" color="primary" density="compact"
                              hide-details />
                </v-col>
            </v-row>
        </v-card-text>

        <v-data-table :headers="headers" :items="filtered" :loading="loading" item-value="id"
                      :items-per-page="25" density="comfortable" class="mt-2">
            <template #item.name="{ item }">
                <div class="py-2">
                    <div class="font-weight-medium">{{ item.name }}</div>
                    <div v-if="item.brand || item.reference" class="text-caption text-medium-emphasis">
                        {{ [item.brand, item.reference].filter(Boolean).join(' · ') }}
                    </div>
                    <div v-if="item.description" class="text-caption text-medium-emphasis">{{ item.description }}</div>
                </div>
            </template>

            <template #item.available="{ item }">
                <div v-if="item.available > 0">{{ item.available }} {{ unitLabel(item, item.available) }}</div>
                <div v-else>
                    <v-chip size="x-small" color="error" variant="tonal">Out of stock</v-chip>
                    <div v-if="item.incoming > 0" class="text-caption text-medium-emphasis mt-1">
                        {{ item.incoming }} expected
                    </div>
                </div>
            </template>

            <template #item.unit_price="{ item }">{{ money(item.unit_price) }}</template>

            <template #item.quantity="{ item }">
                <v-text-field :model-value="quantities[item.id] ?? ''" type="number" min="0" :max="item.available"
                              density="compact" variant="outlined" hide-details single-line
                              :disabled="item.available <= 0" style="width: 100px"
                              @update:model-value="setQty(item, $event)" />
            </template>

            <template #no-data>No items match your search.</template>
        </v-data-table>
    </v-card>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InventoryItem } from '@/api/warehouse'
import { useLookup } from '@/composables/useLookup'
import { money } from '@/utils/money'

const props = defineProps<{ items: InventoryItem[]; loading: boolean }>()
const quantities = defineModel<Record<number, number>>('quantities', { required: true })

const { items: categories } = useLookup('list-categories')

const search = ref('')
const category = ref<number | null>(null)
const onlyAvailable = ref(false)

const headers = [
    { title: 'Item', key: 'name' },
    { title: 'In stock', key: 'available', align: 'end' as const, width: 170 },
    { title: 'Unit price', key: 'unit_price', align: 'end' as const, width: 120 },
    { title: 'Quantity', key: 'quantity', sortable: false, width: 130 },
]

const filtered = computed(() => {
    const q = search.value.trim().toLowerCase()
    return props.items.filter(
        (i) =>
            (!q || [i.name, i.brand, i.reference].some((x) => x?.toLowerCase().includes(q))) &&
            (category.value == null || i.category_ids.includes(category.value)) &&
            (!onlyAvailable.value || i.available > 0)
    )
})

// quantities are whole numbers between 0 and what is free in stock
function setQty(item: InventoryItem, raw: unknown) {
    const n = Math.max(0, Math.min(Math.floor(Number(raw) || 0), item.available))
    const next = { ...quantities.value }
    if (n > 0) next[item.id] = n
    else delete next[item.id]
    quantities.value = next
}

const unitLabel = (i: InventoryItem, n: number) => (n === 1 ? i.unit_singular : i.unit_plural) ?? ''
</script>
