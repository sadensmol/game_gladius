import { create, fromBinary, toBinary, type DescMessage } from '@bufbuild/protobuf';
import { ClientFrameSchema, ServerFrameSchema, type ClientFrame, type ServerFrame } from './gen/gladius/meet/v2/meet_pb';

export function validAuthorityWire(bytes: Uint8Array, schema: DescMessage): boolean {
  const scan = (start: number, end: number, message: DescMessage, depth: number): boolean => {
    if (depth > 10) return false;
    let offset = start;
    const seen = new Set<number>();
    const oneofs = new Set<string>();
    const integer = (): bigint | undefined => {
      let value = 0n;
      for (let index = 0; index < 10 && offset < end; index += 1) {
        const byte = bytes[offset++];
        if (byte === undefined || (index === 9 && byte > 1)) return undefined;
        value |= BigInt(byte & 127) << BigInt(index * 7);
        if (byte < 128) return index > 0 && byte === 0 ? undefined : value;
      }
      return undefined;
    };
    while (offset < end) {
      const tag = integer();
      if (tag === undefined || tag < 8n || tag > 0xffffffffn) return false;
      const number = Number(tag >> 3n);
      const wire = Number(tag & 7n);
      const field = message.fields.find((field) => field.number === number);
      if (field === undefined && !(depth === 0 && number >= 100 && number <= 127)) return false;
      if (field?.fieldKind === 'map') return false;
      if (field !== undefined) {
        if (seen.has(number) && field.fieldKind !== 'list') return false;
        seen.add(number);
        if (field.oneof !== undefined) {
          if (oneofs.has(field.oneof.name)) return false;
          oneofs.add(field.oneof.name);
        }
        const expected = field.message !== undefined || field.scalar === 9 || field.scalar === 12 ? 2 :
          field.scalar === 1 || field.scalar === 6 || field.scalar === 16 ? 1 :
            field.scalar === 2 || field.scalar === 7 || field.scalar === 15 ? 5 : 0;
        if (wire !== expected && !(wire === 2 && field.fieldKind === 'list' && field.packed)) return false;
      }
      const scalar = (): boolean => {
        const value = integer();
        if (value === undefined) return false;
        if (field?.scalar === 8 && value > 1n) return false;
        if ((field?.scalar === 13 || field?.scalar === 17) && value > 0xffffffffn) return false;
        if (field?.scalar === 4 && value > BigInt(Number.MAX_SAFE_INTEGER)) return false;
        if (field?.enum !== undefined && field.enum.value[Number(value)] === undefined && !(message.name === 'Character' && field.name === 'belt')) return false;
        return true;
      };
      if (wire === 0) {
        if (!scalar()) return false;
      } else if (wire === 1 || wire === 5) {
        offset += wire === 1 ? 8 : 4;
      } else if (wire === 2) {
        const length = integer();
        if (length === undefined || length > BigInt(end - offset)) return false;
        const next = offset + Number(length);
        if (field?.message !== undefined) {
          if (!scan(offset, next, field.message, depth + 1)) return false;
        } else if (field?.scalar === 9) {
          try { new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(offset, next)); } catch { return false; }
        } else if (field?.fieldKind === 'list' && field.packed) {
          while (offset < next) { if (!scalar()) return false; }
          if (offset !== next) return false;
        }
        offset = next;
      } else return false;
      if (offset > end) return false;
    }
    return offset === end;
  };
  return bytes.length > 0 && scan(0, bytes.length, schema, 0);
}

export function readAuthorityFrame(bytes: Uint8Array): ServerFrame | undefined {
  if (bytes.length > 4096 || !validAuthorityWire(bytes, ServerFrameSchema)) return undefined;
  try {
    const value = fromBinary(ServerFrameSchema, bytes);
    return value.version === 2 && value.payload.case !== undefined ? value : undefined;
  } catch { return undefined; }
}

export function writeAuthorityFrame(payload: ClientFrame['payload']): Uint8Array | undefined {
  const bytes = toBinary(ClientFrameSchema, create(ClientFrameSchema, { version: 2, payload }));
  return bytes.length <= 512 ? bytes : undefined;
}
