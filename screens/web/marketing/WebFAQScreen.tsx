import React, { useState } from 'react';
import { View, Text, Pressable, TextInput, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, Lead, Btn } from './_shell';

type QA = { q: string; a: string; accent: string };

const GENERAL: QA[] = [
  { accent: M.primary, q: 'What is Rhome and how does it work?', a: 'Rhome is a mobile app that helps you find compatible roommates and apartments together. You create a profile, swipe on potential roommates, form groups, and search for apartments as a team. Our smart matching algorithm learns your preferences and suggests people who are a genuine fit for you.' },
  { accent: M.secondary, q: 'Is Rhome available in my city?', a: 'Rhome is in early preview in New York City. We\'ll update this page as we open new areas.' },
  { accent: M.info, q: 'How do I create an account?', a: 'Tap "Sign Up" and create an account with your email. Then fill out your profile with your lifestyle preferences, budget, move-in date and a short bio. You can optionally confirm your identity with an ID check later.' },
  { accent: M.success, q: 'What does Rhome check? How do ID checks work?', a: 'Members can choose to complete an ID check, which confirms identity only. It is not a background, criminal or credit check, and Rhome does not run background checks. Badges show what was checked, not that a person is safe. Use your own judgment, meet in a public place first, never send money or sensitive information before you have seen a place in person, and report anything concerning in the app.' },
  { accent: M.warning, q: 'Does Rhome cost anything?', a: 'Rhome is free to use for renters and hosts. Optional paid upgrades are available. Hosts, agents and companies can choose a flat monthly plan; see the Pricing page for current prices. Start free with 1 listing. Upgrade any time for more. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99. There are no per-match, per-lease or placement fees.' },
];

const MATCHING: QA[] = [
  { accent: M.primary, q: 'How does the matching algorithm work?', a: 'Our AI algorithm analyzes your profile, preferences, swiping behavior, and messages to learn what you\'re looking for. It then matches you with people who have complementary lifestyles, budgets, and values. The more you use Rhome, the smarter the recommendations get.' },
  { accent: M.secondary, q: 'What does it mean when two people match?', a: 'A match happens when you like someone and they like you back. Once you match, you can start messaging immediately. This is your chance to get to know them, ask questions about their lifestyle, and see if you want to move forward together.' },
  { accent: M.info, q: 'I keep swiping but getting no matches. What should I do?', a: 'Check your profile! Make sure your photos are clear and recent, your bio is filled out, and your preferences are realistic. Widening your budget range, neighborhoods or move-in timeline can also help.' },
  { accent: M.success, q: 'Can I see who liked me?', a: 'During the beta, every renter gets the same features at no cost. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.' },
  { accent: M.warning, q: 'What does the "Boost" feature do?', a: 'Boosts are optional fixed-price purchases for hosts that raise a listing\'s position in search for a set time. See the Pricing page for current options. A boost is never tied to a match, lease or rental.' },
];

const GROUPS: QA[] = [
  { accent: M.primary, q: 'How do I form a group with matches?', a: 'Once you match and message with people, you can invite them to form a group from the chat. A group can have 2-6 people. Everyone has to accept the invitation. Once formed, you get a group chat, shared budget tools, and the ability to search for apartments together.' },
  { accent: M.secondary, q: 'Can I have multiple groups?', a: 'You can be in multiple groups at once, but we recommend focusing on one main group. You\'ll need to decide which group you want to live with. Once you find an apartment with one group, you can leave the others.' },
  { accent: M.info, q: 'How do I search for apartments with my group?', a: 'In your group, tap "Apartment Search" to browse listings that match your group\'s budget and preferences. You can save favorites, add notes, and schedule tours together. Every group member can see your shared wishlist and add their own picks.' },
  { accent: M.success, q: 'Can I leave a group?', a: 'Yes, you can leave a group at any time from the group settings. We recommend giving notice to your group members first. If you leave, you\'ll lose access to the group chat and shared information.' },
  { accent: M.warning, q: 'Does Rhome help with lease signing?', a: 'No. Rhome is a technology platform, not a licensed real estate broker, and does not handle leases. Once you find an apartment, you work directly with the landlord, agent or property manager. Review any lease carefully before signing.' },
];

const PRICING: QA[] = [
  { accent: M.primary, q: 'Do renters pay?', a: 'Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.' },
  { accent: M.secondary, q: 'How do host, agent and company plans work?', a: 'Flat monthly subscriptions with a monthly allowance (listings, group requests and similar). If you need more, you can upgrade or add a fixed-price top-up where available. Nothing is priced per match, per renter, per lease or per placement. See the Pricing page for current prices.' },
  { accent: M.info, q: 'Can I cancel anytime?', a: 'You can cancel a paid plan anytime from your subscription settings, and it stays active until the end of the current billing period. Paid subscriptions are turned off during beta. See the Terms of Service for details.' },
  { accent: M.warning, q: 'What payment methods do you accept?', a: 'Card payments are processed by Stripe on the web; in-app purchases on iOS/Android go through the app stores (via RevenueCat). Available payment methods are shown at checkout.' },
];

