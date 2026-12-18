
<template>
    <v-container fluid>
        <v-card>
            <v-card-title class="d-flex align-center">
                Accounts
            </v-card-title>

            <v-card-text class="mt-4">
                <v-row dense class="align-center">
                    <v-col cols="12" md="6">
                        <v-text-field v-model="search" label="Search" density="compact" variant="outlined"
                                      prepend-inner-icon="mdi-magnify" clearable hide-details />
                    </v-col>
                    <v-col cols="12" md="3">
                        <v-switch v-model="showInactive" label="Show inactive accounts" color="primary"
                                  density="compact" hide-details />
                    </v-col>
                    <v-col cols="12" md="3">
                        <v-btn color="primary" variant="tonal" prepend-icon="mdi-plus" @click="openNew">
                            New account
                        </v-btn>
                    </v-col>
                </v-row>
            </v-card-text>

            <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mx-4 mt-3">{{ error }}</v-alert>

            <v-data-table :headers="headers"
                v-model:sort-by="sortBy"
                :items="visible"
                :search="search" :loading="loading"
                item-value="id" :items-per-page="-1"
                density="comfortable"
                class="mt-4"
            >
                <template #item.initial_amount="{ item }">{{ money(item.initial_amount) }}</template>
                <template #item.available_amount="{ item }">
                    <span :class="{ 'text-error': (item.available_amount ?? 0) < 0 }">{{ money(item.available_amount) }}</span>
                </template>
                <template #item.active="{ item }">
                    <v-chip size="small" variant="tonal" :color="item.active ? 'success' : undefined">
                        {{ item.active ? 'Active' : 'Inactive' }}
                    </v-chip>
                </template>
                <template #item.actions="{ item }">
                    <v-btn icon="mdi-pencil-outline" size="small" variant="text" title="Edit" @click="openEdit(item)" />
                    <v-btn :icon="item.active ? 'mdi-pause-circle-outline' : 'mdi-play-circle-outline'" size="small"
                           variant="text" :title="item.active ? 'Deactivate' : 'Activate'" @click="toggleActive(item)" />
                    <v-btn icon="mdi-delete-outline" size="small" variant="text" color="error"
                           :disabled="item.has_orders"
                           :title="item.has_orders ? 'This account has orders: deactivate it instead' : 'Delete'"
                           @click="askDelete(item)" />
                </template>
                <template #no-data>No accounts found.</template>
            </v-data-table>
        </v-card>

        <AccountDialog v-model="dialogOpen" :account="editing" @saved="onSaved" @created="onCreated" @changed="load" />

        <v-dialog v-model="confirmOpen" max-width="460" :persistent="deleting">
            <v-card>
                <v-card-title>Delete this account?</v-card-title>
                <v-card-text>
                    <v-alert v-if="deleteError" type="error" variant="tonal" density="compact" class="mb-3">
                        {{ deleteError }}
                    </v-alert>
                    <strong>{{ toDelete?.name_en }}</strong> and its people and budgets will be removed.
                    This cannot be undone.
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn variant="text" :disabled="deleting" @click="confirmOpen = false">Cancel</v-btn>
                    <v-btn color="error" variant="flat" :loading="deleting" @click="doDelete">Delete</v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>

        <v-snackbar v-model="snack.show" :color="snack.color" timeout="3500">{{ snack.text }}</v-snackbar>
    </v-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { deleteAccount, fetchManagedAccounts, updateAccount, type ManagedAccount } from '@/api/warehouse'
import { money } from '@/utils/money'
import AccountDialog from './AccountDialog.vue'

const accounts = ref<ManagedAccount[]>([])
const loading = ref(false)
const error = ref('')
const search = ref('')
const showInactive = ref(false)
const snack = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => (snack.value = { show: true, text, color })

const year = computed(() => accounts.value[0]?.year ?? new Date().getFullYear())
const visible = computed(() => accounts.value.filter((a) => showInactive.value || a.active))

const headers = computed(() => [
    { title: 'Cost center', key: 'cost_center' },
    { title: 'Account', key: 'name_en' },
    { title: 'Responsible', key: 'responsible' },
    //{ title: 'Delegates', key: 'delegates', align: 'end' as const },
    { title: `Allocated ${year.value}`, key: 'initial_amount', align: 'end' as const },
    { title: 'Available', key: 'available_amount', align: 'end' as const },
    { title: 'Status', key: 'active' },
    { title: 'Actions', key: 'actions', sortable: false, align: 'end' as const,
        width: 160, minWidth: 160 },
])

const sortBy = ref<{ key: string; order: 'asc' | 'desc' }[]>([
    { key: 'cost_center', order: 'asc' },
])

async function load() {
    loading.value = true
    error.value = ''
    try {
        accounts.value = await fetchManagedAccounts()
    } catch (err) {
        error.value = (err as { message?: string }).message ?? 'Could not load the accounts'
    } finally {
        loading.value = false
    }
}
onMounted(load)

// ---- create / edit
const dialogOpen = ref(false)
const editing = ref<ManagedAccount | null>(null)

function openNew() {
    editing.value = null
    dialogOpen.value = true
}
function openEdit(a: ManagedAccount) {
    editing.value = a
    dialogOpen.value = true
}
function onSaved(row: ManagedAccount) {
    const i = accounts.value.findIndex((a) => a.id === row.id)
    if (i >= 0) accounts.value[i] = row
    editing.value = row
}
function onCreated() {
    notify('Account created')
    load()
}

// ---- activate / deactivate
async function toggleActive(a: ManagedAccount) {
    try {
        const row = await updateAccount(a.id, {
            name_en: a.name_en, /*name_pt: a.name_pt, */cost_center_id: a.cost_center_id, active: !a.active,
        })
        onSaved(row)
        notify(row.active ? 'Account activated' : 'Account deactivated')
    } catch (err) {
        notify((err as { message?: string }).message ?? 'Could not update the account', 'error')
    }
}

// ---- delete (only accounts without orders)
const confirmOpen = ref(false)
const toDelete = ref<ManagedAccount | null>(null)
const deleting = ref(false)
const deleteError = ref('')

function askDelete(a: ManagedAccount) {
    toDelete.value = a
    deleteError.value = ''
    confirmOpen.value = true
}
async function doDelete() {
    if (!toDelete.value) return
    deleting.value = true
    deleteError.value = ''
    try {
        await deleteAccount(toDelete.value.id)
        accounts.value = accounts.value.filter((a) => a.id !== toDelete.value!.id)
        confirmOpen.value = false
        notify('Account deleted')
    } catch (err) {
        deleteError.value = (err as { message?: string }).message ?? 'Could not delete the account'
    } finally {
        deleting.value = false
    }
}
</script>
