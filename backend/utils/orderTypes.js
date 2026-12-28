/**
 * Order-type registry for the Shipping page.
 *
 * Each entry describes one kind of order the UI can create. To add a new type
 * (e.g. US international), add an entry below with a unique id and a
 * buildShipment() function -- no handler or frontend changes are needed. The
 * UI reads the list from GET /api/order-types.
 *
 * buildShipment({ warehouse }) returns ONE shipment object for the
 * POST /v2/shipments `shipments` array. `warehouse` is the seller account's
 * default warehouse (GET /v1/warehouses), because warehouse ids are specific to
 * each demo account and cannot be hardcoded.
 *
 * The sample data below contains no real people or addresses: the recipient is
 * a placeholder and the ship-to is an existing ShipStation office address
 * already used elsewhere in this demo.
 */

// The recipient is stored in the standardized (USPS-cleaned) form that the
// Elements label workflow's address validation returns: upper case, no
// punctuation, ZIP+4. If we send the un-cleaned form, Elements marks the
// address "(modified)" on first open and saves a cleaned copy with a PUT
// before it will rate. Sending the cleaned form up front avoids that step.
const DEMO_RECIPIENT = {
  name: "DEMO RECIPIENT",
  phone: "5551234567",
  email: "demo-recipient@example.com",
  company_name: "",
  address_line1: "1990 E GRAND AVE",
  address_line2: "",
  address_line3: null,
  city_locality: "EL SEGUNDO",
  state_province: "CA",
  postal_code: "90245-5013",
  country_code: "US",
  address_residential_indicator: "no",
};

// Midnight UTC, `days` from now -- keeps sample ship-by/deliver-by dates from
// going stale.
const daysFromNow = (days) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
};

// Maps a v1 warehouse address onto the v2 shipment address shape.
const toShipmentAddress = (address) => ({
  name: address.name,
  phone: address.phone,
  email: address.email || null,
  company_name: address.company_name || "",
  address_line1: address.address_line1,
  address_line2: address.address_line2 || "",
  address_line3: address.address_line3 || null,
  city_locality: address.city_locality,
  state_province: address.state_province,
  postal_code: address.postal_code,
  country_code: address.country_code,
  address_residential_indicator: address.address_residential_indicator || "no",
});

const ORDER_TYPES = {
  us_domestic: {
    id: "us_domestic",
    label: "US Domestic Order",
    description: "Single-package order shipped within the United States.",
    buildShipment({ warehouse }) {
      const returnAddress =
        warehouse.return_address || warehouse.origin_address;
      return {
        create_sales_order: true,
        // Not unique-enforced by ShipStation, but handy to tell demo orders apart.
        shipment_number: `ORDER-${Date.now().toString().slice(-6)}`,
        ship_by_date: daysFromNow(3),
        deliver_by_date: daysFromNow(10),
        // The Purchase Label element only opens shipments in "pending" status
        // for buying; keep new orders pending.
        shipment_status: "pending",
        ship_to: { ...DEMO_RECIPIENT },
        warehouse_id: warehouse.warehouse_id,
        return_to: toShipmentAddress(returnAddress),
        is_return: false,
        confirmation: "none",
        customs: null,
        insurance_provider: "none",
        tags: [],
        packages: [
          {
            package_code: "package",
            weight: { value: 2.0, unit: "ounce" },
            dimensions: {
              unit: "inch",
              length: 10.0,
              width: 10.0,
              height: 10.0,
            },
            insured_value: { currency: "usd", amount: 0.0 },
            label_messages: {
              reference1: null,
              reference2: null,
              reference3: null,
            },
          },
        ],
        total_weight: { value: 2.0, unit: "ounce" },
        items: [
          {
            quantity: 1,
            name: "Blue Silk Tuxedo",
            sku: "TEST-BST",
            weight: { value: 5.0, unit: "ounce" },
            unit_price: 99.99,
            tax_amount: 2.5,
            shipping_amount: 5.0,
            inventory_location: "Aisle 1, Bin 7",
            options: [{ name: "Size", value: "Large" }],
          },
        ],
        notes_from_buyer: "Please ship as soon as possible!",
        notes_for_gift: "Thank you!",
        is_gift: true,
        amount_paid: { currency: "usd", amount: 218.73 },
        shipping_paid: { currency: "usd", amount: 10.0 },
        tax_paid: { currency: "usd", amount: 5.0 },
      };
    },
  },
};

/**
 * @param {string} id - Order type id
 * @returns {object|null} The registry entry, or null if unknown
 */
function getOrderType(id) {
  return Object.prototype.hasOwnProperty.call(ORDER_TYPES, id)
    ? ORDER_TYPES[id]
    : null;
}

/**
 * Public view of the registry (no builder functions) for the UI.
 * @returns {Array<{id: string, label: string, description: string}>}
 */
function listOrderTypes() {
  return Object.values(ORDER_TYPES).map(({ id, label, description }) => ({
    id,
    label,
    description,
  }));
}

module.exports = { ORDER_TYPES, getOrderType, listOrderTypes };
