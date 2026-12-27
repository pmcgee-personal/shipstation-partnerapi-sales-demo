import PropTypes from "prop-types";
import { Loader2, Trash2 } from "lucide-react";

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-800",
  processing: "bg-blue-100 text-blue-800",
  label_purchased: "bg-green-100 text-green-800",
  cancelled: "bg-gray-100 text-gray-700",
};

const formatStatus = (status) =>
  status ? status.replace(/_/g, " ") : "unknown";

const formatShipTo = (order) => {
  const place = [order.ship_to_city, order.ship_to_state, order.ship_to_country]
    .filter(Boolean)
    .join(", ");
  return [order.ship_to_name, place].filter(Boolean).join(" - ") || "-";
};

function TrackingCell({ order }) {
  if (order.tracking_number) {
    return (
      <span className="font-mono text-xs text-gray-800">
        {order.tracking_number}
      </span>
    );
  }
  if (order.label_status === "voided") {
    return <span className="text-gray-500">Voided</span>;
  }
  return <span className="text-gray-400">-</span>;
}

TrackingCell.propTypes = {
  order: PropTypes.object.isRequired,
};

function OrdersTable({
  orders = [],
  isLoading = false,
  selectedShipmentId = null,
  onSelect,
  onDelete = null,
}) {
  if (isLoading) {
    return (
      <div className="mt-6 border border-dashed border-gray-300 rounded-lg p-8 text-center bg-gray-50">
        <p className="text-gray-500 flex items-center justify-center">
          <Loader2
            data-testid="loader"
            className="animate-spin text-blue-600 h-4 w-4 mr-2"
          />
          Loading orders...
        </p>
      </div>
    );
  }

  const columns = ["Shipment ID", "Status", "Ship To", "Tracking"];
  // The delete column only exists when the parent supplies a handler.
  const columnCount = columns.length + (onDelete ? 1 : 0);

  return (
    <div className="mt-6 bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gray-50">
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                scope="col"
                className="px-6 py-3.5 text-left text-sm font-semibold text-gray-700"
              >
                {column}
              </th>
            ))}
            {onDelete && (
              <th scope="col" className="px-6 py-3.5 w-16">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {orders.length === 0 ? (
            <tr>
              <td
                colSpan={columnCount}
                className="px-6 py-12 text-center text-gray-500 text-sm"
              >
                No orders yet. Click the button above to create one.
              </td>
            </tr>
          ) : (
            orders.map((order) => {
              const isSelected = order.shipment_id === selectedShipmentId;
              return (
                <tr
                  key={order.shipment_id}
                  tabIndex={0}
                  onClick={() => onSelect(order.shipment_id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") onSelect(order.shipment_id);
                  }}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? "bg-blue-50" : "hover:bg-gray-50"
                  }`}
                >
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {order.shipment_id}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    <span
                      className={`px-2.5 py-0.5 inline-flex text-xs leading-5 font-semibold rounded-full capitalize ${
                        STATUS_STYLES[order.shipment_status] ||
                        "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {formatStatus(order.shipment_status)}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {formatShipTo(order)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    <TrackingCell order={order} />
                  </td>
                  {onDelete && (
                    <td className="px-6 py-4 whitespace-nowrap text-right">
                      <button
                        type="button"
                        title="Delete shipment"
                        aria-label={`Delete shipment ${order.shipment_id}`}
                        // The row opens the drawer on click/Enter; keep the
                        // delete button from triggering that as well.
                        onClick={(event) => {
                          event.stopPropagation();
                          onDelete(order.shipment_id);
                        }}
                        onKeyDown={(event) => event.stopPropagation()}
                        className="p-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

OrdersTable.propTypes = {
  orders: PropTypes.arrayOf(PropTypes.object),
  isLoading: PropTypes.bool,
  selectedShipmentId: PropTypes.string,
  onSelect: PropTypes.func.isRequired,
  onDelete: PropTypes.func,
};

export default OrdersTable;
