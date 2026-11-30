/**
 * Various helper functions for data manipulation
 */

import { type DSVRowString } from 'd3-dsv';
import type { ColumnDataTypeMap, ColumnDefinitionType, ColumnTypesType } from './types';

/**
 * This is a modified version of the d3 autotype function
 * see: https://github.com/d3/d3-dsv/blob/main/src/autoType.js
 *
 * It will return an infered type or, if the passed column definitions specifies a specific type it will attempt to
 * parse that type for the given column and return `null` if not possible.
 */
export const rowParser = (columnDefinitions: ColumnDefinitionType) => (row: DSVRowString<string>) => {
  const result: Record<string, string | boolean | Date | number | null> = {};
  for (let columnName in row) {
    const specified = columnDefinitions[columnName];
    let value: string | boolean | Date | number | null | undefined = row[columnName]?.trim();
    let number: number;
    let m: RegExpMatchArray | null;

    const dateRegex = new RegExp(
      /^([-+]\d{2})?\d{4}(-\d{2}(-\d{2})?)?(T\d{2}:\d{2}(:\d{2}(\.\d{3})?)?(Z|[-+]\d{2}:\d{2})?)?$/
    );

    if (specified) {
      if (typeof value === 'undefined') value = null;
      else if (specified === 'string') value = value;
      else if (specified === 'boolean') value = value === 'true' ? true : value === 'false' ? (value = false) : null;
      else if (specified === 'date') {
        if ((m = value.match(dateRegex))) {
          if (fixtz && !!m[4] && !m[7]) value = value.replace(/-/g, '/').replace(/T/, ' ');
          value = new Date(value);
        } else value = null;
      } else if (specified === 'number') value = value.length === 0 ? null : !isNaN((number = +value)) ? number : null;
    } else {
      if (!value) value = null;
      else if (value === 'true') value = true;
      else if (value === 'false') value = false;
      else if (value === 'NaN') value = NaN;
      else if (!isNaN((number = +value))) value = number;
      else if ((m = value.match(dateRegex))) {
        if (fixtz && !!m[4] && !m[7]) value = value.replace(/-/g, '/').replace(/T/, ' ');
        value = new Date(value);
      } else continue;
    }

    result[columnName] = value;
  }
  return result;
};

// https://github.com/d3/d3-dsv/issues/45
const fixtz = new Date('2019-01-01T00:00').getHours() || new Date('2019-07-01T00:00').getHours();

/**
 * Convert a value which has been derived from user input in the chart builder (which is only ever string or number) and
 * convert it to a data type compatible with a column from the data.
 * @param value A value taken from config and/or user input
 * @param columnDataType A column data type that defines the coersion to perform
 */
export const coerceToColumnDataType = <T extends keyof ColumnDataTypeMap>(
  value: number | string,
  columnDataType: T
): ColumnDataTypeMap[T] => {
  if (columnDataType === 'date') return new Date(value) as ColumnDataTypeMap[T];
  if (columnDataType === 'number') return Number(value) as ColumnDataTypeMap[T];
  if (columnDataType === 'string') return String(value) as ColumnDataTypeMap[T];
  if (columnDataType === 'boolean') return Boolean(value) as ColumnDataTypeMap[T];
  throw new Error('Unsupported data type passed.');
};

/**
 * Get the column data type associated with the JS data type of a given value.
 * @param value A value from which to infer
 */
export const inferColumnDataType = (value: unknown): ColumnTypesType => {
  if (typeof value === 'number') {
    return 'number';
  } else if (typeof value === 'boolean') {
    return 'boolean';
  } else if (value instanceof Date) {
    return 'date';
  } else {
    return 'string';
  }
};

/**
 * Parse a comma-separated string of ticks and coerce them to the axis data type.
 * @param ticksString Comma-separated string of ticks
 * @param dataType Column data type for coercion
 */
export const parseManualTicks = <T extends keyof ColumnDataTypeMap>(
  ticksString: string | undefined,
  dataType: T | undefined
): ColumnDataTypeMap[T][] | undefined => {
  if (!ticksString || !dataType) return undefined;

  const ticks = ticksString
    .split(',')
    .map(s => s.trim())
    .filter(s => s.length > 0)
    .map(s => coerceToColumnDataType(s, dataType));

  return ticks.length > 0 ? ticks : undefined;
};

/**
   * Linear interpolation of domain bounds results in non-linear changes for points when rendered to the screen. This
   * function interpolates the bounds (min/max) non-linearly in a way that creates linear interpolation for points on
   * the scale.
   *
   * One limitation of this function is that it can only handle positive numbers and spans.
   * TODO: find a solution that can handle bounds that cross zero and/or are reversed.
   *
   * @param from The start of the interpolation
   * @param to The end of the interpolation
   */
export const interpolateDomain = (from: [number, number] | undefined, to: [number, number] | undefined) => {
  // Nothing to interpolate between, return end domain
  if (!from || !to) return () => to;

  // How big are our domains?
  const spanA = from[1] - from[0];
  const spanB = to[1] - to[0];

  // Can't handle zero or negative spans
  if (spanA <= 0 || spanB <= 0) return () => to;

  // Convert domain space into screen space
  return (t: number): [number, number] => {
    const w = (t * spanA) / (t * spanA + (1 - t) * spanB);
    return [from[0] + (to[0] - from[0]) * w, from[1] + (to[1] - from[1]) * w];
  };
}