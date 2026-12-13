import { describe, test, expect } from 'vitest';
import { locateSources } from '../../src/lib/aiSources';

const body = 'Hi, MC #123456 here. 53 ft dry van empty in Dallas TX tomorrow 8am. Can do $2,450. What are the dims?';
const pick = (list, key) => list.find((s) => s.key === key);
const text = (s) => body.slice(s.range[0], s.range[1]);

describe('locateSources', () => {
  test('finds each value AI read in the email', () => {
    const list = locateSources({ mc: '123456', offer: 2450, truck: "53' dry van", emptyAt: 'Dallas, TX tomorrow', question: 'Dims?' }, { body });
    expect(text(pick(list, 'mc'))).toBe('MC #123456');
    expect(text(pick(list, 'offer'))).toBe('$2,450');
    expect(text(pick(list, 'truck'))).toBe('53 ft dry van');
    expect(text(pick(list, 'emptyAt'))).toBe('Dallas TX tomorrow');
    expect(text(pick(list, 'question'))).toBe('What are the dims?');
  });

  test('reads 2.4k as 2400', () => {
    const list = locateSources({ offer: 2400 }, { body: 'can do 2.4k all in' });
    expect(pick(list, 'offer').range).not.toBeNull();
  });

  test('marks what is not in the email', () => {
    const list = locateSources({ mc: '999999', offer: 3000 }, { body });
    expect(pick(list, 'mc').where).toBeNull();
    expect(pick(list, 'offer').where).toBeNull();
  });

  test('falls back to the subject', () => {
    const list = locateSources({ mc: '777' }, { subject: 'MC 777 for load 55', body: 'hello' });
    expect(pick(list, 'mc').where).toBe('subject');
  });
});
