import type { WarpAccount } from '@shared/types';
import { DEFAULT_WARP_PEER_PUBLIC_KEY } from '@shared/constants';

interface StoredEntry {
  value: string;
  expiration?: number; // unix epoch seconds
  metadata?: unknown;
}

export class MockKVNamespace implements KVNamespace {
  private readonly store = new Map<string, StoredEntry>();

  private readEntry(key: string): StoredEntry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (entry.expiration !== undefined && entry.expiration <= nowSec) {
      this.store.delete(key);
      return null;
    }
    return entry;
  }

  get(key: string, options?: Partial<KVNamespaceGetOptions<undefined>>): Promise<string | null>;
  get(key: string, type: 'text'): Promise<string | null>;
  get<ExpectedValue = unknown>(key: string, type: 'json'): Promise<ExpectedValue | null>;
  get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
  get(key: string, type: 'stream'): Promise<ReadableStream | null>;
  get(
    key: string,
    options?: KVNamespaceGetOptions<'text'>,
  ): Promise<string | null>;
  get<ExpectedValue = unknown>(
    key: string,
    options?: KVNamespaceGetOptions<'json'>,
  ): Promise<ExpectedValue | null>;
  get(
    key: string,
    options?: KVNamespaceGetOptions<'arrayBuffer'>,
  ): Promise<ArrayBuffer | null>;
  get(
    key: string,
    options?: KVNamespaceGetOptions<'stream'>,
  ): Promise<ReadableStream | null>;
  get(
    keys: string[],
    type?: 'text' | 'json' | KVNamespaceGetOptions<'text'> | KVNamespaceGetOptions<'json'>,
  ): Promise<Map<string, unknown>>;
  async get(keyOrKeys: string | string[], options?: unknown): Promise<unknown> {
    const type =
      typeof options === 'string'
        ? options
        : (options as { type?: string } | undefined)?.type || 'text';

    if (Array.isArray(keyOrKeys)) {
      const map = new Map<string, unknown>();
      for (const k of keyOrKeys) {
        map.set(k, await this.get(k, type as 'text'));
      }
      return map;
    }

    const entry = this.readEntry(keyOrKeys);
    if (!entry) return null;

    if (type === 'json') {
      return JSON.parse(entry.value);
    }
    if (type === 'arrayBuffer') {
      return new TextEncoder().encode(entry.value).buffer;
    }
    if (type === 'stream') {
      const bytes = new TextEncoder().encode(entry.value);
      return new ReadableStream({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      });
    }
    return entry.value;
  }

  async put(
    key: string,
    value: string | ArrayBuffer | ArrayBufferView | ReadableStream,
    options?: KVNamespacePutOptions,
  ): Promise<void> {
    let serialized: string;
    if (typeof value === 'string') {
      serialized = value;
    } else if (value instanceof ArrayBuffer) {
      serialized = new TextDecoder().decode(new Uint8Array(value));
    } else if (ArrayBuffer.isView(value)) {
      serialized = new TextDecoder().decode(
        new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
      );
    } else {
      const reader = value.getReader();
      const chunks: Uint8Array[] = [];
      for (;;) {
        const { value: chunk, done } = await reader.read();
        if (done) break;
        if (chunk) chunks.push(chunk);
      }
      const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }
      serialized = new TextDecoder().decode(merged);
    }

    let expiration: number | undefined;
    if (options?.expiration !== undefined) {
      expiration = options.expiration;
    } else if (options?.expirationTtl !== undefined) {
      expiration = Math.floor(Date.now() / 1000) + options.expirationTtl;
    }

    this.store.set(key, {
      value: serialized,
      expiration,
      metadata: options?.metadata,
    });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async list<Metadata = unknown>(
    options?: KVNamespaceListOptions,
  ): Promise<KVNamespaceListResult<Metadata, string>> {
    const prefix = options?.prefix ?? '';
    const limit = options?.limit ?? 1000;
    const nowSec = Math.floor(Date.now() / 1000);
    const keys: KVNamespaceListKey<Metadata, string>[] = [];

    for (const [name, entry] of this.store.entries()) {
      if (entry.expiration !== undefined && entry.expiration <= nowSec) {
        this.store.delete(name);
        continue;
      }
      if (!name.startsWith(prefix)) continue;
      keys.push({
        name,
        expiration: entry.expiration,
        metadata: entry.metadata as Metadata,
      });
      if (keys.length >= limit) break;
    }

    return {
      keys,
      list_complete: true,
      cacheStatus: null,
    };
  }

  getWithMetadata<Metadata = unknown>(
    key: string,
    options?: Partial<KVNamespaceGetOptions<undefined>>,
  ): Promise<KVNamespaceGetWithMetadataResult<string, Metadata>>;
  getWithMetadata<Metadata = unknown>(
    key: string,
    type: 'text',
  ): Promise<KVNamespaceGetWithMetadataResult<string, Metadata>>;
  getWithMetadata<ExpectedValue = unknown, Metadata = unknown>(
    key: string,
    type: 'json',
  ): Promise<KVNamespaceGetWithMetadataResult<ExpectedValue, Metadata>>;
  getWithMetadata<Metadata = unknown>(
    key: string,
    type: 'arrayBuffer',
  ): Promise<KVNamespaceGetWithMetadataResult<ArrayBuffer, Metadata>>;
  getWithMetadata<Metadata = unknown>(
    key: string,
    type: 'stream',
  ): Promise<KVNamespaceGetWithMetadataResult<ReadableStream, Metadata>>;
  getWithMetadata<Metadata = unknown>(
    keys: string[],
    type?: unknown,
  ): Promise<Map<string, KVNamespaceGetWithMetadataResult<unknown, Metadata>>>;
  async getWithMetadata(keyOrKeys: string | string[], options?: unknown): Promise<unknown> {
    if (Array.isArray(keyOrKeys)) {
      const map = new Map<string, unknown>();
      for (const k of keyOrKeys) {
        map.set(k, await this.getWithMetadata(k, options as 'text'));
      }
      return map;
    }
    const entry = this.readEntry(keyOrKeys);
    const value = await this.get(keyOrKeys, options as 'text');
    return {
      value,
      metadata: entry?.metadata ?? null,
      cacheStatus: null,
    };
  }

  clear(): void {
    this.store.clear();
  }
}

