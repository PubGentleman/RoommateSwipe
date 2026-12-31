/**
 * Web Pi Daily Feed (CTO-61, Dec 25 2026): dedicated Pi Daily Feed inside the web shell (sidebar kept).
 * Center column holds today's picks, one-tap action cards and the sticky live Pi Q&A bar; desktop adds the Ask Pi rail.
 */
import React from 'react';
import PiDailyFeedView from '../../components/pi/PiDailyFeedView';
import { WebPage } from './_shell';
import Batch4Shell from '../../components/navigation/Batch4Shell';
import { useAuth } from '../../contexts/AuthContext';
import { resolveAppRole } from '../../utils/roleAccess';
import { WebToastHost } from '../../components/WebToastHost';
import { withRenterGate } from '../../components/renterPaywall/RenterGate';
import { getPiColors } from '../../theme/piTokens';

function WebAIAssistantScreenInner() {
  const { user } = useAuth() as any;
  const role = resolveAppRole(user);
  if (user && role !== 'agent' && role !== 'company') {
    return (
      <Batch4Shell screen="pi">
        <WebToastHost />
        <PiDailyFeedView />
      </Batch4Shell>
    );
  }
  return (
    <WebPage bg={getPiColors('light').bg}>
      <PiDailyFeedView />
    </WebPage>
  );
}

export default withRenterGate(WebAIAssistantScreenInner, 'pi', 'lock');
