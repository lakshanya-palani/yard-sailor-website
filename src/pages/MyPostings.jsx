import { useAuth } from "../context/useAuth";
import { useState } from "react";
import { AccountLayout } from "../components/layout/AccountLayout";
import { CardGrid } from "../components/layout/CardGrid";
import { ProductCard } from "../components/listing/ProductCard";
import { OwnerActions } from "../components/listing/OwnerActions";
import { ListingSkeletonGroup } from "../components/listing/ListingSkeleton";
import { FormAlert } from "../components/ui/FormAlert";
import { StatusMessage } from "../components/ui/StatusMessage";
import { Button } from "../components/ui/Button";
import { useOwnedRows } from "../hooks/useOwnedRows";
import { useToast } from "../hooks/useToast";
import { cancelProductPosting } from "../lib/productActions";
import "./AccountPages.css";

const COLUMNS = 3;

function MyPostings() {
  const { user } = useAuth();
  return <MyPostingsForUser key={user?.id || "signed-out"} />;
}

function MyPostingsForUser() {
  const { user, rows: products, loading, error, reload, setRows: setProducts } = useOwnedRows({
    table: "products",
    ownerColumn: "user_id",
    ownerLog: "Unable to load posting owner:",
    rowsLog: "Unable to load postings:",
  });
  const [cancellingId, setCancellingId] = useState(null);
  const toast = useToast();

  // Confirmation happens in <OwnerActions> (shared ConfirmDialog) before this runs.
  async function cancelPosting(product) {
    if (!user) return;

    setCancellingId(product.id);
    const { error: cancelError } = await cancelProductPosting(product.id, user.id);
    setCancellingId(null);

    if (cancelError) {
      toast.show(cancelError.message, { tone: "error" });
      return;
    }

    setProducts((items) => items.filter((item) => item.id !== product.id));
  }

  const postItem = <Button to="/post-sale">Post an item</Button>;
  return (
    <AccountLayout title="My listings" actions={products.length > 0 ? postItem : undefined}>
      {error && user && <FormAlert className="account-list-refresh-error" onRetry={reload}>Unable to refresh your listings.</FormAlert>}
      {loading && !user ? (
        <ListingSkeletonGroup columns={COLUMNS} count={3} seller={false} actions label="Loading your listings…" />
      ) : error && !user ? (
        <StatusMessage kind="error" title="Unable to load your listings." onRetry={reload} />
      ) : products.length === 0 ? (
        <StatusMessage title="No listings yet." action={postItem} />
      ) : (
        <CardGrid columns={COLUMNS}>
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              showSeller={false}
              showSave={false}
              headingLevel={2}
              actions={
                <OwnerActions
                  size="sm"
                  editTo={`/products/${product.id}/edit`}
                  onCancel={() => cancelPosting(product)}
                  busy={cancellingId === product.id}
                  confirm={{
                    title: "Cancel this posting?",
                    body: "Are you sure you want to cancel this posting? It will be removed from Yard Sailor.",
                    confirmLabel: "Cancel Posting",
                  }}
                />
              }
            />
          ))}
        </CardGrid>
      )}
    </AccountLayout>
  );
}

export default MyPostings;
