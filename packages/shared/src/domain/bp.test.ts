import { describe, expect, it } from 'vitest';
import { DEFAULT_BP_THRESHOLDS } from '../constants.js';
import { classifyBloodPressure } from './bp.js';

describe('classifyBloodPressure (AHA 2017 configurable thresholds)', () => {
  it('classifies Normal readings', () => {
    expect(classifyBloodPressure(110, 70).category).toBe('normal');
    expect(classifyBloodPressure(119, 79).category).toBe('normal');
  });

  it('classifies Elevated readings (120–129 and diastolic <80)', () => {
    expect(classifyBloodPressure(120, 79).category).toBe('elevated');
    expect(classifyBloodPressure(129, 75).category).toBe('elevated');
  });

  it('classifies Stage 1 readings (130–139 or 80–89)', () => {
    expect(classifyBloodPressure(130, 75).category).toBe('stage1');
    expect(classifyBloodPressure(118, 80).category).toBe('stage1');
    expect(classifyBloodPressure(139, 89).category).toBe('stage1');
  });

  it('classifies Stage 2 readings (>=140 or >=90, up to 180/120)', () => {
    expect(classifyBloodPressure(140, 70).category).toBe('stage2');
    expect(classifyBloodPressure(119, 90).category).toBe('stage2');
    expect(classifyBloodPressure(180, 120).category).toBe('stage2');
  });

  it('classifies Hypertensive Crisis (>180 and/or >120) with emergency guidance', () => {
    const sysCrisis = classifyBloodPressure(181, 100);
    expect(sysCrisis.category).toBe('crisis');
    expect(sysCrisis.isCrisis).toBe(true);
    expect(sysCrisis.emergencyNote).toContain('emergency');

    const diaCrisis = classifyBloodPressure(140, 121);
    expect(diaCrisis.category).toBe('crisis');
    expect(diaCrisis.isCrisis).toBe(true);
  });

  it('respects custom doctor-configured thresholds', () => {
    const custom = {
      ...DEFAULT_BP_THRESHOLDS,
      crisisSysAbove: 170,
      stage2SysMin: 150,
    };
    expect(classifyBloodPressure(145, 78, custom).category).toBe('stage1');
    expect(classifyBloodPressure(171, 90, custom).category).toBe('crisis');
  });
});
