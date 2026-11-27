import type { Category } from '@/types/db'

/** Translated name for built-in categories, the user's own name for custom ones. */
export function categoryLabel(c: Pick<Category, 'system_key' | 'name'>, tDynamic: (key: string, fallback: string) => string): string {
  return c.system_key ? tDynamic(`categories.${c.system_key}`, c.name) : c.name
}
