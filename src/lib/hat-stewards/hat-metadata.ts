export type HatRoleMetadataItem = {
  description?: string;
  label: string;
  link?: string;
};

export type HatRoleDetails = {
  authorities: HatRoleMetadataItem[];
  responsibilities: HatRoleMetadataItem[];
};

export type HatMetadata = HatRoleDetails & {
  name: string | null;
};

export type HatModuleSafeAuthority = {
  kind: "safe-owner" | "safe-signer";
  safeAddress: `0x${string}`;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getNonEmptyString(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }

  return value.trim() || undefined;
}

function getSafeExternalUrl(value: unknown) {
  const candidate = getNonEmptyString(value);

  if (!candidate) {
    return undefined;
  }

  try {
    const url = new URL(candidate);

    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function parseMetadataItems(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap<HatRoleMetadataItem>((item) => {
    if (!isRecord(item)) {
      return [];
    }

    const label = getNonEmptyString(item.label);

    if (!label) {
      return [];
    }

    const description = getNonEmptyString(item.description);
    const link = getSafeExternalUrl(item.link);

    return [
      {
        ...(description ? { description } : {}),
        label,
        ...(link ? { link } : {}),
      },
    ];
  });
}

function hasHatMetadataFields(value: Record<string, unknown>) {
  return ["name", "authorities", "responsibilities"].some((field) =>
    Object.prototype.hasOwnProperty.call(value, field),
  );
}

function isMetadataItem(value: unknown) {
  if (!isRecord(value) || !getNonEmptyString(value.label)) {
    return false;
  }

  if (
    value.description !== undefined &&
    typeof value.description !== "string"
  ) {
    return false;
  }

  return (
    value.link === undefined ||
    (typeof value.link === "string" && Boolean(getSafeExternalUrl(value.link)))
  );
}

export function isHatMetadataPayload(value: unknown) {
  if (!isRecord(value)) {
    return false;
  }

  const nestedData = isRecord(value.data) ? value.data : null;
  const data =
    nestedData && hasHatMetadataFields(nestedData) ? nestedData : value;

  if (!hasHatMetadataFields(data)) {
    return false;
  }

  if (
    data.name !== undefined &&
    data.name !== null &&
    typeof data.name !== "string"
  ) {
    return false;
  }

  return ["authorities", "responsibilities"].every((field) => {
    const items = data[field];

    return (
      Object.prototype.hasOwnProperty.call(data, field) &&
      Array.isArray(items) &&
      items.every((item) => isMetadataItem(item))
    );
  });
}

function getSafeAddress(value: unknown): `0x${string}` | null {
  const candidate = getNonEmptyString(value);

  return candidate && /^0x[0-9a-f]{40}$/i.test(candidate)
    ? (candidate as `0x${string}`)
    : null;
}

function parseModuleSafeAuthorities(
  value: unknown,
  kind: HatModuleSafeAuthority["kind"],
) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap<HatModuleSafeAuthority>((item) => {
    if (!isRecord(item)) {
      return [];
    }

    const safeAddress = getSafeAddress(item.safe);

    return safeAddress ? [{ kind, safeAddress }] : [];
  });
}

export function parseHatMetadata(value: unknown): HatMetadata {
  const root = isRecord(value) ? value : {};
  const nestedData = isRecord(root.data) ? root.data : null;
  const data =
    nestedData && hasHatMetadataFields(nestedData) ? nestedData : root;

  return {
    authorities: parseMetadataItems(data.authorities),
    name: getNonEmptyString(data.name) ?? null,
    responsibilities: parseMetadataItems(data.responsibilities),
  };
}

export function parseHatModuleAuthorities(
  value: unknown,
): HatModuleSafeAuthority[] {
  const root = isRecord(value) ? value : {};
  const data = isRecord(root.data) ? root.data : {};
  const authority = isRecord(data.Gno_hatAuthority)
    ? data.Gno_hatAuthority
    : {};
  const authorities = [
    ...parseModuleSafeAuthorities(authority.hsgOwner, "safe-owner"),
    ...parseModuleSafeAuthorities(authority.hsgV2Owner, "safe-owner"),
    ...parseModuleSafeAuthorities(authority.hsgSigner, "safe-signer"),
    ...parseModuleSafeAuthorities(authority.hsgV2Signer, "safe-signer"),
  ];
  const seen = new Set<string>();

  return authorities.filter((item) => {
    const key = `${item.kind}:${item.safeAddress.toLowerCase()}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}
