import React, { useState } from 'react';
import { View, Text, Pressable, TextInput, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, Lead, Btn } from './_shell';

type QA = { q: string; a: string; accent: string };

const GENERAL: QA[] = [
  { accent: M.primary, q: 'What is Rhome and how does it work?', a: 'Rhome is a mobile app that helps you find compatible roommates and apartments together. You create a profile, swipe on potential roommates, form groups, and search for apartments as a team. Our smart matching algorithm learns your preferences and suggests people who are a genuine fit for you.' },
  { accent: M.secondary, q: 'Is Rhome available in my city?', a: "Rhome is currently available in 30+ cities across the US, including New York, Los Angeles, San Francisco, Chicago, Boston, Austin, Seattle, and more. We're expanding to new cities every month. If your city isn't listed, sign up for our waitlist and we'll notify you when we launch there." },
  { accent: M.info, q: 'How do I create an account?', a: "Download the Rhome app and tap \"Sign Up.\" You can create an account using your email address or phone number. We'll verify your identity for safety. Then fill out your profile with your lifestyle preferences, budget, move-in date, and a bio. Upload a few photos and you're ready to start swiping!" },
  { accent: M.success, q: 'Is Rhome safe? How do you verify profiles?', a: 'Safety is our top priority. All Rhome accounts are verified with a valid ID and phone number. We use machine learning to detect fake profiles and suspicious activity. We also have a dedicated safety team that reviews reports. Never share sensitive personal or financial information with matches before meeting in person.' },
  { accent: M.warning, q: 'Does Rhome cost anything?', a: 'Rhome is free to download and use! The Free plan includes creating a profile, 10 swipes per day, 1 active group, and basic matching. Plus features like unlimited swipes, advanced filters, and a verified badge require a paid subscription (Plus is $14.99/month, Elite is $29.99/month). See our Pricing page for all options.' },
];

const MATCHING: QA[] = [
  { accent: M.primary, q: 'How does the matching algorithm work?', a: 'Our AI algorithm analyzes your profile, preferences, swiping behavior, and messages to learn what you\'re looking for. It then matches you with people who have complementary lifestyles, budgets, and values. The more you use Rhome, the smarter the recommendations get.' },
  { accent: M.secondary, q: 'What does it mean when two people match?', a: 'A match happens when you like someone and they like you back. Once you match, you can start messaging immediately. This is your chance to get to know them, ask questions about their lifestyle, and see if you want to move forward together.' },
  { accent: M.info, q: 'I keep swiping but getting no matches. What should I do?', a: 'Check your profile! Make sure your photos are clear and recent, your bio is filled out completely, and your preferences are realistic. Sometimes expanding your budget range, location preferences, or move-in timeline can help. Also, consider upgrading to Premium to see who\'s interested in you and get more visibility.' },
  { accent: M.success, q: 'Can I see who liked me?', a: 'With the free Basic plan, you can\'t see who liked you. However, if you upgrade to Premium, you\'ll get access to a "Likes" tab showing all your admirers. This can be a huge time-saver and help you prioritize conversations with people who are already interested.' },
  { accent: M.warning, q: 'What does the "Boost" feature do?', a: 'Boost is a one-time purchase that puts your listing at the top of search results in your city. Choose Quick (6 hours), Standard (12 hours, includes Featured badge & impression tracking), or Extended (24 hours, includes Top Picks placement & full analytics). Bulk packs unlock per-credit discounts, and credits never expire.' },
];

