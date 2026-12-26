import type { Metadata } from 'next';
import AcademicCalendarView from '@/components/calendar/AcademicCalendarView';

export const metadata: Metadata = {
  title: 'Academic Calendar | CampusCore',
};

export default function CalendarPage() {
  return <AcademicCalendarView />;
}