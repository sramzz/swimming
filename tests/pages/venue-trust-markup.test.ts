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

describe.skipIf(!built)('EU water-quality class', () => {
  /** The class attribute of the header label and of the dossier tile value. */
  function classes(route: string, quality: string): { header: string; tile: string } {
    const html = page(`zwembad/${route}`);
    expect(html).not.toMatch(/✓<\/span>\s*EU Waterkwaliteit/);
    return {
      header: html.match(new RegExp(`<span class="([^"]*)">\\s*EU Waterkwaliteit: ${quality}\\s*</span>`))?.[1] ?? '',
      tile: html.match(new RegExp(`EU 4-Jaars Waterkwaliteit</span>\\s*<p class="([^"]*)">\\s*${quality}`))?.[1] ?? '',
    };
  }

  it.each([
    ['aa-en-hunze/t-loomeer', 'uitstekend', 'text-emerald-800'],
    ['hollands-kroon/t-skarpet', 'goed', 'text-emerald-800'],
    ['aa-en-hunze/t-gasselterveld', 'aanvaardbaar', 'text-text-charcoal'],
    ['hollands-kroon/t-petje', 'slecht', 'text-rose-800'],
  ])('%s shows "%s" without a check mark in %s', (route, quality, colour) => {
    const { header, tile } = classes(route, quality);
    expect(header.split(' ')).toContain(colour);
    expect(tile.split(' ')).toContain(colour);
  });
});

describe.skipIf(!built)('small copy', () => {
  it('names the lesson menu item without promising a comparison', () => {
    const html = page('zwembad/amsterdam/het-marnix-amsterdam');
    expect(html).toContain('🎓 Zwemles A/B/C</span>');
    expect(html).not.toContain('Wachttijd Vergelijker');
  });

  it('describes the photo tile plainly and prints the partner e-mail address', () => {
    const html = page('aanbieder');
    expect(html).toMatch(/3\. Foto(?:'|&#39;)s &amp; voorzieningen/);
    expect(html).not.toContain('Officiële Fotogalerij');
    expect(html).toContain('of mail naar sramzzhelper@gmail.com');
  });

  it('links open-water cards to the spot and pool cards to the timetable', () => {
    const cards = page('steden/westerwolde').match(/<article class="venue-card-item[\s\S]*?<\/article>/g) ?? [];
    const openWater = cards.filter((card) => card.includes('data-venue-type="OPEN_WATER_NATURAL"'));
    const pools = cards.filter((card) => !card.includes('data-venue-type="OPEN_WATER_NATURAL"'));
    expect(openWater.length).toBeGreaterThan(0);
    expect(pools.length).toBeGreaterThan(0);
    expect(openWater.filter((card) => !card.includes('Bekijk zwemplek →'))).toEqual([]);
    expect(pools.filter((card) => !card.includes('Bekijk rooster &amp; zwemles →'))).toEqual([]);
  });

  it('names salt electrolysis without a health claim', () => {
    const html = page('zwembad/amsterdam/sloterparkbad');
    expect(html).toContain('Zoutelektrolyse');
    expect(html).not.toContain('Zacht water');
  });
});

describe.skipIf(!built)('map island bundle', () => {
  it('adds no second "ca. " before the marker label, which already carries it', () => {
    const astro = path.join(distRoot, '_astro');
    const bundles = fs.readdirSync(astro).filter((file) => /^ListingMapIsland\..*\.js$/.test(file));
    expect(bundles.length).toBeGreaterThan(0);
    const doubled = bundles.filter((file) => /\?"ca\. ":""/.test(fs.readFileSync(path.join(astro, file), 'utf-8')));
    expect(doubled).toEqual([]);
  });
});

describe('search island copy', () => {
  const source = fs.readFileSync(path.resolve(process.cwd(), 'src/components/islands/SearchAndFilterIsland.tsx'), 'utf-8');

  it('makes no health claim about salt electrolysis', () => {
    expect(source).not.toMatch(/Zoutelektrolyse \((?:Huidvriendelijk|Zacht)/);
  });

  it('links open-water cards to the spot, not a timetable', () => {
    expect(source).toContain("{isOpenWater ? 'Bekijk zwemplek →' : 'Bekijk rooster →'}");
  });
});
