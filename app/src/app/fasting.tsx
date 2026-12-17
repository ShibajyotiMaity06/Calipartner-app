import React from 'react';
import { Redirect } from 'expo-router';

export default function FastingScreen() {
  return <Redirect href="/(tabs)/today" />;
}
