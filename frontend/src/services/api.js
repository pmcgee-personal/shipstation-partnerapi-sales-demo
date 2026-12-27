// frontend/src/services/api.js
import { getIdToken, clearSession } from "./auth";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

// API timeout and retry utilities
const API_TIMEOUT = 10000; // 10 seconds
const MAX_RETRIES = 2;

const fetchWithTimeout = (url, options = {}, timeout = API_TIMEOUT) => {
  return Promise.race([
    fetch(url, options),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Request timeout")), timeout),
    ),
  ]);
};

const retryFetch = async (url, options = {}, retries = MAX_RETRIES) => {
  try {
    return await fetchWithTimeout(url, options);
  } catch (error) {
    if (
      retries > 0 &&
      (error.message === "Request timeout" || error.name === "TypeError")
    ) {
      console.warn(
        `Retry attempt ${MAX_RETRIES - retries + 1}:`,
        error.message,
      );
      await new Promise((resolve) =>
        setTimeout(resolve, 1000 * (MAX_RETRIES - retries + 1)),
      ); // Exponential backoff
      return retryFetch(url, options, retries - 1);
    }
    throw error;
  }
};

const handleApiError = (error, endpoint) => {
  const message =
    error.message === "Request timeout"
      ? `Request timeout: ${endpoint} took too long to respond`
      : error.message || `Failed to connect to ${endpoint}`;
  console.error(`[API Error] ${endpoint}:`, error);
  throw new Error(message);
};

// Attach the signed-in user's ID token to authenticated requests.
const authHeaders = () => {
  const token = getIdToken();
  return token ? { Authorization: token } : {};
};

// The Cognito authorizer rejects missing/expired tokens with 401; drop the
// stale session and reload so the login page reappears.
const handleUnauthorized = (response) => {
  if (response.status === 401) {
    clearSession();
    window.location.reload();
  }
};

export const api = {
  requestOtp: async (email) => {
    const response = await fetch(`${API_BASE_URL}/api/auth/request-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "Failed to send code");
    }
    return data;
  },

  verifyOtp: async (email, code, session) => {
    const response = await fetch(`${API_BASE_URL}/api/auth/verify-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, code, session }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "Invalid code");
    }
    return data;
  },

  // Notice we are accepting (label, email, countryCode) as separate parameters!
  createAccount: async (label, email, countryCode) => {
    const response = await fetch(`${API_BASE_URL}/api/accounts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ label, email, countryCode }),
    });

    if (!response.ok) {
      handleUnauthorized(response);
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || "Failed to create account");
    }
    return response.json();
  },
  listAccounts: async () => {
    try {
      const response = await retryFetch(`${API_BASE_URL}/api/accounts`, {
        headers: authHeaders(),
      });
      if (!response.ok) {
        handleUnauthorized(response);
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Server error: ${response.status}`);
      }
      const data = await response.json();
      return data.accounts || [];
    } catch (error) {
      handleApiError(error, "listAccounts");
    }
  },

  getDirectLoginUrl: async (accountId) => {
    const response = await fetch(`${API_BASE_URL}/api/direct-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ accountId }),
    });
    if (!response.ok) {
      handleUnauthorized(response);
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || "Failed to generate direct login URL");
    }
    return response.json();
  },

  listCarriers: async (accountId) => {
    const response = await fetch(`${API_BASE_URL}/api/carriers/${accountId}`, {
      headers: authHeaders(),
    });
    if (!response.ok) {
      handleUnauthorized(response);
      throw new Error("Failed to load carriers.");
    }
    const data = await response.json();
    return data.carriers || [];
  },

  getAccount: async (accountId) => {
    const response = await fetch(`${API_BASE_URL}/api/accounts/${accountId}`, {
      headers: authHeaders(),
    });
    if (!response.ok) {
      handleUnauthorized(response);
      throw new Error("Failed to fetch account details");
    }
    return response.json();
  },

  listWarehouses: async (accountId) => {
    try {
      const response = await retryFetch(
        `${API_BASE_URL}/api/warehouses/${accountId}`,
        {
          headers: authHeaders(),
        },
      );
      if (!response.ok) {
        handleUnauthorized(response);
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Server error: ${response.status}`);
      }
      const data = await response.json();
      return data.warehouses || [];
    } catch (error) {
      handleApiError(error, "listWarehouses");
    }
  },

  createWarehouse: async (accountId) => {
    const response = await fetch(
      `${API_BASE_URL}/api/warehouses/${accountId}`,
      {
        method: "POST",
        headers: authHeaders(),
      },
    );
    if (!response.ok) {
      handleUnauthorized(response);
      const errorData = await response.json().catch(() => ({}));
      throw new Error(
        errorData.error || "Failed to create new warehouse on ShipStation API.",
      );
    }
    return response.json();
  },

  // Fetches a short-lived ShipEngine Elements Platform JWT (RS256), signed
  // server-side, scoped to the given seller account (the Elements "tenant").
  // ElementsProvider's getToken callback expects a raw JWT string back.
  getElementsToken: async (accountId) => {
    const response = await fetch(
      `${API_BASE_URL}/api/elements-token/${accountId}`,
      {
        headers: authHeaders(),
      },
    );
    if (!response.ok) {
      handleUnauthorized(response);
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || "Failed to fetch Elements token");
    }
    const data = await response.json();
    return data.token;
  },

  // ---- Shipping page: orders + Purchase Label element ----

  // Order types the UI may create (served from the backend registry).
  listOrderTypes: async () => {
    const response = await fetch(`${API_BASE_URL}/api/order-types`, {
      headers: authHeaders(),
    });
    if (!response.ok) {
      handleUnauthorized(response);
      throw new Error("Failed to load order types.");
    }
    const data = await response.json();
    return data.orderTypes || [];
  },

  listOrders: async (accountId) => {
    const response = await fetch(`${API_BASE_URL}/api/orders/${accountId}`, {
      headers: authHeaders(),
    });
    if (!response.ok) {
      handleUnauthorized(response);
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || "Failed to load orders.");
    }
    const data = await response.json();
    return data.orders || [];
  },

  // Deliberately a plain fetch (no retry): retrying a create could produce
  // duplicate shipments.
  createOrder: async (accountId, orderType) => {
    const response = await fetch(`${API_BASE_URL}/api/orders/${accountId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ orderType }),
    });
    if (!response.ok) {
      handleUnauthorized(response);
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || "Failed to create order.");
    }
    return response.json();
  },

  // Re-syncs shipment status and label/tracking from ShipStation.
  refreshOrder: async (accountId, shipmentId) => {
    const response = await fetch(
      `${API_BASE_URL}/api/orders/${accountId}/${shipmentId}/refresh`,
      {
        method: "POST",
        headers: authHeaders(),
      },
    );
    if (!response.ok) {
      handleUnauthorized(response);
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || "Failed to refresh order.");
    }
    return response.json();
  },

  // Removes the order from the demo's own table only; nothing is changed in
  // ShipStation. Plain fetch (no retry), like createOrder.
  deleteOrder: async (accountId, shipmentId) => {
    const response = await fetch(
      `${API_BASE_URL}/api/orders/${accountId}/${shipmentId}`,
      {
        method: "DELETE",
        headers: authHeaders(),
      },
    );
    if (!response.ok) {
      handleUnauthorized(response);
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || "Failed to delete order.");
    }
    return response.json();
  },
};
