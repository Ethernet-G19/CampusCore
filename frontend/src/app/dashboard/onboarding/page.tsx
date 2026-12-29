import type { Metadata } from 'next';
import OnboardingWorkspace from '@/components/onboarding/OnboardingWorkspace';

export const metadata: Metadata = {
  title: 'Onboarding & Representatives | CampusCore',
};

export default function OnboardingPage() {
  return <OnboardingWorkspace />;
}
