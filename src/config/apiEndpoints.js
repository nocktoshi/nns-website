const API_DOCS_BASE_URL = "https://api.nns.id";
const API_DOCS_PAYMENT_ADDRESS =
  "8s29XUK8Do7QWt2MHfPdd1gDSta6db4c3bQrxP1YdJNfXpL3WPzTT5";
const API_DOCS_DEMO_NAME = "nocktoshi.nock";

/**
 * Base URL used for `fetch` from the playground.
 * In `vite` dev, use a same-origin prefix proxied to the registrar.
 */
function getPlaygroundFetchBaseUrl() {
  if (import.meta.env.DEV) {
    return "/__playground-api";
  }
  return API_DOCS_BASE_URL;
}

const apiDocsEndpoints = [
  {
    id: "resolve",
    method: "GET",
    path: "/resolve",
    description:
      "Bidirectional resolution: name -> resolution address and owner, or address -> a name that resolves to it. Provide exactly one of name or address.",
    params: [
      {
        name: "name",
        type: "string",
        description:
          "Full .nock domain, e.g. logan.nock. Must match /^[a-z0-9]+\\.nock$/.",
      },
      {
        name: "address",
        type: "string",
        description: "Nockchain wallet address (base58).",
      },
    ],
    examples: [
      {
        label: "name -> address",
        request: `curl '${API_DOCS_BASE_URL}/resolve?name=logan.nock'`,
        response: `{\n  "address": "8s29XUK8Do7QWt2MHfPdd1gDSta6db4c3bQrxP1YdJNfXpL3WPzTT5",\n  "owner": "8s29XUK8Do7QWt2MHfPdd1gDSta6db4c3bQrxP1YdJNfXpL3WPzTT5"\n}`,
        status: 200,
      },
      {
        label: "address -> name",
        request: `curl '${API_DOCS_BASE_URL}/resolve?address=8s29XUK8Do7QWt2MHfPdd1gDSta6db4c3bQrxP1YdJNfXpL3WPzTT5'`,
        response: `{\n  "name": "logan.nock"\n}`,
        status: 200,
      },
      {
        label: "Not found",
        request: `curl '${API_DOCS_BASE_URL}/resolve?name=notfound.nock'`,
        response: `{\n  "error": "Name not registered"\n}`,
        status: 404,
      },
    ],
  },
  {
    id: "search",
    method: "GET",
    path: "/search",
    description:
      "Check availability and status for a name, or list names whose owner is an address. Registered results include the owner and the current resolution address.",
    params: [
      {
        name: "name",
        type: "string",
        description:
          "Label or full .nock domain. Both 'logan' and 'logan.nock' are accepted.",
      },
      {
        name: "address",
        type: "string",
        description:
          "Wallet address. Returns pending reservations and names whose owner is that address.",
      },
    ],
    examples: [
      {
        label: "Search a name",
        request: `curl '${API_DOCS_BASE_URL}/search?name=logan.nock'`,
        response: `{\n  "name": "logan.nock",\n  "price": 500,\n  "status": "registered",\n  "owner": "8s29XU...TT5",\n  "address": "8s29XU...TT5",\n  "registeredAt": 1730000000000\n}`,
        status: 200,
      },
      {
        label: "Search by address",
        request: `curl '${API_DOCS_BASE_URL}/search?address=8s29XUK8Do7QWt2MHfPdd1gDSta6db4c3bQrxP1YdJNfXpL3WPzTT5'`,
        response: `{\n  "address": "8s29XU...TT5",\n  "pending": [\n    { "address": "...", "name": "soon.nock", "status": "pending", "timestamp": 1730000000000 }\n  ],\n  "verified": [\n    {\n      "address": "...",\n      "owner": "...",\n      "resolved": "...",\n      "name": "logan.nock",\n      "status": "registered",\n      "timestamp": 1730000000000,\n      "date": "2026-01-01T00:00:00.000Z",\n      "txHash": "..."\n    }\n  ]\n}`,
        status: 200,
      },
    ],
  },
  {
    id: "pending",
    method: "GET",
    path: "/pending",
    description: "List all pending registrations, most recent first.",
    params: [],
    examples: [
      {
        label: "Request",
        request: `curl '${API_DOCS_BASE_URL}/pending'`,
        response: `[\n  {\n    "address": "8s29XU...TT5",\n    "name": "logan.nock",\n    "status": "pending",\n    "timestamp": 1730000000000\n  }\n]`,
        status: 200,
      },
    ],
  },
  {
    id: "verified",
    method: "GET",
    path: "/verified",
    description: "List all registered (verified) names, most recent first.",
    params: [],
    examples: [
      {
        label: "Request",
        request: `curl '${API_DOCS_BASE_URL}/verified'`,
        response: `[\n  {\n    "address": "8s29XU...TT5",\n    "owner": "8s29XU...TT5",\n    "resolved": "8s29XU...TT5",\n    "name": "logan.nock",\n    "status": "registered",\n    "timestamp": 1730000000000,\n    "date": "2026-01-01T00:00:00.000Z",\n    "txHash": "..."\n  }\n]`,
        status: 200,
      },
    ],
  },
  {
    id: "register",
    method: "POST",
    path: "/register",
    description:
      "Create a payment-pending registration reserving a name for an address. The client has 7 days to send the fee on-chain to the NNS payment address and call /verify.",
    body: [
      {
        name: "address",
        type: "string",
        required: true,
        description: "Nockchain wallet address that will own the name.",
      },
      {
        name: "name",
        type: "string",
        required: true,
        description: "Lowercase alphanumeric label ending in .nock.",
      },
    ],
    examples: [
      {
        label: "Request",
        request: `curl -X POST '${API_DOCS_BASE_URL}/register' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"address":"8s29XU...TT5","name":"logan.nock"}'`,
        response: `{\n  "address": "8s29XU...TT5",\n  "name": "logan.nock",\n  "status": "pending"\n}`,
        status: 200,
      },
      {
        label: "Validation error",
        request: "# invalid name",
        response: `{\n  "error": "Name must be alphanumeric lowercase and end with .nock"\n}`,
        status: 400,
      },
    ],
  },
  {
    id: "verify",
    method: "POST",
    path: "/verify",
    description:
      "Verify the on-chain payment and finalize registration.",
    body: [
      {
        name: "address",
        type: "string",
        required: true,
        description: "The same address used in /register.",
      },
      {
        name: "name",
        type: "string",
        required: true,
        description: "The .nock name to finalize.",
      },
    ],
    examples: [
      {
        label: "Success",
        request: `curl -X POST '${API_DOCS_BASE_URL}/verify' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"address":"8s29XU...TT5","name":"logan.nock"}'`,
        response: `{\n  "message": "Registration successful!",\n  "registration": {\n    "address": "8s29XU...TT5",\n    "name": "logan.nock",\n    "status": "registered",\n    "timestamp": 1730000000000,\n    "date": "2026-01-01T00:00:00.000Z",\n    "txHash": "..."\n  }\n}`,
        status: 200,
      },
      {
        label: "No payment found",
        request: "# no matching tx on-chain yet",
        response: `{\n  "error": "Payment not found"\n}`,
        status: 400,
      },
      {
        label: "Payment not buried yet",
        request: "# payment is on chain, but fewer than 10 blocks have buried it",
        response: `{\n  "error": "payment is not final"\n}`,
        status: 409,
      },
    ],
  },
  {
    id: "gift",
    method: "POST",
    path: "/gift",
    description:
      "Gift an unregistered name. Only the treasury can gift. Sign {\"address\",\"kind\":\"gift\",\"name\",\"nonce\"} with the treasury key. No payment is required.",
    body: [
      {
        name: "name",
        type: "string",
        required: true,
        description: "Lowercase alphanumeric label ending in .nock.",
      },
      {
        name: "address",
        type: "string",
        required: true,
        description: "Recipient address. The gift sets both owner and resolution to this address.",
      },
      {
        name: "publicKey",
        type: "string",
        required: true,
        description: "Treasury Cheetah public key, hex or base58. It must hash to the treasury address.",
      },
      {
        name: "signature",
        type: "object",
        required: true,
        description: "Cheetah signature { c, s } over the canonical gift payload.",
      },
      {
        name: "nonce",
        type: "string",
        required: true,
        description: "One-time nonce included in the signed payload.",
      },
    ],
    examples: [
      {
        label: "Request",
        request: `curl -X POST '${API_DOCS_BASE_URL}/gift' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"name":"logan.nock","address":"8s29XU...TT5","publicKey":"...","signature":{"c":"...","s":"..."},"nonce":"..."}'`,
        response: `{\n  "name": "logan.nock",\n  "owner": "8s29XU...TT5",\n  "address": "8s29XU...TT5",\n  "status": "registered"\n}`,
        status: 200,
      },
      {
        label: "Not the treasury",
        request: "# public key does not hash to the treasury",
        response: `{\n  "error": "public key is not the treasury"\n}`,
        status: 400,
      },
    ],
  },
  {
    id: "set-address",
    method: "POST",
    path: "/set-address",
    description:
      "Change the resolution address of a name. Only the current owner can do this. Ownership stays with the original owner. Sign {\"address\",\"kind\":\"set-address\",\"name\",\"nonce\"} with the owner key.",
    body: [
      {
        name: "name",
        type: "string",
        required: true,
        description: "The registered .nock name.",
      },
      {
        name: "address",
        type: "string",
        required: true,
        description: "New resolution address.",
      },
      {
        name: "owner",
        type: "string",
        required: true,
        description: "Current owner address.",
      },
      {
        name: "publicKey",
        type: "string",
        required: true,
        description: "Owner Cheetah public key, hex or base58. It must hash to the current owner.",
      },
      {
        name: "signature",
        type: "object",
        required: true,
        description: "Cheetah signature { c, s } over the canonical set-address payload.",
      },
      {
        name: "nonce",
        type: "string",
        required: true,
        description: "One-time nonce included in the signed payload.",
      },
    ],
    examples: [
      {
        label: "Request",
        request: `curl -X POST '${API_DOCS_BASE_URL}/set-address' \\\n  -H 'Content-Type: application/json' \\\n  -d '{"name":"logan.nock","address":"...","owner":"8s29XU...TT5","publicKey":"...","signature":{"c":"...","s":"..."},"nonce":"..."}'`,
        response: `{\n  "name": "logan.nock",\n  "owner": "8s29XU...TT5",\n  "address": "..."\n}`,
        status: 200,
      },
      {
        label: "Not the owner",
        request: "# caller is not the current owner",
        response: `{\n  "error": "caller is not the owner"\n}`,
        status: 409,
      },
    ],
  },
];

