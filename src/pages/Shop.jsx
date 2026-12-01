import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AdvertisementLayout from "../components/AdvertisementLayout";
import ShopProductCard from "../components/ShopProductCard";
import { CardGrid } from "../components/layout/CardGrid";
import { PageHeader } from "../components/layout/PageHeader";
import { PageShell } from "../components/layout/PageShell";
import { ListingSkeletonGroup } from "../components/listing/ListingSkeleton";
import { Button } from "../components/ui/Button";
import { CategorySelect } from "../components/ui/CategorySelect";
import { ConditionSelect } from "../components/ui/ConditionSelect";
import { Field } from "../components/ui/Field";
import { PriceInput } from "../components/ui/PriceInput";
import { SelectField } from "../components/ui/SelectField";
import { StatusMessage } from "../components/ui/StatusMessage";
import { useAsync } from "../hooks/useAsync";
import { fetchProfilesByIds } from "../lib/profiles";
import { supabase } from "../lib/supabase";
import "./Shop.css";

const PAGE_SIZE = 24;
const EMPTY_RESULTS = { products: [], sellers: {}, count: 0, hasMore: false, page: -1 };
const NUMBER_INPUT_VALUE = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i;

function readPriceBound(raw) {
  if (raw === "") return { value: "", amount: null, error: "" };

  const amount = Number(raw);
  const canDisplay = NUMBER_INPUT_VALUE.test(raw) && Number.isFinite(amount);
  return {
    value: canDisplay ? raw : "",
    amount: canDisplay && amount >= 0 ? amount : null,
    error: !canDisplay || amount < 0 ? "Enter a price of 0 or more." : "",
  };
}

async function loadShopPage({ search, sort, condition, category, min, max }, page, previous) {
  let query = supabase.from("products")
    .select("id,title,description,price,image_urls,user_id,created_at,brand,condition,pickup,shipping", { count: "exact" });
  if (search.trim()) {
    const term = search.trim().replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    query = query.or(`title.ilike."%${term}%",description.ilike."%${term}%"`);
  }
  if (condition) query = query.eq("condition", condition);
  if (category) query = query.eq("category", category);
  if (min !== null) query = query.gte("price", min);
  if (max !== null) query = query.lte("price", max);

  const offset = page * PAGE_SIZE;
  const { data, error, count } = await query
    .order(sort === "price-low" || sort === "price-high" ? "price" : "created_at", { ascending: sort === "price-low" })
    .order("id", { ascending: true })
    .range(offset, offset + PAGE_SIZE - 1);
  if (error) throw error;

  const rows = data || [];
  const knownSellers = previous.sellers;
  const sellerIds = rows.map(product => product.user_id).filter(id => id && !Object.hasOwn(knownSellers, id));
  const newSellers = await fetchProfilesByIds(sellerIds, { errorLog: "Unable to load shop sellers:" });
  const productsById = new Map(previous.products.map(product => [product.id, product]));
  for (const row of rows) productsById.set(row.id, row);

  return {
    products: [...productsById.values()],
    sellers: { ...knownSellers, ...newSellers },
    count: count ?? productsById.size,
    hasMore: rows.length === PAGE_SIZE && (count == null || offset + PAGE_SIZE < count),
    page,
  };
}

