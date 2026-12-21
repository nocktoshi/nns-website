/**
 * Universal wallet hook that supports both Rose and legacy Iris wallets
 * - Prefers Rose wallet (modern, uses EIP-6963)
 * - Falls back to Iris wallet (legacy, uses window.nockchain)
 */

import { useEffect, useMemo, useState } from 'react';
import { NockchainProvider } from '@nockchain/sdk';
import * as wasm from '@nockchain/sdk/wasm';
import { RPC_CHANGE_EVENT, RPC_STORAGE_KEY, readRpcUrl } from '@/lib/rpc';
import { discoverNockWallet, waitForNockWallet, wrapInjectedProvider } from '@/lib/eip6963-wallets';
import { withoutNullFields } from '@/lib/protobuf-fields';
import {
  nockchainTxToRawTx,
  rawTxFromProtobuf,
  rawTxToProtobuf,
  rawTxV1ToNockchainTx,
} from '@nockchain/rose-ts';

const WASM_INIT_KEY = '__nockchain_wasm_init_promise__';
const PROVIDER_KEY = '__nockchain_provider__';
const WALLET_TYPE_KEY = '__nockchain_wallet_type__';

function ensureWasmInitializedOnce() {
  const g = globalThis;
  const existing = g[WASM_INIT_KEY];
  if (existing && existing instanceof Promise) {
    return existing.catch((err) => {
      if (g[WASM_INIT_KEY] === existing) {
        delete g[WASM_INIT_KEY];
      }
      throw err;
    });
  }

  const p = wasm.default().catch((err) => {
    if (g[WASM_INIT_KEY] === p) {
      delete g[WASM_INIT_KEY];
    }
    throw err;
  });

  g[WASM_INIT_KEY] = p;
  return p;
}

/**
 * Detect which wallet is available (synchronous check)
 */
function detectWalletType() {
  if (typeof window === 'undefined') return null;

  // Check for Rose using EIP-6963 (synchronous)
  if (NockchainProvider.isInstalled()) {
    return 'rose';
  }

  // An installed Iris extension outranks the wallet this site announces.
  if (window.nockchain && typeof window.nockchain.request === 'function') {
    return 'iris';
  }

  if (discoverNockWallet()) {
    return 'nock';
  }

  return null;
}

async function getProviderOnce() {
  const g = globalThis;
  const existing = g[PROVIDER_KEY];
  
  // Check if we already have a cached provider (Rose or Iris wrapper)
  if (existing) {
    // Rose provider
    if (existing instanceof NockchainProvider) return existing;
    if (existing._isIrisWrapper) return existing;
    if (existing._isNockWallet) return existing;
  }

  // Check for Rose wallet first (preferred) - quick EIP-6963 check
  const roseFound = await NockchainProvider.waitForInstallation(500);
  if (roseFound) {
    const provider = new NockchainProvider();
    g[PROVIDER_KEY] = provider;
    g[WALLET_TYPE_KEY] = 'rose';
    return provider;
  }

  if (typeof window !== 'undefined' && window.nockchain && typeof window.nockchain.request === 'function') {
    const irisProvider = createIrisProviderWrapper(window.nockchain);
    g[PROVIDER_KEY] = irisProvider;
    g[WALLET_TYPE_KEY] = 'iris';
    return irisProvider;
  }

  const nockInjected = await waitForNockWallet(500);
  if (nockInjected) {
    const provider = wrapInjectedProvider(nockInjected);
    g[PROVIDER_KEY] = provider;
    g[WALLET_TYPE_KEY] = 'nock';
    return provider;
  }

  throw new Error('No wallet found. Please install Rose, Nock Wallet, or Iris.');
}

function irisApiVersion(nockchain) {
  return typeof nockchain?.api === 'string' ? nockchain.api.trim() : '';
}

/**
 * Create a provider wrapper for legacy Iris that matches the NockchainProvider interface
 */
