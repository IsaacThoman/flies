import { fromBase64, toBase64 } from "./base64.ts";
import { FLY_LIMIT, FLY_VERSION, parseFly } from "./fly-record.ts";
import type { NotebookDocument } from "./notebook/notebook.ts";
import { readNotebook } from "./notebook/notebook.ts";

const PREFIX = "flies1.";
const DATA_LIMIT = 256 * 1024;
export const TRANSFER_CODE_LIMIT = PREFIX.length + 12 + Math.ceil((DATA_LIMIT + 1024) / 3) * 4;
const encoder = () => new TextEncoder();

export type Transfer = { fly: Record<string, unknown>; notebook: NotebookDocument };

function checksum(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ((crc ^ -1) >>> 0).toString(16).padStart(8, "0");
}

async function transform(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit: number) {
  const source = new Blob([new Uint8Array(bytes)]).stream();
  const reader = source.pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Error("Transfer is too large");
    }
    chunks.push(value);
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function validate(value: unknown): Transfer {
  if (!value || typeof value !== "object") throw Error("Invalid transfer");
  const { fly, notebook } = value as Transfer;
  if (fly?.v !== FLY_VERSION || !parseFly(fly, Date.now()) || encoder().encode(JSON.stringify(fly)).length > FLY_LIMIT || notebook?.v !== 1) {
    throw Error("Unsupported save");
  }
  const checked = readNotebook(notebook);
  if (!checked) throw Error("Unsupported notebook");
  return { fly, notebook: checked };
}

export async function encodeTransfer(transfer: Transfer) {
  const payload = encoder().encode(JSON.stringify(validate(transfer)));
  if (payload.length > DATA_LIMIT) throw Error("Transfer is too large");
  const bytes = await transform(payload, new CompressionStream("gzip"), DATA_LIMIT + 1024);
  return PREFIX + checksum(bytes) + "." + toBase64(bytes);
}

export async function decodeTransfer(text: string) {
  if (text.length > TRANSFER_CODE_LIMIT) throw Error("Transfer is too large");
  const code = text.trim();
  if (!code.startsWith(PREFIX) || code[PREFIX.length + 8] !== ".") throw Error("Unknown transfer format");
  const bytes = fromBase64(code.slice(PREFIX.length + 9));
  if (!bytes?.length || checksum(bytes) !== code.slice(PREFIX.length, PREFIX.length + 8)) throw Error("Damaged transfer");
  const payload = await transform(bytes, new DecompressionStream("gzip"), DATA_LIMIT);
  return validate(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payload)));
}

export async function readTransferFile(file: File) {
  if (file.size > TRANSFER_CODE_LIMIT) throw Error("Transfer is too large");
  return decodeTransfer(await file.text());
}
