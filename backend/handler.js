const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const {
  DynamoDBDocumentClient,
  PutCommand,
  ScanCommand,
  GetCommand,
  UpdateCommand,
} = require("@aws-sdk/lib-dynamodb");
const validation = require("./utils/validation");
const jwt = require("jsonwebtoken");
const auth = require("./utils/auth");

const { SSMClient, GetParameterCommand } = require("@aws-sdk/client-ssm");

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);
const ssmClient = new SSMClient({});

// Environment configuration
const TABLE_NAME =
  process.env.TABLE_NAME || "shipstation-partnerapi-demo-accounts";
const LOG_LEVEL = process.env.LOG_LEVEL || "info";
const SSM_PARAM_API_KEY =
  process.env.SSM_PARAM_API_KEY || "/shipstation-demo/partner-api-key";
const SSM_PARAM_THEME_ID =
  process.env.SSM_PARAM_THEME_ID || "/shipstation-demo/theme-id";
const SSM_PARAM_ELEMENTS_PRIVATE_KEY =
  process.env.SSM_PARAM_ELEMENTS_PRIVATE_KEY ||
  "/shipstation-demo/elements/private-key";
const SHIPENGINE_PARTNER_ID = process.env.SHIPENGINE_PARTNER_ID;
const SHIPENGINE_SCOPE = process.env.SHIPENGINE_SCOPE;
const SHIPENGINE_PLATFORM_ISSUER = process.env.SHIPENGINE_PLATFORM_ISSUER;
const SHIPENGINE_PLATFORM_KEY_ID = process.env.SHIPENGINE_PLATFORM_KEY_ID;
// Logging utility that respects LOG_LEVEL and includes request tracking
const logger = {
  debug: (msg, data, requestId) => {
    if (LOG_LEVEL === "debug") {
      console.log(
        `[DEBUG] ${requestId ? `[${requestId}] ` : ""}${msg}`,
        data || "",
      );
    }
  },
  info: (msg, data, requestId) => {
    if (["debug", "info"].includes(LOG_LEVEL)) {
      console.log(
        `[INFO] ${requestId ? `[${requestId}] ` : ""}${msg}`,
        data || "",
      );
    }
  },
  error: (msg, data, requestId) => {
    console.error(
      `[ERROR] ${requestId ? `[${requestId}] ` : ""}${msg}`,
      data || "",
    );
  },
};

// Helper to get/generate request ID from Lambda context
const getRequestId = (context) => {
  return context?.requestId || context?.awsRequestId || "no-request-id";
};

// ShipEngine calls fail fast (10s) instead of hanging until the Lambda times out.
const SHIPENGINE_TIMEOUT_MS = 10000;
const shipEngineFetch = (url, options = {}) =>
  fetch(url, {
    signal: AbortSignal.timeout(SHIPENGINE_TIMEOUT_MS),
    ...options,
  });

// Error handling utilities
const handleError = (error, context = "") => {
  console.error(`[ERROR] ${context}:`, {
    message: error.message,
    code: error.code,
    stack: error.stack,
  });

  // Specific error responses
  if (error.code === "ResourceNotFoundException") {
    return {
      statusCode: 404,
      body: JSON.stringify({ error: "Resource not found" }),
    };
  }
  if (error.code === "ValidationException") {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: "Invalid request" }),
    };
  }
  if (error.code === "ConditionalCheckFailedException") {
    return {
      statusCode: 409,
      body: JSON.stringify({ error: "Conflict: resource already exists" }),
    };
  }

  // Generic server error
  return {
    statusCode: 500,
    body: JSON.stringify({ error: "Internal server error" }),
  };
};

const successResponse = (data) => ({
  statusCode: 200,
  headers: CORS_HEADERS,
  body: JSON.stringify(data),
});

