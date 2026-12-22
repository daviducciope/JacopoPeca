import { isAdminPath, isPreview } from "./storefront-traffic";
import { readStoredPreferences } from "./cookie-consent";
type Item = {
  productId: string;
  name: string;
  priceCents: number;
  qty: number;
};
type Tracker = Window & { gtag?: (...args: unknown[]) => void };
export function trackShop(
  event: "view_item" | "add_to_cart" | "begin_checkout" | "purchase",
  items: Item[],
  transaction?: string,
) {
  if (!items?.length || !readStoredPreferences()?.analytics || isAdminPath(location.pathname) || isPreview()) return;
  const send = () => {
    if (!readStoredPreferences()?.analytics || isAdminPath(location.pathname) || isPreview()) return;
    const gtag = (window as Tracker).gtag;
    if (!gtag) return;
    const id = "jp-purchase-" + transaction;
    try {
      if (transaction && sessionStorage.getItem(id)) return;
    } catch {}
    try {
      gtag("event", event, {
        currency: "EUR",
        value: items.reduce((sum, i) => sum + i.priceCents * i.qty, 0) / 100,
        ...(transaction ? { transaction_id: transaction } : {}),
        items: items.map((i) => ({
          item_id: i.productId,
          item_name: i.name,
          price: i.priceCents / 100,
          quantity: i.qty,
        })),
      });
      if (transaction) sessionStorage.setItem(id, "1");
    } catch {
      /* Tracking must never block checkout. */
    }
  };
  if ((window as Tracker).gtag) send();
  else window.addEventListener("jp-ga-ready", send, { once: true });
}
