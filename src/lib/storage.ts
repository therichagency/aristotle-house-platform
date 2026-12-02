import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

/**
 * Private file storage. Nothing here is ever linked directly: downloads go through
 * /api/files/[id], which checks permissions on the record that owns the file.
 */
const driver = process.env.STORAGE_DRIVER ?? (process.env.BLOB_READ_WRITE_TOKEN ? "blob" : "local");
const LOCAL_ROOT = path.join(process.cwd(), "storage");

export async function putFile(name: string, contentType: string, data: Buffer) {
  const key = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-${name.replace(/[^\w.\-]+/g, "_")}`;
  if (driver === "blob") {
    const { put } = await import("@vercel/blob");
    await put(key, data, { access: "private", contentType, addRandomSuffix: false });
  } else {
    const p = path.join(LOCAL_ROOT, key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data);
  }
  return key;
}

export async function getFile(key: string): Promise<ReadableStream | Buffer | null> {
  if (driver === "blob") {
    const { get } = await import("@vercel/blob");
    const res = await get(key, { access: "private" });
    if (!res || res.statusCode !== 200) return null;
    return res.stream;
  }
  try { return await fs.readFile(path.join(LOCAL_ROOT, key)); } catch { return null; }
}

/** Stream a stored file, honouring HTTP Range requests so videos can seek. */
export async function fileResponse(key: string, contentType: string, range: string | null): Promise<{ status: number; body: BodyInit | null; headers: Record<string, string> }> {
  if (driver === "blob") {
    const { head } = await import("@vercel/blob");
    const meta = await head(key).catch(() => null);
    if (!meta) return { status: 404, body: null, headers: {} };
    const res = await fetch(meta.url, { headers: { Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}`, ...(range ? { Range: range } : {}) } });
    const h: Record<string, string> = { "Content-Type": contentType, "Accept-Ranges": "bytes" };
    for (const k of ["content-length", "content-range"]) { const v = res.headers.get(k); if (v) h[k] = v; }
    return { status: res.status, body: res.body, headers: h };
  }
  let buf: Buffer;
  try { buf = await fs.readFile(path.join(LOCAL_ROOT, key)); } catch { return { status: 404, body: null, headers: {} }; }
  const size = buf.length;
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? parseInt(m[1], 10) : size - parseInt(m[2], 10);
    let end = m[1] && m[2] ? parseInt(m[2], 10) : size - 1;
    if (!m[1]) end = size - 1;
    start = Math.max(0, start); end = Math.min(size - 1, end);
    if (start > end) return { status: 416, body: null, headers: { "Content-Range": `bytes */${size}` } };
    return { status: 206, body: new Uint8Array(buf.subarray(start, end + 1)), headers: { "Content-Type": contentType, "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } };
  }
  return { status: 200, body: new Uint8Array(buf), headers: { "Content-Type": contentType, "Accept-Ranges": "bytes", "Content-Length": String(size) } };
}

export const storageDriver = driver;
