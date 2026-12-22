import { describe, expect, it } from 'vitest';
import {
  TV_CARD_MIN_WIDTH_PX,
  TV_COLUMN_GAP_PX,
  getColumnWidthPx,
  packRoomsIntoRtlColumns,
} from '../src/utils/tvLayout';

function makeRoom(name: string, count: number): [string, string[]] {
  return [name, Array.from({ length: count }, (_, i) => `${name}-${i + 1}`)];
}

describe('packRoomsIntoRtlColumns (Smart TV vertical RTL room boxes)', () => {
  const schoolRooms = [
    makeRoom('אולם ים תיכון', 10),
    makeRoom('פינת אלמוגים', 5),
    makeRoom('אולם טרופי', 2),
    makeRoom('חדר אצות', 1),
    makeRoom('חדר סוסונים', 1),
    makeRoom('מעבדה', 1),
  ];

  it('returns empty array when no rooms exist', () => {
    expect(packRoomsIntoRtlColumns([], 1896, 940)).toEqual([]);
  });

  it('packs the 6 school rooms into compact vertical RTL boxes on 1280x720 at 100% zoom', () => {
    const columns = packRoomsIntoRtlColumns(schoolRooms, 1264, 608);

    // 4 vertical columns flowing right-to-left: [10 (3x4)], [5 (2x3)], [2 + 1], [1 + 1]
    expect(columns.length).toBe(4);
    expect(columns.map((c) => c.widthCols)).toEqual([3, 2, 1, 1]);

    // Largest room is a 3x4 rectangular box, NOT a 10-card horizontal line
    expect(columns[0].rooms).toHaveLength(1);
    expect(columns[0].rooms[0].room).toBe('אולם ים תיכון');
    expect(columns[0].rooms[0].cols).toBe(3);
    expect(columns[0].rooms[0].rows).toBe(4);

    // 5-tank room is a 2x3 box
    expect(columns[1].rooms).toHaveLength(1);
    expect(columns[1].rooms[0].room).toBe('פינת אלמוגים');
    expect(columns[1].rooms[0].cols).toBe(2);
    expect(columns[1].rooms[0].rows).toBe(3);

    // Small rooms stack vertically inside 1-col boxes
    expect(columns[2].rooms.map((r) => r.tiles.length)).toEqual([2, 1]);
    expect(columns[3].rooms.map((r) => r.tiles.length)).toEqual([1, 1]);

    // Total minimum width fits cleanly inside 1264px without horizontal overflow
    const totalMinWidth =
      columns.reduce((sum, c) => sum + getColumnWidthPx(c.widthCols, TV_CARD_MIN_WIDTH_PX), 0) +
      (columns.length - 1) * TV_COLUMN_GAP_PX;
    expect(totalMinWidth).toBeLessThanOrEqual(1264);
  });

  it('keeps the same balanced box layout on 1920x1080 and 1280x720 at 60% zoom', () => {
    for (const [w, h] of [
      [1904, 948], // 1920x1080 at 100%
      [2117, 1068], // 1280x720 at 60%
    ]) {
      const columns = packRoomsIntoRtlColumns(schoolRooms, w, h);
      expect(columns.length).toBe(4);
      expect(columns.map((c) => c.widthCols)).toEqual([3, 2, 1, 1]);
      const allRooms = columns.flatMap((c) => c.rooms.map((r) => r.room));
      expect(allRooms).toHaveLength(6);
    }
  });

  it('clamps column count on narrow viewports so boxes never overflow horizontally', () => {
    const columns = packRoomsIntoRtlColumns([makeRoom('אולם ים תיכון', 10)], 366, 700);
    expect(columns).toHaveLength(1);
    expect(columns[0].rooms[0].cols).toBe(2);
    expect(columns[0].rooms[0].rows).toBe(5);
  });

  it('stacks more small rooms vertically when width is tighter', () => {
    const manySmall = Array.from({ length: 8 }, (_, i) => makeRoom(`חדר ${i + 1}`, 1));
    const columns = packRoomsIntoRtlColumns(manySmall, 600, 900);
    const totalMinWidth =
      columns.reduce((sum, c) => sum + getColumnWidthPx(c.widthCols, TV_CARD_MIN_WIDTH_PX), 0) +
      (columns.length - 1) * TV_COLUMN_GAP_PX;
    expect(totalMinWidth).toBeLessThanOrEqual(600);
    expect(columns.flatMap((c) => c.rooms)).toHaveLength(8);
  });
});
