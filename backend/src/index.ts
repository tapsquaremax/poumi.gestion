
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import { asc, desc, eq, and, gte, lte, sql } from 'drizzle-orm'
import { createAuth } from './lib/auth'

import {
  organizations,
  organizationMembers,
  categories,
  ingredients,
  inventoryMovements,
} from './db/schema'

type Bindings = {
  DATABASE_URL: string
  BETTER_AUTH_SECRET: string
  BETTER_AUTH_URL: string
}

const app = new Hono<{ Bindings: Bindings }>()

const ORGANIZATION_SLUG = 'poumi'

app.use(
  '/api/*',
  cors({
    origin: [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:5174',
      'http://127.0.0.1:5174',
    ],
    credentials: true,
  })
)

// ==========================================
// AUTENTICACIÓN
// ==========================================

// Better Auth gestiona registro, inicio y cierre de sesión.
// La instancia se crea por petición para usar el entorno de Cloudflare Workers.
app.all('/api/auth/*', (c) => {
  const auth = createAuth(c.env)
  return auth.handler(c.req.raw)
})

// ==========================================
// PROTECCIÓN DE LAS RUTAS DE POUMI
// ==========================================

// Las rutas de negocio requieren una sesión válida y una membresía
// en la organización POUMI. Auth y health permanecen públicas.
app.use('/api/*', async (c, next) => {
  const pathname = new URL(c.req.url).pathname

  // Better Auth necesita gestionar sus propias rutas sin este middleware.
  // Health también queda público para permitir comprobar el backend.
  // Las solicitudes OPTIONS son preflight de CORS y no llevan sesión.
  if (
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/health' ||
    c.req.method === 'OPTIONS'
  ) {
    return next()
  }

  try {
    const auth = createAuth(c.env)
    const session = await auth.api.getSession({
      headers: c.req.raw.headers,
    })

    if (!session?.user?.id) {
      return c.json({ error: 'No autenticado' }, 401)
    }

    const { db } = getDatabase(c.env.DATABASE_URL)

    const [membership] = await db
      .select({ id: organizationMembers.id })
      .from(organizationMembers)
      .innerJoin(
        organizations,
        eq(organizationMembers.organizationId, organizations.id)
      )
      .where(
        and(
          eq(organizationMembers.userId, session.user.id),
          eq(organizations.slug, ORGANIZATION_SLUG)
        )
      )
      .limit(1)

    if (!membership) {
      return c.json(
        { error: 'No tenés acceso a esta organización' },
        403
      )
    }

    return next()
  } catch (error) {
    console.error('Error al verificar la sesión o membresía:', error)

    return c.json(
      { error: 'No se pudo verificar el acceso' },
      500
    )
  }
})

function getDatabase(databaseUrl: string) {
  const client = neon(databaseUrl)
  const db = drizzle({ client })

  return { client, db }
}

async function getOrganizationId(db: ReturnType<typeof getDatabase>['db']) {
  const [organization] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, ORGANIZATION_SLUG))
    .limit(1)

  return organization?.id ?? null
}

function validPositiveNumber(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0
  )
}

function validNonNegativeNumber(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0
  )
}

function validId(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0
  )
}

app.get('/', (c) => {
  return c.text('POUMI Backend funcionando!')
})

// Comprobar conexión con la base de datos
app.get('/api/health', async (c) => {
  try {
    const { db } = getDatabase(c.env.DATABASE_URL)

    await db.execute(sql`SELECT 1`)

    const organizationId = await getOrganizationId(db)

    return c.json({
      status: 'ok',
      application: 'POUMI',
      database: 'connected',
      organization: organizationId !== null,
      message: 'Conexión con Neon exitosa',
    })
  } catch (error) {
    console.error('Error de conexión con Neon:', error)

    return c.json(
      {
        status: 'error',
        application: 'POUMI',
        database: 'disconnected',
        message: 'No se pudo conectar con la base de datos',
      },
      500
    )
  }
})

// ==========================================
// CATEGORÍAS
// ==========================================

