/**
 * Tests clean up their own records (CLAUDE.md). Side effects such as system messages and activity log entries are
 * created deep inside services, so while tests run (`node --test` sets NODE_TEST_CONTEXT) their ids are noted here
 * and `stopTestServer` deletes exactly those. Outside tests nothing is recorded.
 */
export const createdDuringTests = { conversations: new Set<string>(), activity: new Set<string>() };
export const trackingTestRecords = (): boolean => Boolean(process.env.NODE_TEST_CONTEXT);
