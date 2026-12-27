// frontend/src/shells/modern-wms/PurchaseLabelPanel.jsx
//
// ShipEngine Elements "Purchase Label" workflow for one shipment. The same
// element also lets the seller view tracking and void a purchased label.
// https://docs.shipstation.com/apis/shipengine/docs/elements/label-workflow/purchase-label
import { useCallback, useState } from "react";
import PropTypes from "prop-types";
import { X } from "lucide-react";
import { ElementsProvider, PurchaseLabel } from "@shipengine/elements";
import { api } from "../../services/api";
import { themeConfig } from "./themeConfig";
import { useFreshElementsContainer } from "./useFreshElementsContainer";

// Same accent color as the Account Settings page (tailwind `link-blue`).
const elementsThemeConfig = {
  palette: {
    primary: {
      main: "#00529B",
    },
  },
};

function PurchaseLabelPanel({
  accountId,
  shipmentId,
  onLabelCreated,
  onClose,
}) {
  // Fetch fresh each call so ElementsProvider can refetch once the
  // short-lived JWT expires.
  const getToken = useCallback(
    () => api.getElementsToken(accountId),
    [accountId],
  );

  // A new container per account/shipment, so a previous shipment's shadow DOM
  // is never reused.
  const [wrapperRef, container] = useFreshElementsContainer(
    true,
    `${accountId}:${shipmentId}`,
  );
  const [message, setMessage] = useState(null);

  return (
    <div
      className={`${themeConfig.colors.cardBg} mb-6 p-6 rounded-lg shadow-sm border border-gray-100`}
    >
      <div className="flex justify-between items-center mb-4">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Label</h2>
          <p className="text-gray-500 mt-1 text-sm">
            Shipment <span className="font-mono">{shipmentId}</span>
          </p>
        </div>
        <button
          onClick={onClose}
          className="inline-flex items-center px-3 py-2 rounded-md text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50"
          title="Close"
        >
          <X size={16} className="mr-1" />
          Close
        </button>
      </div>

      {message && (
        <div className="mb-4 bg-red-50 text-red-700 p-3 rounded-md border border-red-200 text-sm">
          <strong>Error:</strong> {message}
        </div>
      )}

      <div ref={wrapperRef} />

      {container && (
        <ElementsProvider
          key={`${accountId}:${shipmentId}`}
          getToken={getToken}
          container={container}
          themeConfig={elementsThemeConfig}
          onError={(err) => console.error("[ShipEngine Elements]", err)}
        >
          <PurchaseLabel.Element
            shipmentId={shipmentId}
            onLabelCreateSuccess={() => {
              console.log("[ShipEngine Elements] label created", {
                shipmentId,
              });
              setMessage(null);
              onLabelCreated();
            }}
            onLabelCreateFailure={(err) => {
              console.error("[ShipEngine Elements] label create failed", err);
              setMessage("The label could not be purchased.");
            }}
          />
        </ElementsProvider>
      )}
    </div>
  );
}

PurchaseLabelPanel.propTypes = {
  accountId: PropTypes.string.isRequired,
  shipmentId: PropTypes.string.isRequired,
  onLabelCreated: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default PurchaseLabelPanel;