function FaqItem({ qa, bg, defaultOpen = false }: { qa: QA; bg: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={{ marginBottom: 12 }}>
      <Pressable onPress={() => setOpen((v) => !v)} style={{ padding: 16, paddingHorizontal: 20, backgroundColor: M.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderBottomLeftRadius: open ? 0 : 16, borderBottomRightRadius: open ? 0 : 16, borderWidth: 1, borderColor: M.line, borderBottomWidth: open ? 0 : 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {}) }}>
        <Text style={{ fontWeight: '600', color: M.ink, fontSize: 15, flex: 1 }}>{qa.q}</Text>
        <Text style={{ color: M.ink2, fontSize: 16 }}>{open ? '−' : '+'}</Text>
      </Pressable>
      {open ? (
        <View style={{ padding: 16, paddingHorizontal: 20, backgroundColor: M.bg, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, borderWidth: 1, borderTopWidth: 0, borderColor: M.line }}>
          <Text style={{ color: M.ink2, fontSize: 14, lineHeight: 25 }}>{qa.a}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function WebFAQScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };
  const [query, setQuery] = useState('');

  const allSections: { title: string; bg: string; itemBg: string; items: QA[] }[] = [
    { title: 'General', bg: M.bg, itemBg: M.bg2, items: GENERAL },
    { title: 'Matching & Swiping', bg: M.bg2, itemBg: M.bg, items: MATCHING },
    { title: 'Groups & Apartments', bg: M.bg, itemBg: M.bg2, items: GROUPS },
    { title: 'Pricing & Subscription', bg: M.bg2, itemBg: M.bg, items: PRICING },
  ];

  const trimmed = query.trim().toLowerCase();
  const sections = trimmed
    ? allSections
        .map((sec) => ({
          ...sec,
          items: sec.items.filter(
            (qa) => qa.q.toLowerCase().includes(trimmed) || qa.a.toLowerCase().includes(trimmed),
          ),
        }))
        .filter((sec) => sec.items.length > 0)
    : allSections;

  const totalMatches = sections.reduce((sum, s) => sum + s.items.length, 0);

  return (
    <MarketingShell active="WebFAQ">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow>Help Center</Eyebrow>
          <H1 style={{ marginTop: 12, marginBottom: 16, textAlign: 'center' }}>Frequently Asked Questions</H1>
          <Lead style={{ maxWidth: 600, textAlign: 'center' }}>Find answers to common questions about using Rhome.</Lead>
        </View>
      </Section>

      <Section bg={M.bg} pad={40}>
        <View style={{ maxWidth: 600, width: '100%', marginHorizontal: 'auto' as any, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: M.line, backgroundColor: M.bg }}>
          <Text style={{ fontSize: 16 }}>🔍</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search FAQ..."
            placeholderTextColor={M.ink3}
            style={{ flex: 1, fontSize: 14, color: M.ink, ...(Platform.OS === 'web' ? ({ outlineWidth: 0 } as any) : {}) }}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
              <Text style={{ color: M.ink2, fontSize: 16, paddingHorizontal: 4 }}>×</Text>
            </Pressable>
          ) : null}
        </View>
        {trimmed ? (
          <Text style={{ textAlign: 'center', color: M.ink2, fontSize: 13, marginTop: 12 }}>
            {totalMatches === 0
              ? `No questions match "${query.trim()}".`
              : `${totalMatches} ${totalMatches === 1 ? 'result' : 'results'} for "${query.trim()}"`}
          </Text>
        ) : null}
      </Section>

      {sections.length === 0 ? (
        <Section bg={M.bg} pad={60}>
          <View style={{ alignItems: 'center' }}>
            <H2 style={{ marginBottom: 16 }}>Nothing found</H2>
            <Lead style={{ marginBottom: 24, textAlign: 'center' }}>
              Try a different keyword, or contact us directly and we'll help.
            </Lead>
            <Btn label="Contact Us" onPress={() => go('WebContact')} />
          </View>
        </Section>
      ) : (
        sections.map((sec) => (
          <Section key={sec.title} bg={sec.bg} pad={60}>
            <H2 style={{ marginBottom: 40 }}>{sec.title}</H2>
            <View style={{ maxWidth: 800, width: '100%' }}>
              {sec.items.map((qa, i) => (
                <FaqItem key={`${sec.title}-${i}-${trimmed}`} qa={qa} bg={sec.itemBg} defaultOpen={Boolean(trimmed)} />
              ))}
            </View>
          </Section>
        ))
      )}

      {sections.length > 0 ? (
        <Section bg={M.bg} pad={60}>
          <View style={{ alignItems: 'center' }}>
            <H2 style={{ marginBottom: 16 }}>Still Have Questions?</H2>
            <Lead style={{ marginBottom: 32, textAlign: 'center' }}>Our support team is here to help</Lead>
            <Btn label="Contact Us" onPress={() => go('WebContact')} />
          </View>
        </Section>
      ) : null}
    </MarketingShell>
  );
}
