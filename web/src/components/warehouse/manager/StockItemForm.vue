<template>
    <v-form @submit.prevent="() => onSubmit()">
        <v-row dense>
            <v-col cols="12" md="6">
                <v-text-field v-model="nameEn" label="Name" counter="200" :error-messages="errors.name_en" />
            </v-col>
            <!--
            <v-col cols="12" md="6">
                <v-text-field v-model="namePt" label="Name (Portuguese)" counter="200" :error-messages="errors.name_pt" />
            </v-col>
            -->
            <v-col cols="12" md="6">
                <v-text-field v-model="brand" label="Brand" :error-messages="errors.brand" />
            </v-col>
            <v-col cols="12" md="6">
                <v-text-field v-model="reference" label="Reference" :error-messages="errors.reference" />
            </v-col>
            <v-col cols="12">
                <v-textarea v-model="description" label="Description" rows="3" auto-grow
                            :error-messages="errors.description" />
            </v-col>
            <v-col cols="12" md="6">
                <v-select v-model="category" :items="categories" item-title="name" item-value="id"
                          label="Category" clearable :error-messages="errors.category_id" />
            </v-col>
            <v-col cols="12" md="6">
                <v-select v-model="quantityType" :items="quantityTypes" item-title="name" item-value="id"
                          label="Unit" :error-messages="errors.quantity_type_id" />
            </v-col>
            <template v-if="mode === 'create'">
                <v-col cols="6" md="6">
                    <v-text-field v-model="quantityInStock" type="number" min="0" step="1" label="Initial stock"
                                :error-messages="errors.quantity_in_stock" />
                </v-col>
                <v-col cols="6" md="6">
                    <v-select v-model="statusId" :items="statuses" item-title="name" item-value="id" label="Status"
                            :error-messages="errors.status_id" />
                </v-col>
            </template>
            <v-col cols="6" md="4">
                <v-text-field v-model="price" type="number" step="0.01" label="Unit price" suffix="€"
                              :error-messages="errors.current_unit_price" />
            </v-col>
            <v-col cols="6" md="4">
                <v-text-field v-model="tax" type="number" step="0.01" label="Tax" suffix="%"
                              :error-messages="errors.tax" />
            </v-col>
            <v-col cols="12" md="4" class="d-flex align-center">
                <v-switch v-model="visible" label="Visible to users" color="primary" hide-details />
            </v-col>
        </v-row>

        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>

        <div class="d-flex justify-end mt-4">
            <v-btn type="submit" color="primary" 
                :loading="saving || isSubmitting" 
                :disabled="mode === 'edit' && !meta.dirty"
            >
                {{ mode === 'create' ? 'Create item' : 'Update' }}
            </v-btn>
        </div>
    </v-form>
</template>

<script lang="ts" setup>
import { useForm } from 'vee-validate'
import { toTypedSchema } from '@vee-validate/zod'
import { z } from 'zod'
import { useLookup } from '@/composables/useLookup'
import type { StockItemPayload } from '@/api/warehouse'

const props = withDefaults(defineProps<{
    initialValues: StockItemPayload
    mode?: 'create' | 'edit'
    error?: string
    saving?: boolean
}>(), { mode: 'edit', error: '', saving: false })

const emit = defineEmits<{ submit: [payload: StockItemPayload] }>()

const { items: categories } = useLookup('list-categories')
const { items: quantityTypes } = useLookup('quantity-types')
const { items: statuses } = useLookup('stock-item-statuses')

// ---- Schema ----------------------------------------------------------------
const emptyToNull = (v: unknown) => (v === '' || v == null ? null : v)
const emptyToUndefined = (v: unknown) => (v === '' || v == null ? undefined : Number(v))
const optionalText = (max: number) => z.preprocess(emptyToNull, z.string().trim().max(max, `At most ${max} characters long`).nullable())

const schema = z.object({
        name_en: z.string().trim().min(1, 'Enter a name').max(200, 'At most 200 characters long'),
        name_pt: optionalText(200),
        brand: optionalText(100),
        reference: optionalText(100),
        description: optionalText(2000),
        quantity_type_id: z.number({ required_error: 'Choose a unit', invalid_type_error: 'Choose a unit' }),
        category_id: z.number().nullable().optional(),
        current_unit_price: z.preprocess(
            emptyToUndefined,
            z.number({ required_error: 'Enter a price', invalid_type_error: 'Enter a price' }).min(0, 'Cannot be negative')
        ),
        tax: z.preprocess(
            emptyToUndefined,
            z.number({ required_error: 'Enter the tax', invalid_type_error: 'Enter the tax' })
                .min(0, 'Cannot be negative').max(100, 'At most 100')
        ),
        visible: z.boolean(),
        quantity_in_stock: z.preprocess(
                emptyToUndefined,
                z.number({ invalid_type_error: 'Enter a whole number' }).int('Enter a whole number').min(0, 'Cannot be negative')
            ).optional(),
        status_id: z.number().optional(),
    })
    .superRefine((v, ctx) => {
        if (props.mode !== 'create') return
        if (v.quantity_in_stock == null) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter the initial stock', path: ['quantity_in_stock'] })
        }
        if (v.status_id == null) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Choose a status', path: ['status_id'] })
        }
    })


// ---- Form ------------------------------------------------------------------
const { handleSubmit, isSubmitting, errors, meta, defineField } = useForm({
    validationSchema: toTypedSchema(schema),
    initialValues: { ...props.initialValues } as unknown as z.input<typeof schema>,
})

const [nameEn] = defineField('name_en')
const [namePt] = defineField('name_pt')
const [brand] = defineField('brand')
const [reference] = defineField('reference')
const [description] = defineField('description')
const [category] = defineField('category_id')
const [quantityType] = defineField('quantity_type_id')
const [price] = defineField('current_unit_price')
const [tax] = defineField('tax')
const [visible] = defineField('visible')
const [quantityInStock] = defineField('quantity_in_stock')
const [statusId] = defineField('status_id')

const onSubmit = handleSubmit((v) => emit('submit', v as StockItemPayload))
</script>