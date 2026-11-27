function createDeterministicBuffer(sizeBytes: number, seed: number): Uint8Array {
  const buf = new Uint8Array(sizeBytes);
  let x = seed >>> 0 || 0x12345678;
  for (let i = 0; i < sizeBytes; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    buf[i] = x & 0xff;
  }
  return buf;
}

export interface SampleFileEntry {
  file: File;
  relativePath: string;
}

export function generateSampleBatch(): SampleFileEntry[] {
  const now = Date.now();

  const specs = [
    {
      name: 'ubuntu-24.04-netboot-initrd.img',
      folder: 'images',
      size: 6.4 * 1024 * 1024,
      seed: 104729,
      type: 'application/octet-stream',
    },
    {
      name: 'studio-raw-frame-0042.dng',
      folder: 'photography/session-a',
      size: 4.8 * 1024 * 1024,
      seed: 229911,
      type: 'image/x-adobe-dng',
    },
    {
      name: 'studio-raw-frame-0043.dng',
      folder: 'photography/session-a',
      size: 4.9 * 1024 * 1024,
      seed: 334817,
      type: 'image/x-adobe-dng',
    },
    {
      name: 'telemetry-archive-q4.parquet',
      folder: 'datasets',
      size: 3.2 * 1024 * 1024,
      seed: 441093,
      type: 'application/vnd.apache.parquet',
    },
    {
      name: 'build-manifest-lock.json',
      folder: 'config',
      size: 185 * 1024,
      seed: 551823,
      type: 'application/json',
    },
    {
      name: 'database-snapshot-wal.bin',
      folder: 'backups',
      size: 5.5 * 1024 * 1024,
      seed: 669103,
      type: 'application/octet-stream',
    },
    {
      name: 'release-notes-v2.md',
      folder: 'docs',
      size: 42 * 1024,
      seed: 771905,
      type: 'text/markdown',
    },
  ];

  return specs.map((spec, index) => {
    const byteLength = Math.floor(spec.size);
    const bytes = createDeterministicBuffer(byteLength, spec.seed);
    const arrayBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(arrayBuffer).set(bytes);
    const file = new File([arrayBuffer], spec.name, {
      type: spec.type,
      lastModified: now - index * 3600_000,
    });
    return {
      file,
      relativePath: `${spec.folder}/${spec.name}`,
    };
  });
}
