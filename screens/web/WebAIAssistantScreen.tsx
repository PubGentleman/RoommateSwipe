/**
 * Web Pi Daily Feed (CTO-61, Dec 25 2026): dedicated Pi Daily Feed inside the web shell (sidebar kept).
 * Center column holds today's picks, one-tap action cards and the sticky live Pi Q&A bar; desktop adds the Ask Pi rail.
 */
import React from 'react';
import PiDailyFeedView from '../../components/pi/PiDailyFeedView';
import { WebPage } from './_shell';
import { withRenterGate } from '../../components/renterPaywall/RenterGate';
import { getPiColors } from '../../theme/piTokens';

function WebAIAssistantScreenInner() {
  return (
    <WebPage bg={getPiColors('light').bg}>
      <PiDailyFeedView />
    </WebPage>
  );
}

export default withRenterGate(WebAIAssistantScreenInner, 'pi', 'lock');
