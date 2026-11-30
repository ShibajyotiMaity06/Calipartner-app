import React from 'react';
import type { WorkoutWithDetails } from '@calipartner/core';
import { WorkoutV1Container, type WorkoutV1InitialScreen } from './v1/WorkoutV1Container';

export interface WorkoutHubModalProps {
  visible: boolean;
  onClose: () => void;
  testID?: string;
  defaultDate?: string;
  initialScreen?: WorkoutV1InitialScreen;
  onSaved?: (workout: WorkoutWithDetails) => void;
}
export function WorkoutHubModal(props: WorkoutHubModalProps) {
  return (
    <WorkoutV1Container
      visible={props.visible}
      onClose={props.onClose}
      defaultDate={props.defaultDate}
      initialScreen={props.initialScreen}
      testID={props.testID}
      onSaved={props.onSaved}
    />
  );
}
