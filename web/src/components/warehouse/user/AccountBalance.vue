<template>
    <v-alert v-if="!hasBudget" type="warning" variant="tonal" density="compact">
        No budget has been allocated to this account for the current year.
    </v-alert>

    <v-row v-else dense>
        <v-col v-for="t in tiles" :key="t.label" cols="12" sm="4">
            <v-card variant="tonal" :color="t.strong ? ((t.value ?? 0) < 0 ? 'error' : 'primary') : undefined">
                <v-card-text class="d-flex align-center ga-3">
                    <v-icon :icon="t.icon" size="28" />
                    <div>
                        <div class="text-caption">{{ t.label }}</div>
                        <div class="text-h6">{{ money(t.value) }}</div>
                    </div>
                </v-card-text>
            </v-card>
        </v-col>
    </v-row>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { WarehouseAccount } from '@/api/warehouse'
import { money } from '@/utils/money'

const props = defineProps<{ account: WarehouseAccount }>()

const hasBudget = computed(() => props.account.year != null)

const tiles = computed(() => [
    { label: `Allocated in ${props.account.year}`, value: props.account.initial_amount, icon: 'mdi-bank-outline' },
    { label: 'In pending requests (with tax)', value: props.account.amount_requests_tax, icon: 'mdi-clock-outline' },
    { label: 'Available (with tax)', value: props.account.available_amount, icon: 'mdi-wallet-outline', strong: true },
])
</script>

