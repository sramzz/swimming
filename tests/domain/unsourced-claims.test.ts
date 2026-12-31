import { describe, it, expect } from 'vitest';
import { findUnsourcedClaims, UNSOURCED_CLAIM_PHRASES } from '@/domain/unsourced-claims';

describe('findUnsourcedClaims', () => {
  it('returns the unsourced phrases found in the HTML', () => {
    expect(findUnsourcedClaims('<p>Vandaag gesloten</p><p>Officiële tarieven 2026.</p>')).toEqual([
      'Vandaag',
      'Officiële tarieven',
    ]);
  });

  it('returns nothing for clean HTML', () => {
    expect(findUnsourcedClaims('<p>Rooster niet gecontroleerd</p>')).toEqual([]);
  });

  it('reports a repeated phrase once and matches case-sensitively', () => {
    expect(findUnsourcedClaims('sensordata sensordata vandaag')).toEqual(['sensordata']);
  });

  it("does not flag 'momenteel', which occurs in quoted Zwemwater.nl descriptions", () => {
    expect(findUnsourcedClaims('<p>Het strandje is momenteel afgesloten.</p>')).toEqual([]);
  });

  it('flags the unsourced clean-water claim on the treatment badge', () => {
    expect(findUnsourcedClaims('<span>Natuurwater (Onbehandeld / Schoon)</span>')).toEqual(['Onbehandeld / Schoon']);
    expect(findUnsourcedClaims('<span>Natuurwater (onbehandeld)</span>')).toEqual([]);
  });

  it('flags the unsourced lifeguard and health claims', () => {
    expect(findUnsourcedClaims('<span>Bewaakt seizoen:</span><p>ideaal bij allergieën</p>')).toEqual([
      'Bewaakt seizoen',
      'allergieën',
    ]);
    expect(findUnsourcedClaims('<span>Zwemseizoen:</span><p>geen actief toezicht, onbewaakt</p>')).toEqual([]);
  });

  it('flags the hedged "now" guess that template timetables made wrong most days', () => {
    expect(findUnsourcedClaims('<div>Waarschijnlijk gesloten vandaag — check de website</div>')).toEqual([
      'Waarschijnlijk gesloten',
    ]);
    expect(findUnsourcedClaims('<div>Openingstijden niet gecontroleerd — check de website</div>')).toEqual([]);
  });

  it('flags the blauwalg label that Zwemwater.nl data does not back', () => {
    expect(findUnsourcedClaims('<span>Waarschuwing Blauwalg</span>')).toEqual(['Waarschuwing Blauwalg']);
    expect(findUnsourcedClaims('<span>Waarschuwing (Zwemwater.nl)</span>')).toEqual([]);
  });

  it('lists every phrase only once', () => {
    expect(new Set(UNSOURCED_CLAIM_PHRASES).size).toBe(UNSOURCED_CLAIM_PHRASES.length);
  });

  it('flags safety-standard and wellbeing claims', () => {
    expect(findUnsourcedClaims('<p>mentale veerkracht en officiële veiligheidsnormen</p>')).toEqual([
      'veiligheidsnormen',
      'mentale veerkracht',
    ]);
  });
});
