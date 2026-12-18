
<template>
    <v-dialog v-model="open" max-width="900" :height="account ? '85vh' : undefined">
        <v-card class="d-flex flex-column" :class="{ 'h-100': account }">
            <div class="flex-shrink-0">
                <v-toolbar density="compact">
                    <v-toolbar-title>{{ account ? account.name_en : 'New account' }}</v-toolbar-title>
                    <v-btn icon="mdi-close" @click="open = false" />
                </v-toolbar>
                <template v-if="account">
                    <v-tabs v-model="tab" color="primary" class="px-3">
                        <v-tab value="details">Details</v-tab>
                        <v-tab value="people">People</v-tab>
                        <v-tab value="budget">Budget</v-tab>
                    </v-tabs>
                    <v-divider />
                </template>
            </div>

            <v-card-text class="flex-grow-1 overflow-y-auto pa-4" style="min-height: 0">
                <AccountDetailsForm v-if="!account" mode="create" :error="createError" :saving="creating"
                                    @submit="onCreate" />

                <template v-else>
                    <!-- keyed by account so switching accounts never shows stale data -->
                    <AccountDetailsSection v-if="tab === 'details'" :key="`d${account.id}`" :account="account"
                                           @saved="emit('saved', $event)" />
                    <AccountPeopleSection v-else-if="tab === 'people'" :key="`p${account.id}`"
                                          :account-id="account.id" @changed="emit('changed')" />
                    <AccountBudgetPanel v-else :key="`b${account.id}`" :account-id="account.id"
                                        @changed="emit('changed')" />
                </template>
            </v-card-text>
        </v-card>
    </v-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { createAccount, type ManagedAccount } from '@/api/warehouse'
import type { AccountPayload } from './AccountDetailsForm.vue'
import AccountDetailsForm from './AccountDetailsForm.vue'
import AccountDetailsSection from './AccountDetailsSection.vue'
import AccountPeopleSection from './AccountPeopleSection.vue'
import AccountBudgetPanel from './AccountBudgetPanel.vue'
import { reloadLookup } from '@/composables/useLookup'

const props = defineProps<{ account: ManagedAccount | null }>() // null = create a new account
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ saved: [a: ManagedAccount]; created: [a: ManagedAccount]; changed: [] }>()

const tab = ref('details')
const creating = ref(false)
const createError = ref('')

watch(open, (isOpen) => {
    if (!isOpen) return
    tab.value = 'details'
    createError.value = ''
})

async function onCreate(payload: AccountPayload) {
    creating.value = true
    createError.value = ''
    try {
        const row = await createAccount(payload)
        if (payload.new_cost_center) reloadLookup('cost-centers-orders')
        emit('created', row)
        open.value = false
    } catch (err) {
        createError.value = (err as { message?: string }).message ?? 'Could not create the account'
    } finally {
        creating.value = false
    }
}
</script>
