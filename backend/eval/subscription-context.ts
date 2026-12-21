import type { VerifiedArticle } from '../src/knowledge/validation.ts';
import type { ContextMessage } from '../src/ai/context.ts';
import { article } from './scenarios.ts';

export const subscriptionArticles: VerifiedArticle[] = [
  ['subscription_pricing', 'Subscription Pricing', 'The Basic Plan costs INR 499 per month. The Premium Plan costs INR 999 per month. Both plans are billed monthly. No annual pricing or promotional discount is currently specified.'],
  ['subscription_plans', 'Subscription Plans and Features', 'The Basic Plan includes access to the standard dashboard, basic reporting and email support. The Premium Plan includes all Basic Plan features, advanced analytics, automated reports and priority support.'],
  ['subscription_purchase_process', 'Subscription Purchase and Activation Process', 'Basic subscription costs INR 499 per month and Premium subscription costs INR 999 per month. A sales representative assists with registration, payment instructions and activation.'],
  ['business_services_overview', 'Business Services and Subscription Plans', 'The business offers subscription-based services through Basic and Premium plans, with the pricing and features described in the verified articles above.'],
].map(([article_key, title, body], index) => ({ ...article, id: `00000000-0000-4000-8000-00000000810${index}`, article_key: article_key!, title: title!, body: body! }));

export const subscriptionHistory = (feature: boolean): ContextMessage[] => [
  { id: 'prior', direction: 'inbound', body: feature ? 'Does it include advanced analytics?' : 'How much does the Premium plan cost?', createdAt: '2026-12-20T09:00:00Z' },
  { id: 'answer', direction: 'outbound', body: feature ? 'Yes, advanced analytics is included in the Premium Plan.' : 'The Premium Plan costs INR 999 per month.', createdAt: '2026-12-20T09:01:00Z', submissionOutcome: 'accepted' },
];
