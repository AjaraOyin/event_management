/** "Débat & Société!" -> "debat-societe" */
export function slugify(input: string, maxLength = 60) {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
}

export const SLUG_RE = /^[a-z0-9](-?[a-z0-9])*$/;
