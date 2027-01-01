import { localAnswer, policyExcerpt, searchTerms } from './policy-search';

describe('offline policy answers', () => {
  it('deduplicates terms and preserves accented words', () => {
    expect(searchTerms('HR HR café, CAFÉ')).toEqual(['hr', 'café']);
  });
  it('caps the number of query terms', () => {
    expect(searchTerms(Array.from({length:40}, (_,i) => 'tag'+i).join(' '))).toHaveLength(16);
  });
  it('prefers whole words and preserves exceptions', () => {
    expect(policyExcerpt('Payment terms.\n\nPay requires approval. Except on leave.', ['pay']))
      .toBe('… Pay requires approval. Except on leave.');
  });
  it('marks omitted context on both sides', () => {
    expect(policyExcerpt('Intro\n\nHolidays apply.\n\nEnd', ['holiday'])).toBe('… Holidays apply. …');
  });
  it('does not invent missing guidance', () => {
    expect(localAnswer([])).toMatch(/Ask your HR team/);
    expect(policyExcerpt('', [])).toBe('');
  });
  it('attributes short excerpts without paraphrasing', () => {
    expect(localAnswer([{id:'1',title:'Travel',excerpt:'Keep receipts.'}])).toContain('Travel — “Keep receipts.”');
  });
  it('avoids truncating long rules in the answer', () => {
    expect(localAnswer([{id:'1',title:'Expenses',excerpt:'a'.repeat(600)}])).toContain('passage');
  });
});
