import { ref, watch, type Ref } from 'vue'
import { fetchLookup, type LookupItem } from '@/api/lookups'
import type { ApiError } from '@/api/types'

// Module-level cache: shared by every component that asks for the same lookup.
// We cache the *promise*, so simultaneous requests share one network call.
const cache = new Map<string, Promise<LookupItem[]>>()

// Bumped by reloadLookup(): every component using that lookup watches it and refetches.
const versions = new Map<string, Ref<number>>()
const versionOf = (name: string) => {
    let v = versions.get(name)
    if (!v) versions.set(name, (v = ref(0)))
    return v
}

// Call after changing the data behind a lookup (e.g. after creating a cost center).
export function reloadLookup(name: string) {
    cache.delete(name)
    versionOf(name).value++
}

export function useLookup(name: string) {
    const items = ref<LookupItem[]>([])
    const loading = ref(true)
    const error = ref('')

    function load() {
        loading.value = true
        error.value = ''

        let promise = cache.get(name)
        if (!promise) {
            promise = fetchLookup(name)
            cache.set(name, promise)
            promise.catch(() => cache.delete(name)) // failed? let the next caller retry
        }

        promise
            .then((result) => { items.value = result })
            .catch((err) => { error.value = (err as ApiError).message })
            .finally(() => { loading.value = false })
    }

    load()
    watch(versionOf(name), load) // stops automatically with the component

    return { items, loading, error, reload: () => reloadLookup(name) }
}