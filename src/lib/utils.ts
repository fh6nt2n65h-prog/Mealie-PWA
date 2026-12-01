import dayjs from 'dayjs'
import type { Recipe, RecipeSummary, ShoppingListItem, RecipeIngredient, IngredientFood, IngredientUnit } from '@/types/mealie'

export function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '')
}

export function buildApiBaseUrl(baseUrl: string) {
  return `${normalizeBaseUrl(baseUrl)}/api`
}

const RECIPE_IMAGE_VERSION_MAP_KEY = 'mealie.image-version-map.v1'

function readRecipeImageVersionMap(): Record<string, string> {
  if (typeof window === 'undefined') {
    return {}
  }

  const raw = window.localStorage.getItem(RECIPE_IMAGE_VERSION_MAP_KEY)
  if (!raw) {
    return {}
  }

  try {
    return JSON.parse(raw) as Record<string, string>
  } catch {
    return {}
  }
}

export function persistRecipeImageVersion(recipeId: string, version: string) {
  if (typeof window === 'undefined' || !recipeId || !version) {
    return
  }

  const store = readRecipeImageVersionMap()
  store[recipeId] = version
  window.localStorage.setItem(RECIPE_IMAGE_VERSION_MAP_KEY, JSON.stringify(store))
}

function getPersistedRecipeImageVersion(recipeId?: string | null) {
  if (!recipeId) {
    return ''
  }

  const store = readRecipeImageVersionMap()
  return typeof store[recipeId] === 'string' ? store[recipeId] : ''
}

function getRecipeImageVersion(recipe: Recipe | RecipeSummary) {
  if (typeof recipe.clientImageVersion === 'string' && recipe.clientImageVersion) {
    return recipe.clientImageVersion
  }

  const persistedVersion = getPersistedRecipeImageVersion(recipe.id)
  if (persistedVersion) {
    return persistedVersion
  }

  return typeof recipe.image === 'string' ? recipe.image : ''
}

export function getRecipeImageUrl(baseUrl: string, recipe: Recipe | RecipeSummary, size: 'original' | 'small' = 'original') {
  // Legacy imported recipes often keep an external image URL. If we have a
  // client-side version token from a fresh upload, prefer the Mealie media path
  // so the updated image is shown instead of the original remote URL.
  if (
    typeof recipe.image === 'string'
    && recipe.image.startsWith('http')
    && !(typeof recipe.clientImageVersion === 'string' && recipe.clientImageVersion)
  ) {
    return recipe.image
  }

  if (!recipe.id) {
    return null
  }

  const version = getRecipeImageVersion(recipe)
  const fileName = size === 'small' ? 'min-original.webp' : 'original.webp'
  const params = new URLSearchParams()

  if (version) {
    params.set('version', version)
  }

  const suffix = params.toString() ? `?${params.toString()}` : ''

  return `${buildApiBaseUrl(baseUrl)}/media/recipes/${recipe.id}/images/${fileName}${suffix}`
}

export function formatDuration(value?: string | null) {
  if (!value) {
    return 'Time flexible'
  }

  const match = value.match(/P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?/)

  if (!match) {
    return value
  }

  const hours = Number(match[1] || 0)
  const minutes = Number(match[2] || 0)
  const parts = []

  if (hours) {
    parts.push(`${hours}h`)
  }

  if (minutes) {
    parts.push(`${minutes}m`)
  }

  return parts.join(' ') || 'Quick dish'
}

export function formatDayLabel(date: string) {
  return dayjs(date).format('ddd D')
}

export function formatSectionDate(date: string) {
  return dayjs(date).format('dddd, MMMM D')
}

