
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
import { user } from './auth-schema'

// ==========================================
// TIPOS DE UNIDADES DE MEDIDA
// ==========================================

export const measureTypeEnum = pgEnum('measure_type', [
  'weight',
  'volume',
  'count',
])

// ==========================================
// TIPOS DE MOVIMIENTOS DE INVENTARIO
// ==========================================

export const movementTypeEnum = pgEnum('inventory_movement_type', [
  'initial',
  'purchase',
  'consumption',
  'waste',
  'adjustment_in',
  'adjustment_out',
])

// ==========================================
// ORGANIZACIONES O NEGOCIOS
// ==========================================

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

// ==========================================
// CATEGORÍAS DE INGREDIENTES
// ==========================================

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

// ==========================================
// INGREDIENTES
// ==========================================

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

// ==========================================
// MOVIMIENTOS DE INVENTARIO
// ==========================================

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

// ==========================================
// MIEMBROS DE LAS ORGANIZACIONES
// ==========================================

export const organizationMembers = pgTable(
  'organization_members',
  {
    id: serial('id').primaryKey(),

    organizationId: integer('organization_id')
      .notNull()
      .references(() => organizations.id, {
        onDelete: 'cascade',
      }),

    userId: text('user_id')
      .notNull()
      .references(() => user.id, {
        onDelete: 'cascade',
      }),

    role: varchar('role', { length: 20 })
      .default('member')
      .notNull(),

    createdAt: timestamp('created_at', {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('organization_members_org_user_unique').on(
      table.organizationId,
      table.userId
    ),

    index('organization_members_user_idx').on(table.userId),

    index('organization_members_organization_idx').on(
      table.organizationId
    ),

    check(
      'organization_members_role_check',
      sql`${table.role} IN ('admin', 'member')`
    ),
  ]
)
