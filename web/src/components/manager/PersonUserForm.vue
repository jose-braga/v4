<template>
    <v-form autocomplete="off" @submit.prevent="() => onSubmit()" class="mt-4">
        <v-row dense>
            <v-col cols="12" md="6">
                <v-text-field v-model="username" label="Username" autocomplete="off"
                              :error-messages="errors.username" />
            </v-col>
        </v-row>

        <div class="text-body-2 text-medium-emphasis mt-2 mb-3">
            Leave the password empty to keep the current one.
        </div>
        <v-row dense align="start">
            <v-col cols="12" md="6">
                <v-text-field v-model="password" label="New password" autocomplete="new-password"
                              :type="show ? 'text' : 'password'"
                              :append-inner-icon="show ? 'mdi-eye-off' : 'mdi-eye'"
                              :error-messages="errors.password"
                              @click:append-inner="show = !show" />
            </v-col>
            <v-col cols="12" md="6" class="d-flex align-center ga-2 pt-md-3">
                <v-btn variant="tonal" prepend-icon="mdi-auto-fix" @click="generate">Generate</v-btn>
                <v-btn v-if="password" variant="text" icon="mdi-content-copy" title="Copy the password"
                       @click="copy" />
                <span v-if="copied" class="text-caption text-success">Copied</span>
            </v-col>
        </v-row>

        <v-row class="mt-4">
            <v-col cols="12" md="10">
                <v-alert v-if="error" type="error" density="compact">{{ error }}</v-alert>
                <v-alert v-if="success" type="success" density="compact">{{ success }}</v-alert>
            </v-col>
            <v-col cols="12" md="2" class="d-flex justify-end">
                <v-btn type="submit" color="primary" :loading="isSubmitting" :disabled="!meta.dirty">Update</v-btn>
            </v-col>
        </v-row>
    </v-form>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import type { UserPayload } from '@/api/manager'

const props = withDefaults(defineProps<{ initialValues?: UserPayload; error?: string; success?: string }>(), {
    error: '',
    success: '',
})
const emit = defineEmits<{ submit: [payload: UserPayload] }>()

const show = ref(false)
const copied = ref(false)

// ---- Schema ----------------------------------------------------------------
const schema = z.object({
    username: z
        .string()
        .trim()
        .min(3, 'At least 3 characters long')
        .max(50, 'At most 50 characters long')
        .regex(/^\S+$/, 'No spaces allowed'),
    password: z.string().min(8, 'At least 8 characters long').optional().or(z.literal('')),
})

const toFormValues = (p?: UserPayload) => ({ username: p?.username ?? '', password: '' })

// ---- Form ------------------------------------------------------------------
const { handleSubmit, isSubmitting, errors, meta, resetForm, defineField } = useForm({
    validationSchema: toTypedSchema(schema),
    initialValues: toFormValues(props.initialValues),
})
const [username] = defineField('username')
const [password] = defineField('password')

// after a save the parent hands back the saved data: the form is clean again and the password is cleared
watch(
    () => props.initialValues,
    (v) => {
        resetForm({ values: toFormValues(v) })
        show.value = false
        copied.value = false
    }
)

// ---- Password generator ----------------------------------------------------
// no look-alike characters (0/O, 1/l/I), so it can be read out or typed from the screen
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

function randomPassword(length = 14) {
    const limit = 256 - (256 % ALPHABET.length) // rejection sampling: no modulo bias
    let out = ''
    while (out.length < length) {
        for (const b of crypto.getRandomValues(new Uint8Array(length))) {
            if (b < limit && out.length < length) out += ALPHABET[b % ALPHABET.length]
        }
    }
    return out
}

function generate() {
    password.value = randomPassword()
    show.value = true // the manager has to read it
    copied.value = false
}

async function copy() {
    try {
        await navigator.clipboard.writeText(password.value ?? '')
        copied.value = true
        setTimeout(() => (copied.value = false), 2000)
    } catch {
        /* clipboard blocked: the password is visible on screen anyway */
    }
}

const onSubmit = handleSubmit((v) =>
    emit('submit', { username: v.username, ...(v.password ? { password: v.password } : {}) })
)
</script>