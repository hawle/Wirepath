/**
 * A binary min-heap of (f, h, s) entries in typed arrays, ordered by f, then h, then s: equal costs
 * always come out in the same order, so a search over it never depends on anything but its input.
 */
export class Heap {
  f = new Float64Array(1024);
  h = new Float64Array(1024);
  s = new Int32Array(1024);
  size = 0;
  private less(i: number, j: number) {
    const f = this.f;
    if (f[i] !== f[j]) return f[i]! < f[j]!;
    const h = this.h;
    if (h[i] !== h[j]) return h[i]! < h[j]!;
    return this.s[i]! < this.s[j]!;
  }
  private swap(i: number, j: number) {
    const f = this.f[i]!;
    this.f[i] = this.f[j]!;
    this.f[j] = f;
    const h = this.h[i]!;
    this.h[i] = this.h[j]!;
    this.h[j] = h;
    const s = this.s[i]!;
    this.s[i] = this.s[j]!;
    this.s[j] = s;
  }
  push(f: number, h: number, s: number) {
    if (this.size === this.f.length) {
      const grow = <T extends Float64Array | Int32Array>(a: T, make: (n: number) => T) => {
        const b = make(a.length * 2);
        b.set(a);
        return b;
      };
      this.f = grow(this.f, (n) => new Float64Array(n));
      this.h = grow(this.h, (n) => new Float64Array(n));
      this.s = grow(this.s, (n) => new Int32Array(n));
    }
    let i = this.size++;
    this.f[i] = f;
    this.h[i] = h;
    this.s[i] = s;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }
  /** Removes the smallest entry; read its state from `s[0]` first. */
  pop() {
    this.size--;
    if (this.size === 0) return;
    this.f[0] = this.f[this.size]!;
    this.h[0] = this.h[this.size]!;
    this.s[0] = this.s[this.size]!;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < this.size && this.less(l, m)) m = l;
      if (r < this.size && this.less(r, m)) m = r;
      if (m === i) break;
      this.swap(i, m);
      i = m;
    }
  }
}
