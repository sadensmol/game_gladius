export function rosterName(value: string): string | undefined {
  const name = value.trim();
  return name.length > 0 && name.length <= 20 && new TextEncoder().encode(name).length <= 80 &&
    !/[\uD800-\uDFFF]/u.test(name) ? name : undefined;
}
