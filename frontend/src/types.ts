// Shapes returned by the backend (see backend/routers/*.py).
import type { Unit } from "@/src/units";

export type Product = {
  id: string; sku: string; name: string; botanical_name: string;
  category_id: string | null; category: string; gst_percent: number;
  selling_price: number; cost_price?: number; // cost only for the owner (and workers with reports)
  unit: Unit; // what it is sold in (src/units.ts)
  stock: number; min_stock: number; low_stock: boolean; out_of_stock: boolean;
  supplier: string; notes: string; library_id: string | null;
  other_names?: string[]; // the owner's other names for it (searchable, and matched in scans)
  photo_path: string | null; image_path: string | null; image_source: "own" | "library" | null;
  created_at: string;
};

export type StockEntry = {
  id: string; change: number; new_stock: number; type: "initial" | "sale" | "adjustment" | "purchase" | "bill_cancel" | "bill_correct";
  reason: string; bill?: string; // bill_cancel / bill_correct: the bill's number
  by?: { id: string; name: string }; created_at: string;
};

export type LibraryEntry = {
  id: string; name: string; name_hi: string; botanical: string; default_category: string;
  image_path: string | null; image_status: "new" | "live" | "none" | null; source: "seed" | "shop";
};

export type Category = { id: string; name: string; gst_percent: number; product_count?: number };

export type InvoiceLine = {
  product_id: string | null; name: string; quantity: number; price: number; gst_percent: number;
  unit?: Unit; // none on bills made before units existed
  list_price?: number; // the shop price, kept when this bill gave a different price
  short_qty?: number; // how much of this line was not in stock (the owner billed it anyway)
  discount?: number; // rupees off the whole line (none without one); amount is after it
  amount: number; net: number; tax: number;
};

export type Invoice = {
  id: string; invoice_number: string; items: InvoiceLine[];
  subtotal: number; discount: number; grand_total: number; // discount = the order's, in rupees
  discount_percent?: number; items_discount?: number; // none without them, and on bills made before them
  gst_breakup: { rate: number; taxable: number; tax: number }[]; gst_total: number;
  payment_method: "Cash" | "UPI" | "Card" | "Credit"; customer_id: string | null; customer_name: string; customer_phone: string;
  paid_amount?: number; credit_amount?: number; // part or all on credit (none when paid in full)
  customer_address?: string; // as it was when billed; none on bills made before addresses were kept
  upi_id?: string; // UPI bills: the shop's UPI ID it was paid to
  shop?: { name: string; address: string; phone: string }; // the shop today (single bill only)
  created_by: { id: string; name: string }; created_at: string;
  gst_removed?: boolean;
  // Correcting or cancelling (the owner, until correct_until). A cancelled bill counts nowhere; a correction is a new
  // bill that replaces the old one (none of these on servers before corrections existed).
  status?: "Paid" | "Cancelled";
  correct_until?: string;
  cancelled_at?: string; cancelled_by?: { id: string; name: string }; cancel_reason?: string;
  replaced_by?: BillRef; replaces?: BillRef; corrected_by?: { id: string; name: string };
};

export type BillRef = { id: string; invoice_number: string };

export type Customer = {
  id: string; name: string; phone: string; email: string; address: string; notes: string;
  total_purchases: number; purchase_count: number; last_purchase_at?: string; created_at: string;
  outstanding?: number; // what the customer owes (credit); below 0: the shop owes them (an advance)
};

// One change to what a customer owes: a credit bill (+), a payment (-), the opening balance, a cancelled or corrected
// bill taking its credit back (-). balance = what they owed after it.
export type LedgerEntry = {
  id: string; type: "opening" | "sale" | "payment" | "cancel" | "correct"; amount: number; balance: number; created_at: string;
  bill?: BillRef; method?: "Cash" | "UPI" | "Card"; note?: string; by?: { id: string; name: string };
};

export type Supplier = {
  id: string; name: string; phone: string; gstin: string; address: string; notes: string; created_at: string;
  bills: number; total: number; last_bill_at: string | null;
};

export type Purchase = {
  id: string; supplier: string; supplier_id: string; invoice_number: string; date: string; total: number;
  image_paths: string[]; created_at: string;
  items: { name: string; quantity: number; purchase_price: number; product_id: string | null }[];
};

export type Business = {
  id: string; name: string; address: string; phone: string; gst_registered: boolean; gstin: string;
  upi_id: string; logo_path: string | null; footer_note: string; onboarding_done: boolean;
  profit_percent?: number; // markup on cost for new products (60 when never set)
  upi_ids?: UpiEntry[]; default_upi?: string | null; // upi_id is the default's (all a server before the list sends)
  whatsapp_bill?: boolean; // open WhatsApp with the bill as soon as it is made (on when missing)
};

export type UpiEntry = { id: string; upi_id: string; label: string };

export type Worker = {
  id: string; name: string; phone: string; active: boolean;
  permissions: { sell: boolean; stock: boolean; customers: boolean; reports: boolean }; last_login_at: string | null;
};
