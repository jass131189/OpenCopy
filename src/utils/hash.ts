import {HashAlgorithm} from '../types/transfer';

// Standard IEEE 802.3 CRC-32 lookup table
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

export class StreamingCRC32 {
  private crc = 0xffffffff;

  update(chunk: Uint8Array): void {
    let crc = this.crc;
    for (let i = 0; i < chunk.length; i++) {
      crc = CRC32_TABLE[(crc ^ chunk[i]) & 0xff] ^ (crc >>> 8);
    }
    this.crc = crc;
  }

  digestHex(): string {
    return ((this.crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0').toLowerCase();
  }
}

export async function computeBlobHash(
  blob: Blob,
  algorithm: HashAlgorithm,
  onProgress?: (bytesHashed: number) => void,
  signal?: AbortSignal
): Promise<string> {
  if (algorithm === 'CRC32') {
    const crc = new StreamingCRC32();
    const chunkSize = 1024 * 1024 * 2; // 2 MB chunks for fast CRC32
    let offset = 0;
    while (offset < blob.size) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const slice = blob.slice(offset, Math.min(offset + chunkSize, blob.size));
      const buffer = await slice.arrayBuffer();
      crc.update(new Uint8Array(buffer));
      offset += buffer.byteLength;
      onProgress?.(offset);
      // Yield briefly to keep UI responsive on huge files
      if (offset < blob.size) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (blob.size === 0) {
      onProgress?.(0);
    }
    return crc.digestHex();
  }

  const subtleAlgo =
    algorithm === 'SHA-1' ? 'SHA-1' : algorithm === 'SHA-512' ? 'SHA-512' : 'SHA-256';
  const buffer = await blob.arrayBuffer();
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const digest = await crypto.subtle.digest(subtleAlgo, buffer);
  onProgress?.(blob.size);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function formatBytes(bytes: number, decimals = 2): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  const value = bytes / Math.pow(k, i);
  return `${value.toFixed(i === 0 ? 0 : dm)} ${sizes[i]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0.0 MB/s';
  if (bytesPerSec < 1024) return `${bytesPerSec.toFixed(0)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  if (bytesPerSec < 1024 * 1024 * 1024) return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  return `${(bytesPerSec / (1024 * 1024 * 1024)).toFixed(2)} GB/s`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00';
  const totalSec = Math.ceil(ms / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseChecksumManifest(text: string): Map<string, string> {
  const map = new Map<string, string>();
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;

    // Standard sha256sum / sha1sum / sha512sum format: "<hex>  <filename>" or "<hex> *<filename>"
    const shaMatch = line.match(/^([a-fA-F0-9]{32,128})\s+[* ]?(.+)$/);
    if (shaMatch) {
      const hash = shaMatch[1].toLowerCase();
      const filePath = shaMatch[2].trim().replace(/^\.\//, '');
      map.set(filePath, hash);
      const baseName = filePath.split('/').pop();
      if (baseName && !map.has(baseName)) {
        map.set(baseName, hash);
      }
      continue;
    }

    // Standard SFV format: "<filename> <8-char-crc32>"
    const sfvMatch = line.match(/^(.+?)\s+([a-fA-F0-9]{8})$/);
    if (sfvMatch) {
      const filePath = sfvMatch[1].trim().replace(/^\.\//, '');
      const hash = sfvMatch[2].toLowerCase();
      map.set(filePath, hash);
      const baseName = filePath.split('/').pop();
      if (baseName && !map.has(baseName)) {
        map.set(baseName, hash);
      }
    }
  }
  return map;
}

export function detectAlgorithmFromHash(hash: string): HashAlgorithm | null {
  const clean = hash.trim();
  if (/^[a-fA-F0-9]{8}$/.test(clean)) return 'CRC32';
  if (/^[a-fA-F0-9]{40}$/.test(clean)) return 'SHA-1';
  if (/^[a-fA-F0-9]{64}$/.test(clean)) return 'SHA-256';
  if (/^[a-fA-F0-9]{128}$/.test(clean)) return 'SHA-512';
  return null;
}

export function generateChecksumManifest(
  items: Array<{relativePath: string; hash?: string}>,
  algorithm: HashAlgorithm
): string {
  const valid = items.filter((i) => i.hash);
  if (algorithm === 'CRC32') {
    const header = `; Generated by OpenCopy (${new Date().toISOString()})\n`;
    return (
      header +
      valid.map((item) => `${item.relativePath} ${item.hash!.toUpperCase()}`).join('\n') +
      '\n'
    );
  }
  return valid.map((item) => `${item.hash!.toLowerCase()}  ${item.relativePath}`).join('\n') + '\n';
}
