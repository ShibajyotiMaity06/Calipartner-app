import type { CompanionId, CompanionState } from '@calipartner/core';
import rawManifest from '../../assets/companions/manifest.json';

import emberIdlePoster from '../../assets/companions/ember_idle.webp';
import emberWaterPoster from '../../assets/companions/ember_water.webp';
import emberStepsPoster from '../../assets/companions/ember_steps.webp';
import emberRunPoster from '../../assets/companions/ember_run.webp';

import marloIdlePoster from '../../assets/companions/marlo_idle.webp';
import marloWaterPoster from '../../assets/companions/marlo_water.webp';
import marloStepsPoster from '../../assets/companions/marlo_steps.webp';
import marloRunPoster from '../../assets/companions/marlo_run.webp';

import beanIdlePoster from '../../assets/companions/bean_idle.webp';
import beanWaterPoster from '../../assets/companions/bean_water.webp';
import beanStepsPoster from '../../assets/companions/bean_steps.webp';
import beanRunPoster from '../../assets/companions/bean_run.webp';

import emberIdleClip from '../../assets/companions/ember_idle.mp4';
import emberWaterClip from '../../assets/companions/ember_water.mp4';
import emberStepsClip from '../../assets/companions/ember_steps.mp4';
import emberRunClip from '../../assets/companions/ember_run.mp4';

export interface CompanionClipManifestEntry {
  file: string;
  poster: string;
  loop: boolean;
  durationMs: number;
  returnTo: CompanionState | null;
  sizeBytes: number;
  posterSizeBytes: number;
  sha256: string;
  bundled: boolean;
}

export interface CompanionCharacterManifest {
  id: CompanionId;
  name: string;
  species: string;
  trait: string;
  shortDesc: string;
  squadDesc: string;
  bundled: boolean;
  isFree: boolean;
  priceInrMinor: number;
  priceUsdMinor: number;
  storeProductId: string | null;
  states: Record<CompanionState, CompanionClipManifestEntry>;
}

export interface CompanionManifest {
  version: number;
  generatedAt: string;
  tileBackgroundHex: string;
  characters: Record<CompanionId, CompanionCharacterManifest>;
}

export const COMPANION_MANIFEST = rawManifest as CompanionManifest;

export const BUNDLED_POSTERS: Record<CompanionId, Record<CompanionState, number>> = {
  ember: {
    idle: emberIdlePoster,
    water: emberWaterPoster,
    steps: emberStepsPoster,
    run: emberRunPoster,
  },
  marlo: {
    idle: marloIdlePoster,
    water: marloWaterPoster,
    steps: marloStepsPoster,
    run: marloRunPoster,
  },
  bean: {
    idle: beanIdlePoster,
    water: beanWaterPoster,
    steps: beanStepsPoster,
    run: beanRunPoster,
  },
};

export const BUNDLED_EMBER_CLIPS: Record<CompanionState, number> = {
  idle: emberIdleClip,
  water: emberWaterClip,
  steps: emberStepsClip,
  run: emberRunClip,
};

export function getBundledPoster(character: CompanionId, state: CompanionState): number {
  return BUNDLED_POSTERS[character]?.[state] ?? BUNDLED_POSTERS.ember.idle;
}

export function getCompanionClipMeta(
  character: CompanionId,
  state: CompanionState,
): CompanionClipManifestEntry {
  return COMPANION_MANIFEST.characters[character].states[state];
}
