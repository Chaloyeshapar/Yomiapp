/**
 * Works out the few exact pieces of a remote video needed to show its first frame, so a
 * thumbnail never downloads more than a small, fixed amount.
 */

/** The usual most one thumbnail may download. A video needing more keeps its film icon. */
export const BUDGET = 500_000;
const HEAD_BYTES = 16 * 1024;
const PEEK_BYTES = 24 * 1024;
/** A little past the first frame, which some decoders want to see. */
const SLACK = 16 * 1024;
const PREFIX_STEPS = [96 * 1024, 224 * 1024];

export class TooLarge extends Error {}

export type Part = { offset: number; bytes: Uint8Array };
/** Reads `length` bytes starting at `offset`. */
export type ReadRange = (offset: number, length: number) => Promise<Uint8Array>;

const typeAt = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
const uint32At = (bytes: Uint8Array, at: number) =>
  bytes[at] * 0x1000000 + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3];
const uint64At = (bytes: Uint8Array, at: number) => uint32At(bytes, at) * 0x100000000 + uint32At(bytes, at + 4);

/** The MP4 box starting at `at`, if its header is all there. */
function boxAt(bytes: Uint8Array, at: number) {
  if (at + 8 > bytes.length) return null;
  let size = uint32At(bytes, at);
  let header = 8;
  if (size === 1) {
    if (at + 16 > bytes.length) return null;
    size = uint64At(bytes, at + 8);
    header = 16;
  }
  return size >= header ? { size, header, type: typeAt(bytes, at + 4) } : null;
}

/** The contents of each box called `type` directly inside `bytes`. */
function children(bytes: Uint8Array, type: string): Uint8Array[] {
  const found: Uint8Array[] = [];
  for (let at = 0, box = boxAt(bytes, at); box; at += box.size, box = boxAt(bytes, at)) {
    if (box.type === type) found.push(bytes.subarray(at + box.header, at + box.size));
  }
  return found;
}

/** Where the video track's first frame sits, read from the contents of `moov`. */
export function firstFrame(moov: Uint8Array): { offset: number; size: number } | null {
  for (const track of children(moov, 'trak')) {
    const media = children(track, 'mdia')[0];
    const handler = media && children(media, 'hdlr')[0];
    if (!handler || typeAt(handler, 8) !== 'vide') continue;
    const info = children(media, 'minf')[0];
    const table = info && children(info, 'stbl')[0];
    if (!table) continue;
    const sizes = children(table, 'stsz')[0];
    const short = children(table, 'stco')[0];
    const long = children(table, 'co64')[0];
    // Fragmented files have empty tables here.
    if (!sizes || sizes.length < 12 || !uint32At(sizes, 8)) continue;
    const size = uint32At(sizes, 4) || (sizes.length >= 16 ? uint32At(sizes, 12) : 0);
    const offset = short && short.length >= 12 ? uint32At(short, 8) : long && long.length >= 16 ? uint64At(long, 8) : 0;
    return size && offset ? { offset, size } : null;
  }
  return null;
}

export async function thumbnailParts(
  fileSize: number,
  read: ReadRange,
  budget = BUDGET,
  onPrefix?: (parts: Part[]) => Promise<boolean>,
): Promise<Part[]> {
  if (fileSize <= 0) return [];
  const parts: Part[] = [];
  let spent = 0;
  const fetchPart = async (offset: number, length: number) => {
    // Checked before asking, so the limit is never crossed.
    if (spent + length > budget) throw new TooLarge('thumbnail would use too much data');
    spent += length;
    const bytes = await read(offset, length);
    parts.push({ offset, bytes });
    return bytes;
  };

  const head = await fetchPart(0, Math.min(HEAD_BYTES, fileSize));
  /** Everything from `start` to `end`, asking only for what the head did not bring. */
  const span = async (start: number, end: number) => {
    if (end <= head.length) return head.subarray(start, end);
    const from = Math.max(start, head.length);
    const rest = await fetchPart(from, end - from);
    const whole = new Uint8Array(end - start);
    if (start < from) whole.set(head.subarray(start, from));
    whole.set(rest, from - start);
    return whole;
  };
  /** For other formats the frame cannot be located, so take the start of the file (progressively if supported). */
  const start = async () => {
    let cursor = head.length;
    const maxEnd = Math.min(fileSize, cursor + Math.max(0, budget - spent));
    if (onPrefix) {
      for (const step of PREFIX_STEPS) {
        if (step <= cursor || step >= maxEnd) continue;
        await fetchPart(cursor, step - cursor);
        cursor = step;
        if (await onPrefix(parts)) return parts;
      }
    }
    if (maxEnd > cursor) await fetchPart(cursor, maxEnd - cursor);
    return parts;
  };

  if (head.length >= fileSize || typeAt(head, 4) !== 'ftyp') return start();

  let offset = 0;
  for (let boxes = 0; boxes < 32 && offset + 8 <= fileSize; boxes++) {
    const end = Math.min(offset + 16, fileSize);
    let header: Uint8Array;
    if (end <= head.length) {
      header = head.subarray(offset, end);
    } else {
      const remaining = budget - spent;
      if (remaining < 8) break;
      header = await fetchPart(offset, Math.min(PEEK_BYTES, fileSize - offset, remaining));
    }
    const box = boxAt(header, 0);
    if (!box) break;
    if (box.type === 'moov') {
      // The peek above may already hold the start of the index.
      const peek = offset >= head.length ? header : null;
      const boxEnd = Math.min(offset + box.size, fileSize);
      let index: Uint8Array;
      if (!peek) index = await span(offset, boxEnd);
      else {
        index = new Uint8Array(boxEnd - offset);
        index.set(peek.subarray(0, index.length));
        if (peek.length < index.length) index.set(await fetchPart(offset + peek.length, index.length - peek.length), peek.length);
      }
      const frame = firstFrame(index.subarray(box.header));
      if (!frame || frame.offset >= fileSize) return start();
      const frameEnd = Math.min(frame.offset + frame.size, fileSize);
      const needed = Math.max(0, frameEnd - Math.max(frame.offset, head.length));
      const available = Math.max(0, budget - spent);
      const extraSlack = Math.min(SLACK, Math.max(0, available - needed));
      await span(frame.offset, Math.min(frameEnd + extraSlack, fileSize));
      return parts;
    }
    offset += box.size;
  }
  return start();
}
