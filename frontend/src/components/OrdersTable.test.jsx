// src/components/OrdersTable.test.jsx
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import OrdersTable from "./OrdersTable";

describe("OrdersTable Component", () => {
  const mockOrders = [
    {
      account_id: "acct-1",
      shipment_id: "se-111",
      shipment_status: "pending",
      ship_to_name: "Demo Recipient",
      ship_to_city: "El Segundo",
      ship_to_state: "CA",
      ship_to_country: "US",
      label_status: null,
      tracking_number: null,
    },
    {
      account_id: "acct-1",
      shipment_id: "se-222",
      shipment_status: "label_purchased",
      ship_to_name: "Demo Recipient",
      ship_to_city: "El Segundo",
      ship_to_state: "CA",
      ship_to_country: "US",
      label_status: "completed",
      tracking_number: "9400111899223674205955",
    },
    {
      account_id: "acct-1",
      shipment_id: "se-333",
      shipment_status: "pending",
      ship_to_name: null,
      ship_to_city: null,
      ship_to_state: null,
      ship_to_country: null,
      label_status: "voided",
      tracking_number: null,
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

  it("renders the expected columns", () => {
    render(<OrdersTable orders={mockOrders} onSelect={vi.fn()} />);

    ["Shipment ID", "Status", "Ship To", "Tracking"].forEach((column) => {
      expect(
        screen.getByRole("columnheader", { name: column }),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("columnheader", { name: "Order Type" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("columnheader", { name: "Created" }),
    ).not.toBeInTheDocument();
  });

  it("renders order details, status and ship-to", () => {
    render(<OrdersTable orders={mockOrders} onSelect={vi.fn()} />);

    expect(screen.getByText("se-111")).toBeInTheDocument();
    expect(screen.getAllByText("pending")).toHaveLength(2);
    expect(screen.getByText("label purchased")).toBeInTheDocument();
    expect(
      screen.getAllByText("Demo Recipient - El Segundo, CA, US"),
    ).toHaveLength(2);
  });

  it("shows the tracking number, 'Voided', or a dash in the tracking column", () => {
    render(<OrdersTable orders={mockOrders} onSelect={vi.fn()} />);

    expect(screen.getByText("9400111899223674205955")).toBeInTheDocument();
    expect(screen.getByText("Voided")).toBeInTheDocument();
    // se-111 has no label (tracking "-") and se-333 has no ship-to ("-").
    expect(screen.getAllByText("-")).toHaveLength(2);
  });

  it("falls back to a dash for a missing ship-to", () => {
    render(<OrdersTable orders={[mockOrders[2]]} onSelect={vi.fn()} />);

    expect(screen.getByText("-")).toBeInTheDocument();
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

  it("does not render delete buttons when onDelete is not provided", () => {
    render(<OrdersTable orders={mockOrders} onSelect={vi.fn()} />);

    expect(
      screen.queryByRole("button", { name: /delete shipment/i }),
    ).not.toBeInTheDocument();
  });

  it("renders a delete button per row when onDelete is provided", () => {
    render(
      <OrdersTable orders={mockOrders} onSelect={vi.fn()} onDelete={vi.fn()} />,
    );

    expect(
      screen.getAllByRole("button", { name: /delete shipment/i }),
    ).toHaveLength(3);
  });

  it("calls onDelete with the shipment id without selecting the row", () => {
    const onSelect = vi.fn();
    const onDelete = vi.fn();
    render(
      <OrdersTable
        orders={mockOrders}
        onSelect={onSelect}
        onDelete={onDelete}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Delete shipment se-222" }),
    );
    expect(onDelete).toHaveBeenCalledWith("se-222");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("does not select the row when Enter is pressed on the delete button", () => {
    const onSelect = vi.fn();
    render(
      <OrdersTable
        orders={mockOrders}
        onSelect={onSelect}
        onDelete={vi.fn()}
      />,
    );

    fireEvent.keyDown(
      screen.getByRole("button", { name: "Delete shipment se-111" }),
      { key: "Enter" },
    );
    expect(onSelect).not.toHaveBeenCalled();
  });
});
