// src/components/OrdersTable.test.jsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import OrdersTable from "./OrdersTable";

describe("OrdersTable Component", () => {
  const orderTypeLabels = { us_domestic: "US Domestic Order" };

  const mockOrders = [
    {
      account_id: "acct-1",
      shipment_id: "se-111",
      order_type: "us_domestic",
      shipment_status: "pending",
      ship_to_name: "Demo Recipient",
      ship_to_city: "El Segundo",
      ship_to_state: "CA",
      ship_to_country: "US",
      label_status: null,
      tracking_number: null,
      created_at: "2026-12-27T04:31:17.503Z",
    },
    {
      account_id: "acct-1",
      shipment_id: "se-222",
      order_type: "us_domestic",
      shipment_status: "label_purchased",
      ship_to_name: "Demo Recipient",
      ship_to_city: "El Segundo",
      ship_to_state: "CA",
      ship_to_country: "US",
      label_status: "completed",
      tracking_number: "9400111899223674205955",
      created_at: "2026-12-26T04:31:17.503Z",
    },
    {
      account_id: "acct-1",
      shipment_id: "se-333",
      order_type: "us_domestic",
      shipment_status: "pending",
      ship_to_name: null,
      ship_to_city: null,
      ship_to_state: null,
      ship_to_country: null,
      label_status: "voided",
      tracking_number: null,
      created_at: "not-a-date",
    },
  ];

  it("renders the loading state", () => {
    render(<OrdersTable orders={[]} isLoading={true} onSelect={vi.fn()} />);
    expect(screen.getByTestId("loader")).toBeInTheDocument();
  });

  it("renders the empty state when there are no orders", () => {
    render(<OrdersTable orders={[]} isLoading={false} onSelect={vi.fn()} />);
    expect(
      screen.getByText("No orders yet. Click the button above to create one."),
    ).toBeInTheDocument();
  });

  it("renders order details, status, type label and ship-to", () => {
    render(
      <OrdersTable
        orders={mockOrders}
        onSelect={vi.fn()}
        orderTypeLabels={orderTypeLabels}
      />,
    );

    expect(screen.getByText("se-111")).toBeInTheDocument();
    expect(screen.getAllByText("US Domestic Order")).toHaveLength(3);
    expect(screen.getAllByText("pending")).toHaveLength(2);
    expect(screen.getByText("label purchased")).toBeInTheDocument();
    expect(
      screen.getAllByText("Demo Recipient - El Segundo, CA, US"),
    ).toHaveLength(2);
  });

  it("shows tracking, 'No label' and 'Voided' in the label column", () => {
    render(<OrdersTable orders={mockOrders} onSelect={vi.fn()} />);

    expect(screen.getByText("9400111899223674205955")).toBeInTheDocument();
    expect(screen.getByText("No label")).toBeInTheDocument();
    expect(screen.getByText("Voided")).toBeInTheDocument();
  });

  it("falls back to a dash for a missing ship-to and an invalid date", () => {
    render(<OrdersTable orders={[mockOrders[2]]} onSelect={vi.fn()} />);

    // Ship To and Created both fall back to "-".
    expect(screen.getAllByText("-").length).toBeGreaterThanOrEqual(2);
  });

  it("calls onSelect with the shipment id when a row is clicked", () => {
    const onSelect = vi.fn();
    render(<OrdersTable orders={mockOrders} onSelect={onSelect} />);

    fireEvent.click(screen.getByText("se-222").closest("tr"));
    expect(onSelect).toHaveBeenCalledWith("se-222");
  });

  it("calls onSelect when Enter is pressed on a focused row", () => {
    const onSelect = vi.fn();
    render(<OrdersTable orders={mockOrders} onSelect={onSelect} />);

    fireEvent.keyDown(screen.getByText("se-111").closest("tr"), {
      key: "Enter",
    });
    expect(onSelect).toHaveBeenCalledWith("se-111");
  });
});
