import type {Point} from './paint';

const normalize = (points: Point[]): Point[] => points.map(([x, y]) => [x / 1200, y / 900]);

// Traced against the bundled photograph. Foreground objects are outside these surfaces.
export const sampleSurfaces = [
  {
    id: 'sample-wall',
    name: 'Back wall',
    points: normalize([
      [0, 47], [970, 41], [958, 446], [919, 435], [909, 451], [849, 452],
      [831, 471], [828, 203], [712, 203], [711, 235], [700, 235], [708, 253],
      [731, 269], [692, 273], [654, 273], [680, 286], [650, 309],
      [666, 326], [640, 344], [637, 132], [330, 132], [335, 321],
      [323, 317], [299, 331], [284, 354], [272, 347], [279, 314], [268, 286],
      [247, 266], [228, 265], [205, 283], [210, 335], [172, 334], [151, 318],
      [130, 299], [101, 305], [77, 297], [53, 299], [66, 318], [38, 337],
      [25, 370], [37, 426], [62, 463], [72, 510], [67, 545], [0, 545]
    ])
  },
  {
    id: 'sample-ceiling',
    name: 'Ceiling',
    points: normalize([[0, 0], [1020, 0], [974, 39], [0, 44]])
  }
];

export function containsPoint(points: Point[], [x, y]: Point) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}
