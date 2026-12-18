<template>
    <v-container fluid>
        <v-row>
            <v-col>
                <v-card class="">
                    <v-card-title>Credentials</v-card-title>
                    <v-card-text>
                        <div v-if="loading" class="d-flex justify-center pa-6"><v-progress-circular indeterminate /></div>
                        <v-alert v-else-if="error && !data" type="error"
                            variant="tonal"
                            density="compact"
                        >
                            {{ error }}
                        </v-alert>
                        <PersonUserForm v-else
                            :initial-values="data ?? undefined"
                            :error="error"
                            :success="success"
                            @submit="submit"
                        />
                    </v-card-text>

                </v-card>
            </v-col>
        </v-row>

    </v-container>

</template>

<script lang="ts" setup>
import PersonUserForm from './PersonUserForm.vue'
import { fetchPersonUser, updatePersonUser, type UserPayload } from '@/api/manager'
import { useEditableSection } from '@/composables/useEditableSection'
import { useTargetPersonId } from '@/composables/useTargetPersonId'

const personId = useTargetPersonId()

    const { data, loading, error, success, submit } = useEditableSection<UserPayload>(
    () => fetchPersonUser(personId.value),
    (payload) => updatePersonUser(personId.value, payload)
)
</script>