export class MockAssetsFetcher implements Fetcher {
  private readonly files: Map<string, { body: string; contentType: string }>;

  constructor(initialFiles?: Record<string, { body: string; contentType: string }>) {
    this.files = new Map(
      Object.entries(
        initialFiles ?? {
          '/index.html': {
            body: '<!doctype html><html><head><title>Vasl Panel Pages UI</title></head><body><div id="app"></div></body></html>',
            contentType: 'text/html; charset=utf-8',
          },
          '/assets/app.js': {
            body: 'console.log("vasl-pages-asset");',
            contentType: 'application/javascript; charset=utf-8',
          },
          '/favicon.svg': {
            body: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
            contentType: 'image/svg+xml',
          },
        },
      ),
    );
  }

  async fetch(input: RequestInfo | URL, _init?: RequestInit): Promise<Response> {
    const reqUrl =
      typeof input === 'string'
        ? new URL(input)
        : input instanceof URL
          ? input
          : new URL(input.url);
    const asset = this.files.get(reqUrl.pathname);
    if (!asset) {
      return new Response('Not Found', { status: 404 });
    }
    return new Response(asset.body, {
      status: 200,
      headers: { 'content-type': asset.contentType },
    });
  }

  connect(): Socket {
    throw new Error('MockAssetsFetcher.connect is not implemented');
  }
}

export function createMockWarpAccount(overrides?: Partial<WarpAccount>): WarpAccount {
  return {
    id: 'warp-primary-id',
    privateKey: 'cHJpdmF0ZS1rZXktMzItYnl0ZXMtcGxhY2Vob2xkZXI=',
    publicKey: 'cHVibGljLWtleS0zMi1ieXRlcy1wbGFjZWhvbGRlcjE=',
    peerPublicKey: DEFAULT_WARP_PEER_PUBLIC_KEY,
    ipv4: '172.16.0.2',
    ipv6: '2606:4700:110:8a36:df92:102a:9602:fa18',
    reserved: [12, 34, 56],
    clientId: 'DCK4',
    mtu: 1280,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}
