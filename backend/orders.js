// Shipping page backend: orders stored in DynamoDB, shipments created with
// POST /v2/shipments, and a refresh step that syncs shipment status plus
// label/tracking info after the ShipEngine Elements label workflow runs (or a
// label is voided inside it). Orders can also be removed from the demo's
// DynamoDB table; that never touches ShipStation.
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  DeleteCommand,
} = require("@aws-sdk/lib-dynamodb");
const validation = require("./utils/validation");
const { getPartnerApiKey } = require("./utils/api-clients");
const {
  getOrderType,
  listOrderTypes: listRegisteredOrderTypes,
} = require("./utils/orderTypes");

const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const ORDERS_TABLE_NAME =
  process.env.ORDERS_TABLE_NAME || "shipstation-partnerapi-demo-orders";
const SHIPENGINE_TIMEOUT_MS = 10000;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Credentials": true,
  "Access-Control-Allow-Headers":
    "Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token,On-Behalf-Of",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS,DELETE",
};

// Same log-level behaviour as handler.js; ids only, never customer data.
const logger = {
  info: (msg, data, requestId) =>
    console.log(
      `[INFO] ${requestId ? `[${requestId}] ` : ""}${msg}`,
      data || "",
    ),
  error: (msg, data, requestId) =>
    console.error(
      `[ERROR] ${requestId ? `[${requestId}] ` : ""}${msg}`,
      data || "",
    ),
};

const getRequestId = (context) =>
  context?.requestId || context?.awsRequestId || "no-request-id";

const respond = (statusCode, body) => ({
  statusCode,
  headers: CORS_HEADERS,
  body: JSON.stringify(body),
});

const shipEngineFetch = (url, options = {}) =>
  fetch(url, {
    signal: AbortSignal.timeout(SHIPENGINE_TIMEOUT_MS),
    ...options,
  });

const shipEngineHeaders = (partnerApiKey, accountId) => ({
  "API-Key": partnerApiKey,
  "On-Behalf-Of": accountId,
  "Content-Type": "application/json",
});

const parseBody = (event) => {
  if (!event.body) return {};
  if (typeof event.body !== "string") return event.body;
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, "base64").toString("utf-8")
    : event.body;
  return JSON.parse(raw || "{}");
};

// Validates the {accountId} (and optional {shipmentId}) path parameters.
const validatePath = (event, { needShipmentId = false } = {}) => {
  const account = validation.validateAccountId(event.pathParameters?.accountId);
  if (!account.isValid) return { error: account.error };
  if (!needShipmentId) return { accountId: account.trimmed };
  const shipment = validation.validateAccountId(
    event.pathParameters?.shipmentId,
  );
  if (!shipment.isValid) {
    return { error: shipment.error.replace("Account ID", "Shipment ID") };
  }
  return { accountId: account.trimmed, shipmentId: shipment.trimmed };
};

// Picks the account's default warehouse (warehouse ids are per demo account).
async function getDefaultWarehouse(partnerApiKey, accountId) {
  const response = await shipEngineFetch(
    "https://api.shipengine.com/v1/warehouses",
    {
      method: "GET",
      headers: shipEngineHeaders(partnerApiKey, accountId),
    },
  );
  if (!response.ok) {
    const error = new Error(`Warehouse lookup failed (${response.status})`);
    error.upstreamStatus = response.status;
    throw error;
  }
  const { warehouses = [] } = await response.json();
  return warehouses.find((w) => w.is_default) || warehouses[0] || null;
}

const getOrder = async (accountId, shipmentId) => {
  const result = await docClient.send(
    new GetCommand({
      TableName: ORDERS_TABLE_NAME,
      Key: { account_id: accountId, shipment_id: shipmentId },
    }),
  );
  return result.Item || null;
};

// GET /api/order-types
module.exports.listOrderTypes = async () =>
  respond(200, { orderTypes: listRegisteredOrderTypes() });

