import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** Trust invariant (spec 004): the server-rendered booking widget promises only what a source backs. */
const distRoot = path.resolve(process.cwd(), 'dist');
const built = fs.existsSync(path.join(distRoot, 'zwembad'));

/** The sidebar widget's markup, without the island's serialized props. */
function widget(route: string): string {
  const html = fs.readFileSync(path.join(distRoot, 'zwembad', route, 'index.html'), 'utf-8');
  const aside = html.match(/<aside[\s\S]*?<\/aside>/)?.[0] ?? '';
  return aside.replace(/<astro-island[^>]*>/g, '');
}

const ZWEMWATER_CLAIM = /Zwemwater\.nl|zwemwater\.nl|Rijkswaterstaat/;

describe.skipIf(!built)('booking widget markup', () => {
  const pool = () => widget('amsterdam/het-marnix-amsterdam');

  it('shows the pool price as an unchecked indication', () => {
    expect(pool()).toContain('ca. €');
    expect(pool()).toContain('per losse entree (indicatie)');
    expect(pool()).toContain('Indicatie, niet gecontroleerd');
    expect(pool()).toContain('Tickets en tijden op de officiële website');
  });

  it('has no waitlist form, time slot picker or booking promises', () => {
    expect(pool()).toContain('Totaalbedrag');
    expect(pool()).not.toMatch(
      /Zwemles Aanvraag|Vrijzwemmen|Tijdslot|Reserveringskosten|keurmerk|zonder toeslag|Gratis|<form|<select/
    );
  });

  it('claims free access only when the Zwemwater.nl fee text says so', () => {
    expect(widget('de-fryske-marren/delfstrahuizen')).toContain('Gratis toegang');
    expect(widget('aa-en-hunze/t-gasselterveld')).not.toMatch(/gratis/i);
    expect(widget('wijdemeren/spiegelplas-bergse-akker')).toContain('Betaald terrein');
    expect(widget('amsterdam/gaasperplas-open-water')).not.toMatch(/gratis/i);
  });

  it('names Zwemwater.nl only for a venue with Zwemwater.nl data', () => {
    const withData = widget('de-fryske-marren/delfstrahuizen');
    expect(withData).toContain('Bron: Zwemwater.nl');
    expect(withData).toContain('Bekijk op Zwemwater.nl');

    const withoutData = widget('amsterdam/gaasperplas-open-water');
    expect(withoutData).toContain('informatiebord ter plaatse');
    expect(withoutData).not.toMatch(ZWEMWATER_CLAIM);
    expect(withoutData).not.toMatch(/Gecontroleerd|kwaliteitsklasse/);
  });

  it('calls no open-water spot official', () => {
    expect(widget('de-fryske-marren/delfstrahuizen')).not.toContain('zwemplek');
  });
});
