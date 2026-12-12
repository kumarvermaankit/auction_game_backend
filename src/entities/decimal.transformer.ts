import { ValueTransformer } from 'typeorm';

/**
 * MySQL returns DECIMAL columns as strings. The auction engine works with
 * numbers everywhere, so normalise on read and keep writes numeric.
 */
export const decimalTransformer: ValueTransformer = {
  to: (value: number | null | undefined): number | null | undefined =>
    value === null || value === undefined ? value : Number(value),
  from: (value: string | number | null): number | null =>
    value === null || value === undefined ? null : Number(value),
};
