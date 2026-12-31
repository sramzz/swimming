import { useState } from 'preact/hooks';
import {
  createInitialStickyWidgetState,
  transitionStickyWidget,
  calculateTicketBreakdown,
} from '../../machines/sticky-widget-machine';
import { formatEuroCentsNl } from '../../domain/seo-aggregator';
import { swimSeasonLabelNl } from '../../domain/swim-season';

export interface StickyWidgetProps {
  venueId: string;
  venueName: string;
  adultPriceCents: number;
  childPriceCents: number;
  tenPassPriceCents: number | null;
  officialTicketsUrl: string | null;
  officialWebsiteUrl?: string | null;
  googleMapsRouteUrl?: string | null;
  primaryWaterTreatment?: string;
  isOpenWater?: boolean;
  /** True only when the Zwemwater.nl fee text says entry is paid; paid parking does not count. */
  isPaidEntry?: boolean;
  /** True only when the Zwemwater.nl fee text says free and names no restriction. */
  isFreeAccess?: boolean;
  /** Zwemwater.nl and Rijkswaterstaat are named only for a venue that has their data. */
  hasZwemwaterData?: boolean;
  infoBoardUrl?: string | null;
  waterProfileUrl?: string | null;
  waterQualityClassNl?: string | null;
  seasonTextNl?: string | null;
}

