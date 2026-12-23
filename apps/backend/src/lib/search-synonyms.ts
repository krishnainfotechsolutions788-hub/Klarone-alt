import type { MedusaResponse } from "@medusajs/framework/http";

export interface SynonymInput {
  term: string;
  synonyms: string[];
  is_active: boolean;
}

function cleanTerm(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function cleanSynonym(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/** Validates and normalises admin synonym input. Returns a string on error. */
export function normalizeSynonymInput(
  termRaw: unknown,
  synonymsRaw: unknown,
  isActiveRaw: unknown
): SynonymInput | string {
  const term = cleanTerm(termRaw);
  if (!term) return "term is required";
  if (term.length > 80) return "term must be 80 characters or fewer";
  if (!/^[a-z0-9][a-z0-9\s\-+.&/]*$/.test(term)) {
    return "term may only contain letters, numbers, spaces and - + . & /";
  }

  let list: unknown[];
  if (Array.isArray(synonymsRaw)) list = synonymsRaw;
  else if (typeof synonymsRaw === "string") list = synonymsRaw.split(",");
  else list = [];

  const synonyms = Array.from(
    new Set(
      list
        .map(cleanSynonym)
        .filter((value) => value.length > 0 && value.length <= 80 && value !== term)
    )
  );
  if (synonyms.length === 0) return "at least one synonym is required";
  if (synonyms.length > 40) return "at most 40 synonyms are allowed";

  const is_active =
    isActiveRaw === undefined ? true : !["false", "0", "no", false].includes(isActiveRaw as any);

  return { term, synonyms, is_active };
}

export function validationError(res: MedusaResponse, message: string) {
  res.status(400).json({ error: { code: "VALIDATION_ERROR", message } });
}