export function formatRelativeCookedDate(value?: string | null) {
  if (!value) {
    return 'Not cooked yet'
  }

  return `Cooked ${dayjs(value).format('MMM D')}`
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

export function toIngredientText(recipe: Recipe | RecipeSummary) {
  if (!('recipeIngredient' in recipe) || !Array.isArray(recipe.recipeIngredient)) {
    return ''
  }

  return recipe.recipeIngredient
    .map((ingredient) => {
      const parts = [
        ingredient.display,
        ingredient.quantity?.toString(),
        ingredient.unit?.abbreviation || ingredient.unit?.name,
        ingredient.food?.name,
        ingredient.note,
        ingredient.title,
        ingredient.originalText
      ]

      return parts.filter(Boolean).join(' ')
    })
    .join(' ')
    .toLowerCase()
}

export function matchesRecipeQuery(recipe: Recipe | RecipeSummary, query: string) {
  const normalizedQuery = query.trim().toLowerCase()

  if (!normalizedQuery) {
    return true
  }

  const title = recipe.name?.toLowerCase() || ''
  const description = recipe.description?.toLowerCase() || ''
  const ingredients = toIngredientText(recipe)

  return title.includes(normalizedQuery) || description.includes(normalizedQuery) || ingredients.includes(normalizedQuery)
}

export function getShoppingItemText(item: ShoppingListItem) {
  return item.display || item.food?.name || item.note || 'Untitled item'
}

// Mealie's `display` string already contains the quantity and unit ("2 leftover
// chicken thighs"). Screens therefore must never prefix quantity/unit again when
// falling back to it, which is what printed "2 2 leftover chicken thighs".
const FRACTION_GLYPHS: Array<[number, string]> = [
  [0.25, '\u00bc'],
  [0.5, '\u00bd'],
  [0.75, '\u00be'],
  [0.33, '\u2153'],
  [0.67, '\u2154']
]

export function formatQuantityValue(value: number) {
  if (!Number.isFinite(value)) {
    return ''
  }

  const whole = Math.floor(value + 1e-9)
  const fraction = Math.round((value - whole) * 100) / 100
  const glyph = FRACTION_GLYPHS.find(([amount]) => Math.abs(amount - fraction) < 0.005)?.[1]

  if (glyph) {
    return whole > 0 ? `${whole}${glyph}` : glyph
  }

  return Number.isInteger(value) ? `${value}` : `${Math.round(value * 100) / 100}`
}

type IngredientLineSource = {
  quantity?: number | null
  unit?: IngredientUnit | null
  food?: IngredientFood | null
  note?: string | null
  display?: string | null
  originalText?: string | null
}

// Single source of truth for how an ingredient reads on screen.
export function formatIngredientLine(source: IngredientLineSource, scale = 1) {
  const note = (source.note ?? '').trim()
  const foodName = (source.food?.name ?? '').trim()
  const scaled = source.quantity == null ? null : Math.round(source.quantity * scale * 100) / 100
  const quantityText = scaled !== null && scaled > 0 ? formatQuantityValue(scaled) : ''
  const unitText = source.unit ? (source.unit.abbreviation?.trim() || source.unit.name?.trim() || '') : ''

  if (foodName || note) {
    const name = foodName || note
    return {
      label: [quantityText, unitText, name].filter(Boolean).join(' '),
      detail: foodName && note ? note : ''
    }
  }

  const fallback = (source.display ?? '').trim() || (source.originalText ?? '').trim()
  return { label: fallback || 'Ingredient', detail: '' }
}

function getShoppingItemExportText(item: ShoppingListItem) {
  return formatIngredientLine(item).label
}

export function buildRemindersShortcutUrl(items: ShoppingListItem[]) {
  const payload = items
    .map((item) => getShoppingItemExportText(item))
    .join('\n')

  // URLSearchParams encodes spaces as '+', but iOS Shortcuts may treat '+' literally.
  // Use encodeURIComponent to force '%20' so shortcut names and text parse correctly.
  const name = encodeURIComponent('Add to Reminders')
  const text = encodeURIComponent(payload)
  // Always use simple shortcuts://run-shortcut URL, no x-success or x-callback-url
  return `shortcuts://run-shortcut?name=${name}&input=text&text=${text}`
}

const IGNORED_INGREDIENT_KEYWORDS = new Set([
  'and', 'the', 'with', 'from', 'into', 'until', 'fresh', 'large', 'small', 'medium', 'about', 'roughly', 'more', 'less',
  'taste', 'plus', 'optional', 'divided', 'needed', 'recipe', 'ingredient', 'ingredients'
])

function normalizeIngredientKeywordSource(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function addIngredientKeywords(target: Set<string>, value?: string | null) {
  if (!value) {
    return
  }

  const normalized = normalizeIngredientKeywordSource(value)

  if (!normalized) {
    return
  }

  const words = normalized
    .split(/[\s-]+/)
    .filter((word) => word.length > 2 && !/^\d+$/.test(word) && !IGNORED_INGREDIENT_KEYWORDS.has(word))

  if (words.length === 0) {
    return
  }

  if (words.length <= 4) {
    target.add(words.join(' '))
  }

  if (words.length >= 2) {
    target.add(words.slice(-2).join(' '))
  }

  words.forEach((word) => {
    target.add(word)
  })
}

export function getIngredientDisplayText(ingredient: RecipeIngredient): string {
  return formatIngredientLine(ingredient).label
}

export function extractIngredientKeywords(ingredient: RecipeIngredient): string[] {
  const keywords = new Set<string>()

  addIngredientKeywords(keywords, ingredient.food?.name)
  addIngredientKeywords(keywords, ingredient.note)
  addIngredientKeywords(keywords, ingredient.display)
  addIngredientKeywords(keywords, ingredient.title)
  addIngredientKeywords(keywords, ingredient.originalText)

  return Array.from(keywords)
}
