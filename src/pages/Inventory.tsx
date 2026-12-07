
import { useEffect, useMemo, useState } from 'react'
import './Inventory.css'

type MeasureType = 'weight' | 'volume' | 'count'
type Unit = 'g' | 'kg' | 'mg' | 'ml' | 'l' | 'unidad'
type MovementType = 'initial' | 'purchase' | 'waste' | 'adjustment_in' | 'adjustment_out' | 'consumption'

type ApiMovement = {
  id: number
  ingredientId: number
  ingredientName: string
  type: 'initial' | 'purchase' | 'consumption' | 'waste' | 'adjustment_in' | 'adjustment_out'
  quantityDelta: number | string
  totalCost: number | string
  occurredAt: string
}

type Ingredient = {
  id: number
  name: string
  category: string
  measureType: MeasureType
  stock: number
  minStock: number
  averageCost: number
}

type Movement = {
  id: number
  ingredientId: number
  ingredientName: string
  type: MovementType
  quantity: number
  enteredQuantity: number
  enteredUnit: Unit
  totalCost: number
  date: string
}

const units: Record<MeasureType, Unit[]> = {
  weight: ['g', 'kg', 'mg'],
  volume: ['ml', 'l'],
  count: ['unidad'],
}

const factors: Record<Unit, number> = {
  g: 1,
  kg: 1000,
  mg: 0.001,
  ml: 1,
  l: 1000,
  unidad: 1,
}

const baseUnits: Record<MeasureType, Unit> = {
  weight: 'g',
  volume: 'ml',
  count: 'unidad',
}

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8788'

type ApiIngredient = {
  id: number
  name: string
  category: string
  measureType: MeasureType
  stock: number | string
  minStock: number | string
  averageCost: number | string
}

type ApiCategory = {
  id: number
  name: string
}


function normalizeName(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('es')
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('es-AR', {
    maximumFractionDigits: 3,
  }).format(value)
}

function formatMoney(value: number) {
  return value.toLocaleString('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 2,
  })
}