const WAREHOUSE_LOCATIONS = [
  {
    name: "Worldwide Express",
    company_name: "Worldwide Express",
    address_line1: "2021 McKinney Avenue, Suite 1600",
    city_locality: "Dallas",
    state_province: "TX",
    postal_code: "75201",
    country_code: "US",
  },
  {
    name: "Unishippers",
    company_name: "Unishippers",
    address_line1: "2323 Victory Avenue",
    city_locality: "Dallas",
    state_province: "TX",
    postal_code: "75219",
    country_code: "US",
  },
  {
    name: "GlobalTranz",
    company_name: "GlobalTranz",
    address_line1: "2700 Commerce Street, Suite 1500",
    city_locality: "Dallas",
    state_province: "TX",
    postal_code: "75226",
    country_code: "US",
  },
  {
    name: "Jear Logistics",
    company_name: "Jear Logistics",
    address_line1: "Tempe Office",
    city_locality: "Tempe",
    state_province: "AZ",
    postal_code: "85281",
    country_code: "US",
  },
  {
    name: "BLX Logistics",
    company_name: "BLX Logistics",
    address_line1: "Culver City Office",
    city_locality: "Culver City",
    state_province: "CA",
    postal_code: "90232",
    country_code: "US",
  },
  {
    name: "Worldwide Express",
    company_name: "Worldwide Express",
    address_line1: "Ontario Office",
    city_locality: "Ontario",
    state_province: "CA",
    postal_code: "91761",
    country_code: "US",
  },
  {
    name: "Unishippers",
    company_name: "Unishippers",
    address_line1: "San Diego Office",
    city_locality: "San Diego",
    state_province: "CA",
    postal_code: "92101",
    country_code: "US",
  },
  {
    name: "ShipStation",
    company_name: "ShipStation",
    address_line1: "4301 Bull Creek Rd, Suite 300",
    city_locality: "Austin",
    state_province: "TX",
    postal_code: "78731",
    country_code: "US",
  },
  {
    name: "ShipStation",
    company_name: "ShipStation",
    address_line1: "1990 E. Grand Avenue",
    city_locality: "El Segundo",
    state_province: "CA",
    postal_code: "90245",
    country_code: "US",
  },
  {
    name: "GlobalTranz",
    company_name: "GlobalTranz",
    address_line1: "211 E. 7th Street, Suite 620",
    city_locality: "Austin",
    state_province: "TX",
    postal_code: "78701",
    country_code: "US",
  },
];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Credentials": true,
  "Access-Control-Allow-Headers":
    "Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token,On-Behalf-Of",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS,DELETE",
};

// Cached for 5 minutes per Lambda container so most requests skip the SSM call.
const API_KEY_TTL_MS = 5 * 60 * 1000;
let cachedApiKey = null;
let cachedApiKeyExpires = 0;

async function getPartnerApiKey() {
  if (cachedApiKey && Date.now() < cachedApiKeyExpires) {
    return cachedApiKey;
  }
  const ssmCommand = new GetParameterCommand({
    Name: SSM_PARAM_API_KEY,
    WithDecryption: true,
  });
  const ssmResponse = await ssmClient.send(ssmCommand);
  cachedApiKey = ssmResponse.Parameter.Value;
  cachedApiKeyExpires = Date.now() + API_KEY_TTL_MS;
  return cachedApiKey;
}

async function getElementsPrivateKey() {
  const ssmCommand = new GetParameterCommand({
    Name: SSM_PARAM_ELEMENTS_PRIVATE_KEY,
    WithDecryption: true,
  });
  const ssmResponse = await ssmClient.send(ssmCommand);
  return ssmResponse.Parameter.Value;
}

