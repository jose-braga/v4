<template>
    <v-autocomplete v-model="model" :items="items" item-title="name" item-value="id" no-filter
                    :label="label ?? 'Person'" :loading="loading" :error-messages="errorMessages"
                    hint="Type to search by name" @update:search="onSearch" @update:focused="onFocus"
                    @update:model-value="onPick" />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { searchUsers, type UserOption } from '@/api/warehouse'

const props = defineProps<{ initialName?: string | null; label?: string; errorMessages?: string[] }>()
const model = defineModel<number | null>({ default: null })
const emit = defineEmits<{ picked: [user: UserOption | null] }>()

const items = ref<UserOption[]>([])
const loading = ref(false)
let timer: number | undefined

// a saved user must be in the list, so its name shows before any search
watch(
    () => [model.value, props.initialName] as const,
    ([id, name]) => {
        if (id != null && name && !items.value.some((u) => u.id === id)) items.value = [{ id, name }, ...items.value]
    },
    { immediate: true }
)

function onSearch(q: string | null) {
    clearTimeout(timer)
    timer = window.setTimeout(async () => {
        loading.value = true
        try {
            const found = await searchUsers(q ?? '')
            const keep = items.value.filter((u) => u.id === model.value && !found.some((f) => f.id === u.id))
            items.value = [...keep, ...found]
        } finally {
            loading.value = false
        }
    }, 300)
}

function onFocus(focused: boolean) {
    if (focused && items.value.length < 2) onSearch('')
}

const onPick = (id: number | null) => emit('picked', items.value.find((u) => u.id === id) ?? null)
</script>

