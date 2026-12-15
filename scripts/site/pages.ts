import { publicSite as copy } from '../../app/src/i18n/publicSite';
import { subscriptionTerm } from '../../packages/core/src/subscriptions';

function standardPlanPrices(tier: 'pro') {
  const india = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });
  const international = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const annualInr = india.format(subscriptionTerm(tier, 'INR', 'annual').amount);
  const halfYearInr = india.format(subscriptionTerm(tier, 'INR', 'semiannual').amount);
  const annualUsd = international.format(subscriptionTerm(tier, 'USD', 'annual').amount);
  const halfYearUsd = international.format(subscriptionTerm(tier, 'USD', 'semiannual').amount);
  const quarterlyInr = india.format(subscriptionTerm(tier, 'INR', 'quarterly').amount);
  const quarterlyUsd = international.format(subscriptionTerm(tier, 'USD', 'quarterly').amount);
  return [
    'In India, pay ' +
      annualInr +
      ' for 1 year, ' +
      halfYearInr +
      ' for 6 months or ' +
      quarterlyInr +
      ' for 3 months.',
    'International prices are ' +
      annualUsd +
      ' for 1 year, ' +
      halfYearUsd +
      ' for 6 months or ' +
      quarterlyUsd +
      ' for 3 months.',
  ].join(' ');
}

