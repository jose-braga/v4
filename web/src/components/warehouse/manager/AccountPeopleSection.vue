<template>
    <div>
        <div v-if="loading" class="d-flex justify-center pa-6"><v-progress-circular indeterminate /></div>
        <v-alert v-else-if="error && !data" type="error" density="compact">{{ error }}</v-alert>
        <AccountPeopleForm v-else :initial-values="data ?? undefined" :error="error" :success="success"
                           @submit="submit" />
    </div>
</template>

<script lang="ts" setup>
import AccountPeopleForm from './AccountPeopleForm.vue'
import type { AccountPeoplePayload } from './AccountPeopleForm.vue'
import { fetchAccountPeople, updateAccountPeople } from '@/api/warehouse'
import { useEditableSection } from '@/composables/useEditableSection'

const props = defineProps<{ accountId: number }>()
const emit = defineEmits<{ changed: [] }>()

const { data, loading, error, success, submit } = useEditableSection<AccountPeoplePayload>(
    () => fetchAccountPeople(props.accountId),
    async (payload) => {
        const saved = await updateAccountPeople(props.accountId, payload)
        emit('changed')
        return saved
    }
)
</script>