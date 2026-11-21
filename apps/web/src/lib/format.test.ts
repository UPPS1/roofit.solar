import { describe, expect, it } from 'vitest';
import {
  formatAngle,
  formatArea,
  formatCount,
  formatKwh,
  formatKwp,
  formatLength,
  formatNumber,
} from './format';

const NBSP = ' ';

describe('format (roof-measurements.md §2)', () => {
  it('area to 0.1 m² with a decimal comma', () => {
    expect(formatArea(92.376)).toBe('92,4 m²');
    expect(formatArea(80)).toBe('80,0 m²');
  });
  it('length to 0.1 m', () => expect(formatLength(4.6188)).toBe('4,6 m'));
  it('angle to whole degrees', () => expect(formatAngle(22.81)).toBe('23°'));
  it('kWp to 0.01', () => expect(formatKwp(3.42)).toBe('3,42 kWp'));
  it('kWh whole, thousands separated by a (no-break) space', () => {
    expect(formatKwh(10896.2)).toBe(`10${NBSP}896 kWh`);
  });
  it('counts and plain numbers (et-EE groups from 5 digits: 1234 but 12 345)', () => {
    expect(formatCount(74)).toBe('74');
    expect(formatNumber(1234.5, 1)).toBe('1234,5');
    expect(formatNumber(12345.6, 1)).toBe(`12${NBSP}345,6`);
  });
  it('missing values render as a dash', () => {
    expect(formatArea(null)).toBe('—');
    expect(formatKwp(undefined)).toBe('—');
    expect(formatLength(Number.NaN)).toBe('—');
  });
});
