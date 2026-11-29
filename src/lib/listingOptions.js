export { PRODUCT_CATEGORIES } from "./listingEditor";

export const PRODUCT_CONDITIONS = ["New", "Like New", "Good", "Fair", "Poor"];

// Display labels for the stored (lowercase) category values.
export const PRODUCT_CATEGORY_LABELS = {
  furniture: "Furniture",
  "home-decor": "Home Decor",
  "kitchen-dining": "Kitchen & Dining",
  electronics: "Electronics",
  "tools-hardware": "Tools & Hardware",
  "lawn-garden": "Lawn & Garden",
  "clothing-shoes": "Clothing & Shoes",
  "kids-baby": "Kids & Baby",
  "toys-games": "Toys & Games",
  "sports-outdoors": "Sports & Outdoors",
  "books-media": "Books & Media",
  "collectibles-antiques": "Collectibles & Antiques",
  "jewelry-accessories": "Jewelry & Accessories",
  automotive: "Automotive",
  "pet-supplies": "Pet Supplies",
  "crafts-hobbies": "Crafts & Hobbies",
  "free-stuff": "Free Stuff",
  other: "Other",
};

export function categoryLabel(value) {
  if (!value) return "";
  return PRODUCT_CATEGORY_LABELS[value] || value.replace(/\b\w/g, char => char.toUpperCase());
}
