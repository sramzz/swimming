import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** Trust invariant (spec 004, final review): built pages show labels, operators and fees a source backs. */
const distRoot = path.resolve(process.cwd(), 'dist');
const built = fs.existsSync(path.join(distRoot, 'zwembad'));

function page(route: string): string {
  return fs.readFileSync(path.join(distRoot, route, 'index.html'), 'utf-8');
}

/** The "Toegang & Terrein" tile of the Zwemwater.nl dossier. */
function accessTile(route: string): string {
  return page(route).match(/Toegang &amp; Terrein<\/span>[\s\S]*?<\/div>/)?.[0] ?? '';
}

describe.skipIf(!built)('Zwemwater.nl warning label', () => {
  it('reads "Waarschuwing (Zwemwater.nl)" on the venue page, hub cards and homepage data', () => {
    const venue = page('zwembad/westerwolde/camping-wedderbergen-wedde');
    expect(venue).toContain('Waarschuwing (Zwemwater.nl)');
    expect(venue).not.toContain('Waarschuwing Blauwalg');

    const hub = page('steden/westerwolde');
    expect(hub).toContain('Waarschuwing (Zwemwater.nl)');
    expect(hub).not.toContain('Waarschuwing Blauwalg');

    const data = fs.readFileSync(path.join(distRoot, 'data', 'homepage-venues.json'), 'utf-8');
    expect(data).toContain('Waarschuwing (Zwemwater.nl)');
    expect(data).not.toContain('Waarschuwing Blauwalg');
  });
});

describe.skipIf(!built)('operator names', () => {
  it('omits an operator name the ingest made up', () => {
    const html = page('zwembad/amsterdam/de-mirandabad');
    expect(html).not.toContain('Sportbedrijf');
    expect(html).not.toContain('Beheerd door');
    expect(html).toContain('op de website van het zwembad');
  });

  it('keeps a real operator name', () => {
    expect(page('zwembad/amsterdam/sportfondsenbad-oost')).toContain('Beheerd door Sportfondsen Nederland');
  });

  it('ships no made-up operator in the homepage or search data', () => {
    const leaking = ['homepage-venues.json', 'search-index.json'].filter((file) =>
      /Gemeente [^"]+ Sportbedrijf/.test(fs.readFileSync(path.join(distRoot, 'data', file), 'utf-8'))
    );
    expect(leaking).toEqual([]);
  });
});

describe.skipIf(!built)('access tile', () => {
  it('says "Betaald terrein" for paid entry', () => {
    expect(accessTile('zwembad/emmen/bargerhoek')).toContain('Betaald terrein (Toegang tegen betaling.)');
  });

  it('quotes the source text for paid parking or restricted access', () => {
    const parking = accessTile('zwembad/twenterand/de-vlegge');
    expect(parking).toContain('OPENBAAR TOEGANKELIJK, BETAALD PARKEREN');
    expect(parking).not.toContain('Betaald terrein');
    expect(parking).toContain('Bron: Zwemwater.nl');

    const camping = accessTile('zwembad/westerwolde/camping-wedderbergen-wedde');
    expect(camping).toContain('alleen voor campinggasten');
    expect(camping).not.toContain('Betaald terrein');
  });
});
