export { PRODUCT_CATEGORIES } from "./listingEditor";

export const PRODUCT_CONDITIONS = ["New", "Like New", "Good", "Fair", "Poor"];

// Display labels for the stored (lowercase) category values.
export const PRODUCT_CATEGORY_LABELS = {
  furniture: "Furniture",
  "home-decor": "Home decor",
  "kitchen-dining": "Kitchen & dining",
  electronics: "Electronics",
  "tools-hardware": "Tools & hardware",
  "lawn-garden": "Lawn & garden",
  "clothing-shoes": "Clothing & shoes",
  "kids-baby": "Kids & baby",
  "toys-games": "Toys & games",
  "sports-outdoors": "Sports & outdoors",
  "books-media": "Books & media",
  "collectibles-antiques": "Collectibles & antiques",
  "jewelry-accessories": "Jewelry & accessories",
  automotive: "Automotive",
  "pet-supplies": "Pet supplies",
  "crafts-hobbies": "Crafts & hobbies",
  "free-stuff": "Free stuff",
  other: "Other",
};

export function categoryLabel(value) {
  if (!value) return "";
  if (PRODUCT_CATEGORY_LABELS[value]) return PRODUCT_CATEGORY_LABELS[value];
  // Legacy values ("home & kitchen", "collectibles-antiques") read as sentence case.
  const text = value.replace(/-/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
