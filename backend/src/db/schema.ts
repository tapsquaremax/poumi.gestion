
import {
  pgTable,
  pgEnum,
  serial,
  integer,
  varchar,
  text,
  numeric,
  timestamp,
  index,
  check,
  boolean,
  unique,
  foreignKey,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'

// Tipos de unidades de medida
export const measureTypeEnum = pgEnum('measure_type', [
  'weight',
  'volume',
  'count',
])

// Tipos de movimientos de inventario
export const movementTypeEnum = pgEnum('inventory_movement_type', [
  'initial',
  'purchase',
  'consumption',
  'waste',
  'adjustment_in',
  'adjustment_out',
])

// Organizaciones o negocios
export const organizations = pgTable('organizations', {
  id: serial('id').primaryKey(),

  name: varchar('name', { length: 120 }).notNull(),

  slug: varchar('slug', { length: 80 })
    .notNull()
    .unique(),

  createdAt: timestamp('created_at', {
    withTimezone: true,
  })
    .defaultNow()
    .notNull(),
})

// Categorías de ingredientes
export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),

    organizationId: integer('organization_id')
      .notNull()
      .references(() => organizations.id, {
        onDelete: 'restrict',
      }),

    name: varchar('name', { length: 100 }).notNull(),

    createdAt: timestamp('created_at', {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('categories_organization_idx').on(
      table.organizationId
    ),

    unique('categories_org_name_unique').on(
      table.organizationId,
      table.name
    ),

    unique('categories_id_org_unique').on(
      table.id,
      table.organizationId
    ),
  ]
)

// Ingredientes
export const ingredients = pgTable(
  'ingredients',
  {
    id: serial('id').primaryKey(),

    organizationId: integer('organization_id')
      .notNull()
      .references(() => organizations.id, {
        onDelete: 'restrict',
      }),

    name: varchar('name', { length: 150 }).notNull(),

    categoryId: integer('category_id').notNull(),

    measureType: measureTypeEnum('measure_type').notNull(),

    stock: numeric('stock', {
      precision: 18,
      scale: 3,
    })
      .default('0')
      .notNull(),

    minStock: numeric('min_stock', {
      precision: 18,
      scale: 3,
    })
      .default('0')
      .notNull(),

    averageCost: numeric('average_cost', {
      precision: 18,
      scale: 6,
    })
      .default('0')
      .notNull(),

    isActive: boolean('is_active')
      .default(true)
      .notNull(),

    createdAt: timestamp('created_at', {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),

    updatedAt: timestamp('updated_at', {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('ingredients_category_idx').on(table.categoryId),

    index('ingredients_organization_idx').on(
      table.organizationId
    ),

    unique('ingredients_org_name_unique').on(
      table.organizationId,
      table.name
    ),

    unique('ingredients_id_org_unique').on(
      table.id,
      table.organizationId
    ),

    foreignKey({
      columns: [table.categoryId, table.organizationId],
      foreignColumns: [
        categories.id,
        categories.organizationId,
      ],
      name: 'ingredients_category_org_fk',
    }).onDelete('restrict'),

    check(
      'ingredients_stock_nonnegative',
      sql`${table.stock} >= 0`
    ),

    check(
      'ingredients_min_stock_nonnegative',
      sql`${table.minStock} >= 0`
    ),

    check(
      'ingredients_average_cost_nonnegative',
      sql`${table.averageCost} >= 0`
    ),
  ]
)

// Movimientos de inventario
export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: serial('id').primaryKey(),

    organizationId: integer('organization_id')
      .notNull()
      .references(() => organizations.id, {
        onDelete: 'restrict',
      }),

    ingredientId: integer('ingredient_id').notNull(),

    type: movementTypeEnum('type').notNull(),

    quantityDelta: numeric('quantity_delta', {
      precision: 18,
      scale: 3,
    }).notNull(),

    unitCost: numeric('unit_cost', {
      precision: 18,
      scale: 6,
    }).notNull(),

    totalCost: numeric('total_cost', {
      precision: 18,
      scale: 2,
    }).notNull(),

    reason: text('reason'),

    occurredAt: timestamp('occurred_at', {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),

    createdAt: timestamp('created_at', {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('inventory_movements_ingredient_idx').on(
      table.ingredientId
    ),

    index('inventory_movements_date_idx').on(
      table.occurredAt
    ),

    index('inventory_movements_organization_idx').on(
      table.organizationId
    ),

    foreignKey({
      columns: [table.ingredientId, table.organizationId],
      foreignColumns: [
        ingredients.id,
        ingredients.organizationId,
      ],
      name: 'inventory_movements_ingredient_org_fk',
    }).onDelete('restrict'),

    check(
      'inventory_movements_quantity_nonzero',
      sql`${table.quantityDelta} <> 0`
    ),

    check(
      'inventory_movements_unit_cost_nonnegative',
      sql`${table.unitCost} >= 0`
    ),

    check(
      'inventory_movements_total_cost_nonnegative',
      sql`${table.totalCost} >= 0`
    ),
  ]
)
