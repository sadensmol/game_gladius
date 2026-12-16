type Layout = Readonly<Record<number, string>>;

const LAYOUTS: Readonly<Record<string, Layout>> = {
  ClientFrame: { 1: 'u', 2: 'Join', 3: 'SoloClock', 4: 'Here', 5: 'Away', 6: 'GiveFive', 24: 'Profile', 25: 'RosterRequest' },
  ServerFrame: { 1: 'u', 2: 'Session', 3: 'Players', 4: 'TakeFive', 24: 'Roster' },
  Profile: { 1: 's' }, RosterRequest: { 1: 'i', 2: 'i' },
  Roster: { 1: 'i', 2: 'RosterPlayer', 3: 'i' }, RosterPlayer: { 1: 'i', 2: 's' },
  Join: { 1: 'd' }, SoloClock: { 1: 'd' },
  Session: { 1: 's', 2: 'i', 3: 'u', 4: 'd' },
  Here: { 1: 's', 2: 'i', 3: 'Character' }, Away: {},
  Character: { 1: 'd', 2: 'u', 3: 'u', 4: 'u', 5: 's', 6: 'u', 7: 'b', 8: 'u', 9: 'u' },
  OtherPlayer: { 1: 'i', 2: 'Character' }, Players: { 1: 'i', 2: 'OtherPlayer' },
  GiveFive: { 1: 'i' }, TakeFive: { 1: 'i', 2: 'i' },
};

export function validWire(bytes: Uint8Array, name: 'ClientFrame' | 'ServerFrame'): boolean {
  const scan = (start: number, end: number, message: string, depth: number): boolean => {
    if (depth > 6) return false;
    let offset = start;
    const seen = new Set<number>();
    let payload = false;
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
      if (tag === undefined || tag > 0xffffffffn || tag < 8n) return false;
      const field = Number(tag >> 3n);
      const wire = Number(tag & 7n);
      const kind = LAYOUTS[message]?.[field];
      if (kind !== undefined) {
        if (seen.has(field) && !((message === 'Players' || message === 'Roster') && field === 2)) return false;
        seen.add(field);
        if ((message === 'ClientFrame' || message === 'ServerFrame') && field !== 1) {
          if (payload) return false;
          payload = true;
        }
        const expected = kind === 'd' ? 1 : ['u', 'i', 'b'].includes(kind) ? 0 : 2;
        if (wire !== expected) return false;
      }
      if (wire === 0) {
        const value = integer();
        if (value === undefined || (kind === 'b' && value > 1n) || (kind === 'u' && value > 0xffffffffn)) return false;
      } else if (wire === 1 || wire === 5) {
        offset += wire === 1 ? 8 : 4;
      } else if (wire === 2) {
        const length = integer();
        if (length === undefined || length > BigInt(end - offset)) return false;
        const next = offset + Number(length);
        if (kind === 's') {
          try { new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(offset, next)); } catch { return false; }
        } else if (kind !== undefined && !scan(offset, next, kind, depth + 1)) return false;
        offset = next;
      } else return false;
      if (offset > end) return false;
    }
    return offset === end;
  };
  return bytes.length > 0 && scan(0, bytes.length, name, 0);
}
