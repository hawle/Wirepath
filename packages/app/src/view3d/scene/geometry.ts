import * as THREE from "three";

/*
 * Units and shape helpers. Plan millimetres become three.js metres; plan x is three x, plan y is
 * three z, and height is three y (up).
 */

type Pt = { readonly x: number; readonly y: number };

export const M = (mm: number): number => mm / 1000;

/** A plan point at a height, in three.js space. */
export const V = (x: number, y: number, heightMm: number): THREE.Vector3 =>
  new THREE.Vector3(M(x), M(heightMm), M(y));

/** A plan ring as a THREE.Shape, y flipped so that turning it flat (-90° about x) puts plan y on three z. */
function shapeOf(ring: readonly Pt[]): THREE.Shape {
  return new THREE.Shape(ring.map((p) => new THREE.Vector2(M(p.x), -M(p.y))));
}

/** A prism over a plan ring from `bottomMm` to `topMm`, in world coordinates. */
export function prismGeometry(ring: readonly Pt[], bottomMm: number, topMm: number): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shapeOf(ring), {
    depth: M(topMm - bottomMm),
    bevelEnabled: false,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, M(bottomMm), 0);
  return geometry;
}

/** Edge lines of a geometry: only creases, so flat faces split into triangles show no diagonals. */
export const edgesOf = (geometry: THREE.BufferGeometry): THREE.EdgesGeometry =>
  new THREE.EdgesGeometry(geometry, 30);

/** A vertical rectangle from plan point `a` to `b`, between two heights. */
export function verticalQuad(a: Pt, b: Pt, bottomMm: number, topMm: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const corners = [V(a.x, a.y, bottomMm), V(b.x, b.y, bottomMm), V(b.x, b.y, topMm), V(a.x, a.y, topMm)];
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      corners.flatMap((c) => c.toArray()),
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}
