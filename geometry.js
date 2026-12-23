// PDF.js accounts for CropBox offsets, rotation and the PDF coordinate origin.
export function placementOptions(mark, viewport) {
  const [x, y] = viewport.convertToPdfPoint(mark.x * viewport.width, (mark.y + mark.h) * viewport.height);
  return { x, y, width: mark.w * viewport.width / viewport.scale, height: mark.h * viewport.height / viewport.scale };
}
