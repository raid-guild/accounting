const DECIMAL_PRETTY_ID_PATTERN = /^\d+(?:\.\d+)*$/;
const DOTTED_HEX_PRETTY_ID_PATTERN =
  /^0x[0-9a-f]+(?:\.[0-9a-f]+)+$/i;
const HEX_HAT_ID_PATTERN = /^0x[0-9a-f]+$/i;

function decimalizeSegments(segments: string[], radix: 10 | 16) {
  return segments
    .map((segment) =>
      BigInt(radix === 16 ? `0x${segment}` : segment).toString(10),
    )
    .join(".");
}

function getFullHexHatIdSegments(value: string) {
  const raw = value.slice(2);

  if (raw.length <= 8) {
    return [raw];
  }

  if ((raw.length - 8) % 4 !== 0) {
    return null;
  }

  const segments = [raw.slice(0, 8)];

  for (let index = 8; index < raw.length; index += 4) {
    segments.push(raw.slice(index, index + 4));
  }

  while (segments.length > 1 && /^0+$/.test(segments.at(-1) ?? "")) {
    segments.pop();
  }

  return segments;
}

export function toDecimalHatPrettyId(value: string) {
  const cleanValue = value.trim();

  if (DECIMAL_PRETTY_ID_PATTERN.test(cleanValue)) {
    return decimalizeSegments(cleanValue.split("."), 10);
  }

  if (DOTTED_HEX_PRETTY_ID_PATTERN.test(cleanValue)) {
    const [treeId, ...hatIds] = cleanValue.split(".");

    return decimalizeSegments(
      [treeId.slice(2), ...hatIds],
      16,
    );
  }

  if (HEX_HAT_ID_PATTERN.test(cleanValue)) {
    const segments = getFullHexHatIdSegments(cleanValue);

    return segments ? decimalizeSegments(segments, 16) : null;
  }

  return null;
}

export function getHatIdentityKeys(values: readonly string[]) {
  const keys = new Set<string>();

  for (const value of values) {
    const cleanValue = value.trim().toLowerCase();

    if (cleanValue) {
      keys.add(`raw:${cleanValue}`);
    }

    const decimalPrettyId = toDecimalHatPrettyId(value);

    if (decimalPrettyId) {
      keys.add(`decimal:${decimalPrettyId}`);
    }
  }

  return keys;
}
