import type { Metadata } from 'next';
import NoticeBoardFeed from '@/components/notices/NoticeBoardFeed';

export const metadata: Metadata = { title: 'Noticeboard | CampusCore' };

// The existing /dashboard/:path* middleware protects this route and handles session renewal.
export default function NoticesPage() { return <NoticeBoardFeed />; }
