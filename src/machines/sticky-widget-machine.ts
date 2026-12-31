export type StickyWidgetStatus = 'TAB_CALCULATOR_IDLE';

export interface StickyWidgetState {
  status: StickyWidgetStatus;
  adultsCount: number;
  childrenCount: number;
}

export type StickyWidgetEvent = { type: 'SET_Counts'; adultsCount: number; childrenCount: number };

export interface TicketBreakdownInput {
  adultsCount: number;
  childrenCount: number;
  adultPriceCents: number;
  childPriceCents: number;
  tenPassPriceCents: number | null;
}

export interface TicketBreakdownResult {
  adultsSubtotalCents: number;
  childrenSubtotalCents: number;
  totalCents: number;
  tenPassPerVisitCents: number | null;
  tenPassSavingsPercent: number | null;
}

export function calculateTicketBreakdown(input: TicketBreakdownInput): TicketBreakdownResult {
  const adultsSubtotalCents = Math.max(0, input.adultsCount) * input.adultPriceCents;
  const childrenSubtotalCents = Math.max(0, input.childrenCount) * input.childPriceCents;
  const totalCents = adultsSubtotalCents + childrenSubtotalCents;

  const tenPassPerVisitCents =
    input.tenPassPriceCents !== null ? Math.round(input.tenPassPriceCents / 10) : null;
  const tenPassSavingsPercent =
    tenPassPerVisitCents !== null && input.adultPriceCents > 0
      ? Math.round(((input.adultPriceCents - tenPassPerVisitCents) / input.adultPriceCents) * 100)
      : null;

  return {
    adultsSubtotalCents,
    childrenSubtotalCents,
    totalCents,
    tenPassPerVisitCents,
    tenPassSavingsPercent,
  };
}

export function createInitialStickyWidgetState(): StickyWidgetState {
  return {
    status: 'TAB_CALCULATOR_IDLE',
    adultsCount: 1,
    childrenCount: 1,
  };
}

export function transitionStickyWidget(
  state: StickyWidgetState,
  event: StickyWidgetEvent
): StickyWidgetState {
  return {
    ...state,
    adultsCount: Math.max(0, Math.min(20, event.adultsCount)),
    childrenCount: Math.max(0, Math.min(20, event.childrenCount)),
  };
}
