import type { Metadata } from 'next';
import SlotMatcherView from '@/components/slot-matcher/SlotMatcherView';

export const metadata: Metadata = {
  title: 'Batch Slot Matcher | CampusCore',
};

export default function SlotMatcherPage() {
  return <SlotMatcherView />;
}