// Consultar categorías
app.get('/api/categories', async (c) => {
  try {
    const { db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const result = await db
      .select()
      .from(categories)
      .where(eq(categories.organizationId, organizationId))
      .orderBy(asc(categories.name))

    return c.json(result)
  } catch (error) {
    console.error('Error al consultar categorías:', error)

    return c.json(
      { error: 'No se pudieron consultar las categorías' },
      500
    )
  }
})

// Crear una categoría
app.post('/api/categories', async (c) => {
  try {
    const body = await c.req.json()
    const name =
      typeof body.name === 'string'
        ? body.name.trim()
        : ''

    if (!name || name.length > 100) {
      return c.json(
        { error: 'El nombre debe tener entre 1 y 100 caracteres' },
        400
      )
    }

    const { db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const [existing] = await db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.name, name),
          eq(categories.organizationId, organizationId)
        )
      )
      .limit(1)

    if (existing) {
      return c.json(existing)
    }

    const [created] = await db
      .insert(categories)
      .values({
        name,
        organizationId,
      })
      .returning()

    return c.json(created, 201)
  } catch (error) {
    console.error('Error al crear categoría:', error)

    return c.json(
      { error: 'No se pudo crear la categoría' },
      500
    )
  }
})

// ==========================================
// INGREDIENTES
// ==========================================

// Consultar ingredientes
// Por defecto muestra solamente los activos.
// Para incluir archivados: /api/ingredients?includeArchived=true
app.get('/api/ingredients', async (c) => {
  try {
    const { db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const includeArchived =
      c.req.query('includeArchived') === 'true'

    const conditions = [
      eq(ingredients.organizationId, organizationId),
    ]

    if (!includeArchived) {
      conditions.push(eq(ingredients.isActive, true))
    }

    const result = await db
      .select({
        id: ingredients.id,
        name: ingredients.name,
        categoryId: ingredients.categoryId,
        category: categories.name,
        measureType: ingredients.measureType,
        stock: ingredients.stock,
        minStock: ingredients.minStock,
        averageCost: ingredients.averageCost,
        isActive: ingredients.isActive,
        createdAt: ingredients.createdAt,
        updatedAt: ingredients.updatedAt,
      })
      .from(ingredients)
      .innerJoin(
        categories,
        and(
          eq(ingredients.categoryId, categories.id),
          eq(ingredients.organizationId, categories.organizationId)
        )
      )
      .where(and(...conditions))
      .orderBy(asc(ingredients.name))

    return c.json(result)
  } catch (error) {
    console.error('Error al consultar ingredientes:', error)

    return c.json(
      { error: 'No se pudieron consultar los ingredientes' },
      500
    )
  }
})

// Crear un ingrediente
// El stock inicial se registra posteriormente como un movimiento.
app.post('/api/ingredients', async (c) => {
  try {
    const body = await c.req.json()

    const name =
      typeof body.name === 'string'
        ? body.name.trim()
        : ''

    const categoryId = body.categoryId
    const measureType = body.measureType
    const minStock = body.minStock ?? 0

    if (!name || name.length > 150) {
      return c.json(
        { error: 'El nombre debe tener entre 1 y 150 caracteres' },
        400
      )
    }

    if (!validId(categoryId)) {
      return c.json({ error: 'Categoría inválida' }, 400)
    }

    if (
      !['weight', 'volume', 'count'].includes(measureType)
    ) {
      return c.json({ error: 'Unidad de medida inválida' }, 400)
    }

    if (!validNonNegativeNumber(minStock)) {
      return c.json({ error: 'El stock mínimo no es válido' }, 400)
    }

    const { db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.id, categoryId),
          eq(categories.organizationId, organizationId)
        )
      )
      .limit(1)

    if (!category) {
      return c.json(
        { error: 'La categoría no pertenece a POUMI' },
        400
      )
    }

    const [existing] = await db
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(
        and(
          eq(ingredients.name, name),
          eq(ingredients.organizationId, organizationId)
        )
      )
      .limit(1)

    if (existing) {
      return c.json(
        { error: 'Ya existe un ingrediente con ese nombre' },
        409
      )
    }

    const [created] = await db
      .insert(ingredients)
      .values({
        name,
        categoryId,
        measureType,
        minStock: String(minStock),
        organizationId,
      })
      .returning()

    return c.json(created, 201)
  } catch (error) {
    console.error('Error al crear ingrediente:', error)

    return c.json(
      { error: 'No se pudo crear el ingrediente' },
      500
    )
  }
})

