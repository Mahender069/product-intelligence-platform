export type ClusterAssignment = { id: string; memberIds: string[] };

export function clusterVectors(items: Array<{ id: string; vector: number[] }>, threshold = 0.82): { clusters: ClusterAssignment[]; noise: string[] } {
  const seen = new Set<string>();
  const clusters: ClusterAssignment[] = [];
  const similarity = (a: number[], b: number[]) => a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);
  for (const item of items) {
    if (seen.has(item.id)) continue;
    const members = items.filter((candidate) => !seen.has(candidate.id) && similarity(item.vector, candidate.vector) >= threshold).map((candidate) => candidate.id);
    if (members.length > 1) {
      members.forEach((id) => seen.add(id));
      clusters.push({ id: `cluster-${clusters.length + 1}`, memberIds: members });
    }
  }
  return { clusters, noise: items.filter((item) => !seen.has(item.id)).map((item) => item.id) };
}
