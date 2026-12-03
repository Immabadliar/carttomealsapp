import type {Item, Meal, Scope} from '../supabase/functions/_shared/planner.ts'
export type Plan = {
  id: string; name: string; items: Item[]; staples: Item[]; excluded?: string[]; household: number; scope: Scope;
  meals: Meal[]; version: number; cloud?: boolean; localSaved?: boolean;
}