// Editar los datos descriptivos de un ingrediente
// No permite modificar directamente el stock ni el costo promedio.
app.patch('/api/ingredients/:id', async (c) => {
  try {
    const id = Number(c.req.param('id'))
    const body = await c.req.json()

    if (!validId(id)) {
      return c.json({ error: 'Ingrediente inválido' }, 400)
    }

    const { db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const [current] = await db
      .select()
      .from(ingredients)
      .where(
        and(
          eq(ingredients.id, id),
          eq(ingredients.organizationId, organizationId)
        )
      )
      .limit(1)

    if (!current) {
      return c.json({ error: 'Ingrediente no encontrado' }, 404)
    }

    if (!current.isActive) {
      return c.json(
        { error: 'No se puede editar un ingrediente archivado' },
        409
      )
    }

    const updates: {
      name?: string
      categoryId?: number
      minStock?: string
      updatedAt: Date
    } = {
      updatedAt: new Date(),
    }

    if (body.name !== undefined) {
      if (
        typeof body.name !== 'string' ||
        !body.name.trim() ||
        body.name.trim().length > 150
      ) {
        return c.json({ error: 'Nombre inválido' }, 400)
      }

      updates.name = body.name.trim()
    }

    if (body.categoryId !== undefined) {
      if (!validId(body.categoryId)) {
        return c.json({ error: 'Categoría inválida' }, 400)
      }

      const [category] = await db
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(
            eq(categories.id, body.categoryId),
            eq(categories.organizationId, organizationId)
          )
        )
        .limit(1)

      if (!category) {
        return c.json(
          { error: 'La categoría no pertenece a POUMI' },
          400
        )
      }

      updates.categoryId = body.categoryId
    }

    if (body.minStock !== undefined) {
      if (!validNonNegativeNumber(body.minStock)) {
        return c.json({ error: 'El stock mínimo no es válido' }, 400)
      }

      updates.minStock = String(body.minStock)
    }

    if (Object.keys(updates).length === 1) {
      return c.json(
        { error: 'No se proporcionaron datos para modificar' },
        400
      )
    }

    const [updated] = await db
      .update(ingredients)
      .set(updates)
      .where(
        and(
          eq(ingredients.id, id),
          eq(ingredients.organizationId, organizationId)
        )
      )
      .returning()

    return c.json(updated)
  } catch (error) {
    console.error('Error al editar ingrediente:', error)

    return c.json(
      { error: 'No se pudo editar el ingrediente' },
      500
    )
  }
})
// Archivar o reactivar un ingrediente
// Body: { "isActive": false } o { "isActive": true }
app.patch('/api/ingredients/:id/status', async (c) => {
  try {
    const id = Number(c.req.param('id'))
    const body = await c.req.json()

    if (!validId(id) || typeof body.isActive !== 'boolean') {
      return c.json({ error: 'Datos inválidos' }, 400)
    }

    const { db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const [updated] = await db
      .update(ingredients)
      .set({
        isActive: body.isActive,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(ingredients.id, id),
          eq(ingredients.organizationId, organizationId)
        )
      )
      .returning()

    if (!updated) {
      return c.json({ error: 'Ingrediente no encontrado' }, 404)
    }

    return c.json(updated)
  } catch (error) {
    console.error('Error al cambiar estado del ingrediente:', error)

    return c.json(
      { error: 'No se pudo cambiar el estado del ingrediente' },
      500
    )
  }
})

// ==========================================
// MOVIMIENTOS DE INVENTARIO
// ==========================================

// Consultar el historial general de movimientos de POUMI.
// Filtros opcionales:
// ?ingredientId=1
// ?type=purchase
// ?from=2026-12-01
// ?to=2026-12-31
// ?limit=100
// ?offset=0
app.get('/api/inventory/movements', async (c) => {
  try {
    const { db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const ingredientIdParam = c.req.query('ingredientId')
    const typeParam = c.req.query('type')
    const fromParam = c.req.query('from')
    const toParam = c.req.query('to')
    const limitParam = c.req.query('limit')
    const offsetParam = c.req.query('offset')

    const conditions = [
      eq(inventoryMovements.organizationId, organizationId),
    ]

    if (ingredientIdParam !== undefined) {
      const ingredientId = Number(ingredientIdParam)

      if (!validId(ingredientId)) {
        return c.json({ error: 'Ingrediente inválido' }, 400)
      }

      conditions.push(eq(inventoryMovements.ingredientId, ingredientId))
    }

    const allowedTypes = [
      'initial',
      'purchase',
      'consumption',
      'waste',
      'adjustment_in',
      'adjustment_out',
    ] as const

    if (typeParam !== undefined) {
      if (!allowedTypes.includes(typeParam as (typeof allowedTypes)[number])) {
        return c.json({ error: 'Tipo de movimiento inválido' }, 400)
      }

      conditions.push(
        eq(
          inventoryMovements.type,
          typeParam as (typeof allowedTypes)[number]
        )
      )
    }

    if (fromParam !== undefined) {
      const fromDate = new Date(fromParam)

      if (Number.isNaN(fromDate.getTime())) {
        return c.json({ error: 'Fecha inicial inválida' }, 400)
      }

      conditions.push(gte(inventoryMovements.occurredAt, fromDate))
    }

    if (toParam !== undefined) {
      const toDate = new Date(toParam)

      if (Number.isNaN(toDate.getTime())) {
        return c.json({ error: 'Fecha final inválida' }, 400)
      }

      // Si se envía solamente una fecha, incluye todo ese día.
      if (/^\d{4}-\d{2}-\d{2}$/.test(toParam)) {
        toDate.setUTCHours(23, 59, 59, 999)
      }

      conditions.push(lte(inventoryMovements.occurredAt, toDate))
    }

    const limit = limitParam === undefined ? 100 : Number(limitParam)
    const offset = offsetParam === undefined ? 0 : Number(offsetParam)

    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
      return c.json(
        { error: 'El límite debe estar entre 1 y 200' },
        400
      )
    }

    if (!Number.isInteger(offset) || offset < 0) {
      return c.json({ error: 'El desplazamiento es inválido' }, 400)
    }

    const result = await db
      .select({
        id: inventoryMovements.id,
        ingredientId: inventoryMovements.ingredientId,
        ingredientName: ingredients.name,
        type: inventoryMovements.type,
        quantityDelta: inventoryMovements.quantityDelta,
        unitCost: inventoryMovements.unitCost,
        totalCost: inventoryMovements.totalCost,
        reason: inventoryMovements.reason,
        occurredAt: inventoryMovements.occurredAt,
        createdAt: inventoryMovements.createdAt,
      })
      .from(inventoryMovements)
      .innerJoin(
        ingredients,
        and(
          eq(inventoryMovements.ingredientId, ingredients.id),
          eq(inventoryMovements.organizationId, ingredients.organizationId)
        )
      )
      .where(and(...conditions))
      .orderBy(desc(inventoryMovements.occurredAt))
      .limit(limit)
      .offset(offset)

    return c.json({
      items: result,
      pagination: {
        limit,
        offset,
        returned: result.length,
      },
    })
  } catch (error) {
    console.error('Error al consultar el historial general:', error)

    return c.json(
      { error: 'No se pudo consultar el historial de movimientos' },
      500
    )
  }
})

// Consultar historial de movimientos de un ingrediente
app.get('/api/ingredients/:id/movements', async (c) => {
  try {
    const ingredientId = Number(c.req.param('id'))

    if (!validId(ingredientId)) {
      return c.json({ error: 'Ingrediente inválido' }, 400)
    }

    const { db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const [ingredient] = await db
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(
        and(
          eq(ingredients.id, ingredientId),
          eq(ingredients.organizationId, organizationId)
        )
      )
      .limit(1)

    if (!ingredient) {
      return c.json({ error: 'Ingrediente no encontrado' }, 404)
    }

    const result = await db
      .select()
      .from(inventoryMovements)
      .where(
        and(
          eq(inventoryMovements.ingredientId, ingredientId),
          eq(inventoryMovements.organizationId, organizationId)
        )
      )
      .orderBy(desc(inventoryMovements.occurredAt))

    return c.json(result)
  } catch (error) {
    console.error('Error al consultar movimientos:', error)

    return c.json(
      { error: 'No se pudo consultar el historial' },
      500
    )
  }
})

// ==========================================
// INGRESOS DE STOCK
// ==========================================

// Registrar una compra o un stock inicial
// Body:
// {
//   "ingredientId": 1,
//   "quantity": 1000,
//   "unitCost": 2.5,
//   "type": "purchase",
//   "reason": "Compra al proveedor"
// }
app.post('/api/inventory/entries', async (c) => {
  try {
    const body = await c.req.json()

    const ingredientId = body.ingredientId
    const quantity = body.quantity
    const unitCost = body.unitCost
    const type = body.type ?? 'purchase'
    const reason =
      typeof body.reason === 'string'
        ? body.reason.trim()
        : null

    if (!validId(ingredientId)) {
      return c.json({ error: 'Ingrediente inválido' }, 400)
    }

    if (!validPositiveNumber(quantity)) {
      return c.json(
        { error: 'La cantidad debe ser mayor que cero' },
        400
      )
    }

    if (!validNonNegativeNumber(unitCost)) {
      return c.json({ error: 'El costo unitario no es válido' }, 400)
    }

    if (!['initial', 'purchase'].includes(type)) {
      return c.json({ error: 'Tipo de ingreso inválido' }, 400)
    }

    const { client, db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const rows = await client`
      WITH target AS (
        SELECT
          i.id,
          i.stock,
          i.average_cost
        FROM ingredients i
        WHERE
          i.id = ${ingredientId}
          AND i.organization_id = ${organizationId}
          AND i.is_active = true
          AND (
            ${type} <> 'initial'
            OR (
              i.stock = 0
              AND NOT EXISTS (
                SELECT 1
                FROM inventory_movements m
                WHERE
                  m.ingredient_id = i.id
                  AND m.organization_id = i.organization_id
              )
            )
          )
        FOR UPDATE
      ),
      updated AS (
        UPDATE ingredients i
        SET
          stock = target.stock + ${quantity}::numeric,
          average_cost = (
            (
              target.stock * target.average_cost
              + ${quantity}::numeric * ${unitCost}::numeric
            )
            / (target.stock + ${quantity}::numeric)
          ),
          updated_at = now()
        FROM target
        WHERE i.id = target.id
        RETURNING i.id
      )
      INSERT INTO inventory_movements (
        organization_id,
        ingredient_id,
        type,
        quantity_delta,
        unit_cost,
        total_cost,
        reason
      )
      SELECT
        ${organizationId},
        updated.id,
        ${type}::inventory_movement_type,
        ${quantity}::numeric,
        ${unitCost}::numeric,
        (${quantity}::numeric * ${unitCost}::numeric),
        ${reason}
      FROM updated
      RETURNING *
    `

    if (rows.length === 0) {
      const [ingredient] = await db
        .select()
        .from(ingredients)
        .where(
          and(
            eq(ingredients.id, ingredientId),
            eq(ingredients.organizationId, organizationId)
          )
        )
        .limit(1)

      if (!ingredient) {
        return c.json({ error: 'Ingrediente no encontrado' }, 404)
      }

      if (!ingredient.isActive) {
        return c.json(
          { error: 'No se puede modificar un ingrediente archivado' },
          409
        )
      }

      return c.json(
        { error: 'El stock inicial ya fue registrado' },
        409
      )
    }

    return c.json(rows[0], 201)
  } catch (error) {
    console.error('Error al registrar ingreso:', error)

    return c.json(
      { error: 'No se pudo registrar el ingreso de stock' },
      500
    )
  }
})

// ==========================================
// EGRESOS DE STOCK
// ==========================================

// Registrar una salida manual por desperdicio, vencimiento,
// rotura, consumo personal u otro motivo.
// El motivo es obligatorio.
app.post('/api/inventory/exits', async (c) => {
  try {
    const body = await c.req.json()

    const ingredientId = body.ingredientId
    const quantity = body.quantity
    const reason =
      typeof body.reason === 'string'
        ? body.reason.trim()
        : ''

    if (!validId(ingredientId)) {
      return c.json({ error: 'Ingrediente inválido' }, 400)
    }

    if (!validPositiveNumber(quantity)) {
      return c.json(
        { error: 'La cantidad debe ser mayor que cero' },
        400
      )
    }

    if (!reason || reason.length > 500) {
      return c.json(
        { error: 'Tenés que indicar un motivo para el egreso' },
        400
      )
    }

    const { client, db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const rows = await client`
      WITH target AS (
        SELECT i.id
        FROM ingredients i
        WHERE
          i.id = ${ingredientId}
          AND i.organization_id = ${organizationId}
          AND i.is_active = true
          AND i.stock >= ${quantity}::numeric
        FOR UPDATE
      ),
      updated AS (
        UPDATE ingredients i
        SET
          stock = i.stock - ${quantity}::numeric,
          updated_at = now()
        FROM target
        WHERE i.id = target.id
        RETURNING i.id, i.average_cost
      )
      INSERT INTO inventory_movements (
        organization_id,
        ingredient_id,
        type,
        quantity_delta,
        unit_cost,
        total_cost,
        reason
      )
      SELECT
        ${organizationId},
        updated.id,
        'waste'::inventory_movement_type,
        -${quantity}::numeric,
        updated.average_cost,
        (${quantity}::numeric * updated.average_cost),
        ${reason}
      FROM updated
      RETURNING *
    `

    if (rows.length === 0) {
      const [ingredient] = await db
        .select()
        .from(ingredients)
        .where(
          and(
            eq(ingredients.id, ingredientId),
            eq(ingredients.organizationId, organizationId)
          )
        )
        .limit(1)

      if (!ingredient) {
        return c.json({ error: 'Ingrediente no encontrado' }, 404)
      }

      if (!ingredient.isActive) {
        return c.json(
          { error: 'No se puede modificar un ingrediente archivado' },
          409
        )
      }

      return c.json(
        { error: 'No hay suficiente stock para realizar el egreso' },
        409
      )
    }

    return c.json(rows[0], 201)
  } catch (error) {
    console.error('Error al registrar egreso:', error)

    return c.json(
      { error: 'No se pudo registrar el egreso de stock' },
      500
    )
  }
})

// ==========================================
// AJUSTES DE INVENTARIO
// ==========================================

// Ajuste positivo o negativo.
// Body:
// {
//   "ingredientId": 1,
//   "quantityDelta": -200,
//   "reason": "Corrección por recuento físico"
// }
app.post('/api/inventory/adjustments', async (c) => {
  try {
    const body = await c.req.json()

    const ingredientId = body.ingredientId
    const quantityDelta = body.quantityDelta
    const reason =
      typeof body.reason === 'string'
        ? body.reason.trim()
        : ''

    if (!validId(ingredientId)) {
      return c.json({ error: 'Ingrediente inválido' }, 400)
    }

    if (
      typeof quantityDelta !== 'number' ||
      !Number.isFinite(quantityDelta) ||
      quantityDelta === 0
    ) {
      return c.json(
        { error: 'El ajuste debe ser un número distinto de cero' },
        400
      )
    }

    if (!reason || reason.length > 500) {
      return c.json(
        { error: 'Tenés que indicar el motivo del ajuste' },
        400
      )
    }

    const { client, db } = getDatabase(c.env.DATABASE_URL)
    const organizationId = await getOrganizationId(db)

    if (!organizationId) {
      return c.json({ error: 'Organización no encontrada' }, 404)
    }

    const rows = await client`
      WITH target AS (
        SELECT i.id, i.average_cost
        FROM ingredients i
        WHERE
          i.id = ${ingredientId}
          AND i.organization_id = ${organizationId}
          AND i.is_active = true
          AND (
            ${quantityDelta}::numeric > 0
            OR i.stock >= ABS(${quantityDelta}::numeric)
          )
        FOR UPDATE
      ),
      updated AS (
        UPDATE ingredients i
        SET
          stock = i.stock + ${quantityDelta}::numeric,
          updated_at = now()
        FROM target
        WHERE i.id = target.id
        RETURNING i.id, target.average_cost
      )
      INSERT INTO inventory_movements (
        organization_id,
        ingredient_id,
        type,
        quantity_delta,
        unit_cost,
        total_cost,
        reason
      )
      SELECT
        ${organizationId},
        updated.id,
        CASE
          WHEN ${quantityDelta}::numeric > 0
            THEN 'adjustment_in'::inventory_movement_type
          ELSE 'adjustment_out'::inventory_movement_type
        END,
        ${quantityDelta}::numeric,
        updated.average_cost,
        (
          ABS(${quantityDelta}::numeric)
          * updated.average_cost
        ),
        ${reason}
      FROM updated
      RETURNING *
    `

    if (rows.length === 0) {
      const [ingredient] = await db
        .select()
        .from(ingredients)
        .where(
          and(
            eq(ingredients.id, ingredientId),
            eq(ingredients.organizationId, organizationId)
          )
        )
        .limit(1)

      if (!ingredient) {
        return c.json({ error: 'Ingrediente no encontrado' }, 404)
      }

      if (!ingredient.isActive) {
        return c.json(
          { error: 'No se puede modificar un ingrediente archivado' },
          409
        )
      }

      return c.json(
        { error: 'El ajuste dejaría el stock por debajo de cero' },
        409
      )
    }

    return c.json(rows[0], 201)
  } catch (error) {
    console.error('Error al realizar ajuste:', error)

    return c.json(
      { error: 'No se pudo realizar el ajuste de inventario' },
      500
    )
  }
})

export default app
