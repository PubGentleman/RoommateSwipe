import React from 'react';
import { AppearancePicker } from '../../components/AppearancePicker';
import { B8Page, B8Card } from '../../components/batch8/b8ui';

/** S08 Appearance. */
export default function AppearanceSettingsScreen() {
  return (
    <B8Page title="Appearance" testID="appearance-settings">
      <B8Card><AppearancePicker /></B8Card>
    </B8Page>
  );
}
