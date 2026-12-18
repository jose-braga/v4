<template>
    <v-form @submit.prevent="() => onSubmit()">
        <v-row dense>
            <v-col cols="12" md="6">
                <v-text-field v-model="nameEn" label="Name" counter="100"
                              :error-messages="errors.name_en" />
            </v-col>
            <!--
            <v-col cols="12" md="6">
                <v-text-field v-model="namePt" label="Name (Portuguese)" counter="100"
                              :error-messages="errors.name_pt" />
            </v-col>
            -->
            <v-col v-if="mode === 'create'" cols="12">
                <v-switch v-model="newCc" label="Create a new cost center" color="primary" density="compact" hide-details />
            </v-col>

            <template v-if="newCc">
                <v-col cols="12" md="6">
                    <v-text-field v-model="ccNameEn" label="Cost center name" counter="100"
                                :error-messages="errors.cc_name_en" />
                </v-col>

            </template>
            <v-col v-else cols="12" md="8">
                <v-select v-model="costCenter" :items="costCenters" item-title="name" item-value="id"
                        label="Cost center" :error-messages="errors.cost_center_id" />
            </v-col>
            <v-col cols="12" md="4" class="d-flex align-center">
                <v-switch v-model="active" label="Active" color="primary" hide-details />
            </v-col>

            <template v-if="mode === 'create'">
                <v-col cols="12" md="8">
                    <UserSelect v-model="responsible" label="Responsible"
                                :error-messages="errors.responsible_user_id ? [errors.responsible_user_id] : []" />
                </v-col>
                <v-col cols="12" md="4">
                    <v-text-field v-model="budget" type="number" :label="`Budget for ${year} (optional)`"
                                  :error-messages="errors.budget" />
                </v-col>
            </template>
        </v-row>

        <v-row class="mt-4">
            <v-col cols="12" md="9">
                <v-alert v-if="error" type="error" density="compact">{{ error }}</v-alert>
                <v-alert v-if="success" type="success" density="compact">{{ success }}</v-alert>
            </v-col>
            <v-col cols="12" md="3" class="d-flex justify-end">
                <v-btn type="submit" color="primary" :loading="saving || isSubmitting"
                       :disabled="mode === 'edit' && !meta.dirty">
                    {{ mode === 'create' ? 'Create account' : 'Update' }}
                </v-btn>
            </v-col>
        </v-row>
    </v-form>
</template>

<script lang="ts" setup>
import { watch } from 'vue'
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import { useLookup } from '@/composables/useLookup'
import UserSelect from './UserSelect.vue'

// ---- Payload ---------------------------------------------------------------
export interface AccountPayload {
    name_en: string
    //name_pt: string
    cost_center_id?: number | null
    new_cost_center?: { name_en: string/*; name_pt: string */} | null // create only
    active: boolean
    responsible_user_id?: number | null // create only
    budget?: number | null // create only, for the current year
}

const props = withDefaults(defineProps<{
    mode: 'create' | 'edit'
    initialValues?: AccountPayload
    error?: string
    success?: string
    saving?: boolean
}>(), { error: '', success: '', saving: false })

const emit = defineEmits<{ submit: [payload: AccountPayload] }>()

const year = new Date().getFullYear()
const { items: costCenters } = useLookup('cost-centers-orders')

// ---- Schema ----------------------------------------------------------------
const emptyToNull = (v: unknown) => (v === '' || v == null ? null : Number(v))

const schema = z
    .object({
        name_en: z.string().trim().min(1, 'Enter a name').max(100, 'At most 100 characters long'),
        //name_pt: z.string().trim().min(1, 'Enter a name').max(100, 'At most 100 characters long'),
        cost_center_id: z.number().nullable().optional(),
        new_cost_center: z.boolean(),
        cc_name_en: z.string().trim().max(100, 'At most 100 characters long').optional(),
        active: z.boolean(),
        responsible_user_id: z.number().nullable().optional(),
        budget: z.preprocess(emptyToNull, z.number().min(0, 'Cannot be negative').nullable()).optional(),
    })
    .superRefine((v, ctx) => {
        const add = (message: string, path: string) =>
            ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [path] })
        if (v.new_cost_center) {
            if (!v.cc_name_en) add('Enter a name', 'cc_name_en')
            //if (!v.cc_name_pt) add('Enter a name', 'cc_name_pt')
        } else if (v.cost_center_id == null) {
            add('Choose a cost center', 'cost_center_id')
        }
        if (props.mode === 'create' && !v.responsible_user_id) add('Choose the responsible', 'responsible_user_id')
    })

const toFormValues = (p?: AccountPayload) => ({
    name_en: p?.name_en ?? '',
    //name_pt: p?.name_pt ?? '',
    cost_center_id: p?.cost_center_id ?? undefined,
    new_cost_center: false,
    cc_name_en: '',
    active: p?.active ?? true,
    responsible_user_id: null as number | null,
    budget: null as number | null,
})

// ---- Form ------------------------------------------------------------------
const { handleSubmit, isSubmitting, errors, meta, resetForm, defineField } = useForm({
    validationSchema: toTypedSchema(schema),
    initialValues: toFormValues(props.initialValues),
})

const [nameEn] = defineField('name_en')
//const [namePt] = defineField('name_pt')
const [costCenter] = defineField('cost_center_id')
const [newCc] = defineField('new_cost_center')
const [ccNameEn] = defineField('cc_name_en')
const [active] = defineField('active')
const [responsible] = defineField('responsible_user_id')
const [budget] = defineField('budget')

// after a save the parent hands back the saved data: the form becomes "clean" again
watch(
    () => props.initialValues,
    (v) => resetForm({ values: toFormValues(v) })
)

const onSubmit = handleSubmit((v) => {
    const base: AccountPayload = { name_en: v.name_en, /*name_pt: v.name_pt,*/ active: v.active }
    if (props.mode === 'edit') return emit('submit', { ...base, cost_center_id: v.cost_center_id })
    emit('submit', {
        ...base,
        ...(v.new_cost_center
            ? { new_cost_center: { name_en: v.cc_name_en!/*, name_pt: v.cc_name_pt! */} }
            : { cost_center_id: v.cost_center_id }),
        responsible_user_id: v.responsible_user_id ?? null,
        budget: (v.budget as number | null) ?? null,
    })
})
</script>