import type { Metadata } from 'next';
import BookingsWorkspace from '@/components/bookings/BookingsWorkspace';
export const metadata: Metadata = { title: 'Facility bookings | CampusCore' };
export default function BookingsPage() { return <BookingsWorkspace />; }