export default function StickyBookingWidgetIsland(props: StickyWidgetProps) {
  const [state, setState] = useState(createInitialStickyWidgetState);
  const [visitorPickerOpen, setVisitorPickerOpen] = useState(true);

  const outboundTicketUrl = props.officialTicketsUrl || props.officialWebsiteUrl || null;
  const isZwemwaterUrl = outboundTicketUrl?.includes('zwemwater.nl') ?? false;

  const breakdown = calculateTicketBreakdown({
    adultsCount: state.adultsCount,
    childrenCount: state.childrenCount,
    adultPriceCents: props.adultPriceCents,
    childPriceCents: props.childPriceCents,
    tenPassPriceCents: props.tenPassPriceCents,
  });

  function handleOfficialTicketClick() {
    try {
      fetch('/api/clicks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          venueId: props.venueId,
          clickTargetType: 'OFFICIAL_TICKETS_CALCULATOR',
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Fire-and-forget
    }
  }

  // Dedicated Open-Water Zwemwater.nl Dossier & Informatiebord Mode (No fake €0.00 cart!)
  if (props.isOpenWater) {
    return (
      <div class="p-6 bg-surface-pure rounded-2xl border border-border-hairline shadow-xl space-y-4">
        <div class="pb-4 border-b border-border-hairline flex items-start justify-between gap-2">
          <div>
            <span class="text-2xl font-extrabold text-text-charcoal block">
              {props.isPaidEntry ? 'Betaald terrein' : props.isFreeAccess ? 'Gratis toegang' : 'Zwemwaterlocatie'}
            </span>
            <span class="text-xs text-text-muted block mt-0.5">
              {props.isPaidEntry
                ? 'Semi-openbaar of betaald recreatieterrein'
                : props.isFreeAccess
                  ? 'Zwemwaterlocatie'
                  : 'Toegang: controleer ter plaatse'}
            </span>
          </div>
          <span class="px-2.5 py-1 rounded-full bg-cyan-50 text-cyan-900 border border-cyan-200 text-[11px] font-bold">
            🌊 Natuurwater
          </span>
        </div>

        {(props.waterQualityClassNl || props.seasonTextNl) && (
          <div class="p-3.5 rounded-xl bg-badge-teal-bg/60 border border-primary/20 space-y-2 text-xs">
            {props.waterQualityClassNl && (
              <div class="flex items-center justify-between">
                <span class="text-text-muted font-medium">EU 4-jaars kwaliteitsklasse:</span>
                <span class="font-extrabold text-primary capitalize">{props.waterQualityClassNl}</span>
              </div>
            )}
            {props.seasonTextNl && (
              <div class="flex items-center justify-between">
                <span class="text-text-muted font-medium">Zwemseizoen:</span>
                <span class="font-bold text-text-charcoal">{swimSeasonLabelNl(props.seasonTextNl)}</span>
              </div>
            )}
          </div>
        )}

        <div class="space-y-2.5 pt-1">
          {props.infoBoardUrl && (
            <a
              href={props.infoBoardUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="w-full h-11 rounded-full bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <span>📋 Bekijk Officieel Informatiebord</span>
              <span>↗</span>
            </a>
          )}

          {props.waterProfileUrl && (
            <a
              href={props.waterProfileUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="w-full h-11 rounded-full bg-surface-subtle hover:bg-surface-container text-text-charcoal border border-border-strong text-xs font-bold flex items-center justify-center gap-2 transition-all"
            >
              <span>📄 Officieel Zwemwaterprofiel (PDF)</span>
              <span>↗</span>
            </a>
          )}

          {outboundTicketUrl && (props.hasZwemwaterData || !isZwemwaterUrl) && (
            <a
              href={outboundTicketUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOfficialTicketClick}
              class="w-full h-11 rounded-full bg-text-charcoal hover:bg-black text-surface-pure text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <span>{isZwemwaterUrl ? '🌊 Bekijk op Zwemwater.nl' : '🌊 Bekijk de website'}</span>
              <span>↗</span>
            </a>
          )}

          {props.googleMapsRouteUrl && (
            <a
              href={props.googleMapsRouteUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="w-full h-10 rounded-full border border-border-hairline hover:border-text-charcoal text-text-charcoal text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
            >
              <span>📍 Plan route in Google Maps</span>
              <span>↗</span>
            </a>
          )}
        </div>

        <div class="pt-3 border-t border-border-hairline space-y-1.5 text-[11px] text-text-muted">
          {props.hasZwemwaterData && (
            <div class="flex items-center gap-2">
              <span class="text-primary font-bold">✓</span>
              <span>Bron: Zwemwater.nl</span>
            </div>
          )}
          <div class="flex items-center gap-2">
            <span class="text-primary font-bold">✓</span>
            <span>Controleer voor vertrek altijd het informatiebord ter plaatse</span>
          </div>
        </div>
      </div>
    );
  }

  const isSalt = props.primaryWaterTreatment === 'SALT_ELECTROLYSIS';

  return (
    <div class="p-6 bg-surface-pure rounded-2xl border border-border-hairline shadow-xl">
      {/* Indicative price header */}
      <div class="pb-4 border-b border-border-hairline">
        <span class="text-2xl font-extrabold text-text-charcoal">
          {props.adultPriceCents > 0
            ? `ca. ${formatEuroCentsNl(props.adultPriceCents)}`
            : props.isFreeAccess
              ? 'Gratis toegang'
              : 'Prijs onbekend'}
        </span>
        <span class="text-xs text-text-muted block mt-0.5">per losse entree (indicatie)</span>
      </div>

      {isSalt && (
        <div class="mt-3 py-2.5 px-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-900 font-medium">
          <span class="text-emerald-600 shrink-0 text-sm">💧</span>
          <span>
            Waterbehandeling: <strong class="font-bold">Zoutelektrolyse</strong> (volgens het zwembad)
          </span>
        </div>
      )}

      <div class="space-y-4 mt-4">
        {/* Visitor picker */}
        <div class="border border-border-strong rounded-xl overflow-hidden divide-y divide-border-hairline">
          <div class="p-3 bg-surface-pure">
            <button
              type="button"
              onClick={() => setVisitorPickerOpen((prev) => !prev)}
              class="w-full text-left flex items-center justify-between cursor-pointer"
            >
              <div>
                <span class="block text-[10px] text-text-charcoal uppercase font-extrabold tracking-wider">
                  Bezoekers
                </span>
                <span class="block text-xs font-semibold text-text-charcoal mt-0.5">
                  {state.adultsCount} Volwassene{state.adultsCount !== 1 ? 'n' : ''}
                  {state.childrenCount > 0 ? `, ${state.childrenCount} Kind (t/m 12 jr)` : ''}
                </span>
              </div>
              <span class="text-xs text-text-muted">{visitorPickerOpen ? '▴' : '▾'}</span>
            </button>

            {visitorPickerOpen && (
              <div class="mt-3 pt-3 border-t border-border-hairline space-y-2.5">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-text-charcoal font-medium">
                    Volwassenen ({formatEuroCentsNl(props.adultPriceCents)})
                  </span>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Minder volwassenen"
                      class="w-7 h-7 rounded-full border border-border-strong flex items-center justify-center font-bold hover:border-text-charcoal cursor-pointer"
                      onClick={() =>
                        setState(
                          transitionStickyWidget(state, {
                            type: 'SET_Counts',
                            adultsCount: state.adultsCount - 1,
                            childrenCount: state.childrenCount,
                          })
                        )
                      }
                    >
                      -
                    </button>
                    <span class="font-bold w-4 text-center">{state.adultsCount}</span>
                    <button
                      type="button"
                      aria-label="Meer volwassenen"
                      class="w-7 h-7 rounded-full border border-border-strong flex items-center justify-center font-bold hover:border-text-charcoal cursor-pointer"
                      onClick={() =>
                        setState(
                          transitionStickyWidget(state, {
                            type: 'SET_Counts',
                            adultsCount: state.adultsCount + 1,
                            childrenCount: state.childrenCount,
                          })
                        )
                      }
                    >
                      +
                    </button>
                  </div>
                </div>

                <div class="flex items-center justify-between text-xs">
                  <span class="text-text-charcoal font-medium">
                    Kinderen t/m 12 jr ({formatEuroCentsNl(props.childPriceCents)})
                  </span>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Minder kinderen"
                      class="w-7 h-7 rounded-full border border-border-strong flex items-center justify-center font-bold hover:border-text-charcoal cursor-pointer"
                      onClick={() =>
                        setState(
                          transitionStickyWidget(state, {
                            type: 'SET_Counts',
                            adultsCount: state.adultsCount,
                            childrenCount: state.childrenCount - 1,
                          })
                        )
                      }
                    >
                      -
                    </button>
                    <span class="font-bold w-4 text-center">{state.childrenCount}</span>
                    <button
                      type="button"
                      aria-label="Meer kinderen"
                      class="w-7 h-7 rounded-full border border-border-strong flex items-center justify-center font-bold hover:border-text-charcoal cursor-pointer"
                      onClick={() =>
                        setState(
                          transitionStickyWidget(state, {
                            type: 'SET_Counts',
                            adultsCount: state.adultsCount,
                            childrenCount: state.childrenCount + 1,
                          })
                        )
                      }
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Itemized Price Breakdown (Photo 4) */}
        <div class="space-y-2 text-xs text-text-muted border-b border-border-hairline pb-3">
          {state.adultsCount > 0 && (
            <div class="flex justify-between">
              <span class="underline">{state.adultsCount}x Volwassene entree</span>
              <span class="text-text-charcoal font-semibold">
                {formatEuroCentsNl(state.adultsCount * props.adultPriceCents)}
              </span>
            </div>
          )}
          {state.childrenCount > 0 && (
            <div class="flex justify-between">
              <span class="underline">{state.childrenCount}x Kind entree (t/m 12 jr)</span>
              <span class="text-text-charcoal font-semibold">
                {formatEuroCentsNl(state.childrenCount * props.childPriceCents)}
              </span>
            </div>
          )}
        </div>

        <div>
          <span class="block text-[11px] text-text-muted">Indicatie, niet gecontroleerd</span>
          <div class="flex justify-between items-baseline">
            <span class="font-bold text-text-charcoal">Totaalbedrag</span>
            <span class="text-xl font-extrabold text-text-charcoal">
              {formatEuroCentsNl(breakdown.totalCents)}
            </span>
          </div>
        </div>

        {breakdown.tenPassPerVisitCents && (
          <p class="text-xs text-emerald-800 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200/70">
            Tip: Met een 10-badenkaart betaal je <strong>{formatEuroCentsNl(breakdown.tenPassPerVisitCents)}</strong> per bezoek ({breakdown.tenPassSavingsPercent}% besparing).
          </p>
        )}

        {outboundTicketUrl ? (
          <a
            href={outboundTicketUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleOfficialTicketClick}
            class="w-full h-12 rounded-full bg-primary hover:bg-primary-container text-on-primary text-xs md:text-sm font-bold flex items-center justify-center gap-2 shadow-md transition-all"
          >
            <span>Tickets en tijden op de officiële website</span>
            <span>↗</span>
          </a>
        ) : (
          <a
            href={props.googleMapsRouteUrl || '#locatie'}
            target={props.googleMapsRouteUrl ? '_blank' : undefined}
            rel={props.googleMapsRouteUrl ? 'noopener noreferrer' : undefined}
            class="w-full h-12 rounded-full bg-primary hover:bg-primary-container text-on-primary text-xs md:text-sm font-bold flex items-center justify-center gap-2 shadow-md transition-all"
          >
            <span>Bekijk locatie &amp; openingstijden</span>
            <span>↗</span>
          </a>
        )}

        {outboundTicketUrl && (
          <div class="pt-3 border-t border-border-hairline flex items-center gap-2 text-[11px] text-text-muted">
            <span class="text-primary font-bold">✓</span>
            <span>Directe doorgang naar de officiële website van dit zwembad</span>
          </div>
        )}
      </div>
    </div>
  );
}
