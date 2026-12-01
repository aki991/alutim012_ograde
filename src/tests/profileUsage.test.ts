import { describe, expect, it } from 'vitest';
import { profileUsage, type ProfileCutPlan } from '../domain/pricing/cutting';

const piece = (lengthMm: number) => ({ lengthMm, pos: '1', part: 'x' });
const plan = (bars: ProfileCutPlan['bars']): ProfileCutPlan => ({
  profile: 'P', bars, oversize: [], pieceCount: 0, pieceTotalMm: 0, leftoverMm: 0, newBars: bars.length, offcutBars: 0, unusedOffcuts: [], efficiencyPct: 0, summary: [],
});

describe('utrošen i otpadni materijal', () => {
  it('ostatak kraći od najkraćeg ostatka za magacin je otpad, duži ide u magacin; rez testere je otpad', () => {
    // šipka 6000: 2 × 2000 + 2 reza po 3 mm, ostatak 1994 → magacin
    // šipka 6000: 2 × 2900 + 2 reza po 3 mm, ostatak 194 → otpad
    const u = profileUsage(plan([{ pieces: [piece(2000), piece(2000)], leftoverMm: 1994 }, { pieces: [piece(2900), piece(2900)], leftoverMm: 194 }]), 6000, 500);
    expect(u.usedMm).toBe(9800);
    expect(u.keepMm).toBe(1994);
    expect(u.wasteMm).toBe(194 + 12);
    expect(u.usedMm + u.wasteMm + u.keepMm).toBe(12000);
  });
  it('granica: ostatak tačno jednak najkraćem ostatku ide u magacin', () => {
    const u = profileUsage(plan([{ pieces: [piece(5497)], leftoverMm: 500 }]), 6000, 500);
    expect(u.keepMm).toBe(500);
    expect(u.wasteMm).toBe(3);
  });
});
