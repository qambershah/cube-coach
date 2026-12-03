/** Bounds-checked array read (the project uses noUncheckedIndexedAccess). */
export function at<T>(a: ArrayLike<T>, i: number): T {
  const v = a[i];
  if (v === undefined) throw new RangeError(`index ${String(i)} out of range`);
  return v;
}
