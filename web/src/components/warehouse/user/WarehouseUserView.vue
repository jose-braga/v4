<template>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ error }}</v-alert>
    <v-alert v-if="loaded && !accounts.length" type="info" variant="tonal">
        You are not a member of any account, so you cannot place orders. Ask your account responsible to add you.
    </v-alert>
    <template v-else-if="account">
        <v-card>
            <v-container fluid>
                <v-row class="align-center">
                    <v-col cols="12" md="4">
                        <v-select v-model="accountId" :items="accounts" item-title="name" item-value="id"
                                label="Account" hide-details>
                            <template #item="{ props: itemProps, item }">
                                <v-list-item v-bind="itemProps" :subtitle="item.role" />
                            </template>
                        </v-select>
                    </v-col>
                    <v-col cols="12" md="8">
                        <AccountBalance :account="account" />
                    </v-col>
                </v-row>
            </v-container>
        </v-card>
        <v-row class="mt-4">
            <v-col cols="12" lg="8">
                <InventoryList v-model:quantities="quantities" :items="inventory" :loading="loading" />
            </v-col>
            <v-col cols="12" lg="4">
                <CartSummary class="sticky-cart"
                    :account-id="account.id" :available="account.available_amount"
                    :items="inventory" :quantities="quantities"
                    @remove="removeFromCart" @clear="quantities = {}"
                    @placed="onPlaced" />
            </v-col>
        </v-row>

        <OrdersHistory :key="ordersKey" :account-id="account.id" class="mt-2" />
    </template>

    <v-progress-linear v-else-if="loading" indeterminate />
    <v-snackbar v-model="snack.show" color="success" timeout="3500">{{ snack.text }}</v-snackbar>

</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
    fetchInventory,
    fetchMyAccounts,
    type InventoryItem,
    type WarehouseAccount,
} from '@/api/warehouse'
import AccountBalance from './AccountBalance.vue'
import InventoryList from './InventoryList.vue'
import CartSummary from './CartSummary.vue'
import OrdersHistory from './OrdersHistory.vue'

const accounts = ref<WarehouseAccount[]>([])
const inventory = ref<InventoryItem[]>([])
const accountId = ref<number | null>(null)
const quantities = ref<Record<number, number>>({}) // the cart: item id -> quantity

const loading = ref(true)
const loaded = ref(false)
const error = ref('')

const account = computed(() => accounts.value.find((a) => a.id === accountId.value) ?? null)

async function load() {
    loading.value = true
    error.value = ''
    try {
        const [a, i] = await Promise.all([fetchMyAccounts(), fetchInventory()])
        accounts.value = a
        inventory.value = i
        if (accountId.value == null || !a.some((x) => x.id === accountId.value)) {
            accountId.value = a[0]?.id ?? null
        }
        loaded.value = true
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not load the warehouse'
    } finally {
        loading.value = false
    }
}

onMounted(load)

function removeFromCart(id: number) {
    const next = { ...quantities.value }
    delete next[id]
    quantities.value = next
}

const ordersKey = ref(0) // changing it remounts OrdersHistory, which reloads the orders
const snack = ref({ show: false, text: '' })

async function onPlaced(orderId: number) {
    quantities.value = {}
    snack.value = { show: true, text: `Order #${orderId} placed` }
    ordersKey.value++
    await load() // refreshes balances and stock
}
</script>

<style scoped>
.sticky-cart {
    position: sticky;
    /* Automatically clears a Vuetify <v-app-bar> if present, plus 16px breathing room */
    top: calc(var(--v-layout-top, 0px) + 16px);
}

</style>