function formatDate(date: string) {
  return new Date(date).toLocaleString('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

type InventoryProps = {
  openEntryRequest: number
  onEntryRequestHandled: () => void
}

function Inventory({
  openEntryRequest,
  onEntryRequestHandled,
}: InventoryProps) {
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [categories, setCategories] = useState<ApiCategory[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [movements, setMovements] = useState<Movement[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('Todas')
  const [displayUnits, setDisplayUnits] = useState<Record<number, Unit>>({})

  const [modal, setModal] = useState<'new' | 'entry' | 'exit' | 'adjustment' | 'movement' | 'edit' | null>(null)
  const [movementKind, setMovementKind] = useState<'entry' | 'exit' | 'adjustment'>('entry')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [duplicate, setDuplicate] = useState<Ingredient | null>(null)
  const [error, setError] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [showNewCategory, setShowNewCategory] = useState(false)

  const [form, setForm] = useState({
    name: '',
    category: '',
    measureType: 'weight' as MeasureType,
    unit: 'kg' as Unit,
    stock: '',
    minStock: '',
    initialCost: '',
  })

  const [entryForm, setEntryForm] = useState({
    ingredientId: '',
    quantity: '',
    unit: 'kg' as Unit,
    totalCost: '',
    date: new Date().toISOString().slice(0, 10),
  })

  const [exitForm, setExitForm] = useState({
    ingredientId: '',
    quantity: '',
    unit: 'kg' as Unit,
    reason: 'Consumo en producción',
  })

  const [adjustmentForm, setAdjustmentForm] = useState({
    ingredientId: '',
    quantity: '',
    unit: 'kg' as Unit,
    direction: 'negative' as 'positive' | 'negative',
    reason: 'Corrección por recuento físico',
  })

  useEffect(() => {
    let cancelled = false

    async function loadInventory() {
      setIsLoading(true)
      setLoadError('')

      try {
        const [ingredientsResponse, categoriesResponse, movementsResponse] = await Promise.all([
          fetch(`${API_BASE_URL}/api/ingredients`, { credentials: 'include' }),
          fetch(`${API_BASE_URL}/api/categories`, { credentials: 'include' }),
          fetch(`${API_BASE_URL}/api/inventory/movements?limit=100`, { credentials: 'include' }),
        ])

        if (!ingredientsResponse.ok) {
          throw new Error(`No se pudieron cargar los ingredientes (${ingredientsResponse.status}).`)
        }
        if (!categoriesResponse.ok) {
          throw new Error(`No se pudieron cargar las categorías (${categoriesResponse.status}).`)
        }
        if (!movementsResponse.ok) {
          throw new Error(`No se pudo cargar el historial de movimientos (${movementsResponse.status}).`)
        }

        const ingredientsData: ApiIngredient[] = await ingredientsResponse.json()
        const categoriesData: ApiCategory[] = await categoriesResponse.json()
        const movementsData: { items: ApiMovement[] } = await movementsResponse.json()

        if (cancelled) return

        setIngredients(ingredientsData.map((item) => ({
          id: Number(item.id),
          name: item.name,
          category: item.category,
          measureType: item.measureType,
          stock: Number(item.stock),
          minStock: Number(item.minStock),
          averageCost: Number(item.averageCost),
        })))

        setCategories(categoriesData)
        setMovements(
          movementsData.items.map((movement) => {
            const relatedIngredient = ingredientsData.find(
              (item) => Number(item.id) === Number(movement.ingredientId)
            )
            const measureType = relatedIngredient?.measureType || 'weight'
            const preferredUnit: Unit =
              measureType === 'weight' ? 'kg' :
              measureType === 'volume' ? 'l' : 'unidad'
            const quantityInBase = Math.abs(Number(movement.quantityDelta))

            return {
              id: Number(movement.id),
              ingredientId: Number(movement.ingredientId),
              ingredientName: movement.ingredientName,
              type: movement.type,
              quantity: quantityInBase,
              enteredQuantity: quantityInBase / factors[preferredUnit],
              enteredUnit: preferredUnit,
              totalCost: Number(movement.totalCost),
              date: movement.occurredAt,
            }
          })
        )
        setForm((previous) => ({
          ...previous,
          category: previous.category || categoriesData[0]?.name || '',
        }))
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Ocurrió un error al conectar con el servidor.')
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    loadInventory()
    return () => { cancelled = true }
  }, [])

  const filteredIngredients = useMemo(() => {
    return ingredients.filter((item) => {
      const matchesSearch = item.name.toLowerCase().includes(search.toLowerCase())
      const matchesCategory = categoryFilter === 'Todas' || item.category === categoryFilter
      return matchesSearch && matchesCategory
    })
  }, [ingredients, search, categoryFilter])

  const lowStock = ingredients.filter(
    (item) => item.stock <= item.minStock
  ).length

  const totalValue = ingredients.reduce(
    (total, item) => total + item.stock * item.averageCost,
    0
  )

  function getPreferredUnit(item: Ingredient): Unit {
    return item.measureType === 'weight'
      ? 'kg'
      : item.measureType === 'volume'
        ? 'l'
        : 'unidad'
  }

  function getDisplayUnit(item: Ingredient): Unit {
    return displayUnits[item.id] || getPreferredUnit(item)
  }

  function openNewIngredient() {
    setEditingId(null)
    setDuplicate(null)
    setError('')
    setShowNewCategory(false)
    setForm({
      name: '',
      category: categories[0]?.name || '',
      measureType: 'weight',
      unit: 'kg',
      stock: '',
      minStock: '',
      initialCost: '',
    })
    setModal('new')
  }

  function openEntry() {
    setError('')
    setDuplicate(null)
    setEntryForm({
      ingredientId: '',
      quantity: '',
      unit: 'kg',
      totalCost: '',
      date: new Date().toISOString().slice(0, 10),
    })
    setModal('entry')
  }

  function openMovement() {
    openEntry()
    setExitForm({ ingredientId: '', quantity: '', unit: 'kg', reason: 'Consumo en producción' })
    setAdjustmentForm({
      ingredientId: '',
      quantity: '',
      unit: 'kg',
      direction: 'negative',
      reason: 'Corrección por recuento físico',
    })
    setMovementKind('entry')
    setModal('movement')
  }

  function changeMovementKind(kind: 'entry' | 'exit' | 'adjustment') {
    setMovementKind(kind)
    setError('')
    setDuplicate(null)
  }

  useEffect(() => {
    if (openEntryRequest > 0) {
      openEntry()
      onEntryRequestHandled()
    }
  }, [openEntryRequest])

  function openEditIngredient(item: Ingredient) {
    const unit = getPreferredUnit(item)

    setEditingId(item.id)
    setError('')
    setForm({
      name: item.name,
      category: item.category,
      measureType: item.measureType,
      unit,
      stock: '',
      minStock: String(item.minStock / factors[baseUnits[item.measureType]]),
      initialCost: '',
    })
    setModal('edit')
  }

  function handleMeasureTypeChange(type: MeasureType) {
    setForm((previous) => ({
      ...previous,
      measureType: type,
      unit: units[type][0],
    }))
  }

  async function handleSaveIngredient() {
    setError('')

    if (!form.name.trim()) {
      setError('Ingresá el nombre del ingrediente.')
      return
    }

    const stock = Number(form.stock)
    const minStock = Number(form.minStock)
    const initialCost = Number(form.initialCost)

    if (
      form.minStock.trim() === '' ||
      !Number.isFinite(minStock) ||
      minStock < 0
    ) {
      setError('Ingresá un stock mínimo válido.')
      return
    }

    if (modal === 'new') {
      if (
        form.stock.trim() === '' ||
        !Number.isFinite(stock) ||
        stock < 0 ||
        form.initialCost.trim() === '' ||
        !Number.isFinite(initialCost) ||
        initialCost < 0
      ) {
        setError('Revisá el stock inicial y su costo total.')
        return
      }

      const existing = ingredients.find(
        (item) => normalizeName(item.name) === normalizeName(form.name)
      )

      if (existing) {
        setDuplicate(existing)
        return
      }

      const selectedCategory = categories.find(
        (category) => category.name === form.category
      )

      if (!selectedCategory) {
        setError('Seleccioná una categoría válida.')
        return
      }

      const quantityInBase = stock * factors[form.unit]
      const minimumInBase = minStock * factors[baseUnits[form.measureType]]
      const unitCost = quantityInBase > 0 ? initialCost / quantityInBase : 0
      const cleanName = form.name.trim().replace(/\s+/g, ' ')

      setIsSaving(true)
      try {
        const createResponse = await fetch(`${API_BASE_URL}/api/ingredients`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cleanName,
            categoryId: selectedCategory.id,
            measureType: form.measureType,
            minStock: minimumInBase,
          }),
        })

        const createdData = await createResponse.json()
        if (!createResponse.ok) {
          throw new Error(createdData.error || 'No se pudo crear el ingrediente.')
        }

        if (quantityInBase > 0) {
          const entryResponse = await fetch(`${API_BASE_URL}/api/inventory/entries`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ingredientId: Number(createdData.id),
              quantity: quantityInBase,
              unitCost,
              type: 'initial',
              reason: 'Carga de stock inicial',
            }),
          })

          const entryData = await entryResponse.json()
          if (!entryResponse.ok) {
            throw new Error(`El ingrediente se creó, pero no se pudo registrar el stock inicial: ${entryData.error || 'error desconocido'}. Podés cargarlo luego desde «Registrar entrada».`)
          }
        }

        setModal(null)
        window.location.reload()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Ocurrió un error al guardar el ingrediente.')
      } finally {
        setIsSaving(false)
      }
      return
    }

    if (modal === 'edit' && editingId !== null) {
      const duplicateName = ingredients.find(
        (item) =>
          item.id !== editingId &&
          normalizeName(item.name) === normalizeName(form.name)
      )

      if (duplicateName) {
        setError('Ese nombre ya pertenece a otro ingrediente.')
        return
      }

      const selectedCategory = categories.find(
        (category) => category.name === form.category
      )

      if (!selectedCategory) {
        setError('Seleccioná una categoría válida.')
        return
      }

      const minimumInBase = minStock * factors[baseUnits[form.measureType]]
      const cleanName = form.name.trim().replace(/\s+/g, ' ')

      setIsSaving(true)
      try {
        const response = await fetch(`${API_BASE_URL}/api/ingredients/${editingId}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cleanName,
            categoryId: selectedCategory.id,
            minStock: minimumInBase,
          }),
        })

        const data = await response.json()
        if (!response.ok) {
          throw new Error(data.error || 'No se pudieron guardar los cambios.')
        }

        setModal(null)
        window.location.reload()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Ocurrió un error al editar el ingrediente.')
      } finally {
        setIsSaving(false)
      }
    }
  }

  function confirmDuplicateEntry() {
    if (!duplicate) return

    if (duplicate.measureType !== form.measureType) {
      setError('El ingrediente existente tiene otro tipo de medida.')
      return
    }

    setEntryForm({
      ingredientId: String(duplicate.id),
      quantity: form.stock,
      unit: form.unit,
      totalCost: '',
      date: new Date().toISOString().slice(0, 10),
    })

    setModal('entry')
    setDuplicate(null)
    setError('')
  }

  async function handleRegisterEntry() {
    setError('')

    const ingredient = ingredients.find(
      (item) => item.id === Number(entryForm.ingredientId)
    )

    const quantity = Number(entryForm.quantity)
    const totalCost = Number(entryForm.totalCost)

    if (!ingredient) {
      setError('Seleccioná un ingrediente.')
      return
    }

    if (
      !entryForm.quantity.trim() ||
      !Number.isFinite(quantity) ||
      quantity <= 0
    ) {
      setError('Ingresá una cantidad mayor que cero.')
      return
    }

    if (
      entryForm.totalCost.trim() === '' ||
      !Number.isFinite(totalCost) ||
      totalCost < 0
    ) {
      setError('Ingresá el precio total de la compra.')
      return
    }

    const quantityInBase = quantity * factors[entryForm.unit]
    const unitCost = totalCost / quantityInBase

    setIsSaving(true)

    try {
      const response = await fetch(`${API_BASE_URL}/api/inventory/entries`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ingredientId: ingredient.id,
          quantity: quantityInBase,
          unitCost,
          type: 'purchase',
          reason: 'Compra / reposición',
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'No se pudo registrar la entrada.')
      }

      setModal(null)
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocurrió un error al registrar la entrada.')
    } finally {
      setIsSaving(false)
    }
  }

  async function handleRegisterExit() {
    setError('')
    const ingredient = ingredients.find((item) => item.id === Number(exitForm.ingredientId))
    const quantity = Number(exitForm.quantity)

    if (!ingredient) {
      setError('Seleccioná un ingrediente.')
      return
    }
    if (!exitForm.quantity.trim() || !Number.isFinite(quantity) || quantity <= 0) {
      setError('Ingresá una cantidad mayor que cero.')
      return
    }
    if (!exitForm.reason.trim()) {
      setError('Indicá el motivo del egreso.')
      return
    }

    const quantityInBase = quantity * factors[exitForm.unit]
    if (quantityInBase > ingredient.stock) {
      setError(`No hay suficiente stock. Disponible: ${getDisplayStock(ingredient)}.`)
      return
    }

    setIsSaving(true)
    try {
      const response = await fetch(`${API_BASE_URL}/api/inventory/exits`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ingredientId: ingredient.id,
          quantity: quantityInBase,
          reason: exitForm.reason.trim(),
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo registrar el egreso.')
      setModal(null)
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocurrió un error al registrar el egreso.')
    } finally {
      setIsSaving(false)
    }
  }

  async function handleRegisterAdjustment() {
    setError('')
    const ingredient = ingredients.find((item) => item.id === Number(adjustmentForm.ingredientId))
    const quantity = Number(adjustmentForm.quantity)

    if (!ingredient) {
      setError('Seleccioná un ingrediente.')
      return
    }
    if (!adjustmentForm.quantity.trim() || !Number.isFinite(quantity) || quantity <= 0) {
      setError('Ingresá una cantidad mayor que cero.')
      return
    }
    if (!adjustmentForm.reason.trim()) {
      setError('Indicá el motivo del ajuste.')
      return
    }

    const absoluteQuantityInBase = quantity * factors[adjustmentForm.unit]
    const quantityDelta = adjustmentForm.direction === 'positive'
      ? absoluteQuantityInBase
      : -absoluteQuantityInBase

    if (quantityDelta < 0 && Math.abs(quantityDelta) > ingredient.stock) {
      setError(`El ajuste dejaría el stock por debajo de cero. Disponible: ${getDisplayStock(ingredient)}.`)
      return
    }

    setIsSaving(true)
    try {
      const response = await fetch(`${API_BASE_URL}/api/inventory/adjustments`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ingredientId: ingredient.id,
          quantityDelta,
          reason: adjustmentForm.reason.trim(),
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'No se pudo realizar el ajuste.')
      setModal(null)
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocurrió un error al ajustar el inventario.')
    } finally {
      setIsSaving(false)
    }
  }

  async function handleAddCategory() {
    const name = newCategory.trim().replace(/\s+/g, ' ')
    if (!name) return

    const existing = categories.find(
      (category) => normalizeName(category.name) === normalizeName(name)
    )

    if (existing) {
      setForm((previous) => ({ ...previous, category: existing.name }))
    } else {
      try {
        const response = await fetch(`${API_BASE_URL}/api/categories`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'No se pudo crear la categoría.')
        setCategories((previous) => [...previous, { id: Number(data.id), name: data.name }])
        setForm((previous) => ({ ...previous, category: data.name }))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo crear la categoría.')
        return
      }
    }

    setNewCategory('')
    setShowNewCategory(false)
  }

  function changeDisplayUnit(id: number, unit: Unit) {
    setDisplayUnits((previous) => ({ ...previous, [id]: unit }))
  }

  function getDisplayStock(item: Ingredient) {
    const unit = getDisplayUnit(item)
    return `${formatNumber(item.stock / factors[unit])} ${unit}`
  }

  function selectedEntryIngredient() {
    return ingredients.find(
      (item) => item.id === Number(entryForm.ingredientId)
    )
  }

  return (
    <div className="inventory-page">
      <div className="inventory-heading">
        <div>
          <span className="inventory-eyebrow">GESTIÓN DE INSUMOS</span>
          <h2>Inventario</h2>
          <p>Controlá tus ingredientes y mantené tu stock organizado.</p>
        </div>

        <div className="inventory-heading-actions">
          <button
            className="inventory-secondary-button"
            onClick={openMovement}
            disabled={isLoading || Boolean(loadError) || ingredients.length === 0 || isSaving}
            title="Registrar una entrada, salida o ajuste de stock"
          >
            + Registrar movimiento
          </button>
          <button
            className="inventory-primary-button"
            onClick={openNewIngredient}
            disabled={isLoading || Boolean(loadError) || categories.length === 0}
            title={categories.length === 0 ? 'Primero necesitás crear una categoría' : 'Crear un ingrediente nuevo'}
          >
            + Nuevo ingrediente
          </button>
        </div>
      </div>

      {isLoading && (
        <div className="inventory-load-message">Conectando con POUMI y cargando inventario…</div>
      )}
      {loadError && (
        <div className="inventory-load-error" role="alert">
          <strong>No pudimos cargar el inventario.</strong>
          <span>{loadError}</span>
          <button type="button" onClick={() => window.location.reload()}>Reintentar</button>
        </div>
      )}

      <div className="inventory-stats">
        <article className="inventory-stat">
          <span>Ingredientes registrados</span>
          <strong>{ingredients.length}</strong>
          <small>Registros únicos</small>
        </article>
        <article className="inventory-stat">
          <span>Stock bajo</span>
          <strong className="low-stock-number">{lowStock}</strong>
          <small>Requieren atención</small>
        </article>
        <article className="inventory-stat">
          <span>Valor del inventario</span>
          <strong>{formatMoney(totalValue)}</strong>
          <small>Estimación según costo promedio</small>
        </article>
      </div>

      <section className="inventory-table-panel">
        <div className="inventory-table-heading">
          <div>
            <h3>Ingredientes</h3>
            <p>Consultá y administrá tus materias primas.</p>
          </div>
          <span className="ingredient-count">
            {filteredIngredients.length} resultados
          </span>
        </div>

        <div className="inventory-filters">
          <input
            type="search"
            placeholder="Buscar ingrediente..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
          >
            <option value="Todas">Todas las categorías</option>
            {categories.map((category) => (
              <option key={category.id} value={category.name}>{category.name}</option>
            ))}
          </select>
        </div>

        <div className="inventory-table-scroll">
          <table className="inventory-table">
            <thead>
              <tr>
                <th>Ingrediente</th>
                <th>Categoría</th>
                <th>Stock actual</th>
                <th>Stock mínimo</th>
                <th>Costo promedio</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredIngredients.map((item) => {
                const isLow = item.stock <= item.minStock
                const unit = getDisplayUnit(item)

                return (
                  <tr key={item.id}>
                    <td className="ingredient-name">{item.name}</td>
                    <td>{item.category}</td>
                    <td>
                      <strong>{getDisplayStock(item)}</strong>
                      <select
                        className="stock-unit-select"
                        value={unit}
                        aria-label={`Unidad de visualización de ${item.name}`}
                        onChange={(event) =>
                          changeDisplayUnit(item.id, event.target.value as Unit)
                        }
                      >
                        {units[item.measureType].map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </td>
                    <td>{formatNumber(item.minStock / factors[unit])} {unit}</td>
                    <td>{formatMoney(item.averageCost * factors[unit])} / {unit}</td>
                    <td>
                      <span className={`stock-status ${isLow ? 'status-low' : 'status-ok'}`}>
                        {isLow ? 'Stock bajo' : 'Disponible'}
                      </span>
                    </td>
                    <td>
                      <button
                        className="inventory-edit-button"
                        onClick={() => openEditIngredient(item)}
                        disabled={isLoading || Boolean(loadError) || isSaving}
                        title="Editar los datos del ingrediente"
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                )
              })}
              {!isLoading && !loadError && filteredIngredients.length === 0 && (
                <tr>
                  <td colSpan={7} className="inventory-empty">
                    No encontramos ingredientes con esos filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="inventory-table-panel movement-panel">
        <div className="inventory-table-heading">
          <div>
            <h3>Movimientos recientes</h3>
            <p>Entradas, consumos, desperdicios y ajustes de stock.</p>
          </div>
          <span className="ingredient-count">
            {movements.length} movimientos
          </span>
        </div>

        {movements.length === 0 ? (
          <div className="inventory-empty">
            Los movimientos que registres aparecerán acá.
          </div>
        ) : (
          <div className="inventory-table-scroll">
            <table className="inventory-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Ingrediente</th>
                  <th>Tipo</th>
                  <th>Cantidad</th>
                  <th>Precio total</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td>{formatDate(movement.date)}</td>
                    <td className="ingredient-name">{movement.ingredientName}</td>
                    <td>{movement.type === 'initial' ? 'Stock inicial' : movement.type === 'purchase' ? 'Compra / reposición' : movement.type === 'waste' ? 'Egreso / desperdicio' : movement.type === 'consumption' ? 'Consumo' : movement.type === 'adjustment_in' ? 'Ajuste positivo' : 'Ajuste negativo'}</td>
                    <td className={['waste', 'consumption', 'adjustment_out'].includes(movement.type) ? 'movement-exit' : 'movement-entry'}>
                      {['waste', 'consumption', 'adjustment_out'].includes(movement.type) ? '−' : '+'} {formatNumber(movement.enteredQuantity)} {movement.enteredUnit}
                    </td>
                    <td>{formatMoney(movement.totalCost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modal && (
        <div
          className="inventory-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setModal(null)
              setDuplicate(null)
            }
          }}
        >
          <section className="inventory-modal">
            <div className="inventory-modal-heading">
              <div>
                <span className="inventory-eyebrow">GESTIÓN DE INSUMOS</span>
                <h3>
                  {modal === 'new'
                    ? 'Nuevo ingrediente'
                    : modal === 'movement'
                      ? 'Registrar movimiento'
                      : modal === 'entry'
                        ? 'Registrar entrada'
                        : modal === 'exit'
                          ? 'Registrar egreso'
                          : modal === 'adjustment'
                            ? 'Ajustar stock'
                            : 'Editar ingrediente'}
                </h3>
                <p>
                  {modal === 'new'
                    ? 'Incorporá un ingrediente al inventario.'
                    : modal === 'movement'
                      ? 'Elegí el tipo de operación que necesitás registrar.'
                      : modal === 'entry'
                        ? 'Registrá una compra o reposición.'
                        : modal === 'exit'
                          ? 'Descontá ingredientes utilizados o desperdiciados.'
                          : modal === 'adjustment'
                            ? 'Corregí diferencias entre el stock físico y el registrado.'
                            : 'Modificá los datos del ingrediente.'}
                </p>
              </div>
              <button
                className="inventory-close-button"
                onClick={() => setModal(null)}
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>

            {modal === 'movement' && (
              <div className="movement-type-tabs" role="tablist" aria-label="Tipo de movimiento">
                <button type="button" role="tab" aria-selected={movementKind === 'entry'} className={movementKind === 'entry' ? 'active' : ''} onClick={() => changeMovementKind('entry')}>
                  Entrada
                </button>
                <button type="button" role="tab" aria-selected={movementKind === 'exit'} className={movementKind === 'exit' ? 'active' : ''} onClick={() => changeMovementKind('exit')}>
                  Salida
                </button>
                <button type="button" role="tab" aria-selected={movementKind === 'adjustment'} className={movementKind === 'adjustment' ? 'active' : ''} onClick={() => changeMovementKind('adjustment')}>
                  Ajuste
                </button>
              </div>
            )}

            {(modal === 'entry' || (modal === 'movement' && movementKind === 'entry')) ? (
              <div className="inventory-form">
                <label>
                  Buscar ingrediente
                  <input
                    list="inventory-ingredient-options"
                    placeholder="Escribí para buscar..."
                    value={
                      ingredients.find((item) => item.id === Number(entryForm.ingredientId))?.name || ''
                    }
                    onChange={(event) => {
                      const found = ingredients.find(
                        (item) => normalizeName(item.name) === normalizeName(event.target.value)
                      )
                      setEntryForm((previous) => ({
                        ...previous,
                        ingredientId: found ? String(found.id) : '',
                        unit: found ? getPreferredUnit(found) : 'kg',
                      }))
                      setError('')
                    }}
                  />
                  <datalist id="inventory-ingredient-options">
                    {ingredients.map((item) => (
                      <option key={item.id} value={item.name} />
                    ))}
                  </datalist>
                </label>

                {selectedEntryIngredient() && (
                  <div className="inventory-entry-current-stock">
                    <span>Stock actual</span>
                    <strong>{getDisplayStock(selectedEntryIngredient()!)}</strong>
                  </div>
                )}

                <div className="inventory-form-grid">
                  <label>
                    Cantidad comprada
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={entryForm.quantity}
                      onChange={(event) =>
                        setEntryForm({ ...entryForm, quantity: event.target.value })
                      }
                      placeholder="Ej. 2"
                    />
                  </label>
                  <label>
                    Unidad
                    <select
                      value={entryForm.unit}
                      disabled={!selectedEntryIngredient()}
                      onChange={(event) =>
                        setEntryForm({ ...entryForm, unit: event.target.value as Unit })
                      }
                    >
                      {selectedEntryIngredient()
                        ? units[selectedEntryIngredient()!.measureType].map((unit) => (
                            <option key={unit} value={unit}>{unit}</option>
                          ))
                        : <option value="kg">Seleccioná ingrediente</option>}
                    </select>
                  </label>
                </div>

                <label>
                  Precio total pagado (ARS)
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={entryForm.totalCost}
                    onChange={(event) =>
                      setEntryForm({ ...entryForm, totalCost: event.target.value })
                    }
                    placeholder="Ej. 5000"
                  />
                </label>

                <label>
                  Fecha de compra
                  <input
                    type="date"
                    value={entryForm.date}
                    onChange={(event) =>
                      setEntryForm({ ...entryForm, date: event.target.value })
                    }
                  />
                </label>

                {selectedEntryIngredient() && entryForm.quantity && (
                  <div className="inventory-entry-preview">
                    <span>Stock después de la entrada</span>
                    <strong>
                      {formatNumber(
                        selectedEntryIngredient()!.stock +
                        Number(entryForm.quantity) * factors[entryForm.unit]
                      )} {baseUnits[selectedEntryIngredient()!.measureType]}
                    </strong>
                  </div>
                )}
              </div>
            ) : modal === 'exit' || (modal === 'movement' && movementKind === 'exit') ? (
              <div className="inventory-form">
                <label>
                  Ingrediente
                  <select
                    value={exitForm.ingredientId}
                    onChange={(event) => {
                      const found = ingredients.find((item) => item.id === Number(event.target.value))
                      setExitForm((previous) => ({
                        ...previous,
                        ingredientId: event.target.value,
                        unit: found ? getPreferredUnit(found) : 'kg',
                      }))
                      setError('')
                    }}
                  >
                    <option value="">Seleccioná un ingrediente</option>
                    {ingredients.map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>
                </label>

                {ingredients.find((item) => item.id === Number(exitForm.ingredientId)) && (
                  <div className="inventory-entry-current-stock">
                    <span>Stock disponible</span>
                    <strong>{getDisplayStock(ingredients.find((item) => item.id === Number(exitForm.ingredientId))!)}</strong>
                  </div>
                )}

                <div className="inventory-form-grid">
                  <label>
                    Cantidad a descontar
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={exitForm.quantity}
                      onChange={(event) => setExitForm({ ...exitForm, quantity: event.target.value })}
                      placeholder="Ej. 200"
                    />
                  </label>
                  <label>
                    Unidad
                    <select
                      value={exitForm.unit}
                      disabled={!exitForm.ingredientId}
                      onChange={(event) => setExitForm({ ...exitForm, unit: event.target.value as Unit })}
                    >
                      {exitForm.ingredientId
                        ? units[ingredients.find((item) => item.id === Number(exitForm.ingredientId))!.measureType].map((unit) => (
                            <option key={unit} value={unit}>{unit}</option>
                          ))
                        : <option value="kg">Seleccioná ingrediente</option>}
                    </select>
                  </label>
                </div>

                <label>
                  Motivo del egreso
                  <select
                    value={exitForm.reason}
                    onChange={(event) => setExitForm({ ...exitForm, reason: event.target.value })}
                  >
                    <option>Consumo en producción</option>
                    <option>Desperdicio</option>
                    <option>Producto vencido</option>
                    <option>Rotura o derrame</option>
                    <option>Consumo personal</option>
                    <option>Otro</option>
                  </select>
                </label>

                {exitForm.ingredientId && exitForm.quantity && (
                  <div className="inventory-entry-preview">
                    <span>Stock después del egreso</span>
                    <strong>
                      {formatNumber(Math.max(0, ingredients.find((item) => item.id === Number(exitForm.ingredientId))!.stock - Number(exitForm.quantity) * factors[exitForm.unit]))} {baseUnits[ingredients.find((item) => item.id === Number(exitForm.ingredientId))!.measureType]}
                    </strong>
                  </div>
                )}
              </div>
            ) : modal === 'adjustment' || (modal === 'movement' && movementKind === 'adjustment') ? (
              <div className="inventory-form">
                <label>
                  Ingrediente
                  <select
                    value={adjustmentForm.ingredientId}
                    onChange={(event) => {
                      const found = ingredients.find((item) => item.id === Number(event.target.value))
                      setAdjustmentForm((previous) => ({
                        ...previous,
                        ingredientId: event.target.value,
                        unit: found ? getPreferredUnit(found) : 'kg',
                      }))
                      setError('')
                    }}
                  >
                    <option value="">Seleccioná un ingrediente</option>
                    {ingredients.map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>
                </label>

                {adjustmentForm.ingredientId && (
                  <div className="inventory-entry-current-stock">
                    <span>Stock registrado actualmente</span>
                    <strong>{getDisplayStock(ingredients.find((item) => item.id === Number(adjustmentForm.ingredientId))!)}</strong>
                  </div>
                )}

                <label>
                  Tipo de ajuste
                  <select
                    value={adjustmentForm.direction}
                    onChange={(event) => setAdjustmentForm({ ...adjustmentForm, direction: event.target.value as 'positive' | 'negative' })}
                  >
                    <option value="negative">Negativo: descontar stock</option>
                    <option value="positive">Positivo: sumar stock</option>
                  </select>
                </label>

                <div className="inventory-form-grid">
                  <label>
                    Cantidad a ajustar
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={adjustmentForm.quantity}
                      onChange={(event) => setAdjustmentForm({ ...adjustmentForm, quantity: event.target.value })}
                      placeholder="Ej. 50"
                    />
                  </label>
                  <label>
                    Unidad
                    <select
                      value={adjustmentForm.unit}
                      disabled={!adjustmentForm.ingredientId}
                      onChange={(event) => setAdjustmentForm({ ...adjustmentForm, unit: event.target.value as Unit })}
                    >
                      {adjustmentForm.ingredientId
                        ? units[ingredients.find((item) => item.id === Number(adjustmentForm.ingredientId))!.measureType].map((unit) => (
                            <option key={unit} value={unit}>{unit}</option>
                          ))
                        : <option value="kg">Seleccioná ingrediente</option>}
                    </select>
                  </label>
                </div>

                <label>
                  Motivo del ajuste
                  <input
                    value={adjustmentForm.reason}
                    maxLength={500}
                    onChange={(event) => setAdjustmentForm({ ...adjustmentForm, reason: event.target.value })}
                    placeholder="Ej. Diferencia por recuento físico"
                  />
                </label>

                {adjustmentForm.ingredientId && adjustmentForm.quantity && (
                  <div className="inventory-entry-preview">
                    <span>Stock estimado después del ajuste</span>
                    <strong>
                      {formatNumber(
                        ingredients.find((item) => item.id === Number(adjustmentForm.ingredientId))!.stock +
                        (adjustmentForm.direction === 'positive' ? 1 : -1) * Number(adjustmentForm.quantity) * factors[adjustmentForm.unit]
                      )} {baseUnits[ingredients.find((item) => item.id === Number(adjustmentForm.ingredientId))!.measureType]}
                    </strong>
                  </div>
                )}
              </div>
            ) : (
              <div className="inventory-form">
                <label>
                  Nombre del ingrediente
                  <input
                    value={form.name}
                    onChange={(event) => {
                      setForm({ ...form, name: event.target.value })
                      setDuplicate(null)
                    }}
                    placeholder="Ej. Harina 0000"
                    autoFocus
                  />
                </label>

                <label>
                  Categoría
                  <select
                    value={form.category}
                    onChange={(event) =>
                      setForm({ ...form, category: event.target.value })
                    }
                  >
                    {categories.map((category) => (
                      <option key={category.id} value={category.name}>{category.name}</option>
                    ))}
                  </select>
                </label>

                {modal === 'new' && (
                  <>
                    <button
                      type="button"
                      className="inventory-category-toggle"
                      onClick={() => setShowNewCategory(!showNewCategory)}
                    >
                      + Crear una categoría nueva
                    </button>

                    {showNewCategory && (
                      <div className="inventory-new-category">
                        <input
                          value={newCategory}
                          onChange={(event) => setNewCategory(event.target.value)}
                          placeholder="Nombre de la nueva categoría"
                        />
                        <button type="button" onClick={handleAddCategory}>
                          Agregar
                        </button>
                      </div>
                    )}

                    <label>
                      Tipo de medida
                      <select
                        value={form.measureType}
                        onChange={(event) =>
                          handleMeasureTypeChange(event.target.value as MeasureType)
                        }
                      >
                        <option value="weight">Sólido (gramos)</option>
                        <option value="volume">Líquido (mililitros)</option>
                        <option value="count">Contable (unidades)</option>
                      </select>
                    </label>

                    <div className="inventory-form-grid">
                      <label>
                        Stock inicial
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={form.stock}
                          onChange={(event) =>
                            setForm({ ...form, stock: event.target.value })
                          }
                          placeholder="Ej. 2"
                        />
                      </label>
                      <label>
                        Unidad
                        <select
                          value={form.unit}
                          onChange={(event) =>
                            setForm({ ...form, unit: event.target.value as Unit })
                          }
                        >
                          {units[form.measureType].map((unit) => (
                            <option key={unit} value={unit}>{unit}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label>
                      Precio total del stock inicial (ARS)
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={form.initialCost}
                        onChange={(event) =>
                          setForm({ ...form, initialCost: event.target.value })
                        }
                        placeholder="Ej. 4000"
                      />
                    </label>
                  </>
                )}

                <label>
                  Stock mínimo ({baseUnits[form.measureType]})
                   <small className="inventory-field-help">
                     Ingresá el valor directamente en {baseUnits[form.measureType]}; no depende de la unidad del stock inicial.
                   </small>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.minStock}
                    onChange={(event) =>
                      setForm({ ...form, minStock: event.target.value })
                    }
                    placeholder="Ej. 1000"
                  />
                </label>

                {duplicate && (
                  <div className="inventory-duplicate-warning">
                    <strong>Este ingrediente ya existe</strong>
                    <p>
                      Encontramos <b>{duplicate.name}</b>.
                      Para reponerlo, utilizá «Registrar entrada».
                    </p>
                    <div className="inventory-duplicate-actions">
                      <button
                        type="button"
                        onClick={() => setDuplicate(null)}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={confirmDuplicateEntry}
                      >
                        Ir a registrar entrada
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {error && <p className="inventory-form-error">{error}</p>}

            <div className="inventory-modal-actions">
              <button
                className="inventory-cancel-button"
                onClick={() => setModal(null)}
              >
                Cancelar
              </button>
              <button
                className="inventory-primary-button"
                onClick={
                  modal === 'movement'
                    ? movementKind === 'entry'
                      ? handleRegisterEntry
                      : movementKind === 'exit'
                        ? handleRegisterExit
                        : handleRegisterAdjustment
                    : modal === 'entry'
                      ? handleRegisterEntry
                      : modal === 'exit'
                        ? handleRegisterExit
                        : modal === 'adjustment'
                          ? handleRegisterAdjustment
                          : handleSaveIngredient
                }
                disabled={duplicate !== null || isSaving}
                aria-busy={isSaving}
              >
                {isSaving ? 'Guardando…' : modal === 'new'
                  ? 'Crear ingrediente'
                  : modal === 'movement'
                    ? movementKind === 'entry'
                      ? 'Registrar entrada'
                      : movementKind === 'exit'
                        ? 'Registrar salida'
                        : 'Guardar ajuste'
                    : modal === 'entry'
                      ? 'Registrar entrada'
                      : modal === 'exit'
                        ? 'Registrar egreso'
                        : modal === 'adjustment'
                          ? 'Guardar ajuste'
                          : 'Guardar cambios'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default Inventory