function ShopResults({ filters }) {
  const [{ page, previous }, setRequest] = useState({ page: 0, previous: EMPTY_RESULTS });
  const { data: results = EMPTY_RESULTS, loading, error, reload } = useAsync(
    () => loadShopPage(filters, page, previous), [page],
  );
  const { products, sellers, count, hasMore } = results;
  const pending = !error && (loading || results.page !== page);

  if (page === 0 && pending) return <ListingSkeletonGroup count={8} label="Loading products…" />;
  if (page === 0 && error) {
    return <StatusMessage kind="error" title="Unable to load products" onRetry={reload} />;
  }

  function loadMore() {
    if (pending) return;
    if (error) reload();
    else setRequest({ page: page + 1, previous: results });
  }

  const moreLabel = pending ? "Loading more…" : error ? "Retry loading more" : "Load more";

  return (
    <>
      <p className="shop-count" role="status">
        {count} {count === 1 ? "result" : "results"}
        {products.length > 0 && products.length < count && ` · Showing ${products.length}`}
      </p>
      {products.length === 0 ? (
        <StatusMessage title="No products found"><p>Try changing your search or filters.</p></StatusMessage>
      ) : (
        <CardGrid columns={{ base: 2, md: 3, lg: 4 }}>
          {products.map(product => <ShopProductCard key={product.id} product={product} seller={sellers[product.user_id]} />)}
        </CardGrid>
      )}
      {(hasMore || error) && (
        <div className="shop-pagination">
          {error && <p role="alert">Unable to load more products.</p>}
          <Button variant="secondary" aria-disabled={pending || undefined} aria-busy={pending || undefined} onClick={loadMore}>
            {moreLabel}
          </Button>
        </div>
      )}
    </>
  );
}

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get("q") ?? searchParams.get("search") ?? "";
  const sort = searchParams.get("sort") || "newest";
  const condition = searchParams.get("condition") || "";
  const category = searchParams.get("category") || "";
  const min = searchParams.get("min") || "";
  const max = searchParams.get("max") || "";
  const minPrice = readPriceBound(min);
  const maxPrice = readPriceBound(max);
  const invertedRange = minPrice.amount !== null && maxPrice.amount !== null && minPrice.amount > maxPrice.amount;
  const maxPriceError = maxPrice.error || (invertedRange ? "Max price must be at least the min price." : "");
  const filters = { search, sort, condition, category, min: minPrice.amount, max: maxPrice.amount };
  const [catalogVersion, setCatalogVersion] = useState(0);
  const hasFilters = Boolean(search || sort !== "newest" || condition || category || min || max);

  useEffect(() => {
    const reloadCatalog = () => setCatalogVersion(version => version + 1);
    window.addEventListener("yardSailorProductsUpdated", reloadCatalog);
    return () => window.removeEventListener("yardSailorProductsUpdated", reloadCatalog);
  }, []);

  function updateFilter(name, value) {
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    }, { replace: true });
  }

  return (
    <AdvertisementLayout>
      <PageShell>
        <PageHeader title="Shop" />
        {search.trim() && <p className="shop-search-term">Search results for “{search.trim()}”</p>}
        <fieldset className="shop-controls">
          <legend className="sr-only">Product filters</legend>
          <Field label="Sort">
            <SelectField value={sort} onChange={event => updateFilter("sort", event.target.value)}>
              <option value="newest">Newest</option>
              <option value="price-low">Price: low to high</option>
              <option value="price-high">Price: high to low</option>
            </SelectField>
          </Field>
          <Field label="Condition">
            <ConditionSelect allowAll value={condition} onChange={event => updateFilter("condition", event.target.value)} />
          </Field>
          <Field label="Category">
            <CategorySelect allowAll value={category} onChange={event => updateFilter("category", event.target.value)} />
          </Field>
          <Field label="Min price" error={minPrice.error}>
            <PriceInput value={minPrice.value} onChange={event => updateFilter("min", event.target.value)} />
          </Field>
          <Field label="Max price" error={maxPriceError}>
            <PriceInput value={maxPrice.value} onChange={event => updateFilter("max", event.target.value)} />
          </Field>
          <Button variant="ghost" disabled={!hasFilters} onClick={() => setSearchParams({})}>
            {search ? "Clear search and filters" : "Reset filters"}
          </Button>
        </fieldset>
        {!minPrice.error && !maxPriceError && <ShopResults key={JSON.stringify([filters, catalogVersion])} filters={filters} />}
      </PageShell>
    </AdvertisementLayout>
  );
}
