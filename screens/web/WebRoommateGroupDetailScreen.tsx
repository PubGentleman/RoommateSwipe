import React from 'react';
import { WebPage } from './_shell';
import { RoommateGroupDetailView } from '../shared/RoommateGroupDetailScreen';
import { G1 } from '../../utils/groupG1';

export default function WebRoommateGroupDetailScreen() {
  return (
    <WebPage bg={G1.canvas}>
      <RoommateGroupDetailView />
    </WebPage>
  );
}
