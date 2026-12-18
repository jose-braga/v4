<template>
    <v-container fluid>
        <v-row>
            <v-col cols="12" md="3" xl="2">
                <v-card v-if="mdAndUp" class="sticky-menu"
                >
                    <v-list nav density="comfortable">
                        <template v-for="g in groups" :key="g.title ?? 'main'">
                            <v-list-subheader v-if="g.title">{{ g.title }}</v-list-subheader>
                            <v-list-item
                                v-for="s in g.items"
                                :key="s.key"
                                :title="s.label"
                                :prepend-icon="s.icon"
                                :active="active === s.key"
                                color="primary"
                                rounded="lg"
                                @click="active = s.key"
                            >
                                <template #append>
                                    <v-chip
                                        size="x-small" label variant="tonal"
                                        :color="active === s.key ? 'primary' : undefined"
                                        :class="{ 'text-medium-emphasis': !counts[s.key] }"
                                    >
                                        {{ counts[s.key] ?? '–' }}
                                    </v-chip>
                                </template>
                            </v-list-item>
                        </template>
                    </v-list>
                </v-card>
                <v-select
                    v-else
                    v-model="active"
                    :items="selectItems"
                    label="Section"
                    hide-details
                />
            </v-col>
            <v-col v-if="active === 'publications'"
                cols="12" md="9" xl="10">
                <AuthorNamesSection class="mb-4"/>
                <PersonPublicationsSection class="mb-4"
                    @changed="loadCounts"
                />
            </v-col>
            <v-col v-else
                cols="12" md="9" xl="10">
                <UnderConstruction class="mb-4"/>

            </v-col>
        </v-row>
    </v-container>
</template>

<script setup lang="ts">
import AuthorNamesSection from '@/components/person/productivity/AuthorNamesSection.vue'
import PersonPublicationsSection from '@/components/person/productivity/PersonPublicationsSection.vue'
import UnderConstruction from '@/components/common/UnderConstruction.vue'


import { computed, onMounted, ref } from 'vue'
import { fetchProductivityCounts } from '@/api/person'
import { useTargetPersonId } from '@/composables/useTargetPersonId'
import { useDisplay } from 'vuetify'

const { mdAndUp } = useDisplay()

const personId = useTargetPersonId()

const counts = ref<Record<string, number>>({})

interface Section {
    key: string
    label: string
    icon: string
    group?: 'other'
}

const sections: Section[] = [
    { key: 'publications',   label: 'Publications',       icon: 'mdi-book-open-page-variant-outline' },
    { key: 'projects',       label: 'Projects',           icon: 'mdi-folder-star-outline' },
    { key: 'communications', label: 'Communications',     icon: 'mdi-presentation' },
    { key: 'meetings',       label: 'Meetings organised', icon: 'mdi-calendar-account-outline', group: 'other' },
    { key: 'patents',        label: 'Patents',            icon: 'mdi-lightbulb-outline',        group: 'other' },
    { key: 'prizes',         label: 'Prizes',             icon: 'mdi-trophy-outline',           group: 'other' },
]

const groups = [
    { title: null, items: sections.filter((s) => !s.group) },
    { title: 'Other', items: sections.filter((s) => s.group === 'other') },
]

async function loadCounts() {
    try {
        counts.value = await fetchProductivityCounts(personId.value)
    } catch {
        // counts are decorative: keep the previous values and show "–" if there are none
    }
}

onMounted(loadCounts)

const active = ref('publications')
const activeSection = computed(() => sections.find((s) => s.key === active.value)!)
const selectItems = computed(() =>
    sections.map((s) => ({ value: s.key, title: `${s.label} (${counts.value[s.key] ?? '–'})` })),
)
</script>

<style scoped>
.sticky-menu {
    position: sticky;
    /* Automatically clears a Vuetify <v-app-bar> if present, plus 16px breathing room */
    top: calc(var(--v-layout-top, 0px) + 16px);
}
</style>