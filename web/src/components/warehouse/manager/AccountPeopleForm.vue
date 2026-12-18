<template>
    <v-form @submit.prevent="() => onSubmit()">
        <p class="text-body-2 text-medium-emphasis mb-4">
            Every account has exactly one responsible. Other people can be given delegated access: they
            can order on behalf of the account, with no approval from the responsible.
        </p>

        <v-row v-for="(field, i) in fields" :key="field.key" dense align="start">
            <v-col cols="12" md="6">
                <UserSelect v-model="field.value.user_id" :initial-name="field.value.name" label="Person"
                            :error-messages="fieldErrors(i, 'user_id')"
                            @picked="(u) => (field.value.name = u?.name ?? null)" />
            </v-col>
            <v-col cols="10" md="5">
                <v-select v-model="field.value.account_role_id" :items="roles" item-title="name" item-value="id"
                          label="Role" :error-messages="fieldErrors(i, 'account_role_id')" />
            </v-col>
            <v-col cols="2" md="1" class="d-flex justify-end pt-md-3">
                <v-btn icon="mdi-delete" color="error" variant="text" aria-label="Remove this person"
                       @click="remove(i)" />
            </v-col>
        </v-row>

        <v-btn variant="outlined" prepend-icon="mdi-plus" @click="addRow">Add a person</v-btn>

        <v-alert v-if="rootError" type="error" variant="tonal" density="compact" class="mt-4">{{ rootError }}</v-alert>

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
import { computed, watch } from 'vue'
import { useFieldArray, useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import { useLookup } from '@/composables/useLookup'
import { ACCOUNT_ROLE_RESPONSIBLE } from '@/utils/warehouse'
import UserSelect from './UserSelect.vue'

// ---- Payload ---------------------------------------------------------------
export interface AccountPerson {
    id?: number // present for saved rows
    user_id: number | null
    name?: string | null // display only
    account_role_id: number | null
}
export interface AccountPeoplePayload {
    people: AccountPerson[]
}

const props = withDefaults(defineProps<{ initialValues?: AccountPeoplePayload; error?: string; success?: string }>(), {
    error: '',
    success: '',
})
const emit = defineEmits<{ submit: [payload: AccountPeoplePayload] }>()

const { items: roles } = useLookup('account-roles')

// ---- Schema ----------------------------------------------------------------
const rowSchema = z.object({
    id: z.number().optional(),
    user_id: z.number({ required_error: 'Choose a person', invalid_type_error: 'Choose a person' }),
    name: z.string().nullable().optional(),
    account_role_id: z.number({ required_error: 'Choose a role', invalid_type_error: 'Choose a role' }),
})

const schema = z.object({
    people: z.array(rowSchema).superRefine((rows, ctx) => {
        const seen = new Set<number>()
        rows.forEach((r, i) => {
            if (seen.has(r.user_id)) {
                ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'This person is already in the list', path: [i, 'user_id'] })
            }
            seen.add(r.user_id)
        })
        const responsibles = rows.filter((r) => r.account_role_id === ACCOUNT_ROLE_RESPONSIBLE).length
        if (responsibles !== 1) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'An account must have exactly one responsible' })
        }
    }),
})

const toFormValues = (p?: AccountPeoplePayload) =>
    ({
        people: (p?.people ?? []).map((x) => ({
            id: x.id,
            user_id: x.user_id,
            name: x.name ?? null,
            account_role_id: x.account_role_id,
        })),
    }) as unknown as z.input<typeof schema>

// ---- Form ------------------------------------------------------------------
const { handleSubmit, isSubmitting, errors, meta, resetForm } = useForm({
    validationSchema: toTypedSchema(schema),
    initialValues: toFormValues(props.initialValues),
})
const { fields, push, remove, replace } = useFieldArray<AccountPerson>('people')

const delegateRole = computed(() => roles.value.find((r) => r.id !== ACCOUNT_ROLE_RESPONSIBLE)?.id ?? null)
const addRow = () => push({ user_id: null, name: null, account_role_id: delegateRole.value as number | null })

const fieldErrors = (i: number, name: string) => {
    const msg = errors.value[`people[${i}].${name}` as keyof typeof errors.value]
    return msg ? [msg] : []
}
const rootError = computed(() => errors.value['people' as keyof typeof errors.value] ?? '')

watch(
    () => props.initialValues,
    (v) => {
        resetForm({ values: toFormValues(v) })
        replace(toFormValues(v).people)
    }
)

const onSubmit = handleSubmit((values) => {
    emit('submit', {
        people: values.people.map((p) => ({
            ...(p.id !== undefined ? { id: p.id } : {}),
            user_id: p.user_id,
            account_role_id: p.account_role_id,
        })),
    })
})
</script>