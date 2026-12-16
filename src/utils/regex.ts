/**
 * Escapes RegExp special characters in untrusted user search strings before passing to MongoDB $regex.
 */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
