// Writes zip files.

const encoder = new TextEncoder();

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = ~0;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255]! ^ (c >>> 8);
  return ~c >>> 0;
}

/** fields: [offset, width in bytes, value] */
function record(size: number, fields: [number, 2 | 4, number][]): Uint8Array {
  const view = new DataView(new ArrayBuffer(size));
  for (const [at, width, value] of fields)
    if (width === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
  return new Uint8Array(view.buffer);
}

/** Browsers from before 2023 cannot do it. */
async function deflate(data: Uint8Array): Promise<Uint8Array | undefined> {
  try {
    const packed = new Blob([data as BlobPart])
      .stream()
      .pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(packed).arrayBuffer());
  } catch {
    return undefined;
  }
}

/** The first file is not compressed, so that others can recognise the format by it. */
export async function zip(
  files: [name: string, text: string][],
): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const [path, text] of files) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    const crc = crc32(data);
    const packed = offset ? await deflate(data) : undefined;
    const stored = packed ?? data;
    // the same fields follow each other in both headers
    const shared = (at: number): [number, 2 | 4, number][] => [
      [at, 2, 0x800], // names are UTF-8
      [at + 2, 2, packed ? 8 : 0], // deflated or as it is
      [at + 6, 2, 33], // 1 January 1980
      [at + 8, 4, crc],
      [at + 12, 4, stored.length],
      [at + 16, 4, data.length],
      [at + 20, 2, name.length],
    ];
    parts.push(
      record(30, [[0, 4, 0x04034b50], [4, 2, 20], ...shared(6)]),
      name,
      stored,
    );
    directory.push(
      record(46, [
        [0, 4, 0x02014b50],
        [4, 2, 20],
        [6, 2, 20],
        ...shared(8),
        [42, 4, offset],
      ]),
      name,
    );
    offset += 30 + name.length + stored.length;
  }
  const end = record(22, [
    [0, 4, 0x06054b50],
    [8, 2, files.length],
    [10, 2, files.length],
    [12, 4, directory.reduce((sum, b) => sum + b.length, 0)],
    [16, 4, offset],
  ]);
  const all = [...parts, ...directory, end];
  const out = new Uint8Array(all.reduce((sum, b) => sum + b.length, 0));
  let at = 0;
  for (const b of all) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}