const GROUPS: QA[] = [
  { accent: M.primary, q: 'How do I form a group with matches?', a: 'Once you match and message with people, you can invite them to form a group from the chat. A group can have 2-6 people. Everyone has to accept the invitation. Once formed, you get a group chat, shared budget tools, and the ability to search for apartments together.' },
  { accent: M.secondary, q: 'Can I have multiple groups?', a: 'You can be in multiple groups at once, but we recommend focusing on one main group. You\'ll need to decide which group you want to live with. Once you find an apartment with one group, you can leave the others.' },
  { accent: M.info, q: 'How do I search for apartments with my group?', a: 'In your group, tap "Apartment Search" to browse listings that match your group\'s budget and preferences. You can save favorites, add notes, and schedule tours together. Every group member can see your shared wishlist and add their own picks.' },
  { accent: M.success, q: 'Can I leave a group?', a: 'Yes, you can leave a group at any time from the group settings. We recommend giving notice to your group members first. If you leave, you\'ll lose access to the group chat and shared information.' },
  { accent: M.warning, q: 'Does Rhome help with lease signing?', a: 'We provide templates and guides to help you understand leases, but we don\'t handle the actual signing. Once you find an apartment, you\'ll work directly with the landlord or property manager to sign the lease. We recommend having everyone review it carefully.' },
];

const PRICING: QA[] = [
  { accent: M.primary, q: "What's included in Plus?", a: 'Plus ($14.99/month) includes unlimited swipes, advanced filters, the ability to see who liked you, a verified badge, match compatibility breakdown, up to 3 active groups, 50 Pi AI messages/day, and AI group & apartment suggestions. It\'s a great value if you want to maximize your chances of finding matches.' },
  { accent: M.info, q: "What's included in Elite?", a: 'Elite ($29.99/month) includes everything in Plus, plus profile boost, priority placement in search, read receipts, unlimited groups, 200 Pi AI messages/day, and dedicated support.' },
  { accent: M.secondary, q: 'Can I cancel my subscription anytime?', a: 'Yes, you can cancel your Plus or Elite subscription anytime from your account settings. No questions asked, no cancellation fee. You\'ll keep your benefits until your billing cycle ends.' },
  { accent: M.info, q: 'Do I need a paid plan to use Rhome?', a: 'No! The Free plan has everything you need to get started: profiles, swiping, matching, and messaging. Plus and Elite are optional upgrades that unlock unlimited swipes and advanced features. Many users find their roommates on the Free plan.' },
  { accent: M.success, q: 'How do I try Plus for free?', a: 'We offer a 7-day free trial of Plus when you first subscribe. Try all the features risk-free. If you don\'t want to keep it, just cancel before your trial ends.' },
  { accent: M.warning, q: 'What payment methods do you accept?', a: 'We accept all major credit and debit cards (Visa, Mastercard, American Express, Discover). Payments are processed securely through Stripe. You can update your payment method anytime in your account settings.' },
];

function FaqItem({ qa, bg, defaultOpen = false }: { qa: QA; bg: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={{ marginBottom: 12 }}>
      <Pressable onPress={() => setOpen((v) => !v)} style={{ padding: 16, paddingHorizontal: 20, backgroundColor: bg, borderTopLeftRadius: 12, borderTopRightRadius: 12, borderBottomLeftRadius: open ? 0 : 12, borderBottomRightRadius: open ? 0 : 12, borderLeftWidth: 4, borderLeftColor: qa.accent, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontWeight: '600', color: M.ink, fontSize: 15, flex: 1 }}>{qa.q}</Text>
        <Text style={{ color: M.ink2, fontSize: 16 }}>{open ? '−' : '+'}</Text>
      </Pressable>
      {open ? (
        <View style={{ padding: 16, paddingHorizontal: 20, backgroundColor: bg, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, borderLeftWidth: 4, borderLeftColor: qa.accent }}>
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
        <View style={{ maxWidth: 600, width: '100%', marginHorizontal: 'auto' as any, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1, borderColor: M.line, backgroundColor: M.bg }}>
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

      <Section bg={M.bg} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <H2 style={{ marginBottom: 16 }}>Still Have Questions?</H2>
          <Lead style={{ marginBottom: 32, textAlign: 'center' }}>Our support team is here to help</Lead>
          <Btn label="Contact Us" onPress={() => go('WebContact')} />
        </View>
      </Section>
    </MarketingShell>
  );
}