// POST /api/orders/{accountId}   body: { orderType: "us_domestic" }
module.exports.createShipment = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    const path = validatePath(event);
    if (path.error) return respond(400, { error: path.error });
    const { accountId } = path;

    const body = parseBody(event);
    const orderType = getOrderType(body.orderType);
    if (!orderType) {
      return respond(400, { error: "Unknown or missing orderType" });
    }

    const partnerApiKey = await getPartnerApiKey();

    const warehouse = await getDefaultWarehouse(partnerApiKey, accountId);
    if (!warehouse) {
      return respond(409, {
        error:
          "This account has no warehouse yet. Add a location on the Direct Login page first.",
      });
    }

    const shipmentResponse = await shipEngineFetch(
      "https://api.shipengine.com/v2/shipments",
      {
        method: "POST",
        headers: shipEngineHeaders(partnerApiKey, accountId),
        body: JSON.stringify({
          shipments: [orderType.buildShipment({ warehouse })],
        }),
      },
    );

    if (!shipmentResponse.ok) {
      const errorText = await shipmentResponse.text();
      logger.error(
        "Create Shipment API Error:",
        { status: shipmentResponse.status, body: errorText.slice(0, 500) },
        requestId,
      );
      return respond(shipmentResponse.status, {
        error: "ShipStation API rejected the shipment",
        details: errorText.slice(0, 1000),
      });
    }

    const data = await shipmentResponse.json();
    const shipment = data.shipments?.[0];

    // v2 can return HTTP 200 with per-shipment errors.
    if (data.has_errors || !shipment?.shipment_id || shipment.errors?.length) {
      logger.error(
        "Create Shipment API Error: shipment returned errors",
        { errorCount: shipment?.errors?.length ?? 0 },
        requestId,
      );
      return respond(422, {
        error: "ShipStation could not create the shipment",
        details: shipment?.errors || [],
      });
    }

    const now = new Date().toISOString();
    const order = {
      account_id: accountId,
      shipment_id: shipment.shipment_id,
      order_type: orderType.id,
      shipment_number: shipment.shipment_number || null,
      shipment_status: shipment.shipment_status || "pending",
      ship_to_name: shipment.ship_to?.name || null,
      ship_to_city: shipment.ship_to?.city_locality || null,
      ship_to_state: shipment.ship_to?.state_province || null,
      ship_to_country: shipment.ship_to?.country_code || null,
      label_id: null,
      label_status: null,
      tracking_number: null,
      created_at: shipment.created_at || now,
      updated_at: now,
    };
    await docClient.send(
      new PutCommand({ TableName: ORDERS_TABLE_NAME, Item: order }),
    );

    logger.info(
      "SHIPMENT_CREATED",
      { accountId, shipmentId: order.shipment_id, orderType: order.order_type },
      requestId,
    );
    return respond(201, order);
  } catch (error) {
    logger.error(
      "Error creating shipment:",
      { message: error.message },
      requestId,
    );
    return respond(error.upstreamStatus || 500, {
      error: "Internal Server Error during shipment creation",
    });
  }
};

// GET /api/orders/{accountId}
module.exports.listOrders = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    const path = validatePath(event);
    if (path.error) return respond(400, { error: path.error });

    const result = await docClient.send(
      new QueryCommand({
        TableName: ORDERS_TABLE_NAME,
        KeyConditionExpression: "account_id = :accountId",
        ExpressionAttributeValues: { ":accountId": path.accountId },
      }),
    );
    // Newest first. Demo-scale data, so sorting in the Lambda is fine.
    const orders = (result.Items || []).sort((a, b) =>
      String(b.created_at).localeCompare(String(a.created_at)),
    );
    return respond(200, { orders });
  } catch (error) {
    logger.error(
      "Error listing orders:",
      { message: error.message },
      requestId,
    );
    return respond(500, { error: "Internal Server Error during order fetch" });
  }
};

