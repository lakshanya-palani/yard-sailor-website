import { Bookmark, Heart, LifeBuoy, MessageSquare, Package, Receipt, Settings, Store, UserRound } from 'lucide-react';
import { PAYMENTS_ENABLED } from './features';

/**
 * Destinations shared by the profile menu and account pages. Orders is
 * available only when payments are enabled.
 */
export const ACCOUNT_LINKS = [
  { to: '/profile', label: 'Profile', icon: UserRound },
  { to: '/my-postings', label: 'My listings', icon: Package },
  { to: '/my-yard-sales', label: 'My yard sales', icon: Store },
  { to: '/orders', label: 'Orders', icon: Receipt, feature: 'payments' },
  { to: '/messages', label: 'Messages', icon: MessageSquare },
  { to: '/saved', label: 'Saved items', icon: Heart },
  { to: '/saved-searches', label: 'Saved searches', icon: Bookmark },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/help', label: 'Help', icon: LifeBuoy },
];

export const FEATURE_FLAGS = { payments: PAYMENTS_ENABLED };

/** ACCOUNT_LINKS minus any whose feature flag is off. Pass `flags` to override (tests, demos). */
export function visibleAccountLinks(flags = FEATURE_FLAGS, links = ACCOUNT_LINKS) {
  return links.filter(link => !link.feature || Boolean(flags[link.feature]));
}