export function createIrisProviderWrapper(nockchain) {
  const eventListeners = new Map();
  let accounts = [];

  const wrapper = {
    // Marker to identify this as an Iris wrapper for caching
    _isIrisWrapper: true,
    _nockchain: nockchain,
    
    get accounts() { return [...accounts]; },
    get isConnected() { return accounts.length > 0; },
    
    async connect() {
      const result = await nockchain.request({ method: 'nock_connect' });
      accounts = result.pkh ? [result.pkh] : [];
      return result;
    },
    
    async request(args) {
      return nockchain.request(args);
    },
    
    async signRawTx(params) {
      // Iris expects protobuf JS objects, not wasm-bindgen objects.
      // Convert any wasm object (has `toProtobuf()`) before sending.
      const toProtobuf = (obj) =>
        obj && typeof obj.toProtobuf === 'function' ? obj.toProtobuf() : obj;
      const rawTx = withoutNullFields(toProtobuf(params.rawTx));
      const api = irisApiVersion(nockchain);

      // Current Iris maps nock_signRawTx through wasm before the background
      // worker initializes that wasm, which throws
      // "Cannot read properties of undefined (reading 'rawTxFromProtobuf')".
      // API 1 nock_signTx initializes wasm in the signing handler first.
      if (api.startsWith('1')) {
        const tx = rawTxV1ToNockchainTx(rawTxFromProtobuf(rawTx));
        const signed = await this.request({
          method: 'nock_signTx',
          api,
          params: { tx },
        });
        const signedTx = signed?.tx;
        if (!signedTx) throw new Error('Iris did not return a signed transaction');
        return rawTxToProtobuf(nockchainTxToRawTx(signedTx));
      }

      const protobufParams = {
        rawTx,
        notes: (params.notes ?? []).map((note) => withoutNullFields(toProtobuf(note))),
        spendConditions: (params.spendConditions ?? []).map((sc) =>
          withoutNullFields(toProtobuf(sc))
        ),
      };

      return this.request({
        method: 'nock_signRawTx',
        params: [protobufParams],
      });
    },

    async signMessage(message) {
      return this.request({
        method: 'nock_signMessage',
        params: [message],
      });
    },
    
    on(event, listener) {
      if (!eventListeners.has(event)) {
        eventListeners.set(event, new Set());
      }
      eventListeners.get(event).add(listener);
      
      // Also register on the underlying nockchain if it supports events
      if (nockchain.on) {
        nockchain.on(event, listener);
      }
    },
    
    off(event, listener) {
      const listeners = eventListeners.get(event);
      if (listeners) {
        listeners.delete(listener);
      }
      
      // Also unregister from underlying nockchain
      if (nockchain.off) {
        nockchain.off(event, listener);
      }
    },
    
    dispose() {
      eventListeners.clear();
    },
  };

  return wrapper;
}

export function useWallet({ rpcUrl } = {}) {
  const [storedUrl, setStoredUrl] = useState(readRpcUrl);
  const activeUrl = rpcUrl || storedUrl;
  const [provider, setProvider] = useState(null);
  const [rpcClient, setRpcClient] = useState(null);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);
  const [walletType, setWalletType] = useState(null);
  const options = useMemo(() => ({ rpcUrl: activeUrl }), [activeUrl]);

  useEffect(() => {
    if (rpcUrl) return undefined;
    const onChange = (event) => setStoredUrl(event.detail || readRpcUrl());
    const onStorage = (event) => {
      if (event.key === RPC_STORAGE_KEY) setStoredUrl(readRpcUrl());
    };
    window.addEventListener(RPC_CHANGE_EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(RPC_CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [rpcUrl]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setStatus('loading');
      setError(null);

      try {
        // First do a quick synchronous check for wallet type
        const detectedType = detectWalletType();
        if (!cancelled) setWalletType(detectedType);

        const [, provider] = await Promise.all([
          ensureWasmInitializedOnce(),
          getProviderOnce(),
        ]);

        if (cancelled) return;

        // Update wallet type from the async detection
        const g = globalThis;
        const asyncType = g[WALLET_TYPE_KEY] || detectedType;
        setWalletType(asyncType);

        setProvider(provider);
        const GrpcClientCtor = wasm.GrpcClient;
        setRpcClient(GrpcClientCtor ? new GrpcClientCtor(options.rpcUrl) : null);
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        setError(err);
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [options]);

  return {
    provider,
    rpcClient,
    wasm,
    status,
    error,
    walletType,
    isReady: status === 'ready',
  };
}

