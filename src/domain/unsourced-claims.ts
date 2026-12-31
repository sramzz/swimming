/** Wording that claims freshness, endorsement or availability no source backs (spec 004 §7). Pure: no I/O. */
export const UNSOURCED_CLAIM_PHRASES: readonly string[] = [
  'Vandaag',
  'is actief',
  'Officiële tarieven',
  'Actuele bassin',
  'sensordata',
  'Live Wachttijd',
  'Officieel Erkend',
  '98% Schoon',
  'Populairste Keuze',
  'Reserveer Tijdslot',
  'NRZ Licentiehouder',
  'Erkend door NRZ',
  'Gecertificeerde',
  'Voldoet aan alle',
  'Direct instromen',
  'Officiële data',
  'Watertemp:',
  'Aangesloten bij',
  'Direct plek',
  'iplomagarantie',
  'Meest gekozen',
  'Gecontroleerd Zwemwater',
  'Rijkswaterstaat Synchroon',
  'Onbehandeld / Schoon',
  'Bewaakt seizoen',
  'allergieën',
  'veiligheidsnormen',
  'mentale veerkracht',
  'Waarschijnlijk gesloten',
  'Waarschuwing Blauwalg',
];

/** The phrases that occur in the HTML (case-sensitive), each once, in list order. */
export function findUnsourcedClaims(html: string): string[] {
  return UNSOURCED_CLAIM_PHRASES.filter((phrase) => html.includes(phrase));
}
