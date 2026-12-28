// frontend/src/shells/modern-wms/PurchaseLabelPanel.jsx
//
// ShipEngine Elements "Label Workflow" for one shipment, presented as a
// drawer that slides in from the right over a dimmed page. The workflow shows
// the right step for the shipment: Purchase Label when it has no label,
// Shipment Summary when it has one, and Void Label from the summary.
// https://docs.shipstation.com/apis/shipengine/docs/elements/label-workflow/label-workflow
//
// The Elements docs describe no drawer/modal variant, so the drawer is our own
// wrapper around LabelWorkflow.Element.
import { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import { X } from "lucide-react";
import { ElementsProvider, LabelWorkflow } from "@shipengine/elements";
import { api } from "../../services/api";
import { useFreshElementsContainer } from "./useFreshElementsContainer";

// Same accent color as the Account Settings page (tailwind `link-blue`).
const elementsThemeConfig = {
  palette: {
    primary: {
      main: "#00529B",
    },
  },
};

// Services hidden from the Service dropdown and the rates list. This is a
// deny-list keyed by the carrier_code that the RATES RESPONSE returns (not
// carrier_id): Elements has no allow-list, and the match is an exact string
// comparison, so a wrong key silently hides nothing.
// Shape: { carrier_code: [service_code, ...] }.
//
// Verified from rates responses: USPS rates come back with carrier_code "usps"
// (not "stamps_com"), and UPS rates with "ups".
// NOT yet verified against a rates response: "fedex".
const DISABLED_SHIPPING_SERVICES = {
  // The GlobalPost service is hidden only where it is offered on the USPS
  // account. GlobalPost's own carrier account is left alone.
  usps: [
    "usps_first_class_mail",
    "usps_media_mail",
    "usps_parcel_select",
    "globalpost_parcel_select_smart_saver",
  ],
  ups: [
    "ups_next_day_air_early_am",
    "ups_next_day_air",
    "ups_standard",
    "ups_express",
    "ups_express_plus",
    "ups_express_noon",
  ],
  fedex: [
    "fedex_3_day_freight",
    "fedex_2_day_freight",
    "fedex_1_day_freight",
    "fedex_first_overnight_freight",
    "fedex_first",
    "fedex_priority",
    "fedex_priority_express_freight",
    "fedex_priority_freight",
    "fedex_priority_express",
  ],
  globalpost: ["gde_ground_advantage_domestic", "gde_priority_mail_domestic"],
};

// Passed on LabelWorkflow.Element itself (its `features` prop goes straight to
// the Purchase Label step), rather than through the ElementsProvider features.
const labelWorkflowFeatures = {
  disabledShippingServices: DISABLED_SHIPPING_SERVICES,
};

// Global features cannot be overridden per element. poweredByShipEngine
// controls the "Powered by ShipEngine" footer logo.
const elementsFeatures = {
  globalFeatures: {
    poweredByShipEngine: false,
  },
};

// Pin the Elements locale. When no locale is passed, ElementsProvider falls
// back to navigator.language. In a browser set to en-GB that produced a
// day-first ship date ("28/12/2026") in the Label Workflow, which showed
// "Invalid Date" and left the first Calculate Rates click with no rates.
const ELEMENTS_LOCALE = "en-US";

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

  // LabelWorkflow takes an object (not a string) to identify the shipment.
  const multiplexedId = useMemo(() => ({ shipmentId }), [shipmentId]);

  // A new container per account/shipment, so a previous shipment's shadow DOM
  // is never reused.
  const [wrapperRef, container] = useFreshElementsContainer(
    true,
    `${accountId}:${shipmentId}`,
  );

  // Slide-in: mount off-screen, then move on screen on the next frame.
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setIsOpen(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Escape closes the drawer; the page behind it does not scroll while open.
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60]">
      {/* Backdrop: click to close. */}
      <div
        className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${
          isOpen ? "opacity-100" : "opacity-0"
        }`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/*
        The slide-in uses an inline transform that goes back to "none" once the
        drawer is open. Do not use Tailwind's translate-x-0 here: it leaves a
        transform on the panel, and a transformed ancestor changes how
        position: fixed descendants (such as the Elements dropdown lists) are
        placed, so the lists appear shifted and clipped on wide windows.
      */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-label-title"
        className="absolute right-0 top-0 h-full w-full max-w-3xl bg-white shadow-2xl flex flex-col transition-transform duration-300 ease-out"
        style={{ transform: isOpen ? "none" : "translateX(100%)" }}
      >
        <div className="flex justify-between items-center px-6 py-4 border-b border-gray-200">
          <div>
            <h2
              id="purchase-label-title"
              className="text-xl font-bold text-gray-800"
            >
              Label
            </h2>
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

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div ref={wrapperRef} />

          {container && (
            <ElementsProvider
              key={`${accountId}:${shipmentId}`}
              getToken={getToken}
              container={container}
              locale={ELEMENTS_LOCALE}
              themeConfig={elementsThemeConfig}
              features={elementsFeatures}
              onError={(err) => console.error("[ShipEngine Elements]", err)}
            >
              <LabelWorkflow.Element
                multiplexedId={multiplexedId}
                features={labelWorkflowFeatures}
                onLabelCreateSuccess={() => {
                  console.log("[ShipEngine Elements] label created", {
                    shipmentId,
                  });
                  onLabelCreated();
                }}
                onVoidLabelSuccess={() => {
                  console.log("[ShipEngine Elements] label voided", {
                    shipmentId,
                  });
                  onLabelCreated();
                }}
              />
            </ElementsProvider>
          )}
        </div>
      </aside>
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
