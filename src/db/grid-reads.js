'use strict';

// What Settings | Database | Data Editor and Viewer says about reading: how much of a value a grid takes, how many rows a driver fetches at a time,
// and how many rows the preview of Quick Documentation shows.
const MOST_VALUE = 16 * 1024 * 1024;
const whole = (value, usual, most) => Number.isInteger(value) && value >= 1 && value <= most ? value : usual;

/** `get(name, default)` reads a setting of the page. */
function gridReads(get) {
  return { valueBytes: whole(get('maxBytesPerValue', 204800), 204800, MOST_VALUE), prefetch: whole(get('prefetchSize', 100), 100, 100000) };
}

/** 0 where the preview is switched off. */
const rowsOf = get => get('showFirstRows', true) === false ? 0 : whole(get('previewRows', 10), 10, 200);
let setting = (_name, usual) => usual;
/** The three kinds of Quick Documentation ask here. */
const previewRows = () => rowsOf(setting);
const readPreviewRowsFrom = get => { setting = get; };

module.exports = { gridReads, previewRows, readPreviewRowsFrom };