module.exports.createAccount = async (event, context) => {
  const requestId = getRequestId(context);
  let partnerApiKey;
  try {
    // ---- FOOLPROOF BODY PARSING ----
    let bodyData = {};
    if (event.body) {
      if (typeof event.body === "string") {
        // Handle base64 encoded payloads (common in AWS API Gateway proxy setups)
        if (event.isBase64Encoded) {
          const decodedString = Buffer.from(event.body, "base64").toString(
            "utf-8",
          );
          bodyData = JSON.parse(decodedString || "{}");
        } else {
          // Standard stringified JSON
          bodyData = JSON.parse(event.body || "{}");
        }
      } else {
        // Already parsed object
        bodyData = event.body;
      }
    }

    // Validate inputs using utility
    const createAccountValidation =
      validation.validateCreateAccountInput(bodyData);
    if (!createAccountValidation.isValid) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: createAccountValidation.error }),
      };
    }

    const { label, email, countryCode } = createAccountValidation.validated;
    partnerApiKey = await getPartnerApiKey();

    const ssResponse = await shipEngineFetch(
      "https://api.shipengine.com/v1/partners/accounts",
      {
        method: "POST",
        headers: {
          "API-Key": partnerApiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          company_name: label,
          origin_country_code: countryCode,
        }),
      },
    );

    if (!ssResponse.ok) {
      const errorText = await ssResponse.text();
      logger.error(
        "ShipStation API Error:",
        { status: ssResponse.status, body: errorText.slice(0, 500) },
        requestId,
      );
      return {
        statusCode: ssResponse.status,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "ShipStation API rejected the request",
          details: errorText,
        }),
      };
    }

    const { account_id } = await ssResponse.json();
    // Force it to a string so DynamoDB accepts it!
    const shipstation_account_id = account_id.toString();

    const params = {
      TableName: TABLE_NAME,
      Item: {
        account_id: shipstation_account_id,
        label,
        email,
        country_code: countryCode,
        created_at: new Date().toISOString(),
      },
    };
    await docClient.send(new PutCommand(params));

    let warehouseCreated = true;
    try {
      const randomLoc =
        WAREHOUSE_LOCATIONS[
          Math.floor(Math.random() * WAREHOUSE_LOCATIONS.length)
        ];
      const warehousePayload = {
        name: randomLoc.name,
        origin_address: {
          ...randomLoc,
          phone: "5551234567",
          email: "test@test.com",
        },
        return_address: {
          ...randomLoc,
          phone: "5551234567",
          email: "test@test.com",
        },
      };
      const warehouseResponse = await shipEngineFetch(
        "https://api.shipengine.com/v1/warehouses",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "API-Key": partnerApiKey,
            "On-Behalf-Of": shipstation_account_id,
          },
          body: JSON.stringify(warehousePayload),
        },
      );
      if (!warehouseResponse.ok) {
        warehouseCreated = false;
        logger.error(
          "Auto-Warehouse Creation Failed:",
          {
            status: warehouseResponse.status,
            body: (await warehouseResponse.text()).slice(0, 500),
          },
          requestId,
        );
      }
    } catch (whError) {
      warehouseCreated = false;
      logger.error("Error during auto-warehouse creation:", whError, requestId);
    }

    logger.info(
      "ACCOUNT_CREATED",
      { accountId: shipstation_account_id, warehouseCreated },
      requestId,
    );

    return {
      statusCode: 201,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        message: "Demo account securely created!",
        account_id: shipstation_account_id,
        warehouse_created: warehouseCreated,
        label,
        email,
        country_code: countryCode,
      }),
    };
  } catch (error) {
    logger.error("Error creating account:", error, requestId);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Internal Server Error during account creation",
      }),
    };
  }
};

module.exports.listAccounts = async (event) => {
  try {
    const params = { TableName: TABLE_NAME };
    const data = await docClient.send(new ScanCommand(params));
    return successResponse({ accounts: data.Items || [] });
  } catch (error) {
    const response = handleError(error, "listAccounts");
    return { ...response, headers: CORS_HEADERS };
  }
};

module.exports.getAccount = async (event) => {
  try {
    // Validate accountId from path
    const accountValidation = validation.validateAccountIdPath(
      event.pathParameters?.accountId,
    );
    if (!accountValidation.isValid) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: accountValidation.error }),
      };
    }
    const { accountId } = accountValidation.validated;
    const data = await docClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { account_id: accountId },
      }),
    );
    if (!data.Item)
      return {
        statusCode: 404,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: "Account not found" }),
      };
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify(data.Item),
    };
  } catch (error) {
    console.error("Error getting account:", error);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: "Could not retrieve account details" }),
    };
  }
};

