// frontend/src/shells/modern-wms/ShippingPage.jsx
//
// Orders grid + Label Workflow drawer. Orders are created from the
// backend's order-type registry (backend/utils/orderTypes.js): with one type
// the button creates it directly; with several it becomes a dropdown, so
// adding a type needs no change here.
import { useState, useEffect, useCallback, useRef } from "react";
import PropTypes from "prop-types";
import { ChevronDown, Info, Loader2, Plus, RefreshCw } from "lucide-react";
import { api } from "../../services/api";
import { themeConfig } from "./themeConfig";
import OrdersTable from "../../components/OrdersTable";
import PurchaseLabelPanel from "./PurchaseLabelPanel";

function ShippingPage({ activeAccountId }) {
  const [orders, setOrders] = useState([]);
  const [orderTypes, setOrderTypes] = useState([]);
  // Start in the loading state when an account is already selected; the
  // parent remounts this page (key) when the account changes.
  const [isLoading, setIsLoading] = useState(Boolean(activeAccountId));
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState(null);
  const [selectedShipmentId, setSelectedShipmentId] = useState(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Only sets state after an await. Callers that want the spinner set
  // isLoading first.
  const loadAll = useCallback(async () => {
    try {
      const [ordersData, typesData] = await Promise.all([
        api.listOrders(activeAccountId),
        api.listOrderTypes(),
      ]);
      setOrders(ordersData);
      setOrderTypes(typesData);
    } catch (err) {
      console.error("Failed to load orders:", err);
      setError(err.message || "Failed to load orders.");
    } finally {
      setIsLoading(false);
    }
  }, [activeAccountId]);

  useEffect(() => {
    if (!activeAccountId) return;
    const load = async () => {
      await loadAll();
    };
    load();
  }, [activeAccountId, loadAll]);

  // Close the order-type dropdown on outside click.
  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isMenuOpen]);

  const mergeOrder = (updated) => {
    setOrders((prev) =>
      prev.map((order) =>
        order.shipment_id === updated.shipment_id ? updated : order,
      ),
    );
  };

  // Re-sync one order from ShipStation (status, label, tracking).
  const refreshOne = async (shipmentId) => {
    try {
      mergeOrder(await api.refreshOrder(activeAccountId, shipmentId));
    } catch (err) {
      console.error("Failed to refresh order:", err);
      setError(err.message || "Failed to refresh order.");
    }
  };

  // Opening/closing the label panel. When the panel moves away from a
  // shipment, refresh it so the grid shows its latest label state.
  const selectOrder = (nextShipmentId) => {
    const previous = selectedShipmentId;
    setSelectedShipmentId(nextShipmentId);
    if (previous && previous !== nextShipmentId) refreshOne(previous);
  };

  const handleCreate = async (orderTypeId) => {
    setIsMenuOpen(false);
    setIsCreating(true);
    setError(null);
    try {
      const order = await api.createOrder(activeAccountId, orderTypeId);
      setOrders((prev) => [order, ...prev]);
      setSelectedShipmentId(order.shipment_id);
    } catch (err) {
      console.error("Order creation failed:", err);
      setError(err.message || "Failed to create order.");
    } finally {
      setIsCreating(false);
    }
  };

  // Removes the order from this demo's table only. The shipment and any label
  // are left untouched in ShipStation.
  const handleDelete = async (shipmentId) => {
    const confirmed = window.confirm(
      `Delete shipment ${shipmentId} from this demo?\n\nThe shipment and any label in ShipStation are not changed.`,
    );
    if (!confirmed) return;

    setError(null);
    try {
      await api.deleteOrder(activeAccountId, shipmentId);
      setOrders((prev) =>
        prev.filter((order) => order.shipment_id !== shipmentId),
      );
      // Close the panel without refreshing: the order no longer exists.
      setSelectedShipmentId((current) =>
        current === shipmentId ? null : current,
      );
    } catch (err) {
      console.error("Order delete failed:", err);
      setError(err.message || "Failed to delete order.");
    }
  };

  const handleReload = () => {
    setError(null);
    setIsLoading(true);
    loadAll();
  };

  if (!activeAccountId) {
    return (
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 flex items-center space-x-4">
        <Info className="text-blue-500 w-8 h-8" />
        <div>
          <h3 className="font-bold text-blue-800">No Demo Account Selected</h3>
          <p className="text-blue-700 text-sm">
            Please select a demo account from the control bar at the top of the
            page to begin.
          </p>
        </div>
      </div>
    );
  }

  const hasSingleType = orderTypes.length === 1;
  const newOrderDisabled = isCreating || isLoading || orderTypes.length === 0;
  const newOrderClasses = `inline-flex shrink-0 items-center justify-center px-5 py-2.5 rounded-md font-semibold text-sm transition-colors ${themeConfig.colors.primaryButtonBg} ${themeConfig.colors.primaryButtonText} ${themeConfig.colors.primaryButtonHover} disabled:opacity-50 disabled:cursor-not-allowed`;

  return (
    <div>
      {error && (
        <div className="mb-6 bg-red-50 text-red-700 p-3 rounded-md border border-red-200 text-sm">
          <strong>Error:</strong> {error}
        </div>
      )}

      {selectedShipmentId && (
        <PurchaseLabelPanel
          accountId={activeAccountId}
          shipmentId={selectedShipmentId}
          onLabelCreated={() => refreshOne(selectedShipmentId)}
          onClose={() => selectOrder(null)}
        />
      )}

      <div
        className={`${themeConfig.colors.cardBg} p-6 rounded-lg shadow-sm border border-gray-100`}
      >
        <div className="flex justify-between items-center mb-2">
          <h2 className="text-xl font-bold text-gray-800">Orders</h2>
          <div className="flex space-x-3">
            <button
              onClick={handleReload}
              disabled={isLoading || isCreating}
              className={`inline-flex items-center justify-center px-3 py-2.5 rounded-md font-medium text-sm transition-colors border border-gray-200 text-gray-600 hover:bg-gray-50 ${
                isLoading ? "opacity-50 cursor-not-allowed" : ""
              }`}
              title="Reload orders"
            >
              <RefreshCw
                size={16}
                className={isLoading ? "animate-spin" : ""}
              />
            </button>

            <div className="relative" ref={menuRef}>
              <button
                onClick={() =>
                  hasSingleType
                    ? handleCreate(orderTypes[0].id)
                    : setIsMenuOpen((prev) => !prev)
                }
                disabled={newOrderDisabled}
                className={newOrderClasses}
              >
                {isCreating ? (
                  <>
                    <Loader2 size={16} className="animate-spin mr-2" />
                    Creating...
                  </>
                ) : (
                  <>
                    <Plus size={16} className="mr-2" />
                    {hasSingleType ? `New ${orderTypes[0].label}` : "New Order"}
                    {!hasSingleType && (
                      <ChevronDown size={14} className="ml-2 opacity-70" />
                    )}
                  </>
                )}
              </button>

              {isMenuOpen && !hasSingleType && (
                <div className="absolute right-0 top-full mt-1 w-64 bg-white border border-gray-200 rounded-md shadow-lg py-1 z-10">
                  {orderTypes.map((type) => (
                    <button
                      key={type.id}
                      className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                      onClick={() => handleCreate(type.id)}
                    >
                      {type.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <OrdersTable
          orders={orders}
          isLoading={isLoading}
          selectedShipmentId={selectedShipmentId}
          onSelect={selectOrder}
          onDelete={handleDelete}
        />
      </div>
    </div>
  );
}

ShippingPage.propTypes = {
  activeAccountId: PropTypes.string,
};

export default ShippingPage;
