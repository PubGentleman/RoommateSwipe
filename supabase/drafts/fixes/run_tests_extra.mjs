// Step 18 (Dec 2 ~4:30 PM ET): the same outbound-prompt harness against the OTHER AI-calling functions. Usage: node run_tests_extra.mjs <functions dir>
import path from 'node:path';
import { run, LEAK_RE } from './harness.mjs';
const root = process.argv[2];
const msgs = Array.from({length:8},(_,i)=>({sender_id:i%2?'u-self':'u-o1',content:'hello there '+i,id:'m'+i,created_at:new Date().toISOString()}));
const cases = [
  ['ai-assistant', { message: 'hi', sessionId: 's1' }],
  ['explain-match', { matchedProfileId: 'u-o1', targetProfileId: 'u-o1', matchedUserId: 'u-o1' }],
  ['match-chat', { question: 'tell me about them', matchedUserId: 'u-o1', targetProfileId: 'u-o1', conversationHistory: [] }],
  ['analyze-chat-intent', { conversationId: 'c1', userId1: 'u-self', userId2: 'u-o1', messages: msgs }],
  ['generate-daily-question', {}],
  ['neighborhood-chat', { question: 'is it safe', neighborhood: 'Greenpoint', city: 'Brooklyn', listingId: 'l1', conversationHistory: [] }],
  ['ai-neighborhood-info', { listingId: 'l1', userMessage: 'hi', conversationHistory: [], requestType: 'chat' }],
  ['pi-parse-preferences', { text: 'quiet tidy early riser who likes yoga' }],
  ['ai-ask-about-profile', { targetProfileId: 'u-o1', userMessage: 'hi', conversationHistory: [] }],
  ['company-pair-group', { listingId: 'l1', companyHostId: 'u-self' }],
  ['agent-pair-group', { listingId: 'l1', agentHostId: 'u-self', listing_id: 'l1' }],
];
for (const [fn, body, opts] of cases) {
  try {
    const r = await run(path.join(root, fn), body, fn, opts||{});
    const llm = r.sent.filter(s=>!/supabase/.test(s.url));
    const leaks = llm.filter(s=>LEAK_RE.test(s.body));
    console.log(`${fn}: status=${r.status} err=${(r.err||'-').toString().slice(0,60)} outbound AI calls=${llm.length} bytes=${llm.reduce((a,s)=>a+s.body.length,0)} leaks=${leaks.length}${leaks.length? ' first='+llm.map(s=>s.body.match(LEAK_RE)?.[0]).filter(Boolean)[0]:''}`);
  } catch (e) { console.log(`${fn}: HARNESS ERROR ${String(e).slice(0,100)}`); }
}
