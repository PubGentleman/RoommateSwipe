/**
 * Pi Daily Feed (CTO-61, Dec 25 2026). The renter Pi screen is now the dedicated Pi Daily Feed:
 * today's picks (roommate, group, listing), proactive one-tap action cards, and the sticky live Pi Q&A bar.
 * Replaces the old Pi chat assistant and the RhomeAISheet pop-up path for renters.
 */
import React from 'react';
import { Platform } from 'react-native';
import PiDailyFeedView from '../../components/pi/PiDailyFeedView';
import Batch4Shell from '../../components/navigation/Batch4Shell';
import WebAIAssistantScreen from '../web/WebAIAssistantScreen';
import { withRenterGate } from '../../components/renterPaywall/RenterGate';
import { getPiColors } from '../../theme/piTokens';

/** Pi brand accent: flat amber from central tokens, ink glyph. */
export const PI_AMBER = getPiColors('light').amber;

const AIAssistantScreenInner = (_props: { navigation?: any }) => {
  if (Platform.OS === 'web') return <WebAIAssistantScreen />;
  return <Batch4Shell screen="pi"><PiDailyFeedView /></Batch4Shell>;
};

/** Paid renter plans: 'pi' gate (lock); unchanged while RENTER_PAYWALL_ENABLED is OFF. */
export const AIAssistantScreen = withRenterGate(AIAssistantScreenInner, 'pi', 'lock');
export default AIAssistantScreen;
