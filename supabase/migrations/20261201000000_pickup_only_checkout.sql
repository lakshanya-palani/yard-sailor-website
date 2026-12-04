begin;

-- Pickup-only items (pickup on, shipping off) are arranged with the seller in
-- messages, so checkout refuses them before reserving anything. Same signature,
-- so existing grants on reserve_test_checkout_v2 carry over.
create or replace function public.reserve_test_checkout_v2(p_buyer uuid,p_products uuid[],p_request uuid,p_source text) returns uuid language plpgsql security definer set search_path='' as $$
begin
 if exists (select 1 from public.products p where p.id = any(p_products) and p.pickup is true and p.shipping is not true) then
  raise exception 'An item is pickup only. Message the seller to arrange it.';
 end if;
 return public.reserve_test_checkout_internal(p_buyer,p_products,p_request,p_source,2);
end $$;

commit;
