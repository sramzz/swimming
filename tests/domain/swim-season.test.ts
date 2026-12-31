import { describe, it, expect } from 'vitest';
import { swimSeasonLabelNl } from '@/domain/swim-season';

const sentence = (range: string) => `Het seizoen bij deze zwemplek loopt van ${range}`;

describe('swimSeasonLabelNl', () => {
  it.each([
    ['1-5 tot 30-9', '1 mei – 30 sept'],
    ['9-5 tot 5-9', '9 mei – 5 sept'],
    ['23-5 tot 31-8', '23 mei – 31 aug'],
    ['1-5 tot 31-8', '1 mei – 31 aug'],
    ['1-5 tot 30-8', '1 mei – 30 aug'],
    ['1-5 tot 1-9', '1 mei – 1 sept'],
  ])('reads the dates from the Zwemwater.nl sentence "%s"', (range, label) => {
    expect(swimSeasonLabelNl(sentence(range))).toBe(label);
  });

  it('shows text it cannot read as is, trimmed, without inventing dates', () => {
    expect(swimSeasonLabelNl('  Het hele jaar  ')).toBe('Het hele jaar');
    expect(swimSeasonLabelNl(sentence('1-13 tot 30-9'))).toBe(sentence('1-13 tot 30-9'));
    expect(swimSeasonLabelNl(sentence('0-5 tot 30-9'))).toBe(sentence('0-5 tot 30-9'));
  });
});
