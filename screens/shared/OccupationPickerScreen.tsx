import React from 'react';
import WebOccupationPickerScreen from '../web/WebOccupationPickerScreen';

/**
 * Unified Batch 2 D3 Occupation Picker (O08 · Step 5 of 6) shared across
 * mobile web, desktop web, iOS, and Android.
 * Helper text explicitly states: "Optional — shown to other renters to help spark matches. Never shown to hosts."
 */
export default function OccupationPickerScreen() {
  return <WebOccupationPickerScreen />;
}

export { OccupationPickerScreen };
