<template>
    <div>
        <div class="d-flex align-center mb-3">
            <div class="text-body-2 text-medium-emphasis">Budget per year, including previous years.</div>
            <v-spacer />
            <v-btn color="primary" variant="tonal" size="small" prepend-icon="mdi-plus" @click="openDialog()">
                Set budget for a year
            </v-btn>
        </div>

        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ error }}</v-alert>
        <v-progress-linear v-if="loading" indeterminate />

        <v-table v-else density="comfortable">
            <thead>
                <tr>
                    <th>Year</th>
                    <th class="text-end">Allocated</th>
                    <th class="text-end">Spent (with tax)</th>
                    <th class="text-end">Pending (with tax)</th>
                    <th class="text-end">Available</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="r in rows" :key="r.year">
                    <td>{{ r.year }}</td>
                    <td class="text-end">{{ money(r.initial_amount) }}</td>
                    <td class="text-end">{{ money(r.spent_tax) }}</td>
                    <td class="text-end">{{ money(r.amount_requests_tax) }}</td>
                    <td class="text-end" :class="{ 'text-error': (r.available_amount ?? 0) < 0 }">
                        {{ money(r.available_amount) }}
                    </td>
                    <td class="text-end">
                        <v-btn icon="mdi-pencil-outline" size="small" variant="text" title="Change the budget"
                               @click="openDialog(r)" />
                    </td>
                </tr>
                <tr v-if="!rows.length">
                    <td colspan="6" class="text-medium-emphasis">No budget has been set yet.</td>
                </tr>
            </tbody>
        </v-table>

        <v-dialog v-model="dialog" max-width="440" :persistent="saving">
            <v-card>
                <v-card-title>{{ existing ? 'Change the budget' : 'Set the budget' }}</v-card-title>
                <v-card-text>
                    <v-alert v-if="saveError" type="error" variant="tonal" density="compact" class="mb-3">
                        {{ saveError }}
                    </v-alert>
                    <v-text-field v-model="year" type="number" label="Year" :disabled="existing" />
                    <v-text-field v-model="amount" type="number" label="Allocated amount" suffix="€" />
                    <div v-if="existing" class="text-caption text-medium-emphasis">
                        The available amount changes by the same difference. What was already spent or is
                        pending is kept.
                    </div>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn variant="text" :disabled="saving" @click="dialog = false">Cancel</v-btn>
                    <v-btn color="primary" variant="flat" :loading="saving"
                           :disabled="year == null || amount === ''" @click="save">Save</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { fetchAccountBudgets, setAccountBudget, type AccountBudget } from '@/api/warehouse'
import { money } from '@/utils/money'

const props = defineProps<{ accountId: number }>()
const emit = defineEmits<{ changed: [] }>()

const rows = ref<AccountBudget[]>([])
const loading = ref(true)
const error = ref('')

onMounted(async () => {
    try {
        rows.value = await fetchAccountBudgets(props.accountId)
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not load the budgets'
    } finally {
        loading.value = false
    }
})

// ---- set / change the budget of a year
const dialog = ref(false)
const year = ref<number | null>(null)
const amount = ref<number | string>('')
const existing = ref(false)
const saving = ref(false)
const saveError = ref('')

function openDialog(row?: AccountBudget) {
    existing.value = !!row
    year.value = row?.year ?? new Date().getFullYear()
    amount.value = row?.initial_amount ?? ''
    saveError.value = ''
    dialog.value = true
}

async function save() {
    if (year.value == null || amount.value === '') return
    saving.value = true
    saveError.value = ''
    try {
        rows.value = await setAccountBudget(props.accountId, Number(year.value), Number(amount.value))
        dialog.value = false
        emit('changed')
    } catch (err) {
        saveError.value = (err as { message?: string }).message ?? 'Could not save the budget'
    } finally {
        saving.value = false
    }
}
</script>