module.exports.directLogin = async (event, context) => {
  const requestId = getRequestId(context);
  logger.info("DIRECT_LOGIN_START", { path: event.path }, requestId);
  try {
    const body = JSON.parse(event.body || "{}");
    // Parse and validate body
    let bodyData = {};
    if (event.body) {
      if (typeof event.body === "string") {
        bodyData = event.isBase64Encoded
          ? JSON.parse(Buffer.from(event.body, "base64").toString("utf-8"))
          : JSON.parse(event.body);
      } else {
        bodyData = event.body;
      }
    }

    const loginValidation = validation.validateDirectLoginInput(bodyData);
    if (!loginValidation.isValid) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: loginValidation.error }),
      };
    }

    const { accountId } = loginValidation.validated;

    const partnerApiKey = await getPartnerApiKey();
    const themeIdResponse = await ssmClient
      .send(
        new GetParameterCommand({
          Name: SSM_PARAM_THEME_ID,
          WithDecryption: false,
        }),
      )
      .catch(() => null);
    const themeId = themeIdResponse?.Parameter?.Value || "";

    const redirectResponse = await shipEngineFetch(
      "https://api.shipengine.com/v1/tokens/ephemeral?redirect=shipengine-dashboard",
      {
        method: "POST",
        headers: {
          "API-Key": partnerApiKey,
          "On-Behalf-Of": accountId.toString(),
          "Content-Type": "application/json",
        },
      },
    );

    if (!redirectResponse.ok) {
      const errorText = await redirectResponse.text();
      logger.error(
        "Direct Login API Error:",
        { status: redirectResponse.status, body: errorText.slice(0, 500) },
        requestId,
      );
      return {
        statusCode: redirectResponse.status,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Failed to generate ephemeral token",
          details: errorText,
        }),
      };
    }

    const redirectData = await redirectResponse.json();
    let finalRedirectUrl = `${redirectData.redirect_url}&redirect_to=carriers`;
    if (themeId) {
      finalRedirectUrl += `&theme_id=${themeId}`;
    }

    logger.info("DIRECT_LOGIN_SUCCESS", { statusCode: 200 }, requestId);
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        token: redirectData.token,
        redirect_url: finalRedirectUrl,
      }),
    };
  } catch (error) {
    logger.error("DIRECT_LOGIN_ERROR", { message: error.message }, requestId);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Internal Server Error during direct login generation",
      }),
    };
  }
};

// Freight provider accounts (ShipStation API v2). The freight API has no
// per-service detail, so these rows get a placeholder services label.
const FREIGHT_PROVIDER_ACCOUNTS_URL =
  "https://api.shipengine.com/v2/freight/provider_accounts";
const FREIGHT_PLACEHOLDER_SERVICES_LABEL = "2 services";
// Display names for freight_provider_code values shown in the UI. Codes not
// listed here are shown as returned. carrier_code always keeps the raw code.
const FREIGHT_PROVIDER_DISPLAY_NAMES = {
  SPEEDSHIP: "Worldwide Express",
};

// Fails soft: any freight problem is logged and returns [] so the regular
// carrier list still loads. (Log messages here deliberately avoid the
// "API Error" wording so they don't feed the upstream-errors alarm.)
async function fetchFreightProviderAccounts(
  partnerApiKey,
  accountId,
  requestId,
) {
  try {
    const freightResponse = await shipEngineFetch(
      FREIGHT_PROVIDER_ACCOUNTS_URL,
      {
        method: "GET",
        headers: {
          "API-Key": partnerApiKey,
          "On-Behalf-Of": accountId.toString(),
          "Content-Type": "application/json",
        },
      },
    );
    if (!freightResponse.ok) {
      const errorText = await freightResponse.text();
      logger.info(
        "Freight provider accounts request not ok:",
        { status: freightResponse.status, body: errorText.slice(0, 500) },
        requestId,
      );
      return [];
    }
    const freightData = await freightResponse.json();
    return (freightData.freight_provider_accounts || []).map((account) => ({
      carrier_id: account.freight_provider_account_id,
      carrier_code:
        account.freight_provider_code || account.freight_provider_name,
      friendly_name:
        FREIGHT_PROVIDER_DISPLAY_NAMES[account.freight_provider_code] ||
        account.freight_provider_code ||
        account.freight_provider_name,
      nickname: account.account_number,
      services: [],
      services_label: FREIGHT_PLACEHOLDER_SERVICES_LABEL,
      is_freight: true,
    }));
  } catch (error) {
    logger.info(
      "Freight provider accounts request failed:",
      { message: error.message },
      requestId,
    );
    return [];
  }
}

