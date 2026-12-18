<template>
    <v-card class="text-center pa-8 pa-md-12">
        <v-icon :icon="icon" size="64" color="primary" class="mb-4" />
        <div class="text-h5 mb-2">{{ title }}</div>
        <div class="text-body-1 text-medium-emphasis mx-auto" style="max-width: 480px">
            {{ message }}
        </div>
    </v-card>
</template>

<script setup lang="ts">
withDefaults(
    defineProps<{ title?: string; message?: string; icon?: string }>(),
    {
        title: 'Under construction',
        message: 'This section is still being built. Please check back soon.',
        icon: 'mdi-hammer-wrench',
    }
)
</script>

