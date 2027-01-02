interface PositionedText {
  str: string;
  transform: number[];
  height: number;
}

// PDF content order can group labels and values in separate drawing operations.
export function pdfRows(items: readonly (PositionedText | object)[]) {
  const sorted = items
    .filter((item): item is PositionedText => 'str' in item && !!item.str.trim())
    .map((item) => ({
      text: item.str.trim(),
      x: item.transform[4],
      y: item.transform[5],
      height: item.height,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Array<typeof sorted> = [];
  for (const item of sorted) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - item.y) <= Math.min(4, Math.max(1, item.height * 0.35))) {
      row.push(item);
    } else {
      rows.push([item]);
    }
  }
  return rows
    .map((row) =>
      row
        .sort((a, b) => a.x - b.x)
        .map((item) => item.text)
        .join(' '),
    )
    .join('\n');
}