module.exports.listCarriers = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    // Validate accountId from path
    const carrierValidation = validation.validateAccountIdPath(
      event.pathParameters?.accountId,
    );
    if (!carrierValidation.isValid) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: carrierValidation.error }),
      };
    }

    const { accountId } = carrierValidation.validated;
    const partnerApiKey = await getPartnerApiKey();
    // Start the freight lookup in parallel; it never rejects (fails soft).
    const freightAccountsPromise = fetchFreightProviderAccounts(
      partnerApiKey,
      accountId,
      requestId,
    );
    const carriersResponse = await shipEngineFetch(
      "https://api.shipengine.com/v1/carriers",
      {
        method: "GET",
        headers: {
          "API-Key": partnerApiKey,
          "On-Behalf-Of": accountId.toString(),
          "Content-Type": "application/json",
        },
      },
    );

    if (!carriersResponse.ok) {
      const errorText = await carriersResponse.text();
      logger.error(
        "List Carriers API Error:",
        { status: carriersResponse.status, body: errorText.slice(0, 500) },
        requestId,
      );
      return {
        statusCode: carriersResponse.status,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Failed to fetch carriers from ShipStation API",
          details: errorText,
        }),
      };
    }
    const carriersData = await carriersResponse.json();
    const freightAccounts = await freightAccountsPromise;
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ...carriersData,
        carriers: [...(carriersData.carriers || []), ...freightAccounts],
      }),
    };
  } catch (error) {
    logger.error("Error listing carriers:", error, requestId);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Internal Server Error during carrier fetch",
      }),
    };
  }
};

module.exports.listWarehouses = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    // Validate accountId from path
    const warehouseValidation = validation.validateAccountIdPath(
      event.pathParameters?.accountId,
    );
    if (!warehouseValidation.isValid) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: warehouseValidation.error }),
      };
    }

    const { accountId } = warehouseValidation.validated;
    const partnerApiKey = await getPartnerApiKey();
    const whResponse = await shipEngineFetch(
      "https://api.shipengine.com/v1/warehouses",
      {
        method: "GET",
        headers: {
          "API-Key": partnerApiKey,
          "On-Behalf-Of": accountId.toString(),
          "Content-Type": "application/json",
        },
      },
    );
    if (!whResponse.ok) {
      const errorText = await whResponse.text();
      logger.error(
        "List Warehouses API Error:",
        { status: whResponse.status, body: errorText.slice(0, 500) },
        requestId,
      );
      return {
        statusCode: whResponse.status,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Failed to fetch warehouses from ShipStation API",
          details: errorText,
        }),
      };
    }
    const whData = await whResponse.json();
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify(whData),
    };
  } catch (error) {
    logger.error("Error listing warehouses:", error, requestId);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Internal Server Error during warehouse fetch",
      }),
    };
  }
};

module.exports.createWarehouse = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    // Validate accountId from path
    const createWhValidation = validation.validateAccountIdPath(
      event.pathParameters?.accountId,
    );
    if (!createWhValidation.isValid) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: createWhValidation.error }),
      };
    }

    const { accountId } = createWhValidation.validated;
    const partnerApiKey = await getPartnerApiKey();
    const randomLoc =
      WAREHOUSE_LOCATIONS[
        Math.floor(Math.random() * WAREHOUSE_LOCATIONS.length)
      ];
    const warehousePayload = {
      name: randomLoc.name,
      origin_address: {
        name: randomLoc.name,
        address_line1: randomLoc.address_line1,
        city_locality: randomLoc.city_locality,
        state_province: randomLoc.state_province,
        postal_code: randomLoc.postal_code,
        country_code: randomLoc.country_code,
        phone: "5551234567",
        email: "test@test.com",
      },
      return_address: {
        name: randomLoc.name,
        address_line1: randomLoc.address_line1,
        city_locality: randomLoc.city_locality,
        state_province: randomLoc.state_province,
        postal_code: randomLoc.postal_code,
        country_code: randomLoc.country_code,
        phone: "5551234567",
        email: "test@test.com",
      },
    };
    const whResponse = await shipEngineFetch(
      "https://api.shipengine.com/v1/warehouses",
      {
        method: "POST",
        headers: {
          "API-Key": partnerApiKey,
          "On-Behalf-Of": accountId.toString(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(warehousePayload),
      },
    );
    if (!whResponse.ok) {
      const errorText = await whResponse.text();
      logger.error(
        "Create Warehouse API Error:",
        { status: whResponse.status, body: errorText.slice(0, 500) },
        requestId,
      );
      return {
        statusCode: whResponse.status,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Failed to create warehouse on ShipStation API",
          details: errorText,
        }),
      };
    }
    const whData = await whResponse.json();
    logger.info("WAREHOUSE_CREATED", { accountId }, requestId);
    return {
      statusCode: 201,
      headers: CORS_HEADERS,
      body: JSON.stringify(whData),
    };
  } catch (error) {
    logger.error("Error creating warehouse:", error, requestId);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Internal Server Error during warehouse manual creation",
      }),
    };
  }
};

