export const TV_CARD_MIN_WIDTH_PX = 165;
export const TV_CARD_MAX_WIDTH_PX = 280;
export const TV_CARD_EST_HEIGHT_PX = 136;
export const TV_CARD_GAP_PX = 6;
export const TV_ROOM_CHROME_X_PX = 14; // p-1.5 (12px) + 1px border each side (2px)
export const TV_ROOM_CHROME_Y_PX = 36; // p-1.5 (12px) + 2px border + ~22px header/gap
export const TV_COLUMN_GAP_PX = 8;

export interface RoomBoxLayout<T> {
  room: string;
  tiles: T[];
  cols: number;
  rows: number;
  estHeight: number;
}

export interface RtlRoomColumn<T> {
  widthCols: number;
  estHeight: number;
  rooms: RoomBoxLayout<T>[];
}

export function estimateRoomBoxHeight(rows: number): number {
  return (
    rows * TV_CARD_EST_HEIGHT_PX +
    Math.max(0, rows - 1) * TV_CARD_GAP_PX +
    TV_ROOM_CHROME_Y_PX
  );
}

export function getColumnWidthPx(widthCols: number, cardWidthPx: number): number {
  return (
    widthCols * cardWidthPx +
    Math.max(0, widthCols - 1) * TV_CARD_GAP_PX +
    TV_ROOM_CHROME_X_PX
  );
}

function getMaxCardColsForWidth(availWidthPx: number): number {
  return Math.max(
    1,
    Math.floor(
      (availWidthPx - TV_ROOM_CHROME_X_PX + TV_CARD_GAP_PX) /
        (TV_CARD_MIN_WIDTH_PX + TV_CARD_GAP_PX)
    )
  );
}

function chooseRoomBoxCols(
  tileCount: number,
  maxRows: number,
  maxCardCols: number
): number {
  if (tileCount <= 3) return 1;
  // Keep every room as a compact box (never a long 1-row line) while fitting vertically
  const compactBoxCols =
    tileCount <= 6 ? 2 : tileCount <= 12 ? 3 : Math.ceil(Math.sqrt(tileCount));
  const minColsForHeight = Math.ceil(tileCount / Math.max(2, maxRows));
  return Math.min(
    tileCount,
    maxCardCols,
    Math.max(compactBoxCols, minColsForHeight)
  );
}

function buildColumnsWithHeightLimit<T>(
  boxes: RoomBoxLayout<T>[],
  columnHeightLimit: number
): RtlRoomColumn<T>[] {
  const columns: RtlRoomColumn<T>[] = [];

  for (const box of boxes) {
    // Prefer stacking rooms with the same box column width vertically inside a column
    const target = columns.find(
      (col) =>
        col.widthCols === box.cols &&
        col.estHeight + TV_COLUMN_GAP_PX + box.estHeight <= columnHeightLimit
    );

    if (target) {
      target.rooms.push(box);
      target.estHeight += TV_COLUMN_GAP_PX + box.estHeight;
    } else {
      columns.push({
        widthCols: box.cols,
        estHeight: box.estHeight,
        rooms: [box],
      });
    }
  }

  return columns;
}

function totalColumnsMinWidth<T>(columns: RtlRoomColumn<T>[]): number {
  if (columns.length === 0) return 0;
  return (
    columns.reduce(
      (sum, col) => sum + getColumnWidthPx(col.widthCols, TV_CARD_MIN_WIDTH_PX),
      0
    ) +
    (columns.length - 1) * TV_COLUMN_GAP_PX
  );
}

/**
 * Arranges room groups into vertical columns flowing right-to-left (in dir="rtl").
 * Each room is sized as a compact rectangular box instead of a full-width horizontal strip.
 */
export function packRoomsIntoRtlColumns<T>(
  groups: ReadonlyArray<readonly [string, T[]]>,
  availWidthPx: number,
  availHeightPx: number
): RtlRoomColumn<T>[] {
  if (groups.length === 0) return [];

  const safeW = Math.max(TV_CARD_MIN_WIDTH_PX + TV_ROOM_CHROME_X_PX, availWidthPx);
  const safeH = Math.max(estimateRoomBoxHeight(2), availHeightPx);

  const maxCardCols = getMaxCardColsForWidth(safeW);
  const maxRowsByViewport = Math.max(
    2,
    Math.floor(
      (safeH - TV_ROOM_CHROME_Y_PX + TV_CARD_GAP_PX) /
        (TV_CARD_EST_HEIGHT_PX + TV_CARD_GAP_PX)
    )
  );
  // Cap preferred rows at 4 so widescreen TVs spread rooms into balanced side-by-side boxes
  const boxMaxRows = Math.min(maxRowsByViewport, 4);

  const boxes: RoomBoxLayout<T>[] = groups.map(([room, tiles]) => {
    const cols = chooseRoomBoxCols(tiles.length, boxMaxRows, maxCardCols);
    const rows = Math.ceil(tiles.length / cols);
    return {
      room,
      tiles,
      cols,
      rows,
      estHeight: estimateRoomBoxHeight(rows),
    };
  });

  // Sort tallest/largest boxes first so columns fill cleanly from right to left
  boxes.sort((a, b) => {
    if (b.cols !== a.cols) return b.cols - a.cols;
    if (b.tiles.length !== a.tiles.length) return b.tiles.length - a.tiles.length;
    return a.room.localeCompare(b.room, 'he', { numeric: true });
  });

  const maxSingleBoxHeight = boxes.reduce((max, b) => Math.max(max, b.estHeight), 0);
  const compactHeightLimit = Math.max(
    maxSingleBoxHeight,
    Math.min(safeH, estimateRoomBoxHeight(4))
  );

  let columns = buildColumnsWithHeightLimit(boxes, compactHeightLimit);

  // If the compact widescreen columns are wider than the viewport, allow taller vertical stacking
  if (totalColumnsMinWidth(columns) > safeW && safeH > compactHeightLimit) {
    columns = buildColumnsWithHeightLimit(boxes, safeH);
  }

  // If still wider than the viewport (e.g., many tiny rooms on a smaller screen), allow stacking higher
  if (totalColumnsMinWidth(columns) > safeW) {
    const tallHeightLimit = Math.max(safeH, maxSingleBoxHeight * 2);
    const tallerColumns = buildColumnsWithHeightLimit(boxes, tallHeightLimit);
    if (totalColumnsMinWidth(tallerColumns) <= safeW || tallerColumns.length < columns.length) {
      columns = tallerColumns;
    }
  }

  return columns;
}
