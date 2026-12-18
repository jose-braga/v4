<template>
    <AccountDetailsForm mode="edit" :initial-values="data ?? undefined" :error="error" :success="success"
                        @submit="submit" />
</template>

<script lang="ts" setup>
import AccountDetailsForm from './AccountDetailsForm.vue'
import type { AccountPayload } from './AccountDetailsForm.vue'
import { updateAccount, type ManagedAccount } from '@/api/warehouse'
import { useEditableSection } from '@/composables/useEditableSection'

const props = defineProps<{ account: ManagedAccount }>()
const emit = defineEmits<{ saved: [account: ManagedAccount] }>()

const toPayload = (a: ManagedAccount): AccountPayload => ({
    name_en: a.name_en,
    name_pt: a.name_pt,
    cost_center_id: a.cost_center_id,
    active: a.active,
})

const { data, error, success, submit } = useEditableSection<AccountPayload>(
    async () => toPayload(props.account),
    async (payload) => {
        const row = await updateAccount(props.account.id, payload)
        emit('saved', row)
        return toPayload(row)
    }
)
</script>