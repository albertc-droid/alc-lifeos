// One colour and a solid icon per spending category, the same everywhere in Money.
import type { MoneyCategory } from '@/lib/types';
import type { IconName } from '../ui';
import { DEEP } from './kit';

/** By the category's place in the list, so it never changes with the amounts. */
export const catColor = (cats: MoneyCategory[], id: string) => DEEP[Math.max(0, cats.findIndex((c) => c.id === id)) % DEEP.length];

/** "cafe-outline" → "cafe". */
export const filled = (icon?: IconName) => (icon ?? 'pricetag-outline').replace(/-outline$/, '') as IconName;
