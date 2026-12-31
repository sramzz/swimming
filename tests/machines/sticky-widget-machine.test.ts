import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  createInitialStickyWidgetState,
  transitionStickyWidget,
  calculateTicketBreakdown,
} from '@/machines/sticky-widget-machine';

describe('Sticky Price Calculator FSM', () => {
  it('calculates family admission total and 10-badenkaart savings accurately', () => {
    const breakdown = calculateTicketBreakdown({
      adultsCount: 1,
      childrenCount: 1,
      adultPriceCents: 820,
      childPriceCents: 650,
      tenPassPriceCents: 7400,
    });
    expect(breakdown.totalCents).toBe(1470); // € 14,70 matching mockup!
    expect(breakdown.tenPassPerVisitCents).toBe(740);
    expect(breakdown.tenPassSavingsPercent).toBe(10);
  });

  it('only counts visitors: no tab switching or lead capture', () => {
    const initial = createInitialStickyWidgetState();
    expect(initial).toEqual({ status: 'TAB_CALCULATOR_IDLE', adultsCount: 1, childrenCount: 1 });

    const source = fs.readFileSync(path.resolve(process.cwd(), 'src/machines/sticky-widget-machine.ts'), 'utf-8');
    expect(source).not.toMatch(/SWITCH_TAB|ZWEMLES|LEAD/);
  });

  it('clamps visitor counts between 0 and 20', () => {
    const state = transitionStickyWidget(createInitialStickyWidgetState(), {
      type: 'SET_Counts',
      adultsCount: -1,
      childrenCount: 25,
    });
    expect([state.adultsCount, state.childrenCount]).toEqual([0, 20]);
  });
});
