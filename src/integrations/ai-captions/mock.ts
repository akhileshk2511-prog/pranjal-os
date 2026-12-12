// Mock captioner: deterministic, offline. Reads words from the file name and the image shape, so the same
// file always gets the same suggestion and tests can assert it.
import type { CaptionAdapter, CaptionInput, CaptionResult } from './types';

const VOCAB: [RegExp, string, string][] = [
  [/living|hall|lounge/, 'Living room', 'living-room'],
  [/bed(room)?/, 'Bedroom', 'bedroom'],
  [/kitchen/, 'Kitchen', 'kitchen'],
  [/bath|toilet|washroom/, 'Bathroom', 'bathroom'],
  [/balcony|terrace|deck/, 'Balcony', 'balcony'],
  [/view|skyline|sea/, 'View from the home', 'view'],
  [/building|tower|facade|exterior/, 'Building exterior', 'building'],
  [/pool|gym|club|amenit/, 'Amenity', 'amenity'],
  [/office|workspace|desk/, 'Office space', 'office'],
  [/metro|station|road|street/, 'Street and transport', 'transport'],
  [/team|people|portrait/, 'Team photo', 'people'],
];

export function mockCaption(input: CaptionInput): CaptionResult {
  const name = input.fileName.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[_\-.]+/g, ' ');
  const hits = VOCAB.filter(([re]) => re.test(name));
  const subject = hits[0]?.[1] ?? 'Property photo';
  const shape = input.width && input.height ? (input.width > input.height * 1.2 ? 'landscape' : input.height > input.width * 1.2 ? 'portrait' : 'square') : null;
  const tags = [...new Set([...hits.map((h) => h[2]), ...(shape ? [shape] : [])])];
  const caption = hits.length > 1 ? `${subject} with ${hits[1]![1].toLowerCase()}` : subject;
  return { caption, alt: `${caption} (suggested, please check)`.slice(0, 200), tags, provider: 'mock' };
}

export class MockCaptions implements CaptionAdapter {
  readonly name = 'mock';
  readonly live = false;
  async caption(input: CaptionInput): Promise<CaptionResult> {
    return mockCaption(input);
  }
}
