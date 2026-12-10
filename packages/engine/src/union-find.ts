/**
 * The root lookup of a union-find over `parent` (each key starts as its own parent), with path
 * compression. Join two sets with `parent.set(find(a), find(b))`.
 */
export function rootFinder<K>(parent: Map<K, K>): (key: K) => K {
  return (key) => {
    let r = key;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(key, r);
    return r;
  };
}