export type Section = { title: string; body: string };
export type PublicPage = {
  path: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  sections: readonly Section[];
  noindex?: boolean;
};
export const pages: PublicPage[] = [
  {
    path: '/',
    title: copy.title,
    description: copy.description,
    heading: 'Track Indian meals and workouts with CaliPartner',
    intro:
      'Log the meals you actually eat, follow your goals and share progress with a training partner.',
    sections: [
      {
        title: 'Log familiar meals',
        body: 'Search roti, dal, sabzi and more. Track calories and macros, scan a barcode or save a meal combination for next time.',
      },
      {
        title: 'Keep each other going',
        body: 'Create a solo squad or join one with friends. Share selected progress with a friend or trainer, even outside a squad.',
      },
      {
        title: 'Make movement part of your day',
        body: 'Log exercises, sets and reps, track steps and water, and record outdoor running routes with foreground GPS.',
      },
      { title: 'Start with Free', body: copy.trial },
      {
        title: 'Add tools when you need them',
        body: 'Pro adds recipes, progress photos and more ways to train together. With your consent, use AI meal estimates, workout plans and a personal coach.',
      },
    ],
  },
  {
    path: '/about',
    title: `About CaliPartner — Indian Food, Workouts & Accountability`,
    description:
      'Learn about CaliPartner: our mission to make Indian food tracking, workouts, and social accountability accessible to everyone.',
    heading: 'About CaliPartner',
    intro:
      'CaliPartner brings a food diary and workout log together for people who train on their own, with friends or with a coach.',
    sections: [
      {
        title: 'Why Indian meals matter',
        body: 'A bowl of dal and two rotis should be as easy to record as a packaged snack. Search by food name, adjust the portion and save the combination for next time.',
      },
      {
        title: 'How sharing works',
        body: 'A friend can follow your workouts without seeing your weight. You choose which details to share with each accepted friend. Squad settings are separate.',
      },
      {
        title: 'Your own goals',
        body: 'Use your own targets to review nutrition and activity. Compare your progress across dates, and decide which changes to make.',
      },
    ],
  },
  {
    path: '/features',
    title: 'Indian Food, Workouts and Partner Features | CaliPartner',
    description:
      'Explore food logging, private saved meals, workouts, GPS runs, partner rooms and recipes. See which CaliPartner tools are free or part of Pro.',
    heading: 'Small daily actions, shared consistency.',
    intro: 'Track your own day and choose what to share with the people supporting you.',
    sections: [
      {
        title: 'Food tracking — Free',
        body: 'Search Indian foods, scan barcodes, create custom foods and save My meals. Review portions, calories, protein, carbs and fat. Signed-in saves need an internet connection.',
      },
      {
        title: 'Partner rooms — all plans',
        body: 'Join a squad or start on your own. Choose which measurements, meals, workouts and habits each friend can see. Squad sharing has separate settings.',
      },
      {
        title: 'Workouts and GPS — Free tracking',
        body: 'Log custom exercises, sets and reps. Record outdoor runs with foreground location and view your route, distance and pace. Purchased Pro can generate workout routines with consent. Background GPS, rest timers and personal records are not promised.',
      },
      {
        title: 'Recipes and planning — Pro',
        body: 'Browse 90+ recipes and use the fasting tracker with its safety screening. Full AI meal plans and grocery lists require a paid Pro subscription and your consent.',
      },
      {
        title: 'Private progress photos — Pro',
        body: 'Save camera or gallery photos with a date, optional weight and notes. Compare two photos or export a dated progress reel. Your vault stays on this device; there is no CaliPartner cloud backup.',
      },
      {
        title: 'AI support — purchased Pro',
        body: 'Ask your coach about nutrition and training, review photo estimates or describe a meal before logging. Monthly reviews use sufficient recent logs and require explicit acceptance of target changes. Pro support emails are tagged for priority handling; no response time is guaranteed.',
      },
    ],
  },
  {
    path: '/pricing',
    title: 'Free and Pro Plans | CaliPartner',
    description:
      'Compare CaliPartner Free and Pro. See annual, six-month and three-month prices, what each plan includes and how to cancel a subscription.',
    heading: 'Start free. Choose the support you need.',
    intro: copy.trial,
    sections: [
      {
        title: 'Free — personal tracking',
        body: 'Food and workout logging, saved meals, barcode search, steps, water, weight, a solo squad and squad text chat.',
      },
      {
        title: 'Pro — personal AI support',
        body:
          standardPlanPrices('pro') +
          ' Recipes, fasting, progress photos, personal AI coach, food-photo estimates, chat-to-log, monthly progress reviews, room media sharing and Pro-tagged support.',
      },
      {
        title: 'How do billing and cancellation work?',
        body: 'Prices shown here are the published plan catalogue. Your checkout confirms the applicable price, currency, taxes and billing period. Paid purchases bill immediately and renew automatically unless cancelled. Cancel in Apple or Google subscription settings, or through your web billing provider. Deleting the app or account does not cancel billing.',
      },
    ],
  },
  {
    path: '/download',
    title: 'Get CaliPartner for Web, Android and iPhone',
    description:
      'Start using CaliPartner on the web. Find verified iPhone and Android download links when available, and learn about free personal tracking.',
    heading: 'Get CaliPartner on your device',
    intro: 'Open CaliPartner in your browser. Sign up or sign in to start tracking.',
    sections: [{ title: 'Track on your terms', body: copy.trial }],
  },
  ...(['privacy', 'terms'] as const).map((key) => ({
    path: `/${key}`,
    title: `${copy[key].title} — Data, Access and Your Choices | CaliPartner`,
    description:
      key === 'privacy'
        ? 'Read how CaliPartner handles account and health logs, photos, foreground location, AI consent, room sharing, retention and requests to delete your data.'
        : 'Read CaliPartner terms for Free tracking, paid subscriptions, automatic renewal, cancellation, community use and account deletion.',
    heading: copy[key].title,
    intro: copy.updated,
    sections: copy[key].sections,
  })),
  {
    path: '/support',
    title: 'Contact CaliPartner Support and Get Account Help',
    description:
      'Contact CaliPartner about sign-in, food logging, billing or privacy. Use the help centre for Pro-tagged support and find instructions to delete an account.',
    heading: 'Let’s help you get back to your day.',
    intro:
      'Email shibajyoti.maity06@gmail.com. Include what happened and your app version; never send your sign-in code or payment-card details.',
    sections: [
      {
        title: 'Pro priority support',
        body: 'In You → Help centre, active Pro members can open a priority-tagged email containing their account and app details. Finish sending the message in your email app. We do not guarantee a response time.',
      },
      { title: 'Sign-in help', body: copy.browserHelp },
      {
        title: 'Billing help',
        body: 'Use the subscription management action or the provider’s receipt to manage web billing. For Apple and Google purchases, use your store subscription settings. Account deletion does not cancel billing.',
      },
    ],
  },
  {
    path: '/delete-account',
    title: 'Delete Your CaliPartner Account and Personal Data',
    description:
      'Request deletion of your CaliPartner account and linked data without reinstalling the app. See ownership checks, retention details and subscription advice.',
    heading: 'Delete your account and data.',
    intro:
      'You can request deletion from the web by emailing us from the address registered to your CaliPartner account.',
    sections: [
      {
        title: 'Request deletion by email',
        body: 'Send an email to shibajyoti.maity06@gmail.com with the subject “CaliPartner account deletion”. Include your username if known and say that you want your account and linked personal data deleted. We verify ownership before acting. Do not send your password or one-time sign-in code. Opening a draft does not submit the request; send it in your email app.',
      },
      {
        title: 'Delete inside the app',
        body: 'Open You → Settings → Delete account, read the confirmation and complete the request online. Wait for the server confirmation before assuming deletion is complete.',
      },
      {
        title: 'What is removed and what may remain',
        body: 'The deletion process removes your account, profile and linked personal logs, membership and owned chat media. Shared rooms and other members’ content may remain. Provider backups, security records and legally required transaction records may persist under applicable retention requirements. We confirm the status and any relevant retention details when handling your request. We do not promise instant erasure from every backup. Remove local copies on your other devices separately.',
      },
      {
        title: 'Cancel billing separately',
        body: 'Deletion is permanent and does not cancel Apple, Google or web subscriptions. Cancel with your billing provider to stop renewal. You can contact us without reinstalling the app.',
      },
    ],
  },
  {
    path: '/404',
    title: 'Page Not Found | CaliPartner',
    description:
      'This page could not be found. Return to CaliPartner or find features, pricing and support.',
    heading: 'This page isn’t here.',
    intro:
      'Use the navigation to find features, pricing or support, or open the app to search foods.',
    sections: [],
    noindex: true,
  },
];