// ShipEngine Elements Platform JWT (RS256). Must run server-side only --
// the private key never reaches the browser. See:
// https://docs.shipstation.com/apis/shipengine/docs/elements/getting-started
module.exports.generateElementsToken = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    // Validate accountId from path -- this is the ShipEngine "tenant"
    const tokenValidation = validation.validateAccountIdPath(
      event.pathParameters?.accountId,
    );
    if (!tokenValidation.isValid) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: tokenValidation.error }),
      };
    }

    if (
      !SHIPENGINE_PARTNER_ID ||
      !SHIPENGINE_SCOPE ||
      !SHIPENGINE_PLATFORM_ISSUER ||
      !SHIPENGINE_PLATFORM_KEY_ID
    ) {
      logger.error(
        "Missing ShipEngine Elements partner-onboarding config: set SHIPENGINE_PARTNER_ID, SHIPENGINE_SCOPE, SHIPENGINE_PLATFORM_ISSUER, SHIPENGINE_PLATFORM_KEY_ID",
        null,
        requestId,
      );
      return {
        statusCode: 500,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Elements token signing is not configured",
        }),
      };
    }

    const { accountId } = tokenValidation.validated;
    const privateKey = await getElementsPrivateKey();

    const token = jwt.sign(
      {
        partner: SHIPENGINE_PARTNER_ID,
        tenant: accountId,
        scope: SHIPENGINE_SCOPE,
      },
      privateKey,
      {
        algorithm: "RS256",
        expiresIn: 3600,
        issuer: SHIPENGINE_PLATFORM_ISSUER,
        keyid: SHIPENGINE_PLATFORM_KEY_ID,
      },
    );

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ token }),
    };
  } catch (error) {
    logger.error("Error generating Elements token:", error, requestId);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Internal Server Error during Elements token generation",
      }),
    };
  }
};

// Cognito CustomMessage trigger: branded content for the passwordless
// EMAIL_OTP sign-in code. This is the only mechanism that actually
// customizes this email — the UserPool-level EmailAuthenticationMessage/
// Subject properties don't apply to USER_AUTH/EMAIL_OTP delivery.
module.exports.customMessage = async (event) => {
  if (event.triggerSource === "CustomMessage_Authentication") {
    const code = event.request.codeParameter;
    event.response.emailSubject =
      "Your ShipStation Partner API Sales Demo sign-in code";
    // The code sentence leads the message (not buried after branding) and
    // the code itself is an unbroken digit run immediately after "is:" --
    // this matches the phrasing most mail clients' OTP heuristics look for
    // (iOS Mail / Android Gmail code-suggestion autofill). The bordered,
    // letter-spaced block below is a visual-only aid: a reliable
    // triple-click/double-tap target to select just the digits, since no
    // HTML email client allows a real clipboard-writing button (inline
    // <script>/onclick handlers are stripped by Gmail, Outlook, Apple Mail,
    // and Yahoo).
    event.response.emailMessage =
      `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 480px; margin: 0 auto;">` +
      `<p style="font-size: 16px; color: #1f2937; margin: 0 0 4px;">Your ShipStation Partner API Sales Demo verification code is:</p>` +
      `<div style="margin: 16px 0; padding: 16px 24px; background-color: #f3f4f6; border: 1px solid #d1d5db; border-radius: 8px; text-align: center;">` +
      `<span style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #111827;">${code}</span>` +
      `</div>` +
      `<p style="font-size: 14px; color: #6b7280; margin: 0;">Enter it on the sign-in page to continue. If you didn't request this, you can safely ignore this email.</p>` +
      `</div>`;
  }
  return event;
};

