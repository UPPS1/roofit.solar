import tokens from '@roofit/contracts/fixtures/request-tokens.json';
import { describe, expect, it } from 'vitest';
import { DEMO_REQUEST_ID, viewHrefs } from './ViewSwitcher';

const ID = '435acb8b-8214-424d-a053-dd3ddaf5fb43';
const TOKEN = (tokens as Record<string, string>)[ID]!;
const OTHER = '0b7c4f8e-2d1a-4c55-9f0e-1a2b3c4d5e6f';

describe('viewHrefs', () => {
  it('admin detail → the same request in the customer view, with its token', () => {
    expect(viewHrefs(`/admin/paringud/${ID}`, tokens)).toEqual({
      admin: `/admin/paringud/${ID}`,
      customer: `/paring/${ID}?token=${TOKEN}`,
    });
  });

  it('customer status page → the same request in the admin view', () => {
    expect(viewHrefs(`/paring/${OTHER}`, tokens).admin).toBe(`/admin/paringud/${OTHER}`);
  });

  it('a request without a known token → the customer link goes home', () => {
    expect(viewHrefs(`/admin/paringud/${OTHER}`, tokens).customer).toBe('/');
  });

  it('pages without a request → demo request and home page', () => {
    for (const path of ['/', '/paring/hoone', '/paring/kontakt']) {
      expect(viewHrefs(path, tokens)).toEqual({ admin: `/admin/paringud/${DEMO_REQUEST_ID}`, customer: '/' });
    }
  });
});
