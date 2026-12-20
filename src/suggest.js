/**
 * Compute Levenshtein edit distance between two strings.
 */
export function editDistance(a, b) {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr = new Array(b.length + 1);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      );
    }
    [prev, curr] = [curr, prev];
  }

  return prev[b.length];
}

/**
 * For each missing key, find the closest extra key within maxDistance (default 2).
 */
export function suggestKeys(missing, extra, maxDistance = 2) {
  const suggestions = {};
  if (missing.length === 0 || extra.length === 0) return suggestions;

  for (const key of missing) {
    let best = null;
    let bestDist = maxDistance + 1;
    for (const candidate of extra) {
      const dist = editDistance(key, candidate);
      if (dist > 0 && dist < bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }
    if (best !== null) {
      suggestions[key] = best;
    }
  }

  return suggestions;
}