const apiDocsQuickstartSnippets = {
  curl: `curl '${API_DOCS_BASE_URL}/resolve?name=logan.nock'`,
  javascript: `const res = await fetch(
  '${API_DOCS_BASE_URL}/resolve?name=logan.nock'
);
const { address } = await res.json();
console.log(address);`,
  node: `import { request } from 'undici';

const { body } = await request(
  '${API_DOCS_BASE_URL}/resolve?name=logan.nock'
);
const { address } = await body.json();`,
};

const playgroundEndpointGroups = [
  {
    id: "registrar",
    label: "Registrar",
    endpoints: [
      { id: "health", method: "GET", path: "/health", summary: "Service liveness." },
      { id: "status", method: "GET", path: "/status", summary: "Root, size, treasury, and finality." },
      { id: "pending", method: "GET", path: "/pending", summary: "List pending reservations." },
      { id: "verified", method: "GET", path: "/verified", summary: "List registered names." },
      {
        id: "fee",
        method: "GET",
        path: "/fee/nocktoshi.nock",
        summary: "Fee in nicks for a name.",
      },
      {
        id: "resolve",
        method: "GET",
        path: "/resolve",
        summary: "Resolve a name to its address and owner, or an address to a name.",
        query: [
          { name: "name", required: false, placeholder: "logan.nock" },
          { name: "address", required: false, placeholder: "8s29XU..." },
        ],
      },
      {
        id: "search",
        method: "GET",
        path: "/search",
        summary: "Search availability, owner, and resolution address.",
        query: [
          { name: "name", required: false, placeholder: "logan" },
          { name: "address", required: false, placeholder: "8s29XU..." },
        ],
      },
      {
        id: "register",
        method: "POST",
        path: "/register",
        summary: "Reserve a name for an address.",
        dangerous: true,
        bodyTemplate: { address: "", name: "" },
        requiredBodyFields: ["address", "name"],
      },
      {
        id: "verify",
        method: "POST",
        path: "/verify",
        summary: "Finalize a reservation after the treasury payment.",
        dangerous: true,
        bodyTemplate: { address: "", name: "" },
        requiredBodyFields: ["address", "name"],
      },
      {
        id: "gift",
        method: "POST",
        path: "/gift",
        summary: "Gift a free name. Treasury signature required.",
        dangerous: true,
        bodyTemplate: {
          name: "",
          address: "",
          publicKey: "",
          signature: { c: "", s: "" },
          nonce: "",
        },
        requiredBodyFields: ["name", "address", "publicKey", "signature", "nonce"],
      },
      {
        id: "set-address",
        method: "POST",
        path: "/set-address",
        summary: "Change a name's resolution address. Owner signature required.",
        dangerous: true,
        bodyTemplate: {
          name: "",
          address: "",
          owner: "",
          publicKey: "",
          signature: { c: "", s: "" },
          nonce: "",
        },
        requiredBodyFields: [
          "name",
          "address",
          "owner",
          "publicKey",
          "signature",
          "nonce",
        ],
      },
    ],
  },
];

export {
  API_DOCS_BASE_URL,
  API_DOCS_PAYMENT_ADDRESS,
  API_DOCS_DEMO_NAME,
  getPlaygroundFetchBaseUrl,
  apiDocsEndpoints,
  apiDocsQuickstartSnippets,
  playgroundEndpointGroups,
};