module.exports.requestOtp = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    let bodyData = {};
    if (event.body) {
      if (typeof event.body === "string") {
        bodyData = event.isBase64Encoded
          ? JSON.parse(Buffer.from(event.body, "base64").toString("utf-8"))
          : JSON.parse(event.body || "{}");
      } else {
        bodyData = event.body;
      }
    }

    const emailValidation = validation.validateEmail(bodyData.email);
    if (!emailValidation.isValid) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: emailValidation.error }),
      };
    }

    const email = emailValidation.trimmed;
    if (!auth.isAllowedEmail(email)) {
      logger.info("REQUEST_OTP_DENIED", { email }, requestId);
      return {
        statusCode: 403,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Access is restricted to ShipStation team emails.",
        }),
      };
    }

    await auth.ensureUserExists(email);
    const { challengeName, session } = await auth.startEmailOtp(email);

    if (challengeName !== "EMAIL_OTP") {
      logger.error(
        "REQUEST_OTP_UNEXPECTED_CHALLENGE",
        { challengeName },
        requestId,
      );
      return {
        statusCode: 500,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Unable to start sign-in. Please try again.",
        }),
      };
    }

    logger.info("REQUEST_OTP_SENT", { email }, requestId);
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ session }),
    };
  } catch (error) {
    logger.error("REQUEST_OTP_ERROR", { message: error.message }, requestId);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Internal Server Error while sending code",
      }),
    };
  }
};

module.exports.verifyOtp = async (event, context) => {
  const requestId = getRequestId(context);
  try {
    let bodyData = {};
    if (event.body) {
      if (typeof event.body === "string") {
        bodyData = event.isBase64Encoded
          ? JSON.parse(Buffer.from(event.body, "base64").toString("utf-8"))
          : JSON.parse(event.body || "{}");
      } else {
        bodyData = event.body;
      }
    }

    const emailValidation = validation.validateEmail(bodyData.email);
    if (!emailValidation.isValid) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: emailValidation.error }),
      };
    }
    const email = emailValidation.trimmed;
    const code = typeof bodyData.code === "string" ? bodyData.code.trim() : "";
    const session =
      typeof bodyData.session === "string" ? bodyData.session : "";

    if (!code || !session) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: "Code and session are required." }),
      };
    }
    if (!auth.isAllowedEmail(email)) {
      return {
        statusCode: 403,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Access is restricted to ShipStation team emails.",
        }),
      };
    }

    let result;
    try {
      result = await auth.verifyEmailOtp(email, code, session);
    } catch (error) {
      logger.info(
        "VERIFY_OTP_FAILED",
        { email, reason: error.name },
        requestId,
      );
      if (error.name === "CodeMismatchException") {
        return {
          statusCode: 400,
          headers: CORS_HEADERS,
          body: JSON.stringify({ error: "Incorrect code. Please try again." }),
        };
      }
      if (error.name === "ExpiredCodeException") {
        return {
          statusCode: 400,
          headers: CORS_HEADERS,
          body: JSON.stringify({
            error: "That code expired. Request a new one.",
          }),
        };
      }
      if (
        error.name === "NotAuthorizedException" ||
        error.name === "TooManyFailedAttemptsException"
      ) {
        return {
          statusCode: 401,
          headers: CORS_HEADERS,
          body: JSON.stringify({
            error: "Too many attempts. Request a new code.",
          }),
        };
      }
      throw error;
    }

    if (!result.tokens) {
      logger.error(
        "VERIFY_OTP_UNEXPECTED_CHALLENGE",
        { challengeName: result.challengeName },
        requestId,
      );
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: "Unexpected authentication state. Request a new code.",
        }),
      };
    }

    logger.info("VERIFY_OTP_SUCCESS", { email }, requestId);
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        idToken: result.tokens.IdToken,
        accessToken: result.tokens.AccessToken,
        refreshToken: result.tokens.RefreshToken,
        expiresIn: result.tokens.ExpiresIn,
        email,
      }),
    };
  } catch (error) {
    logger.error("VERIFY_OTP_ERROR", { message: error.message }, requestId);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: "Internal Server Error while verifying code",
      }),
    };
  }
};
// Backend deployment test - checking AWS credentials
// Trigger redeploy with API secret
// Final deployment with hardcoded API URL
