describe("Shipping Page", () => {
  const account = {
    account_id: "test-account-1",
    label: "Test Account",
    email: "test@example.com",
  };

  const existingOrder = {
    account_id: "test-account-1",
    shipment_id: "se-111",
    order_type: "us_domestic",
    shipment_number: "ORDER-000111",
    shipment_status: "pending",
    ship_to_name: "Demo Recipient",
    ship_to_city: "El Segundo",
    ship_to_state: "CA",
    ship_to_country: "US",
    label_id: null,
    label_status: null,
    tracking_number: null,
    created_at: "2026-12-27T04:31:17.503Z",
  };

  const newOrder = {
    ...existingOrder,
    shipment_id: "se-222",
    shipment_number: "ORDER-000222",
    created_at: "2026-12-27T05:00:00.000Z",
  };

  // The label drawer requests an Elements token as soon as it mounts.
  // These tests answer that request with a 500, so the resulting unhandled
  // rejection is expected; ignore only that one error.
  beforeEach(() => {
    cy.on("uncaught:exception", (err) => {
      if (err.message.includes("Elements token not available in tests")) {
        return false;
      }
      return true;
    });
  });

  const visitShippingPage = (orders) => {
    cy.intercept("GET", "**/api/accounts", {
      statusCode: 200,
      body: { accounts: [account] },
    }).as("listAccounts");

    cy.intercept("GET", "**/api/order-types", {
      statusCode: 200,
      body: {
        orderTypes: [
          {
            id: "us_domestic",
            label: "US Domestic Order",
            description:
              "Single-package order shipped within the United States.",
          },
        ],
      },
    }).as("listOrderTypes");

    cy.intercept("GET", "**/api/orders/*", {
      statusCode: 200,
      body: { orders },
    }).as("listOrders");

    // The label element is not exercised end to end here (it calls
    // ShipEngine directly); keep its token request from reaching a real API.
    cy.intercept("GET", "**/api/elements-token/**", {
      statusCode: 500,
      body: { error: "Elements token not available in tests" },
    }).as("elementsToken");

    cy.visitAuthenticated("/");
    cy.wait("@listAccounts");

    cy.get("select").select("test-account-1");
    cy.contains("button", "Shipping").click();

    cy.wait("@listOrders");
    cy.wait("@listOrderTypes");
  };

  it("shows the orders grid with existing orders", () => {
    visitShippingPage([existingOrder]);

    cy.contains("h2", "Orders").should("be.visible");
    cy.contains("th", "Shipment ID").should("be.visible");
    cy.contains("th", "Status").should("be.visible");
    cy.contains("th", "Ship To").should("be.visible");
    cy.contains("th", "Tracking").should("be.visible");
    cy.contains("th", "Order Type").should("not.exist");
    cy.contains("th", "Created").should("not.exist");

    cy.contains("tr", "se-111").within(() => {
      cy.contains("pending").should("be.visible");
      cy.contains("Demo Recipient - El Segundo, CA, US").should("be.visible");
    });
  });

  it("shows an empty state when the account has no orders", () => {
    visitShippingPage([]);

    cy.contains("No orders yet.").should("be.visible");
  });

  it("creates a US domestic order and opens the label drawer for it", () => {
    visitShippingPage([existingOrder]);

    cy.intercept("POST", "**/api/orders/*", (req) => {
      expect(req.body.orderType).to.eq("us_domestic");
      req.reply({ statusCode: 201, body: newOrder });
    }).as("createOrder");

    cy.contains("button", "New US Domestic Order").click();
    cy.wait("@createOrder");

    // New order is added to the top of the grid and its label drawer opens.
    cy.contains("tr", "se-222").should("be.visible");
    cy.contains("p", "Shipment se-222").should("be.visible");
  });

  it("shows an error when order creation fails", () => {
    visitShippingPage([]);

    cy.intercept("POST", "**/api/orders/*", {
      statusCode: 422,
      body: { error: "ShipStation could not create the shipment" },
    }).as("createOrderError");

    cy.contains("button", "New US Domestic Order").click();
    cy.wait("@createOrderError");

    cy.contains("Error:").should("be.visible");
    cy.contains("ShipStation could not create the shipment").should(
      "be.visible",
    );
  });

  it("opens the label drawer when a row is clicked and refreshes the order on close", () => {
    visitShippingPage([existingOrder]);

    cy.intercept("POST", "**/api/orders/*/*/refresh", {
      statusCode: 200,
      body: {
        ...existingOrder,
        shipment_status: "label_purchased",
        label_status: "completed",
        tracking_number: "9400111899223674205955",
      },
    }).as("refreshOrder");

    cy.contains("tr", "se-111").click();
    cy.contains("p", "Shipment se-111").should("be.visible");

    cy.contains("button", "Close").click();
    cy.wait("@refreshOrder");

    cy.contains("p", "Shipment se-111").should("not.exist");
    cy.contains("tr", "se-111").within(() => {
      cy.contains("label purchased").should("be.visible");
      cy.contains("9400111899223674205955").should("be.visible");
    });
  });

  it("deletes an order after the confirm prompt", () => {
    visitShippingPage([existingOrder]);

    cy.intercept("DELETE", "**/api/orders/*/*", {
      statusCode: 200,
      body: { deleted: true, shipment_id: "se-111" },
    }).as("deleteOrder");

    cy.on("window:confirm", (text) => {
      expect(text).to.contain("se-111");
      return true;
    });

    cy.get('button[aria-label="Delete shipment se-111"]').click();
    cy.wait("@deleteOrder");

    cy.contains("tr", "se-111").should("not.exist");
    // Deleting must not open the label drawer.
    cy.contains("p", "Shipment se-111").should("not.exist");
    cy.contains("No orders yet.").should("be.visible");
  });

  it("keeps the order when the delete confirm prompt is cancelled", () => {
    visitShippingPage([existingOrder]);

    cy.intercept("DELETE", "**/api/orders/*/*", {
      statusCode: 200,
      body: { deleted: true, shipment_id: "se-111" },
    }).as("deleteOrder");

    cy.on("window:confirm", () => false);

    cy.get('button[aria-label="Delete shipment se-111"]').click();

    cy.contains("tr", "se-111").should("be.visible");
    cy.get("@deleteOrder.all").should("have.length", 0);
  });

  it("shows an error and keeps the order when delete fails", () => {
    visitShippingPage([existingOrder]);

    cy.intercept("DELETE", "**/api/orders/*/*", {
      statusCode: 500,
      body: { error: "Internal Server Error during order delete" },
    }).as("deleteOrderError");

    cy.on("window:confirm", () => true);

    cy.get('button[aria-label="Delete shipment se-111"]').click();
    cy.wait("@deleteOrderError");

    cy.contains("Error:").should("be.visible");
    cy.contains("Internal Server Error during order delete").should(
      "be.visible",
    );
    cy.contains("tr", "se-111").should("be.visible");
  });

  it("shows the no-account message when no account is selected", () => {
    cy.intercept("GET", "**/api/accounts", {
      statusCode: 200,
      body: { accounts: [account] },
    }).as("listAccounts");

    cy.visitAuthenticated("/");
    cy.wait("@listAccounts");
    cy.contains("button", "Shipping").click();

    cy.contains("No Demo Account Selected").should("be.visible");
  });
});
