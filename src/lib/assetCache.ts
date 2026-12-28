// Uzak GLB modelleri için bir-kez-indir önbelleği.
// Modeller /api/glb proxy'si üzerinden (CORS yok) çekilir ve IndexedDB'ye
// ArrayBuffer olarak yazılır. Sonraki girişlerde diskten anında yüklenir.

const DB_NAME = "nbb-models";
const STORE = "glb";
const VERSION = 1;

let dbp: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function idbGet(url: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openDB();
    return await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const r = tx.objectStore(STORE).get(url);
      r.onsuccess = () => resolve((r.result as ArrayBuffer) || null);
      r.onerror = () => reject(r.error);
    });
  } catch {
    return null;
  }
}

async function idbPut(url: string, buf: ArrayBuffer): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(buf, url);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* kota dolu olabilir — sessizce yoksay, HTTP önbelleği devreye girer */
  }
}

export function proxyUrl(url: string) {
  return `/api/glb?u=${encodeURIComponent(url)}`;
}

/** Tek modeli indir (önbellek varsa oradan), ArrayBuffer döndür. */
export async function fetchGlbCached(
  url: string,
  onBytes?: (loaded: number, total: number) => void
): Promise<ArrayBuffer> {
  const cached = await idbGet(url);
  if (cached) {
    onBytes?.(cached.byteLength, cached.byteLength);
    return cached;
  }
  const res = await fetch(proxyUrl(url));
  if (!res.ok) throw new Error(`model indirilemedi: ${url} (${res.status})`);
  const total = Number(res.headers.get("content-length") || 0);
  if (!res.body || !onBytes) {
    const buf = await res.arrayBuffer();
    await idbPut(url, buf);
    onBytes?.(buf.byteLength, buf.byteLength || total);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onBytes(loaded, total);
  }
  const buf = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  await idbPut(url, buf.buffer);
  onBytes(loaded, loaded || total);
  return buf.buffer;
}

/** İndirilen tamponu GLTF'e çevir (parse). */
export async function parseGlb(buf: ArrayBuffer): Promise<GLTFResultLike> {
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const loader = new GLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(buf, "", (gltf) => resolve(gltf as GLTFResultLike), reject);
  });
}

// three'nin GLTF tipini loosly tanımla (döngüsel import olmasın)
import type * as THREE from "three";
export type GLTFResultLike = {
  scene: THREE.Group;
  scenes: THREE.Group[];
  animations: THREE.AnimationClip[];
};

/** Önbellek + parse ile GLTF yükle (React hook dostu). */
export async function loadGltfCached(url: string): Promise<GLTFResultLike> {
  const buf = await fetchGlbCached(url);
  return parseGlb(buf);
}
