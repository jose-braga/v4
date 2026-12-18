<template>
    <div>
        <v-tabs v-if="tabs.length > 1" v-model="sub" color="primary" density="compact" class="px-3">
            <v-tab v-for="t in tabs" :key="t.key" :value="t.key">{{ t.label }}</v-tab>
        </v-tabs>

        <WarehouseUserView v-if="sub === 'order'" />
        <ManageOrders v-else-if="sub === 'orders-admin'" />
        <AccountsManagement v-else-if="sub === 'accounts-admin'" />
        <StockManagement v-else-if="sub === 'stock'" title="Manage stock" />
    </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import WarehouseUserView from '@/components/warehouse/user/WarehouseUserView.vue'
import ManageOrders from '@/components/warehouse/manager/ManageOrders.vue'
import AccountsManagement from '@/components/warehouse/manager/AccountsManagement.vue'
import StockManagement from '@/components/warehouse/manager/StockManagement.vue'
//import UnderConstruction from '@/components/common/UnderConstruction.vue'

const authStore = useAuthStore()
const has = (f: string) => authStore.user?.features?.includes(f)

const tabs = computed(() => [
    { key: 'order', label: 'Order items' },
    ...(has('warehouse-accounts-manager')
        ? [
              { key: 'orders-admin', label: 'Manage orders' },
              { key: 'accounts-admin', label: 'Manage accounts' },
          ]
        : []),
    ...(has('warehouse-stock-manager') ? [{ key: 'stock', label: 'Manage stock' }] : []),
])

const sub = ref('order')
</script>