// POST /api/orders/{accountId}/{shipmentId}/refresh
// Syncs shipment status and label/tracking from ShipStation into the order.
module.exports.refreshOrder = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    const path = validatePath(event, { needShipmentId: true });
    if (path.error) return respond(400, { error: path.error });
    const { accountId, shipmentId } = path;

    // Only refresh orders this app created for this account.
    const existing = await getOrder(accountId, shipmentId);
    if (!existing) return respond(404, { error: "Order not found" });

    const partnerApiKey = await getPartnerApiKey();
    const headers = shipEngineHeaders(partnerApiKey, accountId);

    const [shipmentResponse, labelsResponse] = await Promise.all([
      shipEngineFetch(`https://api.shipengine.com/v2/shipments/${shipmentId}`, {
        method: "GET",
        headers,
      }),
      shipEngineFetch(
        `https://api.shipengine.com/v2/labels?shipment_id=${encodeURIComponent(shipmentId)}`,
        { method: "GET", headers },
      ),
    ]);

    if (!shipmentResponse.ok) {
      const errorText = await shipmentResponse.text();
      logger.error(
        "Refresh Shipment API Error:",
        { status: shipmentResponse.status, body: errorText.slice(0, 500) },
        requestId,
      );
      return respond(shipmentResponse.status, {
        error: "Failed to fetch shipment from ShipStation API",
      });
    }
    const shipment = await shipmentResponse.json();

    // Labels come back newest first. Prefer the active (non-voided) label;
    // if every label is voided, report that and clear the tracking number.
    let labelFields = {
      label_id: existing.label_id,
      label_status: existing.label_status,
      tracking_number: existing.tracking_number,
    };
    if (labelsResponse.ok) {
      const { labels = [] } = await labelsResponse.json();
      const active = labels.find((l) => !l.voided && l.status !== "voided");
      const latest = active || labels[0] || null;
      labelFields = {
        label_id: latest?.label_id || null,
        label_status: latest
          ? latest.voided
            ? "voided"
            : latest.status
          : null,
        tracking_number: active?.tracking_number || null,
      };
    } else {
      logger.error(
        "Refresh Labels API Error:",
        { status: labelsResponse.status },
        requestId,
      );
    }

    const order = {
      ...existing,
      ...labelFields,
      shipment_status: shipment.shipment_status || existing.shipment_status,
      updated_at: new Date().toISOString(),
    };
    await docClient.send(
      new PutCommand({ TableName: ORDERS_TABLE_NAME, Item: order }),
    );

    logger.info(
      "ORDER_REFRESHED",
      {
        accountId,
        shipmentId,
        status: order.shipment_status,
        label: order.label_status,
      },
      requestId,
    );
    return respond(200, order);
  } catch (error) {
    logger.error(
      "Error refreshing order:",
      { message: error.message },
      requestId,
    );
    return respond(500, {
      error: "Internal Server Error during order refresh",
    });
  }
};

// DELETE /api/orders/{accountId}/{shipmentId}
// Removes the order from the demo's DynamoDB table only. The shipment (and
// any label) is left untouched in ShipStation; no ShipStation API is called.
module.exports.deleteOrder = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    const path = validatePath(event, { needShipmentId: true });
    if (path.error) return respond(400, { error: path.error });
    const { accountId, shipmentId } = path;

    try {
      await docClient.send(
        new DeleteCommand({
          TableName: ORDERS_TABLE_NAME,
          Key: { account_id: accountId, shipment_id: shipmentId },
          // Only delete orders that exist, so a bad id gets a 404.
          ConditionExpression: "attribute_exists(shipment_id)",
        }),
      );
    } catch (error) {
      if (error.name === "ConditionalCheckFailedException") {
        return respond(404, { error: "Order not found" });
      }
      throw error;
    }

    logger.info("ORDER_DELETED", { accountId, shipmentId }, requestId);
    return respond(200, { deleted: true, shipment_id: shipmentId });
  } catch (error) {
    logger.error(
      "Error deleting order:",
      { message: error.message },
      requestId,
    );
    return respond(500, { error: "Internal Server Error during order delete" });
  }
};
