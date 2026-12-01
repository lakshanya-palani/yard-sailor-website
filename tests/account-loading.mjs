import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithOxc } from "vite";

const h = React.createElement;
const user = { id: "fixture-owner" };
const error = new Error("Fixture request failed");
const product = { id: "item", user_id: user.id, title: "Fixture item" };
const sale = { id: "sale", title: "Fixture yard sale", status: "upcoming" };
const search = { id: "search", name: "Fixture search", location_label: "Fixture place", distance_filter: "all" };
let state;

const context = {
  React, ...React,
  useAuth: () => ({ user }),
  useAsync: () => state.read,
  useOwnedRows: () => state.owned,
  useSaved: () => ({ userId: user.id, ids: new Set([product.id]) }),
  useConfirm: () => () => false,
  useToast: () => ({}),
  AccountLayout: ({ children }) => h("main", null, children),
  Button: ({ to, children }) => to ? h("a", { href: to }, children) : h("button", null, children),
  ProductCard: ({ product }) => h("article", null, product.title),
  ShopProductCard: ({ product }) => h("article", null, product.title),
  ListingCard: ({ title }) => h("article", null, title),
  Badge: ({ children }) => h("span", null, children),
  Checkbox: () => null,
  SaveButton: () => null,
  SaleStatusBadge: () => null,
  OwnerActions: () => null,
  MapPin: () => null,
  CalendarDays: () => null,
  formatDateTime: () => "",
};

async function component(path, name) {
  const source = (await readFile(new URL(`../${path}`, import.meta.url), "utf8"))
    .replace(/^import .*$/gm, "")
    .replace(/^export (?:default )?/gm, "");
  const { code } = await transformWithOxc(source, path, { jsx: { runtime: "classic" } });
  return vm.runInNewContext(`${code}\n${name}`, { ...context });
}

for (const name of ["Skeleton", "FormAlert", "StatusMessage"]) {
  context[name] = await component(`src/components/ui/${name}.jsx`, name);
}
context.CardGrid = await component("src/components/layout/CardGrid.jsx", "CardGrid");
context.ListingSkeletonGroup = await component("src/components/listing/ListingSkeleton.jsx", "ListingSkeletonGroup");

const cases = [
  {
    page: "SavedItems", key: "read", field: "data", item: { rows: [{ product_id: product.id, products: product }] }, empty: { rows: [] },
    title: product.title, skeleton: "listing-skeleton", label: "Loading saved items…", columns: /--cols-base:2;--cols-md:3;--cols-lg:4/,
  },
  {
    page: "MySavedSearches", key: "read", field: "data", item: [search], empty: [],
    title: search.name, skeleton: "saved-search-card", label: "Loading saved searches…", columns: /saved-searches-grid/,
  },
  {
    page: "MyPostings", key: "owned", field: "rows", item: [product], empty: [],
    title: product.title, skeleton: "listing-skeleton", label: "Loading your listings…", columns: /--cols-base:1;--cols-md:2;--cols-lg:3/,
  },
  {
    page: "MyYardSales", key: "owned", field: "rows", item: [sale], empty: [],
    title: sale.title, skeleton: "listing-skeleton", label: "Loading your yard sales…", columns: /--cols-base:1;--cols-lg:2/,
  },
];

for (const { page, key, field, item, empty, title, skeleton, label, columns } of cases) {
  const Page = await component(`src/pages/${page}.jsx`, page);
  const render = (phase) => {
    state = { [key]: { rows: [], reload: () => {}, ...phase } };
    return renderToStaticMarkup(h(Page));
  };

  const loading = render({ loading: true });
  assert.equal((loading.match(/role="status"/g) ?? []).length, 1, page);
  assert.ok(loading.includes(label) && loading.includes("aria-hidden=\"true\""), page);
  assert.ok(loading.includes(skeleton), page);
  assert.match(loading, columns, page);
  assert.doesNotMatch(loading, /No .* yet/, page);

  const populated = { [field]: item, user };
  const refresh = render({ ...populated, loading: true });
  assert.ok(refresh.includes(title) && !refresh.includes(label), page);
  assert.match(refresh, columns, page);

  const failedRefresh = render({ ...populated, error });
  assert.ok(failedRefresh.includes(title), page);
  assert.match(failedRefresh, /role="alert"/, page);

  const failedInitial = render({ error });
  assert.match(failedInitial, /role="alert"/, page);
  assert.doesNotMatch(failedInitial, /No .* yet/, page);
  assert.match(render({ [field]: empty, user }), /No .* yet/, page);
}

console.log("Account skeleton geometry and loading, refresh, empty, and error states passed.");
