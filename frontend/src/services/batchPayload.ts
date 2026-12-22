/**
 * Payload rule for BatchRequestDto.batchNumber on update:
 *   undefined -> key omitted (backend keeps the stored number)
 *   null/blank -> null (backend clears it)
 *   value -> trimmed, uppercased (backend replaces it)
 */
export function updateBatchNumberPayload(
  value: string | null | undefined
): string | null | undefined {
  if (value === undefined) return undefined;
  return value?.trim().toUpperCase() || null;
}