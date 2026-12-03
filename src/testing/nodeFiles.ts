// Test-only access to Node's fs, path, url, and zlib. The project has no @types/node, so the modules are
// loaded with a non-literal specifier and described by the minimal interfaces used here.

interface NodeFs {
  readFileSync(path: string): Uint8Array;
}
interface NodeZlib {
  inflateSync(data: Uint8Array): Uint8Array;
  deflateSync(data: Uint8Array, options?: { level?: number }): Uint8Array;
}
interface NodeUrl {
  fileURLToPath(url: string): string;
  URL: typeof URL;
}

async function load<T>(name: string): Promise<T> {
  return (await import(/* @vite-ignore */ name)) as T;
}

const fs = await load<NodeFs>('node:fs');
const zlib = await load<NodeZlib>('node:zlib');
const url = await load<NodeUrl>('node:url');

export const inflate = (data: Uint8Array): Uint8Array => new Uint8Array(zlib.inflateSync(data));
export const deflate = (data: Uint8Array): Uint8Array => new Uint8Array(zlib.deflateSync(data));
/** zlib level 1: fastest, for large generated test images whose file size does not matter. Lossless like any level. */
export const deflateFast = (data: Uint8Array): Uint8Array => new Uint8Array(zlib.deflateSync(data, { level: 1 }));

/** Reads a file under `public/demo/` as bytes (the real bundled asset, not a re-rendering). */
export function readDemoFile(name: string): Uint8Array<ArrayBuffer> {
  const path = url.fileURLToPath(new url.URL(`../../public/demo/${name}`, import.meta.url).href);
  return new Uint8Array(fs.readFileSync(path)); // copies into a fresh ArrayBuffer (valid BlobPart)
}
